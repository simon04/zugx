/**
 * Netzgrafik per federal state (Bundesland): curated node lists where given (Tirol), else nodes
 * picked from the data ({@link autoNodes}); trains of other countries' feeds merged in where the
 * ÖBB GTFS stops at the border ({@link mergeTrains}).
 */
import { compositeEdges } from "./netz.ts";
import { haversineKm, type Feed, type Trip } from "./gtfs.ts";
import type { NodeDef } from "./nodes.ts";

export interface RegionDef {
  /** ISO 3166-2 code as in packages/vzg/data/boundaries.toml, e.g. `AT-7` */
  code: string;
  /** curated nodes (code optional: then the station's abbreviation); else picked automatically */
  nodes?: (Omit<NodeDef, "code" | "name"> & { code?: string; name: string })[];
  /** countries whose feed adds trains the ÖBB GTFS lacks (their own SQLite, `COUNTRY=de vp run db:build`) */
  foreign?: string[];
}

/** all categories of a regional Netzgrafik: everything but night trains */
export const NIGHT_CATS = new Set(["NJ", "EN"]);

export const REGIONS: RegionDef[] = [
  { code: "AT-1" },
  { code: "AT-2" },
  { code: "AT-3" },
  { code: "AT-4" },
  { code: "AT-5" },
  { code: "AT-6" },
  {
    code: "AT-7",
    // the Stubaitalbahn (Fulpmes) and Zillertalbahn (Mayrhofen) come from MVO's VVT feed
    foreign: ["de"],
    nodes: [
      { id: "Pde:09162:100", name: "München Hbf" },
      { id: "Pde:09180:42837", name: "Garmisch-Partenkirchen" },
      { id: "Pde:09777:9020", name: "Pfronten-Steinach" },
      { id: "Pat:47:2251", name: "Reutte in Tirol" },
      { id: "Pat:47:2231", name: "Scharnitz" },
      { id: "Pat:47:2228", name: "Seefeld in Tirol" },
      { id: "Pat:47:1222", name: "St. Anton am Arlberg" },
      { id: "Pat:47:1212", name: "Landeck-Zams" },
      { id: "Pat:47:1206", name: "Imst-Pitztal" },
      { id: "Pat:47:1204", name: "Ötztal" },
      { id: "Pat:47:1198", name: "Telfs-Pfaffenhofen" },
      { id: "Pat:47:1189", name: "Innsbruck Westbahnhof" },
      { id: "Pat:47:1187", name: "Innsbruck Hbf" },
      { id: "Pat:47:1184", name: "Hall in Tirol" },
      { id: "Pat:47:1182", name: "Fritzens-Wattens" },
      { id: "Pat:47:61321", name: "Jenbach" },
      { id: "Pat:47:1170", name: "Wörgl Hbf" },
      { id: "Pat:47:2184", name: "Kufstein" },
      { id: "Pat:45:50002", name: "Salzburg Hbf" },
      { id: "Pat:47:2264", name: "Steinach am Brenner" },
      { id: "Pit:22021:1389", name: "Brennero/Brenner" },
      { id: "Pat:47:1160", name: "Kitzbühel" },
      { id: "Pat:47:1153", name: "Hochfilzen" },
      { id: "Pat:45:52197", name: "Schwarzach-St. Veit" },
      { id: "Pat:47:65344", name: "Fulpmes" },
      { id: "Pat:47:2217", name: "Mayrhofen" },
    ],
  },
  { code: "AT-8" },
  { code: "AT-9" },
];

/** `de:09162:100` → `Pde:09162:100`: other feeds' station ids in the ÖBB GTFS's parent form */
export const parentForm = (id: string) => (/^[a-z]{2}:[^:]+:[^:]+$/.test(id) ? `P${id}` : id);

/** a feed with all station ids in {@link parentForm} */
export function normaliseIds(feed: Feed): Feed {
  const stations = new Map(
    [...feed.stations.values()].map((s) => [parentForm(s.id), { ...s, id: parentForm(s.id) }]),
  );
  const trips = feed.trips.map((t) => ({
    ...t,
    stops: t.stops.map((s) => ({ ...s, st: parentForm(s.st) })),
  }));
  return { stations, trips };
}

type Stop = Trip["stops"][number];

