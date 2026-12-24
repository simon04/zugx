// The countries zugx builds data for (packages/gtfs/countries.toml) and the paths per country.
// Every data script works on one country, chosen with the environment variable COUNTRY (default
// "at", which keeps the original paths, so the Austrian data stays byte-identical).
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fromToml } from "@zugx/toml";
import { CACHE_DIR, REPO_ROOT } from "./feed.ts";

export interface Country {
  id: string;
  /** name per app language (UI: apps/web/src/i18n/locales.ts; data headers: de, en) */
  name: { de: string; en: string } & Record<string, string>;
  /** UIC country code: station ids (HAFAS/UIC) of this country start with it, e.g. "81" */
  uic: string;
  timezone: string;
  /** GTFS feeds (URLs or paths), merged; overridable with GTFS_ZIP */
  feeds: string[];
  /** Geofabrik extract name; the newest `.cache/<osm>-YYMMDD.osm.pbf` is used */
  osm: string;
  /** pattern of the national railway line numbers in OSM (`route=tracks` ref), e.g. "101 01" */
  lineRef: string;
  /**
   * pattern of what to cut from an OSM `ref` before matching `lineRef` (France: some lines carry
   * their timetable number too, "890000,191")
   */
  osmRefDrop?: string;
  /**
   * keep sidings and yard tracks that a line relation (`route=tracks`) lists (where
   * through-station tracks are mapped as sidings); off for Austria, whose relations also list real
   * sidings. Tracks under construction listed by a relation are kept in every country.
   */
  osmLineMembers?: boolean;
  /**
   * also `route=railway` relations as lines (Italy: most lines are mapped so, few as
   * route=tracks); one whose ways mostly belong to a route=tracks relation is left out
   */
  osmRailwayRoutes?: boolean;
  /**
   * only `route=railway` relations are lines (Romania: the CFR sections "Secția 100" … cover the
   * network; the few route=tracks relations and way refs use another numbering and are left
   * out); one whose ways are mostly outside the extract (a neighbour's line) is left out too
   */
  osmRailwayOnly?: boolean;
  /**
   * route=train relations taken as lines where OSM has no route=tracks relation (Austria:
   * Stern & Hafferl's Lambach – Vorchdorf and Gmunden – Vorchdorf); one direction each, its
   * way members in order, with the line's name, operator and ends
   */
  osmTrainRoutes?: { id: number; name: string; operator?: string; from?: string; to?: string }[];
  /**
   * named `railway=light_rail` ways count as lines too, like rail (Denmark: Copenhagen's S-tog
   * lines are mapped so: Køge Bugt-banen, Nordbanen; also Aarhus Letbane)
   */
  osmLightRail?: boolean;
  /**
   * km positions (milestones) only here and there (Denmark): a line's ends come from its ways
   * where the positions span under a third of them (a number: under that share, France 0.9)
   */
  osmFewPositions?: boolean | number;
  /** `railway:track_ref` is just "1" and "2" for the two directions of a line (France) */
  osmPlainTracks?: boolean;
  /** the name tag of the line relations, if not `name` (Italy: `name:it`, South Tyrol's are bilingual) */
  osmNameKey?: string;
  /**
   * stations HAFAS doesn't know: id = this prefix + their GTFS stop id, if the stop id is a
   * national station code that HAFAS numbers the same way (Spain: "71" + ADIF code, Gualba 79105
   * → 7179105) and the station lies inside the country. Without it (or localStationIds) they are
   * left out.
   */
  localStationPrefix?: string;
  /**
   * stations HAFAS doesn't know: id = their GTFS stop id, if it is a 9-digit UIC station number
   * of the country and the station lies inside it (Italy: 830001700 = 83 + RFI code)
   */
  localStationIds?: boolean;
  /**
   * write every train's stops with times (packages/trains/data/<id>/runs-<year>/): the train page
   * shows trains HAFAS doesn't know from them (Spain: Cercanías)
   */
  trainRuns?: boolean;
  /**
   * stations named as the feed names them, not as ÖBB HAFAS (Denmark: Rejseplanen's names are the
   * national ones; ÖBB HAFAS transliterates and qualifies them, "Ordrup(v Koebenhavn)")
   */
  gtfsStationNames?: boolean;
  /**
   * Bildfahrplan sheets name their stations as HAFAS does (stations data's gtfs-hafas-map), not as
   * the feed (Germany: DELFI's "Iserl., Letmathe Bf" → HAFAS "Iserlohn-Letmathe")
   */
  hafasNames?: boolean;
  /**
   * categories and numbers of the trains from HAFAS (gtfs:hafas-numbers), for feeds without them
   * (Baltic states); `fallback`: what an unmatched trip keeps — its route's number
   * (`route_short_name`, Lithuania), the trip id (`trip_id`, Latvia) or the trip's own number
   * (`trip_short_name`, Croatia: numbers without category), as category R, or a made-up
   * number from the route's number and the first departure (`route_time`, Estonia: "R 31.0934");
   * else dropped
   */
  hafasNumbers?: {
    fallback?: "route_short_name" | "trip_id" | "trip_short_name" | "route_time";
  };
  /**
   * train categories left out of the timetable routing input (route:export): Germany's S-Bahn,
   * a third of its trains, would make the day files of the journey search five times as big
   */
  routeSkip?: string[];
  /**
   * km for the Bildfahrplan's shape checks, where the feed's shapes are coarse (Italy: a few points
   * per stretch between two stops): how far a skipped station may lie from the shape with the
   * train still on the sheet's line (default 3), and a passed station to get a passing time
   * (default 0.3)
   */
  shapeTolerance?: { line?: number; passing?: number };
  /**
   * the Bildfahrplan sheets' detour tolerance (CorridorDef.detour, default 0.12): a trip's track
   * distance between two anchors more than this share above the shortest one counts as another
   * line. Italy: NeTEx distances grow with the number of stops (each stretch between two stops
   * measured separately; Melito – Reggio 24.2 km nonstop, 28.1 km with all stops)
   */
  sheetDetour?: number;
  /** the sheets' detour test against stopping trains only (CorridorDef.detourStopping) */
  sheetDetourStopping?: boolean;
  /** reference day of the timetable sheets (a regular Tuesday; default: netz DEFAULT_DAY) */
  day?: string;
  /**
   * last day the licence allows showing the timetable data (ISO date; Austria: MVO's data is
   * licensed for its timetable year only): the app hides the country's timetable views after it
   */
  dataUntil?: string;
  /** licence of the timetable data, for the data files and the attribution */
  licence: { name: string; url: string; source: string; page: string };
  /**
   * only VzG lines from OSM, no timetable data (Hungary): no feeds and no licence — only the vzg
   * tools run for it, the all-country builds (route) leave it out
   */
  vzgOnly?: boolean;
  /** SQL run on the country's database after the import (feed quirks → the expected shape) */
  fixups?: string[];
}

