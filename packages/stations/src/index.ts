/** One rail station in Austria, as stored in `@zugx/stations/stations.toml`. */
export interface Station {
  /** HAFAS station id (extId / IBNR), e.g. "8103000" */
  id: string;
  /** HAFAS name, cleaned (no platform suffixes), e.g. "Wien Hbf" */
  name: string;
  lat: number;
  lon: number;
  /** categories of trains stopping here, long-distance → regional, e.g. ["RJX", "RJ", "REX", "S"] */
  p: string[];
  /** importance 1–1000 (log scale of rail departures per year) */
  w: number;
  /** other names (e.g. the open data name), if really different */
  alias?: string[];
  /** not in HAFAS (timetable data only): no live board, journeys, or HAFAS lookups */
  local?: boolean;
}

/** Entry of `data/gtfs-hafas-map.toml`: GTFS station (parent DHID) → HAFAS station. */
export interface GtfsHafasEntry {
  /** HAFAS id, null if no match was found */
  id: string | null;
  /** raw HAFAS name */
  name?: string;
  lat?: number;
  lon?: number;
  /** HAFAS product class bitmask */
  p?: number;
  /** distance GTFS → HAFAS in metres */
  d?: number;
  /** GTFS station name */
  gtfs: string;
  /** ISO date of the last lookup (for retrying unmatched stations) */
  checked?: string;
  /** not in HAFAS: id from the GTFS stop id (Country.localStationPrefix), name from the GTFS */
  local?: boolean;
}

export type GtfsHafasMap = Record<string, GtfsHafasEntry>;

/** can be used independently: yes, partly, no */
export type Access = "yes" | "partial" | "no";

export type Facility =
  | "assistance"
  | "lift"
  | "escalator"
  | "wheelchairLift"
  | "ticketOffice"
  | "ticketMachine"
  | "wifi"
  | "carHire";

/** a station in data/facilities.toml (src/infra.ts, ÖBB-Infrastruktur); unknown: left out */
export interface StationFacilities {
  /** operating-point code as published, upper case ("KT", "RUH1") */
  code?: string;
  /** independent use with a wheelchair */
  wheelchair?: Access;
  /** independent use for people with reduced mobility, if it differs */
  mobility?: Access;
  /** platforms: "1", "2/3" */
  platforms?: string[];
  has?: Facility[];
  /** park and ride spaces (needs a rail ticket), of these for disabled people / with a charger */
  parking?: number;
  parkingDisabled?: number;
  parkingCharging?: number;
}

/** data/facilities.toml by HAFAS station id */
export interface FacilitiesFile {
  /** timetable period it is valid for (ISO) */
  from: string | null;
  to: string | null;
  source: string;
  stations: Record<string, StationFacilities>;
}

/**
 * minimum change times of a station in minutes: the usual one, then the pairs of tracks with
 * another one, as "2-3:4"
 */
export type ChangeTimes = [usual: number, ...pairs: string[]];

/** data/change-times.toml by HAFAS station id */
export interface ChangeTimesFile {
  from: string | null;
  to: string | null;
  source: string;
  stations: Record<string, ChangeTimes>;
}
