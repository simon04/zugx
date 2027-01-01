// A new version of a GTFS that only looks ahead (SNCF: from today on), merged into the one before:
//   vpx packages/gtfs/src/keep-past.ts <before.zip> <new.zip> <out.zip> [--keep-end] [--minutes=1]
// - the days before the new version's first day stay as they were, so the period and the running
//   days of an unchanged train don't change with every version, nor do the files built from them;
// - a trip that is still there keeps its id and place (SNCF's ids carry a date and change).
// From the new version's first day on only the new version counts. The last day stays as well, until
// the new version goes four weeks further: a few days more at the end would change every train.
// - `--keep-end`: no new days at the end, however many there are;
// - `--minutes`: a train whose times move by so many minutes at most stays as it was. It's always
//   compared with what was kept, so small changes don't add up to more than that.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { CsvParser } from "./csv.ts";
import { timetableYear } from "./util.ts";
import { streamZip } from "./zip.ts";

export interface Table {
  header: string[];
  rows: string[][];
}
/** the tables by name ("trips") */
export type Gtfs = Record<string, Table>;

interface Trip {
  row: string[];
  times: string[][];
  days: Set<string>;
  /** what makes two trips the same but for their times */
  way: string;
}

const column = (t: Table, name: string) => {
  const i = t.header.indexOf(name);
  if (i < 0) throw new Error(`GTFS: no column ${name}`);
  return i;
};

/**
 * the trips with what makes them the same in two versions: all but the ids, the running days and the
 * block. SNCF's block ids are just a serial number per trip, other ones in every version: cleared, as
 * the numbers of two versions together would join trains that have nothing to do with each other.
 */
function tripsOf(g: Gtfs): { trips: Trip[]; keys: string[] } {
  const { trips, stop_times: times, calendar_dates: dates } = g;
  if (!trips || !times || !dates)
    throw new Error("GTFS: trips, stop_times or calendar_dates missing");
  if (g.calendar?.rows.length) throw new Error("GTFS: calendar.txt is not supported");
  const service = column(trips, "service_id");
  const id = column(trips, "trip_id");
  const block = trips.header.indexOf("block_id");
  const days = new Map<string, Set<string>>();
  const [ds, dd, dt] = ["service_id", "date", "exception_type"].map((c) => column(dates, c));
  for (const r of dates.rows) {
    if (r[dt!] !== "1") continue;
    let s = days.get(r[ds!]!);
    if (!s) days.set(r[ds!]!, (s = new Set()));
    s.add(r[dd!]!);
  }
  const tt = column(times, "trip_id");
  const byTrip = new Map<string, string[][]>();
  for (const r of times.rows) {
    const l = byTrip.get(r[tt]!);
    if (l) l.push(r);
    else byTrip.set(r[tt]!, [r]);
  }
  if (block >= 0) {
    const seen = new Set<string>();
    for (const r of trips.rows) {
      if (r[block] && seen.has(r[block]))
        throw new Error("GTFS: blocks of trips are not supported");
      seen.add(r[block]!);
    }
  }
  const seq = ["arrival_time", "departure_time"].map((c) => column(times, c));
  const name = (row: string[]) => [
    // SNCF: number and product, the id's parts before the line
    row[id]!.split(":").slice(0, 2).join(":"),
    ...row.filter((_, i) => i !== id && i !== service && i !== block),
  ];
  const out = trips.rows.map((row) => ({
    row: block >= 0 ? row.with(block, "") : row,
    times: byTrip.get(row[id]!) ?? [],
    days: days.get(row[service]!) ?? new Set<string>(),
    way: [
      ...name(row),
      ...(byTrip.get(row[id]!) ?? []).map((r) =>
        r.filter((_, i) => i !== tt && !seq.includes(i)).join(","),
      ),
    ].join("|"),
  }));
  const keys = out.map(({ row, times: ts }) =>
    [...name(row), ...ts.map((r) => r.filter((_, i) => i !== tt).join(","))].join("|"),
  );
  return { trips: out, keys };
}

