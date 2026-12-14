// Train categories and numbers from ÖBB HAFAS for a rail GTFS that lacks them (Estonia: Elron has
// no train numbers at all; Lithuania, Latvia: numbers but no categories — HAFAS knows "R 703",
// "IC 33", "INT 889"). Each trip is matched to the HAFAS train leaving its first stop at the same
// minute on a day it runs (one full-day departure board per station and day; the destination name
// breaks ties); the matched "CAT NR" goes into trips.txt's trip_short_name. Unmatched trips keep
// the country's fallback (Country.hafasNumbers.fallback: the GTFS number with category R, or a made-up
// "line.HHMM" number) or, without one, are dropped. HAFAS's generic "ZUG" category takes the GTFS route's prefix instead (Elron:
// R, RE, E → IR). Cached: the stop → HAFAS station mapping and the boards.
// Run after gtfs:rail, before db:build: COUNTRY=ee vp run gtfs:hafas-numbers
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { RAIL_PRODUCTS } from "@zugx/hafas";
import { currentCountry } from "./country.ts";
import { parseCsv } from "./csv.ts";
import { politeClient } from "./polite.ts";

const country = currentCountry();
const dir = country.feeds[0]!;
const opt = country.hafasNumbers ?? {};
const tz = country.timezone;
const read = (f: string) =>
  existsSync(join(dir, f)) ? parseCsv(readFileSync(join(dir, f), "utf8")) : [];
const cell = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v);

const routes = new Map(read("routes.txt").map((r) => [r.route_id!, r]));
const trips = read("trips.txt");
const stops = new Map(read("stops.txt").map((s) => [s.stop_id!, s]));
// first and last stop of each trip
const ends = new Map<string, { first: [number, string, string]; last: [number, string] }>();
for (const st of read("stop_times.txt")) {
  const seq = Number(st.stop_sequence);
  const e = ends.get(st.trip_id!);
  const time = st.departure_time || st.arrival_time || "";
  if (!e) ends.set(st.trip_id!, { first: [seq, st.stop_id!, time], last: [seq, st.stop_id!] });
  else {
    if (seq < e.first[0]) e.first = [seq, st.stop_id!, time];
    if (seq > e.last[0]) e.last = [seq, st.stop_id!];
  }
}

// running days of each service, from tomorrow on (HAFAS knows the current and next timetable)
const cal = new Map(read("calendar.txt").map((c) => [c.service_id!, c]));
const exc = new Map<string, Map<string, string>>();
for (const d of read("calendar_dates.txt")) {
  const m = exc.get(d.service_id!) ?? new Map<string, string>();
  m.set(d.date!, d.exception_type!);
  exc.set(d.service_id!, m);
}
const WD = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
const start = Temporal.Now.plainDateISO(tz).add({ days: 1 });
/** the first days from tomorrow (within 60 days) the service runs, at most `n` */
function runDays(service: string, n = 4): Temporal.PlainDate[] {
  const out: Temporal.PlainDate[] = [];
  for (let i = 0; i < 60 && out.length < n; i++) {
    const d = start.add({ days: i });
    const k = d.toString().replaceAll("-", "");
    const e = exc.get(service)?.get(k);
    if (e) {
      if (e === "1") out.push(d);
      continue;
    }
    const c = cal.get(service);
    if (c && c.start_date! <= k && k <= c.end_date! && c[WD[d.dayOfWeek - 1]!] === "1") out.push(d);
  }
  return out;
}

/** the service runs on some day from tomorrow on (no 60-day limit; ignores removed days) */
function stillRuns(service: string): boolean {
  const k = start.toString().replaceAll("-", "");
  const c = cal.get(service);
  if (c && c.end_date! >= k && WD.some((w) => c[w] === "1")) return true;
  for (const [d, e] of exc.get(service) ?? []) if (e === "1" && d >= k) return true;
  return false;
}

type Board = [hhmm: string, cat: string, nr: string, direction: string][];
const cacheFile = `.cache/${country.id}-hafas-numbers.json`;
const cache: { stations: Record<string, string | null>; boards: Record<string, Board> } =
  existsSync(cacheFile)
    ? JSON.parse(readFileSync(cacheFile, "utf8"))
    : { stations: {}, boards: {} };
const save = () => writeFileSync(cacheFile, JSON.stringify(cache));
const { client } = politeClient();

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\(.*?\)/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/**
 * destinations alike: the first four letters of the first word, without "h" (HAFAS transliterates:
 * "Shilute" = Šilutė, "Riga Pass" = Rīga, "Vilnius(LT)" = Vilnius)
 */
const sameDest = (a: string, b: string) => {
  const k = (s: string) => (norm(s).split(" ")[0] ?? "").replaceAll("h", "").slice(0, 4);
  return k(a) !== "" && k(a) === k(b);
};

/** HAFAS station of a GTFS stop: the nearest, one of the country (id prefix = UIC code) first
 * (cross-border trains start abroad: Rīga, Tallinn) */
async function hafasStation(stopId: string): Promise<string | undefined> {
  if (cache.stations[stopId]) return cache.stations[stopId];
  const s = stops.get(stopId)!;
  const near = (await client.nearby(Number(s.stop_lat), Number(s.stop_lon), 1500, 8))
    .filter((l) => l.type === "station")
    .sort((a, b) => +!a.id.startsWith(country.uic) - +!b.id.startsWith(country.uic));
  const named = near.find((l) => norm(l.name).startsWith(norm(s.stop_name!).split(" ")[0]!));
  const id = (named ?? near[0])?.id;
  cache.stations[stopId] = id ?? null;
  return id;
}

