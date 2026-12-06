// Romania: the "Mers tren" XML of each passenger operator (data.gov.ro, Informatică Feroviară,
// OGL-ROU-1.0 / CC BY 4.0, see docs/europe-rail-data.md) → one GTFS directory, imported by
// db:build like a feed. Station coordinates come from a lookup file (CFR station code → name,
// lat, lon; scripts: ro-stations.ts), as the XML has none.
// Run: vp run gtfs:ro -- <dir with the operators' .xml> <stations.json> <out dir>
//
// The XML (trnIfSchema_v4.xsd): per <Tren> (Numar, CategorieTren) one <Trasa> of <ElementTrasa>
// sections (CodStaOrigine → CodStaDest, OraP departure / OraS arrival in seconds after midnight,
// TipOprire: C stop, A stop (request), N pass, T technical), <CalendarTren> date ranges with a
// day mask `Zile`: bits 0–6 Monday–Sunday, bit 7 also on public holidays, bit 9 not on public
// holidays (decoded from the data: 287 Mon–Fri, 320 Sun, 352 Sat–Sun, 480 Sat–Sun + holidays;
// bits 8 and 14 are set on most and read as markers). The ranges already leave out most holidays.
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";

const [dir, stationsFile, outDir] = process.argv.slice(2).filter((a) => a !== "--");
if (!dir || !stationsFile || !outDir) {
  console.error("usage: vp run gtfs:ro -- <xml dir> <stations.json> <out dir>");
  process.exit(1);
}

/** Romanian public holidays in the 2027 timetable year (Orthodox Easter 2027: 2 May) */
const HOLIDAYS = new Set([
  "20261225",
  "20261226",
  "20270101",
  "20270102",
  "20270106",
  "20270107",
  "20270124",
  "20270430",
  "20270501",
  "20270502",
  "20270503",
  "20270601",
  "20270620",
  "20270621",
  "20270815",
  "20271130",
  "20271201",
]);

/** operator file → agency name */
const AGENCIES: [RegExp, string][] = [
  [/sntfc|cfr-calatori/i, "CFR Călători"],
  [/interregional/i, "Interregional Călători"],
  [/regiocalatori|regio-calatori/i, "Regio Călători"],
  [/astra/i, "Astra Trans Carpatic"],
  [/softrans/i, "Softrans"],
  [/transferoviar/i, "Transferoviar Călători"],
  [/ferotrafic/i, "Ferotrafic TFI"],
];
/** CFR categories → zugx categories (R-E Regio Expres, R-M Regio Metropolitan, IR-N InterRegio night) */
const CATEGORIES: Record<string, string> = { "R-E": "RE", "R-M": "RM", "IR-N": "IRN" };

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const unescape = (s: string) =>
  s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e: string) =>
    e[0] === "#"
      ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : +e.slice(1))
      : (ENTITIES[e] ?? m),
  );
function attrs(s: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of s.matchAll(/(\w+)="([^"]*)"/g)) out[m[1]!] = unescape(m[2]!);
  return out;
}

