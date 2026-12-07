/**
 * A country's Bildfahrplan sheets from its official timetable tables (packages/netz/kbs/
 * <country>-index.toml: number, lines, route "Hamburg - Schwerin - Rostock"; Germany: the DB
 * Kursbuch's regional tables, Switzerland: the Fahrplanfelder of opentransportdata.swiss) →
 * packages/netz/countries/<country>-kbs.toml (one `[[corridors]]` per table, read by the netz
 * build besides <country>.toml).
 *
 *   COUNTRY=de vpx packages/netz/scripts/kbs.ts
 *
 * The route's stations are found in the country's timetable (.cache/zugx-<country>.sqlite) by
 * name (the feed's and HAFAS's names: "Hamburg" → Hamburg Hbf, "S Wannsee Bhf"); where a name
 * fits several stations, the combination the trains connect best (and the table's lines serve)
 * wins. They become the sheet's anchors; the stations between them come from the trains (netz
 * build). Tables whose route can't be resolved to two stations are left out (listed).
 */
import { join } from "node:path";
import { openZugxDb, rows } from "@zugx/db/query";
import { currentCountry, dataDir } from "@zugx/gtfs/country";
import { readToml, writeToml } from "@zugx/toml";

interface Table {
  nr: string;
  /** the sheet's name, if not the route (Italy: the line's, "Milano-Venezia") */
  name?: string;
  lines?: string;
  route: string;
  /**
   * route stations whose stretch to the next one has no stations (Italy: neighbours in the line's
   * route diagram, as the Succursale dei Giovi's Arquata – Ronco tunnel beside the old line's
   * Isola del Cantone)
   */
  nonstop?: string[];
  /** the line's stations (stop ids), where known: CorridorDef.lineStations */
  stations?: string[];
}
const ROOT = join(import.meta.dirname, "..");
const CC = currentCountry().id;
const index = readToml<{ source?: string; tables: Table[] }>(
  join(ROOT, "kbs", `${CC}-index.toml`),
  { tables: [] },
);
const tables = index.tables;
const out = join(ROOT, "countries", `${CC}-kbs.toml`);
const t0 = Date.now();

// ---- stations: names (the feed's, HAFAS's), trips and lines serving them
const db = openZugxDb();
interface Station {
  id: string;
  names: string[];
  trips: Set<number>;
  lines: Set<string>;
}
const stations = new Map<string, Station>();
for (const s of rows<{ stop_id: string; stop_name: string }>(
  db,
  "select stop_id, stop_name from stops where coalesce(parent_station, '') = ''",
))
  stations.set(s.stop_id, {
    id: s.stop_id,
    names: s.stop_name ? [s.stop_name] : [],
    trips: new Set(),
    lines: new Set(),
  });
const hafas = readToml<Record<string, { name: string; gtfs?: string; alias?: string[] }>>(
  join(dataDir("stations"), "gtfs-hafas-map.toml"),
  {},
);
for (const [id, h] of Object.entries(hafas)) if (h?.name) stations.get(id)?.names.push(h.name);

/** "RE 1" / "RE1" → "RE1" */
const lineKey = (s: string) => s.replace(/\s+/g, "").toUpperCase();
const tripIdx = new Map<string, number>();
for (const r of rows<{ station: string; trip_id: string; line: string | null }>(
  db,
  `select coalesce(nullif(s.parent_station, ''), s.stop_id) station, st.trip_id, r.route_short_name line
     from stop_times st join stops s using(stop_id) join trips t using(trip_id) join routes r using(route_id)`,
)) {
  const st = stations.get(r.station);
  if (!st) continue;
  let i = tripIdx.get(r.trip_id);
  if (i === undefined) tripIdx.set(r.trip_id, (i = tripIdx.size));
  st.trips.add(i);
  if (r.line) st.lines.add(lineKey(r.line));
}
const served = [...stations.values()].filter((s) => s.trips.size);
console.log(`${served.length} stations with trains, ${tripIdx.size} trips (${Date.now() - t0} ms)`);

// ---- name matching
/** comparable name: lower case, without "Bhf"/"Bahnhof", "S"/"U"/"S+U" prefixes, parentheses */
function norm(s: string): string {
  return s
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/ß/g, "ss")
    .replace(/straße|strasse|str\./g, "str")
    .replace(/[.,]/g, " ")
    .replace(/(^|\s)(s\+u|s|u)(?=\s)/g, " ")
    .replace(/\b(bahnhof|bhf|bf)\b/g, " ")
    .replace(/[-/]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
const byNorm = served.map((s) => ({ s, ns: [...new Set(s.names.map(norm))] }));

/**
 * candidate stations for a route name: exact name, else name + suffix ("Hamburg" → "Hamburg Hbf");
 * none: without trailing words ("Trier Saarstrecke" → "Trier")
 */
function candidates(name: string): { s: Station; score: number }[] {
  const words = name.split(/\s+/);
  for (let k = words.length; k > 0 && k >= words.length - 2; k--) {
    const cs = candidatesOf(words.slice(0, k).join(" "));
    if (cs.length) return cs;
  }
  return [];
}
function candidatesOf(name: string): { s: Station; score: number }[] {
  const n = norm(name);
  // a qualifier in parentheses ("Neustadt (Sachs)", "Neustadt (Dosse)") picks among equal names
  const qual = /\(([^)]+)\)/.exec(name)?.[1]?.toLowerCase();
  if (!n) return [];
  const out: { s: Station; score: number }[] = [];
  for (const { s, ns } of byNorm) {
    let score = 0;
    for (const x of ns) {
      if (x === n) score = Math.max(score, 3);
      else if (x === `${n} hbf`) score = Math.max(score, 2.5);
      else if (x.startsWith(`${n} `)) score = Math.max(score, 1.5);
      // "Letmathe" → "Iserlohn-Letmathe", "Klotzsche" → "Dresden-Klotzsche"
      else if (x.endsWith(` ${n}`)) score = Math.max(score, 1.2);
      else if (n.startsWith(`${x} `)) score = Math.max(score, 1);
    }
    if (score && qual && s.names.some((x) => x.toLowerCase().includes(qual))) score += 1;
    if (score) out.push({ s, score });
  }
  // best names first, then the busiest stations; a dozen is enough
  return out.sort((a, b) => b.score - a.score || b.s.trips.size - a.s.trips.size).slice(0, 12);
}

