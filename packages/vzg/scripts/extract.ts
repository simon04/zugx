/**
 * Step 1: extract the railway line network from an OSM PBF into a compact JSON (intermediate,
 * `.cache/osm-rail.json`, not committed; ODbL).
 *
 *   COUNTRY=si vpx packages/vzg/scripts/extract.ts [.cache/<extract>-YYMMDD.osm.pbf] [out.json]
 *
 * Pass 1 (ways + relations): `railway=rail` ways except yard/siding/spur and industrial/military
 * (line tracks have a line `ref` such as "101 01" or are in a `route=tracks` relation; the others
 * connect them, e.g. station through tracks without ref), and `route=tracks` relations (one per
 * ÖBB line). Pass 2 (nodes): coordinates of their nodes, railway nodes on them (signals, stops,
 * milestones, switches, level crossings, positions), and all named stations/halts (usually placed
 * beside the tracks) with their coordinates.
 */
import { writeFileSync } from "node:fs";
import { currentCountry, osmPbf, osmRailPath } from "@zugx/gtfs/country";
import { readPbf, type Tags } from "../src/pbf.ts";
import type { RailExtract } from "../src/types.ts";

// default: the newest extract of the country (COUNTRY, default at) → its rail extract
const input = process.argv[2] ?? osmPbf();
const output = process.argv[3] ?? osmRailPath();
const lineMembers = currentCountry().osmLineMembers ?? false;
const railwayOnly = currentCountry().osmRailwayOnly ?? false;
const railwayRoutes = railwayOnly || (currentCountry().osmRailwayRoutes ?? false);
const nameKey = currentCountry().osmNameKey ?? "name";
const trainRoutes = new Map((currentCountry().osmTrainRoutes ?? []).map((r) => [r.id, r]));

/** way tags kept (the rest is not needed for speed profiles / line diagrams) */
const WAY_TAGS = [
  "railway",
  "gauge",
  "ref",
  "name",
  "railway:track_ref",
  "maxspeed",
  "maxspeed:forward",
  "maxspeed:backward",
  "railway:preferred_direction",
  "railway:bidirectional",
  "usage",
  "service",
  "tracks",
  "tunnel",
  "tunnel:name",
  "bridge",
  "bridge:name",
  "electrified",
  "railway:pzb",
  "railway:etcs",
  "railway:track_class",
  "operator",
];
const RAIL_KINDS = new Set(["rail", "narrow_gauge", "light_rail", "tram"]);
const NODE_KINDS = new Set([
  "tram_stop",
  "signal",
  "station",
  "halt",
  "stop",
  "milestone",
  "switch",
  "level_crossing",
  "crossing",
  "buffer_stop",
]);
const pick = (t: Tags, keys: string[]) =>
  Object.fromEntries(keys.filter((k) => t[k] !== undefined).map((k) => [k, t[k]!]));

const fromName = (f: string) => {
  const m = /-(\d\d)(\d\d)(\d\d)\.osm\.pbf$/.exec(f);
  return m ? `20${m[1]}-${m[2]}-${m[3]}` : undefined;
};
const t0 = Date.now();
const lap = () => `${((Date.now() - t0) / 1000).toFixed(1)} s`;

// ---- pass 1: relations first (to know member ways), then ways (PBF order: ways before relations,
// so collect all candidate rail ways and filter afterwards)
const relations: RailExtract["lines"] = [];
const railwayRels: RailExtract["lines"] = [];
const candidates = new Map<number, { refs: number[]; tags: Tags }>();
const memberOnly = new Map<number, { refs: number[]; tags: Tags }>();
const sideOnly = new Map<number, { refs: number[]; tags: Tags }>();
let osmDate: string | undefined;
readPbf(input, {
  header: (h) => {
    if (h.timestamp) osmDate = new Date(h.timestamp * 1000).toISOString().slice(0, 10);
  },
  way: (w) => {
    const t = w.tags;
    // standard and narrow gauge (Mariazellerbahn, Pinzgaubahn …), light rail and trams
    // (Stubaitalbahn, Innsbrucker Mittelgebirgsbahn); a line needs a route=tracks relation
    if (t.usage === "industrial" || t.usage === "military" || t.usage === "test") return;
    // tracks under construction or renewal (railway=construction + construction[:railway]=rail):
    // kept where a line relation lists them — the line's own track (e.g. the Pottendorfer Linie
    // at Wien Meidling, 2026), not a new line elsewhere
    const kind =
      t.railway === "construction" ? (t["construction:railway"] ?? t.construction) : t.railway;
    if (!RAIL_KINDS.has(kind ?? "")) return;
    const tags = pick(t, WAY_TAGS);
    // osmRailwayOnly: a way's ref is the other numbering (not the relations' line numbers)
    if (railwayOnly) delete tags.ref;
    if (kind !== t.railway) {
      tags.railway = kind!;
      // marked (lines.ts): such a track closes a gap in its own line only and doesn't decide
      // where a line begins or ends — except with osmLineMembers (Slovenia: renewed tracks of
      // lines in service, used like any track)
      if (!lineMembers) tags.construction = "yes";
    }
    const side = t.service === "yard" || t.service === "siding" || t.service === "spur";
    // sidings and yard tracks only with osmLineMembers, and only where a line relation lists
    // them (countries.toml: Slovenian through-station tracks)
    if (side && !lineMembers) {
      // station tracks of the osmTrainRoutes lines (their train runs over them)
      if (trainRoutes.size) sideOnly.set(w.id, { refs: w.refs, tags });
      return;
    }
    (side || kind !== t.railway ? memberOnly : candidates).set(w.id, { refs: w.refs, tags });
  },
  relation: (r) => {
    const t = r.tags;
    if (t.type !== "route") return;
    const train = trainRoutes.get(r.id);
    if (train) {
      relations.push({
        id: r.id,
        ref: "",
        name: train.name,
        operator: train.operator ?? t.operator ?? "",
        ...(train.from ? { from: train.from } : {}),
        ...(train.to ? { to: train.to } : {}),
        ...(t.wikidata ? { wikidata: t.wikidata } : {}),
        ways: r.members.filter((m) => m.type === "way").map((m) => m.ref),
      });
      return;
    }
    if (t.route !== "tracks" && !(railwayRoutes && t.route === "railway")) return;
    if (railwayOnly && t.route === "tracks") return;
    (t.route === "tracks" ? relations : railwayRels).push({
      id: r.id,
      ref: t.ref ?? "",
      // (a CFR section without name, "300": "Secția 300 <from> - <to>")
      name:
        t[nameKey] ??
        t.name ??
        (railwayOnly && t.ref && t.from && t.to ? `Secția ${t.ref} ${t.from} - ${t.to}` : ""),
      operator: t.operator ?? "",
      ...(t.from ? { from: t.from } : {}),
      ...(t.to ? { to: t.to } : {}),
      ...(t.wikidata ? { wikidata: t.wikidata } : {}),
      ways: r.members.filter((m) => m.type === "way").map((m) => m.ref),
    });
  },
});
// route=railway relations (osmRailwayRoutes) whose ways aren't mostly a route=tracks line's
const inTracks = new Set(relations.flatMap((r) => r.ways));
// (osmRailwayOnly: all whose ways are mostly in the extract, i.e. not a neighbour's line)
const inExtract = (w: number) => candidates.has(w) || memberOnly.has(w) || sideOnly.has(w);
for (const r of railwayRels)
  if (
    railwayOnly
      ? r.ways.filter(inExtract).length >= r.ways.length / 2
      : r.ways.filter((w) => inTracks.has(w)).length < r.ways.length / 2
  )
    relations.push(r);
