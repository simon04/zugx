/**
 * France's Bildfahrplan sheets by SNCF Réseau's line numbers (RFN "code ligne", 830000 Paris-Lyon
 * – Marseille) → packages/netz/countries/fr-rfn.toml, read by the netz build besides fr.toml (the
 * high-speed lines, by hand).
 *
 *   curl -o .cache/fr-rfn/gares.json   https://data.sncf.com/api/explore/v2.1/catalog/datasets/liste-des-gares/exports/json
 *   curl -o .cache/fr-rfn/vitesse.json "https://data.sncf.com/api/explore/v2.1/catalog/datasets/vitesse-maximale-nominale-sur-ligne/exports/json?select=code_ligne,v_max,pkd,pkf"
 *   vpx packages/netz/scripts/fr-rfn.ts        (after COUNTRY=fr vp run db:build)
 *
 * Both datasets: SNCF Réseau, ODbL. Per line its stations with their km (PK) that the timetable
 * serves; long lines are cut at SPLIT. The list assigns a hub to one of its lines only (Toulouse
 * Matabiau to 640000, not 650000) and lacks some stations: a line is extended at both ends by the
 * station most of its trains go on to, and gets the stations its trains stop at between two
 * neighbours, with the km from the straight-line distances.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { openZugxDb, rows } from "@zugx/db/query";
import { CACHE_DIR } from "@zugx/gtfs";
import { COUNTRIES, dbPath } from "@zugx/gtfs/country";
import { writeToml } from "@zugx/toml";
import { haversineKm } from "../src/gtfs.ts";

interface Gare {
  code_uic: string;
  code_ligne: string;
  pk: string;
}
interface Speed {
  code_ligne: string;
  v_max: string;
  pkd: string;
  pkf: string;
}
const read = <T>(f: string) =>
  JSON.parse(readFileSync(join(CACHE_DIR, "fr-rfn", f), "utf8")) as T[];

/** the high-speed lines have sheets of their own (fr.toml): their stations are far apart here */
const HAND_MADE = new Set([
  ...["005000", "014000", "216000", "226000", "431000", "752000", "834000", "990000"],
]);
/** long lines cut into sheets at these stations; [end, start]: the two sheets overlap */
const SPLIT: Record<string, (string | [string, string])[]> = {
  "070000": ["14100"], // Nancy
  "272000": ["31304"], // Longueau
  "420000": ["39600", "47100"], // Le Mans, Rennes
  "500000": ["39449", "48530"], // Courtalain, Niort
  "515000": ["48400"], // Angers
  "570000": ["57124", "57500"], // Saint-Pierre-des-Corps, Poitiers
  "590000": ["59200"], // Limoges
  "640000": ["61100"], // Toulouse
  "750000": ["69600", "73220"], // Nevers, Saint-Germain-des-Fossés
  "790000": ["73400"], // Clermont-Ferrand
  "830000": ["71304", ["72202", "72319"]], // Dijon, Lyon Perrache / Part-Dieu
  "905000": ["74700"], // Grenoble
  "930000": ["75605"], // Nice
};
/**
 * hubs the list assigns to another line only, with their km on this one (the lines out of Paris
 * start at a junction; their trains come from the terminus)
 */
const EXTRA: Record<string, Record<string, number>> = {
  "070000": { "11300": 0 }, // Paris Est
  // on to Luxembourg, where all trains through Thionville go (Howald, Luxembourg; km by CFL's
  // distances from Bettembourg)
  "180000": { "8200250": 217.56, "8200100": 219.96 },
  "229000": { "27100": 0 }, // Paris Nord
  "242000": { "27100": 0 },
  "340000": { "38400": 0 }, // Paris Saint-Lazare
  "366000": { "38400": 0 },
  "590000": { "54700": 0 }, // Paris Austerlitz
  "640000": { "77320": 476 }, // Sète
  "677000": { "78110": 406 }, // Narbonne
  "750000": { "68666": 0 }, // Paris Bercy
  "790000": { "77500": 720 }, // Nîmes
  "830000": { "72319": 508 }, // Lyon Part-Dieu
  "905000": { "72319": 0 },
};

/** "012+345" → 12.345, "000-377" → -0.377 */
export function parsePk(s: string): number {
  const m = /^(-?\d+)([+-])(\d+)$/.exec(s.trim());
  if (!m) return NaN;
  return Number(m[1]) + ((m[2] === "+" ? 1 : -1) * Number(m[3])) / 1000;
}