/** days the new version must go further for the period to be extended */
const EXTEND = 28;
const time = (d: string) => Date.parse(d.replace(/^(....)(..)/, "$1-$2-"));

const minute = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return h! * 60 + m!;
};

export interface KeepOptions {
  /** no new days at the end */
  keepEnd?: boolean;
  /** times moved by so many minutes at most: the trip stays as before */
  minutes?: number;
}

export function keepPast(before: Gtfs, next: Gtfs, o: KeepOptions = {}): Gtfs {
  for (const n of ["trips", "stop_times", "calendar_dates"])
    if (before[n]?.header.join() !== next[n]?.header.join())
      throw new Error(`GTFS: ${n}.txt has other columns than before`);
  const a = tripsOf(before);
  const b = tripsOf(next);
  let begin = "9";
  for (const t of b.trips) for (const d of t.days) if (d < begin) begin = d;
  if (begin === "9") throw new Error("GTFS: the new version has no running days");
  const lastDay = (trips: Trip[]) => {
    let last = "";
    for (const t of trips) for (const d of t.days) if (d > last) last = d;
    return last;
  };
  const [end, newEnd] = [lastDay(a.trips), lastDay(b.trips)];
  if (
    begin <= end &&
    newEnd > end &&
    (o.keepEnd || time(newEnd) - time(end) < EXTEND * 86_400_000)
  ) {
    for (const t of b.trips) t.days = new Set([...t.days].filter((d) => d <= end));
    b.trips.forEach((t, i) => {
      // only beyond the period: not there yet
      if (!t.days.size) b.keys[i] = "";
    });
  }
  // not into the timetable year before
  const y = Number(begin.slice(0, 4));
  const yearBegin = [y + 1, y]
    .map((x) => timetableYear(x).begin.replaceAll("-", ""))
    .find((d) => d <= begin)!;

  const same = new Map<string, number[]>();
  b.keys.forEach((k, i) => {
    const l = same.get(k);
    if (l) l.push(i);
    else same.set(k, [i]);
  });
  const merged: Trip[] = [];
  const taken = new Set<number>();
  const matches = a.trips.map((t, i) => {
    const ahead = [...t.days].filter((d) => d >= begin);
    // several trips alike (on different days): the one with the most days in common
    let best: number | undefined;
    let most = -1;
    for (const j of same.get(a.keys[i]!) ?? []) {
      if (taken.has(j)) continue;
      const n = ahead.filter((d) => b.trips[j]!.days.has(d)).length;
      if (n > most) [best, most] = [j, n];
    }
    if (best !== undefined) taken.add(best);
    return best;
  });
  // moved by a minute only: that day stays with the trip of before
  const kept = a.trips.map(() => [] as string[]);
  if (o.minutes) {
    const clock = ["arrival_time", "departure_time"].map((c) => column(next.stop_times!, c));
    const near = (x: Trip, y: Trip) =>
      x.times.every((r, i) =>
        clock.every((c) => Math.abs(minute(r[c]!) - minute(y.times[i]![c]!)) <= o.minutes!),
      );
    const byWay = Map.groupBy(b.trips, (t) => t.way);
    a.trips.forEach((t, i) => {
      const now = matches[i] === undefined ? undefined : b.trips[matches[i]]!;
      const others = (byWay.get(t.way) ?? []).filter((x) => x !== now && near(t, x));
      for (const d of t.days) {
        if (d < begin || now?.days.has(d)) continue;
        const other = others.find((x) => x.days.has(d));
        if (!other) continue;
        other.days.delete(d);
        kept[i]!.push(d);
      }
    });
  }
  a.trips.forEach((t, i) => {
    const days = new Set([...t.days].filter((d) => d < begin && d >= yearBegin));
    for (const d of kept[i]!) days.add(d);
    const now = matches[i];
    if (now !== undefined) for (const d of b.trips[now]!.days) days.add(d);
    if (days.size) merged.push({ ...t, days });
  });
  const ids = column(next.trips!, "trip_id");
  const used = new Set(merged.map((t) => t.row[ids]!));
  b.trips.forEach((t, j) => {
    if (taken.has(j) || !t.days.size) return;
    // an id of before that now means another train
    let id = t.row[ids]!;
    while (used.has(id)) id += "+";
    used.add(id);
    merged.push({ ...t, row: t.row.with(ids, id) });
  });

  const service = column(next.trips!, "service_id");
  const tt = column(next.stop_times!, "trip_id");
  const [ds, dd, dt] = ["service_id", "date", "exception_type"].map((c) =>
    column(next.calendar_dates!, c),
  );
  const services = new Map<string, string>();
  const out: Gtfs = {
    ...next,
    trips: { header: next.trips!.header, rows: [] },
    stop_times: { header: next.stop_times!.header, rows: [] },
    calendar_dates: { header: next.calendar_dates!.header, rows: [] },
  };
  for (const t of merged) {
    const days = [...t.days].sort();
    const k = days.join();
    let s = services.get(k);
    if (!s) {
      services.set(k, (s = String(services.size + 1).padStart(6, "0")));
      for (const d of days) {
        const r: string[] = next.calendar_dates!.header.map(() => "");
        [r[ds!], r[dd!], r[dt!]] = [s, d, "1"];
        out.calendar_dates!.rows.push(r);
      }
    }
    out.trips!.rows.push(t.row.with(service, s));
    for (const r of t.times) out.stop_times!.rows.push(r.with(tt, t.row[ids]!));
  }
  // stops, routes, agencies: the new version's, in the order of before, with those gone since
  for (const [n, key] of [
    ["stops", "stop_id"],
    ["routes", "route_id"],
    ["agency", "agency_id"],
  ] as const) {
    const [o, w] = [before[n], next[n]];
    if (!o || !w) continue;
    if (o.header.join() !== w.header.join())
      throw new Error(`GTFS: ${n}.txt has other columns than before`);
    const k = column(w, key);
    const now = new Map(w.rows.map((r) => [r[k]!, r]));
    const old = new Set(o.rows.map((r) => r[k]!));
    out[n] = {
      header: w.header,
      rows: [...o.rows.map((r) => now.get(r[k]!) ?? r), ...w.rows.filter((r) => !old.has(r[k]!))],
    };
  }
  return out;
}

