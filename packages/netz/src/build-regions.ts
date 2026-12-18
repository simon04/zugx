/**
 * Netzgrafik per federal state: data/regions/<code>/netz{,-saturday,-sunday}.toml + nge*.json and
 * data/regions/index.toml (code, name, nodes, trainruns). Called by build.ts for Austria.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { COUNTRIES, dataDir, dbPath, sourceLabel } from "@zugx/gtfs/country";
import { openZugxDb, recordSource, type Db } from "@zugx/db/query";
import { decodePolyline } from "@zugx/vzg/geo";
import { readToml, toToml } from "@zugx/toml";
import { feedPeriod, loadFeed, shortStationName, type Feed, type RecordSource } from "./gtfs.ts";
import { buildNetz } from "./netz.ts";
import { toNge } from "./nge.ts";
import type { RegionIndex } from "./types.ts";
import {
  autoNodes,
  inRings,
  mergeTrains,
  NIGHT_CATS,
  nodeCodes,
  normaliseIds,
  REGIONS,
  type RegionDef,
} from "./regions.ts";

export interface DayType {
  type: string;
  day: string;
  suffix: string;
}

const iso = (d: Temporal.PlainDate) => d.toString();

/**
 * The reference days of the day types moved into a week that every feed covers: the same week if
 * possible, else the nearest week (Monday to Sunday) inside all feed periods.
 */
export function coveredDays(
  types: readonly DayType[],
  periods: { begin: string; end: string }[],
): DayType[] | undefined {
  const ok = (d: Temporal.PlainDate) => periods.every((p) => p.begin <= iso(d) && iso(d) <= p.end);
  const base = Temporal.PlainDate.from(types[0]!.day);
  const monday = base.subtract({ days: base.dayOfWeek - 1 });
  for (let k = 0; k < 120; k++) {
    for (const w of k ? [k, -k] : [0]) {
      const m = monday.add({ weeks: w });
      if (![0, 6].every((i) => ok(m.add({ days: i })))) continue;
      return types.map((t) => {
        const d = Temporal.PlainDate.from(t.day);
        return { ...t, day: iso(m.add({ days: d.dayOfWeek - 1 })) };
      });
    }
  }
  return undefined;
}

/** the records of a database, trips and stop times only of trains with a stop inside the box */
function boxSource(db: Db, box: [number, number, number, number]): RecordSource {
  db.exec("drop table if exists temp.keep; create temp table keep (trip_id text primary key)");
  db.prepare(
    `insert or ignore into temp.keep select distinct s.trip_id from stop_times s
     join stops p on p.stop_id = s.stop_id
     where p.stop_lat between ? and ? and p.stop_lon between ? and ?`,
  ).run(...box);
  const all = recordSource(db);
  return {
    *records(name: string) {
      if (name !== "trips" && name !== "stop_times") return yield* all.records(name);
      const sql = `select x.* from ${name} x join temp.keep k on k.trip_id = x.trip_id order by x.rowid`;
      for (const row of db.prepare(sql).iterate()) {
        const out: Record<string, string> = {};
        for (const [k, v] of Object.entries(row as Record<string, string | number | null>))
          out[k] = v === null ? "" : String(v);
        yield out;
      }
    },
  };
}

interface Area {
  code: string;
  name: string;
  rings: string[];
}