const cell = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v);
const csv = (rows: string[][]) => `${rows.map((r) => r.map(cell).join(",")).join("\n")}\n`;
const hms = (sec: number) => {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(Math.floor(sec / 3600))}:${p(Math.floor(sec / 60) % 60)}:${p(sec % 60)}`;
};
const ymd = (d: Date) => d.toISOString().slice(0, 10).replaceAll("-", "");
const parseYmd = (s: string) =>
  new Date(Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8)));

/** the running days of a train from its calendar ranges and day masks */
function days(ranges: Record<string, string>[]): string[] {
  const out = new Set<string>();
  for (const r of ranges) {
    if (r.Tip && r.Tip !== "Da") continue;
    const mask = Number(r.Zile ?? 127);
    for (let d = parseYmd(r.DeLa!); d <= parseYmd(r.PinaLa!); d.setUTCDate(d.getUTCDate() + 1)) {
      const wd = (d.getUTCDay() + 6) % 7; // Monday 0
      const day = ymd(d);
      let runs = (mask >> wd) & 1;
      if (HOLIDAYS.has(day)) {
        if (mask & (1 << 7)) runs = 1;
        if (mask & (1 << 9)) runs = 0;
      }
      if (runs) out.add(day);
    }
  }
  return [...out].sort();
}

const stations = JSON.parse(readFileSync(stationsFile, "utf8")) as Record<
  string,
  { name: string; lat: number; lon: number }
>;
const out = resolve(outDir);
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const agency: string[][] = [["agency_id", "agency_name", "agency_url", "agency_timezone"]];
const routes: string[][] = [["route_id", "agency_id", "route_short_name", "route_type"]];
const trips: string[][] = [
  ["route_id", "service_id", "trip_id", "trip_short_name", "trip_headsign"],
];
const stopTimes: string[][] = [
  ["trip_id", "arrival_time", "departure_time", "stop_id", "stop_sequence"],
];
const calDates: string[][] = [["service_id", "date", "exception_type"]];
const used = new Map<string, string>();
const missing = new Map<string, string>();
const routeIds = new Set<string>();
let nTrains = 0;
let nSkipped = 0;

for (const file of readdirSync(dir)
  .filter((f) => f.endsWith(".xml"))
  .sort()) {
  const text = readFileSync(join(dir, file), "utf8");
  const ag = basename(file, ".xml");
  const name = AGENCIES.find(([re]) => re.test(ag))?.[1] ?? ag;
  agency.push([ag, name, "https://data.gov.ro", "Europe/Bucharest"]);
  // the file's validity (<Mt MtValabilDeLa MtValabilPinaLa>): some trains' calendars reach years
  // back (2023), which would make the build take the wrong timetable year
  const mt = attrs(/<Mt\b([^>]*)>/.exec(text)?.[1] ?? "");
  const from = mt.MtValabilDeLa ?? "00000000";
  const to = mt.MtValabilPinaLa ?? "99999999";
  for (const m of text.matchAll(/<Tren\b([^>]*)>([\s\S]*?)<\/Tren>/g)) {
    const t = attrs(m[1]!);
    const body = m[2]!;
    const cat = CATEGORIES[t.CategorieTren!] ?? t.CategorieTren!;
    const nr = t.Numar!;
    const routeId = `${ag}-${cat}`;
    if (!routeIds.has(routeId)) {
      routeIds.add(routeId);
      routes.push([routeId, ag, cat, "2"]);
    }
    const ranges = [...body.matchAll(/<CalendarTren\b([^>]*)\/?>/g)].map((c) => attrs(c[1]!));
    const runDays = days(ranges).filter((d) => d >= from && d <= to);
    const sections = [...body.matchAll(/<ElementTrasa\b([^>]*)\/>/g)].map((e) => attrs(e[1]!));
    if (!runDays.length || !sections.length) {
      nSkipped++;
      continue;
    }
    // stops: the first station, then each section's destination where the train stops
    type Stop = { code: string; name: string; arr?: number; dep?: number };
    const stops: Stop[] = [];
    let base = 0;
    let last = -1;
    const t0 = (sec: number) => {
      // past midnight: times go on above 24:00
      let v = sec + base;
      if (v < last) {
        base += 86400;
        v += 86400;
      }
      last = v;
      return v;
    };
    const first = sections[0]!;
    stops.push({ code: first.CodStaOrigine!, name: first.DenStaOrigine!, dep: t0(+first.OraP!) });
    sections.forEach((s, i) => {
      const arr = t0(+s.OraS!);
      const next = sections[i + 1];
      const lastSection = !next;
      const stop = s.TipOprire === "C" || s.TipOprire === "A" || lastSection;
      if (!stop) return;
      const dep = next ? Math.max(arr, t0(+next.OraP!)) : undefined;
      stops.push({ code: s.CodStaDest!, name: s.DenStaDestinatie!, arr, dep });
    });
    const known = stops.filter((s) => stations[s.code]);
    for (const s of stops) if (!stations[s.code]) missing.set(s.code, s.name);
    if (known.length < 2) {
      nSkipped++;
      continue;
    }
    const tripId = `${ag}-${nr}`;
    trips.push([routeId, tripId, tripId, `${cat} ${nr}`, known.at(-1)!.name]);
    known.forEach((s, i) => {
      used.set(s.code, s.name);
      const arr = s.arr ?? s.dep!;
      const dep = s.dep ?? s.arr!;
      stopTimes.push([tripId, hms(arr), hms(dep), s.code, String(i + 1)]);
    });
    for (const d of runDays) calDates.push([tripId, d, "1"]);
    nTrains++;
  }
}

const stops: string[][] = [["stop_id", "stop_name", "stop_lat", "stop_lon", "location_type"]];
for (const [code] of used) {
  const s = stations[code]!;
  stops.push([code, s.name, String(s.lat), String(s.lon), "1"]);
}
writeFileSync(join(out, "agency.txt"), csv(agency));
writeFileSync(join(out, "routes.txt"), csv(routes));
writeFileSync(join(out, "trips.txt"), csv(trips));
writeFileSync(join(out, "stop_times.txt"), csv(stopTimes));
writeFileSync(join(out, "calendar_dates.txt"), csv(calDates));
writeFileSync(join(out, "stops.txt"), csv(stops));
writeFileSync(
  join(out, "feed_info.txt"),
  csv([
    ["feed_publisher_name", "feed_publisher_url", "feed_lang"],
    ["Informatică Feroviară (data.gov.ro)", "https://data.gov.ro", "ro"],
  ]),
);
console.log(
  `ro: ${nTrains} trains, ${used.size} stations → ${out}; ${nSkipped} skipped, ${missing.size} stations without coordinates`,
);
if (missing.size)
  console.log(
    `  without coordinates: ${[...missing]
      .slice(0, 30)
      .map(([c, n]) => `${c} ${n}`)
      .join("; ")}`,
  );