async function read(path: string): Promise<Gtfs> {
  const g: Gtfs = {};
  await streamZip(path, (name) => {
    const n = /^([a-z_]+)\.txt$/.exec(name)?.[1];
    if (!n) return undefined;
    const t: Table = { header: [], rows: [] };
    g[n] = t;
    const p = new CsvParser((r) => {
      if (t.header.length) t.rows.push(r);
      else t.header = r;
    });
    const dec = new TextDecoder();
    return {
      data: (c) => p.push(dec.decode(c, { stream: true })),
      end: () => {
        p.push(dec.decode());
        p.end();
      },
    };
  });
  return g;
}

const quote = (s: string) => (/[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s);

if (import.meta.main) {
  const args = process.argv.slice(2).filter((x) => x !== "--");
  const [before, next, to] = args.filter((x) => !x.startsWith("--"));
  const minutes = Number(args.find((x) => x.startsWith("--minutes="))?.split("=")[1] ?? 0);
  if (!Number.isInteger(minutes) || minutes < 0) throw new Error("--minutes: a whole number");
  if (!before || !next || !to) throw new Error("keep-past.ts <before.zip> <new.zip> <out.zip>");
  const [a, b] = [await read(before), await read(next)];
  const g = keepPast(a, b, { keepEnd: args.includes("--keep-end"), minutes });
  const dir = mkdtempSync(join(tmpdir(), "keep-past-"));
  try {
    const files = Object.entries(g).map(([n, t]) => {
      const lines = [t.header, ...t.rows].map((r) => r.map(quote).join(","));
      writeFileSync(join(dir, `${n}.txt`), `${lines.join("\n")}\n`);
      return `${n}.txt`;
    });
    rmSync(to, { force: true });
    execFileSync("zip", ["-qX", resolve(to), ...files], { cwd: dir });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  console.log(
    `${to}: ${g.trips!.rows.length} trips (before ${a.trips!.rows.length}, new ${b.trips!.rows.length})`,
  );
}