/** two pieces of one train: they share a station at about the same time, or one starts ≤ 45'
 * after the other ended, at the same station or one ≤ 3 km away (Mittenwald / Mittenwald (Gr)) */
function connects(a: Trip, b: Trip, near: (x: string, y: string) => boolean): boolean {
  if (a.stops.some((x) => b.stops.some((y) => y.st === x.st && Math.abs(y.dep - x.dep) <= 3)))
    return true;
  for (const [p, q] of [
    [a, b],
    [b, a],
  ] as const) {
    const end = p.stops.at(-1)!;
    const start = q.stops[0]!;
    const gap = start.dep - end.arr;
    if (gap >= 0 && gap <= 45 && (end.st === start.st || near(end.st, start.st))) return true;
  }
  return false;
}

/**
 * One train from its pieces (same number; feeds split trains at borders and category changes):
 * the first piece, extended by the stops of the others before its first / after its last stop
 * (stations it already has are skipped, so overlapping pieces don't interleave). Track positions
 * continue across pieces at the joining station (else by 1.2 × the straight distance). Category
 * of the piece with most stops in the region.
 */
export function stitch(
  pieces: Trip[],
  stations: Map<string, { lat: number; lon: number }>,
  inside: (lat: number, lon: number) => boolean,
): Trip {
  if (pieces.length === 1) return pieces[0]!;
  let chain: Stop[] = pieces[0]!.stops.map((s) => ({ ...s }));
  const step = (a: Stop, b: Stop) => {
    const x = stations.get(a.st);
    const y = stations.get(b.st);
    return x && y ? haversineKm(x, y) * 1200 : NaN;
  };
  // the pieces nearest in time first (a chain grows outwards piece by piece)
  const rest = pieces.slice(1);
  while (rest.length) {
    const first = chain[0]!;
    const last = chain.at(-1)!;
    const gap = (p: Trip) =>
      Math.min(Math.abs(p.stops.at(-1)!.arr - first.arr), Math.abs(p.stops[0]!.dep - last.dep));
    rest.sort((a, b) => gap(a) - gap(b));
    const p = rest.shift()!;
    const have = new Set(chain.map((s) => s.st));
    // positions of p continued from a station both have (else from first/last by distance)
    const join = (ref: Stop) => {
      const own = p.stops.find((s) => s.st === ref.st);
      return own && Number.isFinite(own.dist) ? ref.dist - own.dist : undefined;
    };
    const before = p.stops.filter((s) => s.dep <= first.arr && !have.has(s.st));
    const after = p.stops.filter((s) => s.arr >= last.dep && !have.has(s.st));
    if (before.length) {
      const off = join(first);
      const b0 = before.at(-1)!;
      const o = off ?? first.dist - step(b0, first) - b0.dist;
      chain = [...before.map((s) => ({ ...s, dist: s.dist + o })), ...chain];
    }
    if (after.length) {
      const off = join(last);
      const a0 = after[0]!;
      const o = off ?? last.dist + step(last, a0) - a0.dist;
      chain = [...chain, ...after.map((s) => ({ ...s, dist: s.dist + o }))];
    }
  }
  // positions start at 0
  const lo = Math.min(0, ...chain.map((s) => s.dist).filter(Number.isFinite));
  const stops = chain.map((s) => ({ ...s, dist: s.dist - lo }));
  const count = pieces.map(
    (t) =>
      t.stops.filter((s) => {
        const st = stations.get(s.st);
        return st && inside(st.lat, st.lon);
      }).length,
  );
  const main = pieces[count.indexOf(Math.max(...count))]!;
  const { shape: _, ...props } = main;
  const lastPiece = [...pieces].sort((a, b) => b.stops.at(-1)!.arr - a.stops.at(-1)!.arr)[0]!;
  return { ...props, id: pieces[0]!.id, headsign: lastPiece.headsign, stops };
}

/**
 * The trains of a region: pieces of one train (same number) joined ({@link stitch}), and trains of
 * a foreign feed added where the base feed stops at the border (München via the Mittenwaldbahn,
 * the Außerfernbahn): foreign pieces joining a base train, and whole foreign trains that serve at
 * least two nodes, one of them never reached by the base feed.
 */
