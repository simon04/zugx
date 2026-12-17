/**
 * Output types of the netz pipeline (consumed by the UI).
 *
 * - `data/netz.toml`        → {@link NetzModel}
 * - `data/corridors/*.toml` → {@link Corridor}, index → {@link CorridorIndex}
 * - `data/nge.json`         → Netzgrafik-Editor DTO (see `nge.ts`)
 *
 * All minutes are local time (Europe/Vienna) of the reference day.
 */

/** Takt (headway) in minutes; `null` = no regular interval ("zeitweise"). */
export type Frequency = 15 | 30 | 60 | 120 | null;

/** A Knoten (major station) of the Netzgrafik. */
export interface NetzNode {
  /** parent station DHID from GTFS, e.g. `Pat:44:41164` */
  id: string;
  /** short code (zugx-internal, unique, 2–4 chars), e.g. `LZ` */
  code: string;
  /** display name, e.g. `Linz/Donau Hbf` */
  name: string;
  lat: number;
  lon: number;
  /** schematic position: equirectangular projection in km, x east / y south of 47.6°N 13.3°E */
  x: number;
  y: number;
  /** HAFAS station id, if the DHID→HAFAS map was available at build time */
  hafasId?: string;
  /** number of line directions arriving or departing here */
  trainruns: number;
  /** Knotenzeiten summary, see {@link NodeTimes} */
  nodeTimes: NodeTimes;
}

/**
 * Knotenzeiten: when do trains meet at a node?
 *
 * Every arrival/departure minute of every Takt line (both directions) is
 * expanded over the hour (a 30' line contributes `m` and `m+30`). A knot at
 * minute `k` counts arrivals in `(k-15, k]` and departures in `[k, k+15)`.
 */
export interface NodeTimes {
  /** minutes 0–59 → number of Takt arrivals at that minute (expanded over the hour) */
  arr: number[];
  /** minutes 0–59 → number of Takt departures at that minute */
  dep: number[];
  /** knot minutes (subset of 0/15/30/45) explaining ≥ 50 % of events, best first */
  minutes: number[];
  /**
   * classification of the strongest knot:
   * `full` = :00 (Vollknoten), `half` = :30 (Halbknoten), `quarter` = :15/:45 (Viertelknoten),
   * `null` = no clear knot (or too few Takt lines)
   */
  type: "full" | "half" | "quarter" | null;
  /** share (0–1) of events that fit the knot(s) in `minutes` */
  share: number;
}

/**
 * A line's stop at a node. Minutes are 0–59; for a direction with Takt < 60
 * they are the first slot of the hour (modulo the direction's takt).
 */
export interface TrainrunStop {
  /** node id */
  node: string;
  /** arrival minute; null at the origin */
  arr: number | null;
  /** departure minute; null at the destination */
  dep: number | null;
  /** true if the train passes the node without stopping (time interpolated) */
  nonStop?: boolean;
}

/** One direction of a line. */
export interface TrainrunDirection {
  /** headsign of the representative trip, e.g. `Salzburg Hbf` */
  to: string;
  /** Takt of this direction (may differ from the opposite one, e.g. 30' one way, 60' back) */
  frequency: Frequency;
  /** trips on the reference day in this direction (incl. partial runs) */
  trips: number;
  /** train numbers, e.g. `RJX 640–699` or `RJ 531, 533` */
  numbers: string;
  /** first / last departure at the first node, "HH:MM" */
  first: string;
  last: string;
  /** stops in travel order */
  stops: TrainrunStop[];
  /** travel time (minutes) between consecutive stops, `travel[i]` = stops[i] → stops[i+1] */
  travel: number[];
  /** intermediate stops (stations that are no node) per segment, like `travel`; absent if none */
  halts?: number[];
}

/** A line pattern: trips of one category serving the same node sequence. */
export interface Trainrun {
  /** stable id, e.g. `RJX-wien-hbf-salzburg-hbf` */
  id: string;
  /** category, e.g. `RJX` */
  category: string;
  /** `Wien Hbf – Salzburg Hbf` (forward direction) */
  name: string;
  /** Takt of the forward direction */
  frequency: Frequency;
  /** forward direction (the one with more trips) */
  fwd: TrainrunDirection;
  /** opposite direction, if paired; its stops are listed in its own travel order */
  back?: TrainrunDirection;
  /**
   * Symmetry check: deviation (minutes) of this line's symmetry axis from the
   * standard Symmetrieminute (:00/:30, i.e. modulo 30 — modulo takt/2 for takt < 60).
   * 0 = perfectly symmetric around :00/:30; range [-15, 15) (± takt/4 for takt < 60). `null` if not paired.
   */
  symmetry: number | null;
}

/** Per-line minute labels on an edge (one entry per line serving the edge). */
export interface TrainrunSection {
  trainrun: string;
  /** departure at `a` / arrival at `b` of trains running a → b */
  sourceDeparture: number | null;
  targetArrival: number | null;
  /** departure at `b` / arrival at `a` of trains running b → a */
  targetDeparture: number | null;
  sourceArrival: number | null;
  /** travel time a → b and b → a (minutes) */
  travelTime: number | null;
  backwardTravelTime: number | null;
}

/** Edge between two nodes that are consecutive on at least one line. */
export interface NetzEdge {
  /** node ids, `a` < `b` lexicographically */
  source: string;
  target: string;
  /** median track distance in km (from GTFS shape_dist_traveled) */
  km: number | null;
  sections: TrainrunSection[];
}

