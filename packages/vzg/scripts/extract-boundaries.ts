/**
 * Borders of Austria and its nine federal states from the OSM PBF → packages/vzg/data/
 * boundaries.toml (simplified polygons, ODbL), for the network map.
 *
 *   COUNTRY=si vpx packages/vzg/scripts/extract-boundaries.ts [.cache/<extract>-YYMMDD.osm.pbf]
 *
 * Three passes over the file (PBF order: nodes, ways, relations — we need them the other way
 * round): relations (boundary=administrative, admin_level 2 with ISO3166-1 AT, admin_level 4
 * with ISO3166-2 AT-1 … AT-9) → their member ways → the ways' node coordinates. Rings are
 * assembled from the outer ways by joining shared end nodes.
 *
 * OSM's country borders run out to sea (territorial waters). For the map, each area also gets
 * `land`: the area cut to Natural Earth's 1:10m land polygons (public domain,
 * https://www.naturalearthdata.com/about/terms-of-use/; downloaded to .cache once). `rings` stay
 * whole: the point-in-country test (stations' area.ts) must not lose stops on the coast.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import polygonClipping, { type MultiPolygon, type Polygon } from "polygon-clipping";
import { currentCountry, dataDir, osmPbf } from "@zugx/gtfs/country";
import { writeToml } from "@zugx/toml";
import { encodePolyline, simplify } from "../src/geo.ts";
import { readPbf } from "../src/pbf.ts";

type Coord = [number, number];
const CC = currentCountry().id.toUpperCase();
const input = process.argv[2] ?? osmPbf();
const out = join(dataDir("vzg"), "boundaries.toml");
const t0 = Date.now();
const lap = () => `${((Date.now() - t0) / 1000).toFixed(1)} s`;

interface Area {
  code: string;
  name: string;
  outer: number[];
}
const areas: Area[] = [];
readPbf(input, {
  relation: (r) => {
    const t = r.tags;
    if (t.type !== "boundary" || t.boundary !== "administrative") return;
    const code =
      t.admin_level === "2" && t["ISO3166-1"] === CC
        ? CC
        : t.admin_level === "4" && t["ISO3166-2"]?.startsWith(`${CC}-`)
          ? t["ISO3166-2"]!
          : undefined;
    if (!code) return;
    areas.push({
      code,
      name: t["name:de"] ?? t.name ?? code,
      outer: r.members.filter((m) => m.type === "way" && m.role !== "inner").map((m) => m.ref),
    });
  },
});
console.log(`relations: ${areas.map((a) => a.code).join(" ")} (${lap()})`);

const wayIds = new Set(areas.flatMap((a) => a.outer));
const ways = new Map<number, number[]>();
readPbf(input, { way: (w) => wayIds.has(w.id) && void ways.set(w.id, w.refs) });
const nodeIds = new Set([...ways.values()].flat());
const coords = new Map<number, Coord>();
readPbf(input, { node: (n) => nodeIds.has(n.id) && void coords.set(n.id, [n.lat, n.lon]) });
console.log(`${ways.size} ways, ${coords.size} nodes (${lap()})`);

/** join ways into closed rings by their end nodes */
function rings(ids: number[]): number[][] {
  const pool = ids.map((id) => ways.get(id)).filter((w): w is number[] => !!w && w.length > 1);
  const out: number[][] = [];
  while (pool.length) {
    let ring = [...pool.shift()!];
    for (let grown = true; grown && ring[0] !== ring.at(-1);) {
      grown = false;
      for (let i = 0; i < pool.length; i++) {
        const w = pool[i]!;
        if (w[0] === ring.at(-1)) ring = [...ring, ...w.slice(1)];
        else if (w.at(-1) === ring.at(-1)) ring = [...ring, ...[...w].reverse().slice(1)];
        else if (w.at(-1) === ring[0]) ring = [...w, ...ring.slice(1)];
        else if (w[0] === ring[0]) ring = [...[...w].reverse(), ...ring.slice(1)];
        else continue;
        pool.splice(i, 1);
        grown = true;
        break;
      }
    }
    if (ring.length > 3) out.push(ring);
  }
  return out;
}

/** Douglas–Peucker on a closed ring: start = end would be a zero-length base, so simplify halves */
function simplifyRing(pts: Coord[], tol: number): Coord[] {
  const mid = Math.floor(pts.length / 2);
  return [...simplify(pts.slice(0, mid + 1), tol), ...simplify(pts.slice(mid), tol).slice(1)];
}

// Natural Earth land, as [lat, lon] polygons
const LAND_URL =
  "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_land.geojson";
const landFile = ".cache/ne_10m_land.geojson";
if (!existsSync(landFile)) {
  const res = await fetch(LAND_URL);
  if (!res.ok) throw new Error(`${LAND_URL}: HTTP ${res.status}`);
  writeFileSync(landFile, Buffer.from(await res.arrayBuffer()));
}
const land: Polygon[] = (
  JSON.parse(readFileSync(landFile, "utf8")) as {
    features: { geometry: { type: string; coordinates: unknown } }[];
  }
).features.flatMap((f) =>
  (f.geometry.type === "Polygon"
    ? [f.geometry.coordinates as Coord[][]]
    : (f.geometry.coordinates as Coord[][][])
  ).map((poly) => poly.map((ring) => ring.map(([lon, lat]) => [lat, lon] as Coord))),
);

/** the land part of an area (rings: even-odd, as drawn), cut to the land polygons near it */
function landOf(rs: Coord[][]): Coord[][] {
  const lats = rs.flat().map((c) => c[0]);
  const lons = rs.flat().map((c) => c[1]);
  const [s, n, w, e] = [Math.min(...lats), Math.max(...lats), Math.min(...lons), Math.max(...lons)];
  const box: Polygon = [
    [
      [s, w],
      [s, e],
      [n, e],
      [n, w],
      [s, w],
    ],
  ];
  const near = land.filter(
    (p) =>
      p[0]!.some(([la]) => la >= s) &&
      p[0]!.some(([la]) => la <= n) &&
      p[0]!.some(([, lo]) => lo >= w) &&
      p[0]!.some(([, lo]) => lo <= e),
  );
  const landHere = polygonClipping.intersection(box, near);
  const [first, ...rest] = rs.map((r): MultiPolygon => [[r]]);
  const area = polygonClipping.xor(first!, ...rest);
  return polygonClipping.intersection(area, landHere).flat();
}

const result = areas
  .sort((a, b) => a.code.localeCompare(b.code))
  .map((a) => {
    const rs = rings(a.outer)
      .map((r) => r.map((n) => coords.get(n)).filter((c): c is Coord => !!c))
      .map((pts) => simplifyRing(pts, a.code === "AT" ? 150 : 100))
      .filter((pts) => pts.length > 3);
    return {
      code: a.code,
      name: a.name,
      rings: rs.map(encodePolyline),
      land: landOf(rs)
        .map((pts) => simplifyRing(pts, 100))
        .filter((pts) => pts.length > 3)
        .map(encodePolyline),
    };
  });
writeToml(out, {
  source:
    "OpenStreetMap, © OpenStreetMap contributors, ODbL 1.0; land: Natural Earth (public domain)",
  areas: result,
});
console.log(
  `→ ${out}: ${result.map((a) => `${a.code} ${a.rings.length} ring(s)`).join(", ")} (${lap()})`,
);