export function mergeTrains(
  base: Feed,
  foreign: Feed | undefined,
  nodes: Set<string>,
  inside: (lat: number, lon: number) => boolean,
): Feed {
  const reached = new Set<string>();
  for (const t of base.trips) for (const s of t.stops) if (nodes.has(s.st)) reached.add(s.st);
  const only = new Set([...nodes].filter((n) => !reached.has(n)));
  const stations = new Map(base.stations);
  for (const [id, st] of foreign?.stations ?? []) if (!stations.has(id)) stations.set(id, st);
  const near = (x: string, y: string) => {
    const a = stations.get(x);
    const b = stations.get(y);
    return !!a && !!b && haversineKm(a, b) <= 3;
  };
  const baseNrs = new Set(base.trips.map((t) => t.nr));
  const servesOnly = (t: Trip) => {
    const at = t.stops.filter((s) => nodes.has(s.st));
    return new Set(at.map((s) => s.st)).size >= 2 && at.some((s) => only.has(s.st));
  };
  const pieces = [
    ...base.trips.map((t) => ({ t, base: true })),
    ...(foreign?.trips ?? [])
      .filter((t) => baseNrs.has(t.nr) || servesOnly(t))
      .map((t) => ({ t, base: false })),
  ];
  // union–find over the pieces of each train number
  const byNr = new Map<string, number[]>();
  pieces.forEach((p, i) => byNr.set(p.t.nr, [...(byNr.get(p.t.nr) ?? []), i]));
  const parent = pieces.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)));
  for (const idx of byNr.values())
    for (let a = 0; a < idx.length; a++)
      for (let b = a + 1; b < idx.length; b++)
        if (connects(pieces[idx[a]!]!.t, pieces[idx[b]!]!.t, near))
          parent[find(idx[a]!)] = find(idx[b]!);
  const groups = new Map<number, number[]>();
  pieces.forEach((_, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), i]));
  const trips: Trip[] = [];
  let joined = 0;
  let added = 0;
  for (const idx of groups.values()) {
    const ps = idx.map((i) => pieces[i]!);
    const hasBase = ps.some((p) => p.base);
    if (!hasBase && !ps.some((p) => servesOnly(p.t))) continue;
    // base pieces first: their records win where both feeds list a stop
    ps.sort((a, b) => Number(b.base) - Number(a.base));
    const t = stitch(
      ps.map((p) => p.t),
      stations,
      inside,
    );
    if (ps.length > 1) joined++;
    if (!hasBase) added++;
    trips.push(t);
  }
  console.log(`  ${joined} trains joined from pieces, ${added} foreign trains added`);
  return { stations, trips };
}

/** even-odd rule over all rings ([lat, lon] points) */
export function inRings(rings: [number, number][][], lat: number, lon: number): boolean {
  let inside = false;
  for (const r of rings)
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [yi, xi] = r[i]!;
      const [yj, xj] = r[j]!;
      if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi)
        inside = !inside;
    }
  return inside;
}

export interface AutoNodeOptions {
  /** at least this many trips start or end at a station: a turning point (S-Bahn short runs) */
  turning?: number;
  /** long-distance stops of the day that make a station a hub */
  longDistance?: number;
  /** how far (km) to follow a line out of the region to the next node */
  outside?: number;
}

const LONG_DISTANCE = new Set(["RJX", "RJ", "ICE", "EC", "IC", "D", "IR", "ECE", "WB"]);

/**
 * Nodes for a region from the trains of the day: the physical station graph (consecutive stops,
 * nonstop hops dropped where a chain of shorter hops has the same length), then junctions
 * (≥ 3 neighbours), line ends, turning points and long-distance hubs inside the region, and for
 * every line leaving it the next such station outside (≤ `outside` km away, else the last one).
 */