export function buildRegions(opts: {
  src: RecordSource;
  types: readonly DayType[];
  out: string;
  hafas?: Map<string, string>;
  /** GTFS id → display name (stations data) */
  names: Map<string, string>;
  /** GTFS id → operating-point abbreviation */
  abbr: Map<string, string>;
  only?: Set<string>;
}) {
  const areas = readToml<{ areas: Area[] }>(join(dataDir("vzg"), "boundaries.toml"), {
    areas: [],
  }).areas;
  const dir = join(opts.out, "regions");
  mkdirSync(dir, { recursive: true });
  const indexFile = join(dir, "index.toml");
  const index: RegionIndex = existsSync(indexFile)
    ? readToml<RegionIndex>(indexFile, { day: "", source: "", regions: [] })
    : { day: "", source: "", regions: [] };
  const feeds = new Map<string, Feed>();
  const atFeed = (d: string) => {
    if (!feeds.has(d)) feeds.set(d, loadFeed(opts.src, d));
    return feeds.get(d)!;
  };
  const foreignDbs = new Map<string, Db>();
  for (const def of REGIONS) {
    if (opts.only && !opts.only.has(def.code)) continue;
    const area = areas.find((a) => a.code === def.code);
    if (!area) throw new Error(`${def.code}: no boundary in packages/vzg/data/boundaries.toml`);
    const rings = area.rings.map((r) => decodePolyline(r) as [number, number][]);
    // asked for the same stations again and again: memoised
    const seen = new Map<string, boolean>();
    const inside = (lat: number, lon: number) => {
      const k = `${lat},${lon}`;
      let v = seen.get(k);
      if (v === undefined) seen.set(k, (v = inRings(rings, lat, lon)));
      return v;
    };
    const slug = def.code.toLowerCase();
    const types = opts.types;
    // foreign trains of the same day types, from the nearest week the foreign feed covers (the ÖBB
    // and DELFI timetable years overlap only by a few weeks)
    const foreign: { id: string; src: RecordSource; days: DayType[] }[] = [];
    for (const id of def.foreign ?? []) {
      const c = COUNTRIES[id]!;
      if (!existsSync(dbPath(c))) {
        console.warn(`${def.code}: ${dbPath(c)} missing (COUNTRY=${id} vp run db:build), left out`);
        continue;
      }
      if (!foreignDbs.has(id)) foreignDbs.set(id, openZugxDb(dbPath(c)));
      const pts = rings.flat();
      const lats = pts.map((p) => p[0]);
      const lons = pts.map((p) => p[1]);
      const src = boxSource(foreignDbs.get(id)!, [
        Math.min(...lats) - 0.7,
        Math.max(...lats) + 0.7,
        Math.min(...lons) - 0.7,
        Math.max(...lons) + 0.7,
      ]);
      const days = coveredDays(types, [feedPeriod(src)]);
      if (!days) {
        console.warn(`${def.code}: the ${id} feed covers no whole week, left out`);
        continue;
      }
      foreign.push({ id, src, days });
    }
    let entry: RegionIndex["regions"][number] | undefined;
    for (const dt of types) {
      const base = atFeed(dt.day);
      const nodeIds = nodeIdsOf(def, base, inside);
      let feed = mergeTrains(base, undefined, nodeIds, inside);
      const sources = [sourceLabel(dt.day.slice(0, 4))];
      for (const f of foreign) {
        const day = f.days.find((x) => x.type === dt.type)!.day;
        feed = mergeTrains(feed, normaliseIds(loadFeed(f.src, day)), nodeIds, inside);
        const c = COUNTRIES[f.id]!;
        sources.push(
          `${c.licence.source} ${day.slice(0, 4)} (${c.licence.name}${day === dt.day ? "" : `, trains of ${day}`})`,
        );
      }
      const cats = [...new Set(feed.trips.map((t) => t.cat))]
        .filter((c) => !NIGHT_CATS.has(c))
        .sort();
      let regional = { ...feed, trips: feed.trips.filter((t) => cats.includes(t.cat)) };
      const ids = def.nodes?.map((n) => n.id) ?? autoNodes(regional, inside);
      // only trains stopping at a node inside the region (not München – Salzburg in Tirol's)
      const inner = new Set(
        ids.filter((id) => {
          const st = feed.stations.get(id);
          return st && inside(st.lat, st.lon);
        }),
      );
      regional = {
        ...regional,
        trips: regional.trips.filter((t) => t.stops.some((s) => inner.has(s.st))),
      };
      const nodes = nodeCodes(
        ids.map((id) => {
          const curated = def.nodes?.find((n) => n.id === id);
          return {
            id,
            code: curated?.code,
            name:
              curated?.name ??
              shortStationName(opts.names.get(id) ?? feed.stations.get(id)?.name ?? id),
          };
        }),
        (id) => opts.abbr.get(id),
      );
      const model = buildNetz(regional, {
        day: dt.day,
        source: sources.join("; "),
        cats: cats.filter((c) => regional.trips.some((t) => t.cat === c)),
        nodes,
        hafas: opts.hafas,
      });
      model.region = { code: def.code, name: area.name };
      mkdirSync(join(dir, slug), { recursive: true });
      writeFileSync(join(dir, slug, `netz${dt.suffix}.toml`), toToml(model));
      const nge = toNge(model, undefined, fixedLayout(slug, model.nodes));
      writeFileSync(join(dir, slug, `nge${dt.suffix}.json`), `${JSON.stringify(nge)}\n`);
      console.log(
        `regions/${slug}/netz${dt.suffix}.toml (${area.name}, ${dt.type} ${dt.day}): ${model.nodes.length} nodes, ${model.trainruns.length} trainruns`,
      );
      if (dt.type === "weekday")
        entry = {
          code: def.code,
          name: area.name,
          day: dt.day,
          nodes: model.nodes.length,
          trainruns: model.trainruns.length,
        };
    }
    index.regions = index.regions.filter((r) => r.code !== def.code);
    if (entry) index.regions.push(entry);
    else rmSync(join(dir, slug), { recursive: true, force: true });
  }
  index.regions.sort((a, b) => a.name.localeCompare(b.name, "de"));
  index.day = opts.types[0]!.day;
  index.source = sourceLabel(opts.types[0]!.day.slice(0, 4));
  writeFileSync(indexFile, toToml(index));
}

const LAYOUTS = join(import.meta.dirname, "..", "layouts");

/**
 * Node positions arranged by hand: layouts/<code>.json (an NGE export, nodes matched by code) or
 * layouts/<code>.toml (node id = [x, y]).
 */
export function fixedLayout(
  slug: string,
  nodes: { id: string; code: string }[],
): Map<string, { x: number; y: number }> | undefined {
  const json = join(LAYOUTS, `${slug}.json`);
  const toml = join(LAYOUTS, `${slug}.toml`);
  if (existsSync(json)) {
    const nge = JSON.parse(readFileSync(json, "utf8")) as {
      nodes: { betriebspunktName: string; positionX: number; positionY: number }[];
    };
    const byCode = new Map(nge.nodes.map((n) => [n.betriebspunktName, n]));
    return new Map(
      nodes.flatMap((n) => {
        const p = byCode.get(n.code);
        return p ? [[n.id, { x: p.positionX, y: p.positionY }]] : [];
      }),
    );
  }
  if (existsSync(toml))
    return new Map(
      Object.entries(readToml<Record<string, [number, number]>>(toml, {})).map(([id, [x, y]]) => [
        id,
        { x, y },
      ]),
    );
  return undefined;
}

/** the node ids a region will use (curated, else picked from the ÖBB trains alone) */
function nodeIdsOf(def: RegionDef, feed: Feed, inside: (lat: number, lon: number) => boolean) {
  return new Set(def.nodes?.map((n) => n.id) ?? autoNodes(feed, inside));
}