const db = openZugxDb(dbPath(COUNTRIES.fr!));
const place = new Map(
  rows<{ id: string; name: string; lat: number; lon: number }>(
    db,
    "select stop_id id, stop_name name, stop_lat lat, stop_lon lon from stops where coalesce(parent_station, '') = ''",
  ).map((s) => [s.id, s]),
);
/** the trips' stations in order */
const trips = new Map<string, string[]>();
for (const r of rows<{ trip: string; st: string }>(
  db,
  `select st.trip_id trip, coalesce(nullif(s.parent_station, ''), s.stop_id) st
     from stop_times st join stops s using (stop_id) order by st.trip_id, st.stop_sequence`,
)) {
  const t = trips.get(r.trip);
  if (t) t.push(r.st);
  else trips.set(r.trip, [r.st]);
}
const served = new Map<string, number>();
for (const t of trips.values()) for (const s of t) served.set(s, (served.get(s) ?? 0) + 1);
const dist = (a: string, b: string) => haversineKm(place.get(a)!, place.get(b)!);

/** line → its sections (km from, to) with their speed */
const speeds = new Map<string, { a: number; b: number; v: number }[]>();
for (const r of read<Speed>("vitesse.json")) {
  const [p, q, v] = [parsePk(r.pkd), parsePk(r.pkf), Number(r.v_max)];
  if (!v || !Number.isFinite(p) || !Number.isFinite(q)) continue;
  const l = speeds.get(r.code_ligne) ?? [];
  l.push({ a: Math.min(p, q), b: Math.max(p, q), v });
  speeds.set(r.code_ligne, l);
}
// the table has 70 for L'Estaque – Marseille; 140 per OSM and the running times
speeds.set("939001", [{ a: 0, b: 1e4, v: 140 }]);

/** the speed that gives the shortest running time from km a to b (steps of 250 m) */
function speedBetween(code: string, a: number, b: number): number {
  const l = speeds.get(code) ?? [];
  const top = Math.max(0, ...l.map((r) => r.v)) || 160;
  const n = Math.max(1, Math.ceil((b - a) / 0.25));
  let t = 0;
  for (let i = 0; i < n; i++) {
    const km = a + ((i + 0.5) / n) * (b - a);
    t += 1 / (Math.max(0, ...l.filter((r) => r.a <= km && km <= r.b).map((r) => r.v)) || top);
  }
  return Math.round(n / t);
}

const lines = new Map<string, Map<string, number>>();
for (const g of read<Gare>("gares.json")) {
  const id = g.code_uic.slice(2, 7);
  const km = parsePk(g.pk);
  if (!served.has(id) || !Number.isFinite(km) || HAND_MADE.has(g.code_ligne)) continue;
  let l = lines.get(g.code_ligne);
  if (!l) lines.set(g.code_ligne, (l = new Map()));
  l.set(id, km);
}

type Stop = { id: string; km: number };
/** a station far from both neighbours, compared with the km between them: a wrong PK or line */
function dropOutliers(st: Stop[]): Stop[] {
  const ok = (a: Stop, b: Stop) => dist(a.id, b.id) <= Math.abs(b.km - a.km) * 1.05 + 1.5;
  for (;;) {
    const bad = st.map((s, i) => {
      const n = [st[i - 1], st[i + 1]].filter((x): x is Stop => !!x);
      return n.filter((x) => !ok(s, x)).length / n.length;
    });
    const worst = Math.max(...bad);
    if (st.length < 3 || worst === 0) return st;
    st = st.filter((_, i) => i !== bad.indexOf(worst));
  }
}

/** the stations the line's trains stop at between two neighbours, or beyond its ends */
function complete(st: Stop[]): Stop[] {
  const round = (x: number) => Math.round(x * 1000) / 1000;
  for (let iter = 0; iter < 8; iter++) {
    const at = new Map(st.map((s, i) => [s.id, i]));
    const between = new Map<string, { k: number; n: number }>();
    const ends = [new Map<string, number>(), new Map<string, number>()];
    const passes = [0, 0];
    for (const t of trips.values()) {
      const on = t.flatMap((s, i) => (at.has(s) ? [i] : []));
      if (on.length < 2) continue;
      for (let q = 1; q < on.length; q++) {
        const [i, j] = [on[q - 1]!, on[q]!];
        const [a, b] = [at.get(t[i]!)!, at.get(t[j]!)!];
        if (Math.abs(a - b) !== 1) continue;
        const straight = dist(t[i]!, t[j]!);
        for (const x of t.slice(i + 1, j)) {
          if (dist(t[i]!, x) + dist(x, t[j]!) > straight * 1.15 + 0.5) continue;
          const e = between.get(x) ?? { k: Math.min(a, b), n: 0 };
          e.n++;
          between.set(x, e);
        }
      }
      // beyond the ends: the trains running over the last two stations' stretch
      for (const [end, i, next] of [
        [at.get(t[on[0]!]!)!, on[0]!, -1],
        [at.get(t[on.at(-1)!]!)!, on.at(-1)!, 1],
      ] as const) {
        const side = end === 0 ? 0 : end === st.length - 1 ? 1 : -1;
        if (side < 0) continue;
        passes[side]!++;
        const x = t[i + next];
        if (x && place.has(x)) ends[side]!.set(x, (ends[side]!.get(x) ?? 0) + 1);
      }
    }
    const add: Stop[] = [];
    for (const [id, { k, n }] of between) {
      if (n < 3) continue;
      const [a, b] = [st[k]!, st[k + 1]!];
      const da = dist(a.id, id);
      add.push({ id, km: round(a.km + (da / (da + dist(id, b.id) || 1)) * (b.km - a.km)) });
    }
    for (const side of [0, 1]) {
      const end = side ? st.at(-1)! : st[0]!;
      const [x, n] = [...ends[side]!].sort((p, q) => q[1] - p[1])[0] ?? ["", 0];
      if (!x || n < passes[side]! * 0.5 || dist(end.id, x) > 15) continue;
      add.push({ id: x, km: round(end.km + (side ? 1 : -1) * dist(end.id, x) * 1.1) });
    }
    const fresh = [...new Map(add.map((s) => [s.id, s])).values()];
    if (!fresh.length) break;
    st = [...st, ...fresh].sort((a, b) => a.km - b.km);
  }
  return st;
}