export const COUNTRIES: Record<string, Country> = Object.fromEntries(
  Object.entries(
    fromToml<Record<string, Omit<Country, "id">>>(
      readFileSync(join(import.meta.dirname, "..", "countries.toml"), "utf8"),
    ),
  ).map(([id, c]) => [id, { id, ...c }]),
);

/** the country of this run (COUNTRY, default "at") */
export function currentCountry(env = process.env): Country {
  const id = (env.COUNTRY ?? "at").toLowerCase();
  const c = COUNTRIES[id];
  if (!c) throw new Error(`unknown COUNTRY "${id}" (known: ${Object.keys(COUNTRIES).join(", ")})`);
  return c;
}

/**
 * a package's data directory for a country: `packages/<pkg>/data` for Austria (the original
 * layout), `packages/<pkg>/data/<country>` for the others
 */
export function dataDir(pkg: string, c: Country = currentCountry()): string {
  const base = join(REPO_ROOT, "packages", pkg, "data");
  return c.id === "at" ? base : join(base, c.id);
}

/** the country's local SQLite (.cache/zugx.sqlite for Austria, .cache/zugx-<id>.sqlite else) */
export function dbPath(c: Country = currentCountry()): string {
  return join(CACHE_DIR, c.id === "at" ? "zugx.sqlite" : `zugx-${c.id}.sqlite`);
}

/** the newest Geofabrik extract of the country in .cache (`<osm>-YYMMDD.osm.pbf`) */
export function osmPbf(c: Country = currentCountry()): string {
  const re = new RegExp(`^${c.osm}-\\d{6}\\.osm\\.pbf$`);
  const f = existsSync(CACHE_DIR)
    ? readdirSync(CACHE_DIR)
        .filter((n) => re.test(n))
        .sort()
        .at(-1)
    : undefined;
  if (!f)
    throw new Error(
      `no OSM extract for ${c.id}: download https://download.geofabrik.de/europe/${c.osm}-latest.osm.pbf to ${CACHE_DIR}/${c.osm}-YYMMDD.osm.pbf`,
    );
  return join(CACHE_DIR, f);
}

/** the rail extract of the OSM data (vzg:extract; .cache/osm-rail.json for Austria) */
export function osmRailPath(c: Country = currentCountry()): string {
  return join(CACHE_DIR, c.id === "at" ? "osm-rail.json" : `osm-rail-${c.id}.json`);
}

/** source line of the timetable data, e.g. "ÖBB GTFS 2026 (CC BY 4.0)" */
export function sourceLabel(year: number | string, c: Country = currentCountry()): string {
  return `${c.licence.source} ${year} (${c.licence.name})`;
}

/**
 * the newest file in .cache whose name matches (last in name order, so dated names sort), for
 * sources that are downloaded by hand
 */
export function newestInCache(re: RegExp, what: string): string {
  const f = existsSync(CACHE_DIR)
    ? readdirSync(CACHE_DIR)
        .filter((n) => re.test(n))
        .sort()
        .at(-1)
    : undefined;
  if (!f) throw new Error(`${what} not found: put it into ${CACHE_DIR} (${re}) or pass its path`);
  return join(CACHE_DIR, f);
}