// one relation per direction ("Ferrovia del Brennero (direzione Nord)" / "(… Sud)", the typo
// "direzone" included): the southbound one stands for the line, named without the suffix (its
// ways together with the other direction's would make a path back and forth)
const DIRECTION = /\s*\(direzi?one (nord|sud|est|ovest)\)/i;
for (let i = relations.length - 1; i >= 0; i--) {
  const m = DIRECTION.exec(relations[i]!.name);
  if (!m) continue;
  if (/nord|ovest/i.test(m[1]!)) relations.splice(i, 1);
  else relations[i]!.name = relations[i]!.name.replace(DIRECTION, "");
}
const members = new Set(relations.flatMap((r) => r.ways));
for (const [id, w] of memberOnly) if (members.has(id)) candidates.set(id, w);
memberOnly.clear();
const trainMembers = new Set(relations.filter((r) => trainRoutes.has(r.id)).flatMap((r) => r.ways));
for (const [id, w] of sideOnly) if (trainMembers.has(id)) candidates.set(id, w);
sideOnly.clear();
const ways: RailExtract["ways"] = [];
for (const [id, w] of candidates) ways.push({ id, nodes: w.refs, tags: w.tags });
candidates.clear();
console.log(
  `pass 1: ${ways.length} line track ways, ${relations.length} route=tracks relations (${lap()})`,
);

// ---- pass 2: node coordinates + railway nodes on the line tracks
const needed = new Set<number>();
for (const w of ways) for (const n of w.nodes) needed.add(n);
const coords: RailExtract["coords"] = {};
const nodes: RailExtract["nodes"] = [];
const stations: RailExtract["stations"] = [];
readPbf(input, {
  node: (n) => {
    const kind = n.tags.railway;
    if ((kind === "station" || kind === "halt") && n.tags.name)
      stations.push({
        id: n.id,
        lat: Math.round(n.lat * 1e7) / 1e7,
        lon: Math.round(n.lon * 1e7) / 1e7,
        tags: Object.fromEntries(
          Object.entries(n.tags).filter(
            ([k]) =>
              k === "railway" ||
              k === "name" ||
              k === "uic_ref" ||
              k === "ele" ||
              k === "ele" ||
              k.startsWith("railway:"),
          ),
        ),
      });
    if (!needed.has(n.id)) return;
    coords[n.id] = [Math.round(n.lat * 1e7) / 1e7, Math.round(n.lon * 1e7) / 1e7];
    if (
      (kind && NODE_KINDS.has(kind)) ||
      n.tags["railway:position"] ||
      n.tags["railway:position:exact"]
    ) {
      const tags = Object.fromEntries(
        Object.entries(n.tags).filter(
          ([k]) =>
            k === "railway" ||
            k === "name" ||
            k === "ref" ||
            k === "uic_ref" ||
            k.startsWith("railway:") ||
            k === "public_transport",
        ),
      );
      nodes.push({ id: n.id, tags });
    }
  },
});
console.log(
  `pass 2: ${Object.keys(coords).length} coordinates, ${nodes.length} railway nodes, ${stations.length} stations (${lap()})`,
);

const extract: RailExtract = {
  source: input.split("/").pop()!,
  created: new Date().toISOString().slice(0, 10),
  // data as of: from the PBF header, else the Geofabrik file name (austria-YYMMDD)
  ...((osmDate ?? fromName(input)) ? { osmDate: (osmDate ?? fromName(input))! } : {}),
  lines: relations,
  ways,
  nodes,
  stations,
  coords,
};
writeFileSync(output, JSON.stringify(extract));
console.log(`→ ${output} (${lap()})`);