async function board(station: string, day: Temporal.PlainDate): Promise<Board> {
  const key = `${station}@${day.toString()}`;
  if (cache.boards[key]) return cache.boards[key];
  const when = day.toZonedDateTime({ timeZone: tz });
  const b = await client.board(station, {
    when,
    duration: 1440,
    results: 500,
    products: RAIL_PRODUCTS & ~2,
  });
  const out: Board = b.map((e) => [
    Temporal.Instant.from(e.when.planned).toZonedDateTimeISO(tz).toString().slice(11, 16),
    e.line.category,
    e.line.trainNumber ?? e.line.number,
    e.direction,
  ]);
  cache.boards[key] = out;
  return out;
}

const fallback = (t: Record<string, string>) => {
  if (opt.fallback === "route_short_name")
    return `R ${routes.get(t.route_id!)?.route_short_name?.split("/")[0] ?? ""}`.trim();
  if (opt.fallback === "trip_id") return `R ${t.trip_id!.split("-")[0]}`;
  if (opt.fallback === "trip_short_name") return `R ${t.trip_short_name ?? ""}`.trim();
  if (opt.fallback === "route_time") {
    // made up (HAFAS has no Elron trains east of Tallinn): line number and first departure
    const e = ends.get(t.trip_id!);
    const line = /\d+/.exec(routes.get(t.route_id!)?.route_short_name ?? "")?.[0];
    if (e && line) return `${routeCat(t)} ${line}.${e.first[2].slice(0, 5).replace(":", "")}`;
  }
  return "";
};
/** HAFAS's generic category: the route's prefix (Elron R12, RE14, E33) */
const routeCat = (t: Record<string, string>) => {
  const p = /^[A-Z]+/.exec(routes.get(t.route_id!)?.route_short_name ?? "")?.[0] ?? "R";
  return p === "E" ? "IR" : p;
};

let matched = 0;
let fell = 0;
let dropped = 0;
let n = 0;
const names = new Map<string, string>();
for (const t of trips) {
  const e = ends.get(t.trip_id!);
  let name = "";
  const station = e && (await hafasStation(e.first[1]));
  // the HAFAS train leaving the first stop at that minute (±1) on a day the trip runs — tried on
  // up to 4 days (HAFAS's timetable may differ from the feed's on some): the destination decides
  // between several, else a single one
  for (const day of station ? runDays(t.service_id!) : []) {
    const [h, m] = e!.first[2].split(":").map(Number) as [number, number];
    const b = await board(station!, h >= 24 ? day.add({ days: 1 }) : day);
    const min = (h % 24) * 60 + m;
    const dest = stops.get(e!.last[1])?.stop_name ?? "";
    const at = (d: number) =>
      b.filter((x) => Number(x[0].slice(0, 2)) * 60 + Number(x[0].slice(3)) === min + d);
    let best: Board[number] | undefined;
    // the same minute, else up to 5 minutes off; always with a similar destination (a lone train
    // at that minute may be another: Tallinn 10:22 → Narva is not INT 12 Tallinn 10:22 → Vilnius)
    for (const d of [0, -1, 1, -2, 2, -3, 3, -4, 4, -5, 5]) {
      best = at(d).find((x) => sameDest(x[3], dest));
      if (best) break;
    }
    if (best) {
      name = `${best[1] === "ZUG" ? routeCat(t) : best[1]} ${best[2]}`;
      break;
    }
  }
  if (name) {
    matched++;
    names.set(t.trip_id!, name);
  }
  if (++n % 100 === 0) {
    console.log(`hafas-numbers: ${n}/${trips.length}`);
    save();
  }
}
save();
// unmatched: the GTFS number (category R), unless a matched train has it — the feed's number is
// sometimes the route's, shared by several trains (Lithuania: route "971" = trains 943, 947, …).
// Only trips still running (an earlier timetable period's would duplicate today's trains)
const taken = new Set([...names.values()].map((x) => x.split(" ")[1]));
// the same train in another calendar period (Croatia: one calendar per week, HAFAS only knows the
// next weeks): same route, first stop and minute, last stop → the matched trip's name
const runKey = (t: Record<string, string>) => {
  const e = ends.get(t.trip_id!);
  return e && `${t.route_id}|${e.first[1]}|${e.first[2]}|${e.last[1]}`;
};
const byRun = new Map<string, string>();
for (const t of trips) {
  const k = runKey(t);
  const name = names.get(t.trip_id!);
  if (k && name) byRun.set(k, name);
}
let copied = 0;
for (const t of trips) {
  if (names.has(t.trip_id!)) continue;
  const same = byRun.get(runKey(t) ?? "");
  if (same && stillRuns(t.service_id!)) {
    names.set(t.trip_id!, same);
    copied++;
    continue;
  }
  if (!stillRuns(t.service_id!)) {
    dropped++;
    continue;
  }
  const name = fallback(t);
  if (name && !taken.has(name.split(" ")[1])) {
    names.set(t.trip_id!, name);
    fell++;
  } else dropped++;
}

// rewrite trips.txt (dropped trips' stop times stay; db:build ignores stop times without trip)
const cols = Object.keys(trips[0] ?? {});
if (!cols.includes("trip_short_name")) cols.push("trip_short_name");
const lines = [cols.join(",")];
for (const t of trips) {
  const name = names.get(t.trip_id!);
  if (!name) continue;
  lines.push(cols.map((c) => cell(c === "trip_short_name" ? name : (t[c] ?? ""))).join(","));
}
writeFileSync(join(dir, "trips.txt"), `${lines.join("\n")}\n`);
console.log(
  `hafas-numbers: ${trips.length} trips — ${matched} from HAFAS, ${copied} as the same train in another period, ${fell} with the GTFS number, ${dropped} left out → ${join(dir, "trips.txt")}`,
);
