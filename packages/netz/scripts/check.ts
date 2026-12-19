/**
 * Sheet check: compares every Bildfahrplan sheet of a country with the timetable's trains on the
 * sheet's reference day and reports what looks wrong, ranked, with the change against the previous
 * run (.cache/netz-check-<country>.json).
 *
 *   COUNTRY=it vpx packages/netz/scripts/check.ts [sheet id …]
 *
 * Checks (see PLAN.md, "Italian Bildfahrplan sheets: why so much went wrong"):
 * - cut: a trip stops at sheet station A and next at sheet station B (nothing between), but its
 *   runs on the sheet don't connect them
 * - off: a trip stops, between two of its sheet stations, at stations the sheet lacks: another
 *   line (correct) or stations missing from the sheet (per stretch, with the stations; weak)
 * - diagram: the line's stations (CorridorDef.lineStations) served that day but not on the sheet,
 *   and sheet stations not among them
 * - empty: two neighbouring sheet stations no run connects on any day
 * - duplicate: sheet stations with the same HAFAS id or name
 * - reversal: a run going back against its direction
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { openZugxDb, rows } from "@zugx/db/query";
import { currentCountry, dataDir } from "@zugx/gtfs/country";
import { readToml } from "@zugx/toml";
import { countryCorridors } from "../src/corridors.ts";
import { decodeCorridor } from "../src/format.ts";
import type { Corridor, CorridorTrain } from "../src/types.ts";

const CC = currentCountry().id;
const only = new Set(process.argv.slice(2).filter((a) => a !== "--"));
const dir = join(dataDir("netz"), "corridors");
const defs = new Map(countryCorridors(CC).map((d) => [d.id, d]));
const db = openZugxDb();

/** running on a day: the days bitset (base64, MSB first) from `begin` */
function runs(t: CorridorTrain, c: Corridor, day: string): boolean {
  const i = Temporal.PlainDate.from(c.begin).until(Temporal.PlainDate.from(day)).days;
  const bytes = Buffer.from(t.days, "base64");
  return i >= 0 && !!((bytes[i >> 3] ?? 0) & (0x80 >> (i & 7)));
}

// the timetable's trips per day (by train name): stop ids (parent stations) in order
const tripCache = new Map<string, { name: string; stops: string[] }[]>();
function tripsOn(day: string) {
  let t = tripCache.get(day);
  if (t) return t;
  const d = day.replaceAll("-", "");
  const byTrip = new Map<string, { name: string; stops: string[] }>();
  for (const r of rows<{ trip_id: string; name: string; st: string }>(
    db,
    `select st.trip_id, t.trip_short_name name, coalesce(nullif(s.parent_station, ''), s.stop_id) st
       from stop_times st join trips t using(trip_id) join stops s using(stop_id)
      where t.service_id in (select service_id from calendar_dates where date = '${d}' and exception_type = 1)
         or t.service_id in (select service_id from calendar where start_date <= '${d}' and end_date >= '${d}'
              and (case strftime('%w', '${day}') when '0' then sunday when '1' then monday
                   when '2' then tuesday when '3' then wednesday when '4' then thursday
                   when '5' then friday else saturday end) = 1)
      order by st.trip_id, st.stop_sequence`,
  )) {
    const e = byTrip.get(r.trip_id) ?? { name: r.name, stops: [] };
    e.stops.push(r.st);
    byTrip.set(r.trip_id, e);
  }
  t = [...byTrip.values()];
  tripCache.set(day, t);
  return t;
}
/** per day: the trips (indexes into tripsOn) stopping at each station, once per station */
const stationIndexes = new Map<string, Map<string, number[]>>();
function tripsAt(day: string) {
  let m = stationIndexes.get(day);
  if (!m) {
    m = new Map();
    tripsOn(day).forEach((t, i) => {
      for (const st of t.stops) {
        let l = m!.get(st);
        if (!l) m!.set(st, (l = []));
        if (l.at(-1) !== i) l.push(i);
      }
    });
    stationIndexes.set(day, m);
  }
  return m;
}
const stopNames = new Map(
  rows<{ id: string; name: string }>(db, "select stop_id id, stop_name name from stops").map(
    (r) => [r.id, r.name],
  ),
);