const corridors: object[] = [];
const covered = new Set<string>();
for (const [code, l] of [...lines].sort(([a], [b]) => (a < b ? -1 : 1))) {
  let st = [...l].map(([id, km]) => ({ id, km })).sort((a, b) => a.km - b.km);
  if (st.length < 2) continue;
  st = dropOutliers(st);
  const extra = Object.entries(EXTRA[code] ?? {}).map(([id, km]) => ({ id, km }));
  for (const { id } of extra)
    if (!served.has(id)) throw new Error(`${code}: EXTRA ${id} not served`);
  const own = new Set(extra.map((s) => s.id));
  st = [...st.filter((s) => !own.has(s.id)), ...extra].sort((a, b) => a.km - b.km);
  st = complete(st).filter((s) => s.km >= 0 || !own.size);
  // no negative km (a station added before km 0)
  const shift = Math.min(0, st[0]!.km);
  if (shift < 0) st = st.map((s) => ({ ...s, km: Math.round((s.km - st[0]!.km) * 1000) / 1000 }));
  const index = (id: string) => {
    const i = st.findIndex((s) => s.id === id);
    if (i < 0) throw new Error(`${code}: SPLIT station ${id} not on the line`);
    return i;
  };
  const cuts = (SPLIT[code] ?? []).map((c) => (typeof c === "string" ? [c, c] : c).map(index));
  const from = [0, ...cuts.map((c) => c[1]!)];
  const to = [...cuts.map((c) => c[0]!), st.length - 1];
  for (let q = 1; q <= from.length; q++) {
    const part = st.slice(from[q - 1], to[q - 1]! + 1);
    if (part.length < 2) continue;
    // major: the ends and the busiest fifth
    const byTrains = [...part].sort((a, b) => served.get(b.id)! - served.get(a.id)!);
    const major = new Set([
      part[0]!.id,
      part.at(-1)!.id,
      ...byTrains.slice(0, Math.round(part.length / 5)).map((s) => s.id),
    ]);
    const name = [part[0]!, part.at(-1)!].map((s) => place.get(s.id)!.name).join(" – ");
    for (const s of part) covered.add(s.id);
    // stretches to a station of another line (added by complete()) may run on that line
    const vs = part.slice(1).map((s, i) => {
      const v = speedBetween(code, part[i]!.km + shift, s.km + shift);
      return l.has(s.id) && l.has(part[i]!.id) ? v : Math.max(v, 160);
    });
    corridors.push({
      id: `fr-${code}${from.length > 1 ? `-${q}` : ""}`,
      name,
      anchors: part.map((s) => s.id),
      km: part.map((s) => s.km),
      major: [...major],
      maxSpeed: vs.every((v) => v === vs[0]) ? vs[0] : vs,
    });
    if (process.env.VERBOSE)
      console.log(
        `${code}${from.length > 1 ? `-${q}` : ""} ${name} [${part.map((s) => `${s.id} ${place.get(s.id)!.name}${l.has(s.id) ? "" : "*"} ${s.km.toFixed(0)}`).join(", ")}]`,
      );
  }
}
writeToml(join(import.meta.dirname, "..", "countries", "fr-rfn.toml"), {
  source:
    "SNCF Réseau (data.sncf.com, ODbL): liste-des-gares, vitesse-maximale-nominale-sur-ligne; generated by scripts/fr-rfn.ts",
  corridors,
});
const missing = [...served.keys()].filter((id) => /^\d{5}$/.test(id) && !covered.has(id));
console.log(`fr-rfn: ${corridors.length} sheets, ${covered.size} stations`);
console.log(`on no sheet: ${missing.map((id) => place.get(id)?.name).join(", ")}`);