const common = (a: Set<number>, b: Set<number>) => {
  const [x, y] = a.size < b.size ? [a, b] : [b, a];
  let n = 0;
  for (const v of x) if (y.has(v)) n++;
  return n;
};

/** route text → waypoint names ("(S Wildau - ) S Grünau - …": the part in parentheses left out) */
const waypoints = (route: string) =>
  route
    // "(S Wildau - )": an optional part of the route; "(Sachs)" stays (part of the name)
    .replace(/\([^)]*-[^)]*\)/g, " ")
    // " - " between the stations; some routes without spaces ("Düren-Köln-Troisdorf")
    .split(/\s+[-–]\s+/.test(route) ? /\s+[-–]\s+/ : /-/)
    .map((w) => w.trim())
    .filter((w) => w.length > 1);

/**
 * a waypoint's candidates: the whole name ("Köln/Bonn Flughafen", "Siegburg/Bonn" are stations),
 * else its branches together ("Iserlohn / Werdohl", "Sassnitz/Ostseebad Binz": the chain picks
 * the one the trains connect)
 */
function waypointCandidates(w: string): { s: Station; score: number }[] {
  // a slash with spaces is always a fork ("Iserlohn / Werdohl")
  const whole = /\s\/|\/\s/.test(w) ? [] : candidates(w);
  if (whole.length || !w.includes("/")) return whole;
  const seen = new Set<Station>();
  return w
    .split(/\s*\/\s*/)
    .flatMap((b) => candidates(b))
    .filter((c) => !seen.has(c.s) && seen.add(c.s));
}

// ---- per table: the best chain of stations (dynamic programming over the candidates)
const corridors: {
  id: string;
  name: string;
  anchors: string[];
  nonstop?: string[];
  lineStations?: string[];
}[] = [];
const missing: string[] = [];
for (const tb of tables) {
  const wanted = new Set(
    (tb.lines ?? "")
      .split(/\s*,\s*/)
      .filter(Boolean)
      .map(lineKey),
  );
  const steps = waypoints(tb.route)
    .map((w) => ({ w, cs: waypointCandidates(w) }))
    .filter((x) => x.cs.length);
  if (steps.length < 2) {
    missing.push(`${tb.nr} ${tb.route}`);
    continue;
  }
  const own = (s: Station) => (wanted.size && [...wanted].some((l) => s.lines.has(l)) ? 1 : 0);
  // best[i][j]: score of the chain ending in candidate j of step i
  let prev = steps[0]!.cs.map((c) => ({ v: c.score + own(c.s), path: [c.s] }));
  for (let i = 1; i < steps.length; i++) {
    prev = steps[i]!.cs.map((c) => {
      let best = { v: -Infinity, path: [] as Station[] };
      for (const p of prev) {
        const last = p.path.at(-1)!;
        const n = last === c.s ? 0 : common(last.trips, c.s.trips);
        // trains connecting the two stations count most; none: a big penalty
        const v = p.v + (n ? Math.log1p(n) : -20) + c.score + own(c.s);
        if (v > best.v) best = { v, path: [...p.path, c.s] };
      }
      return best;
    });
  }
  const chain = prev.sort((a, b) => b.v - a.v)[0]!.path;
  const anchors = chain.map((s) => s.id).filter((id, i, a) => a.indexOf(id) === i);
  if (anchors.length < 2) {
    missing.push(`${tb.nr} ${tb.route}`);
    continue;
  }
  // the chain has a station per step: a nonstop waypoint's, if the next waypoint is the next anchor
  // (not where it resolved to the same station and was merged: "Sulmona" – "Sulmona S.Rufina")
  const nonstop = (tb.nonstop ?? []).flatMap((w) => {
    const i = steps.findIndex((x) => x.w === w);
    const id = chain[i]?.id;
    const next = chain[i + 1]?.id;
    if (i < 0 || !id || !next || next === id) return [];
    return anchors.indexOf(next) === anchors.indexOf(id) + 1 ? [id] : [];
  });
  corridors.push({
    id: `${CC}-${tb.nr}`,
    name:
      tb.name ?? `${tb.route.replace(/\s+-\s+/g, " – ").trim()}${tb.lines ? ` (${tb.lines})` : ""}`,
    anchors,
    ...(nonstop.length ? { nonstop } : {}),
    ...(tb.stations?.length ? { lineStations: tb.stations } : {}),
  });
}
writeToml(out, {
  source: index.source ?? "",
  corridors,
});
console.log(`${corridors.length} sheets → ${out}; ${missing.length} tables not resolved:`);
for (const m of missing) console.log(`  ${m}`);