export function autoNodes(
  feed: Feed,
  inside: (lat: number, lon: number) => boolean,
  opts: AutoNodeOptions = {},
): string[] {
  const { turning = 6, longDistance = 20, outside = 60 } = opts;
  // station graph: median track km per consecutive stop pair (haversine × 1.2 if unknown)
  const samples = new Map<string, number[]>();
  const ends = new Map<string, number>();
  const ld = new Map<string, number>();
  const key = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  // technical border points (`TP Summerau(Gr)`), where feeds cut trains, are no stations
  const technical = (id: string) => /^TP |\(Gr\)$/.test(feed.stations.get(id)?.name ?? "");
  for (const t of feed.trips) {
    const s = t.stops.filter((x) => !technical(x.st));
    if (s.length < 2) continue;
    ends.set(s[0]!.st, (ends.get(s[0]!.st) ?? 0) + 1);
    ends.set(s.at(-1)!.st, (ends.get(s.at(-1)!.st) ?? 0) + 1);
    if (LONG_DISTANCE.has(t.cat)) for (const x of s) ld.set(x.st, (ld.get(x.st) ?? 0) + 1);
    for (let i = 1; i < s.length; i++) {
      if (s[i]!.st === s[i - 1]!.st) continue;
      const k = key(s[i - 1]!.st, s[i]!.st);
      const d = (s[i]!.dist - s[i - 1]!.dist) / 1000;
      const xs = samples.get(k) ?? [];
      if (Number.isFinite(d) && d > 0) xs.push(d);
      samples.set(k, xs);
    }
  }
  const km = new Map<string, number>();
  for (const [k, xs] of samples) {
    const [a, b] = k.split("|") as [string, string];
    const sa = feed.stations.get(a);
    const sb = feed.stations.get(b);
    const sorted = [...xs].sort((x, y) => x - y);
    const v = sorted.length
      ? sorted[sorted.length >> 1]!
      : sa && sb
        ? haversineKm(sa, sb) * 1.2
        : NaN;
    if (Number.isFinite(v)) km.set(k, v);
  }
  // physical neighbours: drop hops that a chain of shorter hops covers (express trains)
  const composite = compositeEdges(km, 0.08);
  const adj = new Map<string, Map<string, number>>();
  for (const [k, d] of km) {
    const [a, b] = k.split("|") as [string, string];
    if (composite.has(`${a}>${b}`)) continue;
    for (const [x, y] of [
      [a, b],
      [b, a],
    ] as const) {
      const m = adj.get(x) ?? new Map<string, number>();
      m.set(y, d);
      adj.set(x, m);
    }
  }
  const isIn = (id: string) => {
    const s = feed.stations.get(id);
    return !!s && inside(s.lat, s.lon);
  };
  const special = (id: string) => {
    const deg = adj.get(id)?.size ?? 0;
    return deg !== 2 || (ends.get(id) ?? 0) >= turning || (ld.get(id) ?? 0) >= longDistance;
  };
  const out = new Set<string>();
  for (const id of adj.keys()) if (isIn(id) && special(id)) out.add(id);
  // lines leaving the region: follow them outwards to the next special station
  for (const id of adj.keys()) {
    if (!isIn(id)) continue;
    for (const [next, d0] of adj.get(id)!) {
      if (isIn(next)) continue;
      let prev = id;
      let cur = next;
      let dist = d0;
      for (;;) {
        if (special(cur) || dist >= outside) break;
        const step = [...adj.get(cur)!].find(([n]) => n !== prev);
        if (!step) break;
        [prev, cur, dist] = [cur, step[0], dist + step[1]];
      }
      out.add(cur);
    }
  }
  return [...out];
}

/**
 * Unique short codes (NGE betriebspunktName): the given code, else the station's abbreviation
 * (OSM railway:ref), else letters of its name; duplicates get a number.
 */
export function nodeCodes(
  defs: { id: string; name: string; code?: string }[],
  abbr: (id: string) => string | undefined,
): NodeDef[] {
  const used = new Set<string>();
  return defs.map((d) => {
    // "Garmisch-Partenkirchen" → "GarP", "München Hbf" → "MünH" (ÖBB style: capital + lower case)
    const words = d.name
      .split(/[\s/-]+/)
      .map((w) => w.replace(/[^\p{L}]/gu, ""))
      .filter((w) => w && w[0] === w[0]!.toUpperCase());
    const fromName = words.length
      ? words[0]!.slice(0, 3) +
        words
          .slice(1)
          .map((w) => w[0]!.toUpperCase())
          .join("")
      : "";
    let code = d.code ?? abbr(d.id) ?? (fromName || d.id);
    if (used.has(code)) {
      let k = 2;
      while (used.has(`${code}${k}`)) k++;
      code = `${code}${k}`;
    }
    used.add(code);
    return { id: d.id, code, name: d.name };
  });
}