interface Report {
  id: string;
  name: string;
  cut: string[];
  dropped: [string, number][];
  missingFromSheet: string[];
  notInDiagram: string[];
  empty: string[];
  duplicates: string[];
  reversals: number;
  score: number;
}

const reports: Report[] = [];
for (const def of defs.values()) {
  if (only.size && !only.has(def.id)) continue;
  const file = join(dir, `${def.id}.toml`);
  if (!existsSync(file)) continue;
  const c = decodeCorridor(readToml<Corridor>(file, {} as Corridor));
  const idx = new Map(c.stations.map((s, i) => [s.id, i]));
  const nm = (i: number) => c.stations[i]?.name ?? `#${i}`;
  const today = c.trains.filter((t) => runs(t, c, c.day));
  // per train name: the station ranges its runs cover
  const cover = new Map<string, [number, number][]>();
  let reversals = 0;
  for (const t of today) {
    const ix = t.pts.map((p) => p[0]);
    for (let k = 1; k < ix.length; k++) if ((ix[k]! - ix[k - 1]!) * t.dir < 0) reversals++;
    const k = `${t.cat} ${t.nr}`;
    cover.set(k, [...(cover.get(k) ?? []), [Math.min(...ix), Math.max(...ix)]]);
  }
  const covered = (k: string, a: number, b: number) => {
    const [lo, hi] = a < b ? [a, b] : [b, a];
    // the runs together cover lo..hi
    let reach = lo;
    for (const [x, y] of (cover.get(k) ?? []).toSorted((p, q) => p[0] - q[0]))
      if (x <= reach) reach = Math.max(reach, y);
    return reach >= hi;
  };
  const cut = new Map<string, number>();
  const dropped = new Map<string, number>();
  // only trips with two stops on the sheet have stretches on it: from the station index, in order
  const at = tripsAt(c.day);
  const stopsOn = new Map<number, number>();
  for (const id of idx.keys())
    for (const i of at.get(id) ?? []) stopsOn.set(i, (stopsOn.get(i) ?? 0) + 1);
  const all = tripsOn(c.day);
  const mine = [...stopsOn]
    .filter(([, n]) => n >= 2)
    .map(([i]) => i)
    .sort((a, b) => a - b);
  for (const trip of mine.map((i) => all[i]!)) {
    const on = trip.stops.flatMap((st, i) => (idx.has(st) ? [[i, idx.get(st)!] as const] : []));
    if (on.length < 2) continue;
    // stretches where the trip's sheet stops go one way (a loop or a turn splits them)
    for (let a = 0; a + 1 < on.length; a++) {
      const [ia, sa] = on[a]!;
      const [ib, sb] = on[a + 1]!;
      if (sa === sb) continue;
      const k = `${nm(Math.min(sa, sb))} – ${nm(Math.max(sa, sb))}`;
      if (ib === ia + 1) {
        // a train not on the sheet at all runs on another line (a high-speed train on the old
        // line's sheet); one drawn elsewhere on the sheet but not here is cut
        if (cover.has(trip.name) && !covered(trip.name, sa, sb)) cut.set(k, (cut.get(k) ?? 0) + 1);
        continue;
      }
      // stops between two of the trip's sheet stations that the sheet lacks
      const via = trip.stops
        .slice(ia + 1, ib)
        .map((x) => stopNames.get(x) ?? x)
        .join(", ");
      const key = `${k} via ${via}`;
      dropped.set(key, (dropped.get(key) ?? 0) + 1);
    }
  }
  // the diagram's stations served that day, not on the sheet; sheet stations not in the diagram
  const servedToday = at;
  const line = new Set(def.lineStations ?? []);
  const missingFromSheet = [...line]
    .filter((id) => !idx.has(id) && servedToday.has(id))
    .map((id) => stopNames.get(id) ?? id);
  const notInDiagram = line.size
    ? c.stations.filter((s) => !line.has(s.id)).map((s) => s.name)
    : [];
  // neighbouring stations no run connects on any day (the reference day may have works)
  const empty: string[] = [];
  const spans = c.trains.map((t) => {
    const ix = t.pts.map((p) => p[0]);
    return [Math.min(...ix), Math.max(...ix)] as const;
  });
  for (let i = 0; i + 1 < c.stations.length; i++) {
    const any = spans.some(([lo, hi]) => lo <= i && hi >= i + 1);
    if (!any) empty.push(`${nm(i)} – ${nm(i + 1)}`);
  }
  const dupOf = (key: (s: Corridor["stations"][number]) => string | undefined) => {
    const seen = new Map<string, number>();
    for (const s of c.stations) {
      const k = key(s);
      if (k) seen.set(k, (seen.get(k) ?? 0) + 1);
    }
    return [...seen].filter(([, n]) => n > 1).map(([k]) => k);
  };
  const duplicates = [
    ...new Set([...dupOf((s) => s.name), ...dupOf((s) => s.hafasId).map((h) => `HAFAS ${h}`)]),
  ];
  const cutList = [...cut].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} (${n})`);
  const droppedList = [...dropped].sort((a, b) => b[1] - a[1]);
  const score =
    [...cut.values()].reduce((a, b) => a + b, 0) +
    droppedList.length +
    5 * missingFromSheet.length +
    3 * notInDiagram.length +
    10 * empty.length +
    10 * duplicates.length +
    reversals;
  reports.push({
    id: def.id,
    name: def.name,
    cut: cutList,
    dropped: droppedList,
    missingFromSheet,
    notInDiagram,
    empty,
    duplicates,
    reversals,
    score,
  });
}

reports.sort((a, b) => b.score - a.score);
const out = join(".cache", `netz-check-${CC}.json`);
const before = new Map<string, number>(
  existsSync(out)
    ? (JSON.parse(readFileSync(out, "utf8")) as Report[]).map((r) => [r.id, r.score])
    : [],
);
if (!only.size) writeFileSync(out, JSON.stringify(reports, null, 1));
const list = (xs: string[], n = 6) =>
  xs.length ? `${xs.slice(0, n).join("; ")}${xs.length > n ? ` … (+${xs.length - n})` : ""}` : "";
for (const r of reports.filter((x) => x.score > 0)) {
  const prev = before.get(r.id);
  const delta = prev === undefined ? "" : r.score === prev ? "" : ` (was ${prev})`;
  console.log(`\n${r.id} — ${r.name}: score ${r.score}${delta}`);
  if (r.cut.length) console.log(`  cut: ${list(r.cut)}`);
  if (r.dropped.length)
    console.log(
      `  off the sheet: ${list(
        r.dropped.map(([k, n]) => `${k} (${n})`),
        4,
      )}`,
    );
  if (r.missingFromSheet.length)
    console.log(`  diagram, not on sheet: ${list(r.missingFromSheet)}`);
  if (r.notInDiagram.length) console.log(`  on sheet, not in diagram: ${list(r.notInDiagram)}`);
  if (r.empty.length) console.log(`  empty: ${list(r.empty)}`);
  if (r.duplicates.length) console.log(`  duplicates: ${list(r.duplicates)}`);
  if (r.reversals) console.log(`  reversals: ${r.reversals}`);
}
const bad = reports.filter((r) => r.score > 0).length;
console.log(
  `\ncheck: ${reports.length} sheets, ${bad} with findings; total score ${reports.reduce((a, r) => a + r.score, 0)}${
    before.size ? ` (was ${[...before.values()].reduce((a, b) => a + b, 0)})` : ""
  } → ${out}`,
);