export interface NetzModel {
  /** reference day YYYY-MM-DD */
  day: string;
  /** the federal state of a regional Netzgrafik (data/regions/<code>/), absent for all of Austria */
  region?: { code: string; name: string };
  source: string;
  /** categories considered */
  categories: string[];
  nodes: NetzNode[];
  trainruns: Trainrun[];
  edges: NetzEdge[];
}

/** data/regions/index.toml: the federal states with a Netzgrafik */
export interface RegionIndex {
  /** reference day of the weekday models */
  day: string;
  source: string;
  regions: { code: string; name: string; day: string; nodes: number; trainruns: number }[];
}

/** A station on a Bildfahrplan corridor. */
export interface CorridorStation {
  /** parent station DHID */
  id: string;
  name: string;
  /** km from the corridor start (along track, or haversine fallback) */
  km: number;
  /** major node (labelled prominently) */
  major: boolean;
  /** HAFAS station id (for links to the live board), if known */
  hafasId?: string;
}

/**
 * A train on a corridor. `pts` = `[stationIndex, arr, dep]`, minutes since
 * midnight of the reference day (can exceed 1440 for trains after midnight);
 * `arr` is null where the train starts, `dep` null where it ends (within the corridor).
 */
export interface CorridorTrain {
  cat: string;
  nr: string;
  /** 1 = in station order (increasing km), -1 = reverse */
  dir: 1 | -1;
  /** first station of the whole run (may lie outside the corridor), e.g. `Wien Hbf` */
  origin: string;
  headsign: string;
  pts: [number, number | null, number | null][];
  /**
   * station indices the train passes without stopping (times estimated, see passingPoints) —
   * build-internal, not stored in the corridor files
   */
  pass?: number[];
  /**
   * stretches on another railway line than the sheet's usual one (from the GTFS shape), e.g. the
   * new Unterinntal line in the tunnel: [from station index, to station index, VzG line id]
   */
  via?: [number, number, string][];
  /**
   * running days over the timetable year (see {@link Corridor.begin}): base64 bitset,
   * bit i = day `begin + i`, MSB first (like HAFAS sDaysB and the train index)
   */
  days: string;
}

export interface Corridor {
  id: string;
  name: string;
  /** reference day used to derive the station list */
  day: string;
  /** timetable period covered by the trains' running days */
  begin: string;
  end: string;
  source: string;
  stations: CorridorStation[];
  trains: CorridorTrain[];
  /**
   * station pairs [lo, hi] (indexes) between which the timetable's trains leave the corridor's
   * line for a parallel one (shape check, e.g. Wien Meidling – Wiener Neustadt via the
   * Pottendorfer Linie): trains known only from realtime aren't drawn across them
   */
  bypass?: [number, number][];
  /**
   * turnarounds (vehicle workings): the vehicle of train `a` (index into trains), which ends on
   * the sheet, then works train `b`, on the days of the bitset (as CorridorTrain.days, the days
   * of `a`); inferred = 1 where matched at the terminus, 0 from the feed's block_id
   */
  turns?: [a: number, b: number, days: string, inferred: 0 | 1][];
  /** single / double track along the corridor: [km from, km to, tracks] (from the VzG data) */
  tracks?: [number, number, number][];
  /**
   * minimum running time (minutes) between neighbouring stations at the permitted speed (VzG),
   * capped at the category's top speed, without acceleration/braking: per category, per station
   * pair k → k+1 `[in corridor order, against it]`, "" (null) where unknown
   */
  minRun?: Record<string, [number | null, number | null][]>;
  /**
   * block sections: corridor km of the main signals (OSM) for trains in corridor order (`up`)
   * and against it (`down`); `known` = km ranges between neighbouring stations where the signals
   * come from a VzG line (elsewhere the stations are the only block boundaries)
   */
  blocks?: {
    up: number[];
    down: number[];
    known: [number, number][];
    /** stations between the timetable's stations (OSM railway=station without passenger stops,
     * e.g. passing loops): where trains can cross */
    places?: number[];
    /**
     * block signals of other lines that some trains take between two corridor stations (see
     * CorridorTrain.via): station indices `i` → `j`, VzG line id, corridor km of its signals
     */
    alt?: { i: number; j: number; line: string; up: number[]; down: number[] }[];
  };
}

export interface CorridorIndexEntry {
  id: string;
  name: string;
  /** ÖBB Fahrplanbild number(s), e.g. "101" or "100/101" */
  oebb?: string;
  from: string;
  to: string;
  km: number;
  stations: number;
  trains: number;
  file: string;
  /** names of the major (anchor) stations, in corridor order */
  major: string[];
  /** all station names, in corridor order (for search) */
  names: string[];
  /** trains per category on the reference day, most frequent first */
  cats: Record<string, number>;
  /** VzG lines (packages/vzg) through the sheet's stations, most stations first */
  lines?: { id: string; ref?: string; name?: string; stations: number }[];
}

export interface CorridorIndex {
  /** old corridor ids → current id (e.g. "brenner" → "300") */
  aliases?: Record<string, string>;
  /** reference day (station lists, train counts, category mix) */
  day: string;
  begin: string;
  end: string;
  source: string;
  corridors: CorridorIndexEntry[];
}
