// Planning view (/planung): a VzG line with a chosen speed profile — the VzG from OpenStreetMap,
// the theoretical one from the curves (lib/curve-speed.ts), the lower of both — plus manual
// overrides, and test trains with an adjustable vehicle run over it (@zugx/vzg/dynamics, with the
// gradients of the elevation profile). Kept in the browser only. See docs/planning-features.md.
import type { VzgTrack, VzgTrackElevation } from "@zugx/vzg";
import { BLOCK_DEFAULTS } from "./bf-capacity.ts";
import { kWh, VEHICLE_TYPES, VEHICLES, type Vehicle } from "@zugx/vzg/dynamics";
import { runProfile, type SpeedSection } from "./buchfahrplan.ts";
import { CURVE_DEFAULTS, curveProfile, type CurveParams } from "./curve-speed.ts";

export type SpeedSource = "osm" | "curve" | "min";

export interface PlanTrain {
  id: string;
  name: string;
  /** preset category the vehicle started from (VEHICLES of @zugx/vzg/dynamics) */
  preset: string;
  veh: Vehicle;
  /** km of the start and end station on the track */
  from: number;
  to: number;
  /** departure at the start, minutes after midnight */
  dep: number;
  /** stop at every station and halt in between, else only at the ends */
  allStops: boolean;
  /** km of the stations where it stops between its ends (set: overrides allStops) */
  stops?: number[];
  /** train length, m (older projects: by preset) */
  length?: number;
  /** minutes at intermediate stops */
  dwell: number;
  /** running-time supplement, % */
  supplement: number;
  color: string;
}

export interface PlanProject {
  /** the user's name for the plan ("": unnamed) */
  name: string;
  /** one VzG line and track, or a route over several lines (start, via points, end) */
  mode: "line" | "route";
  line: string;
  track: string;
  /** route mode: the stations (null: not picked yet) */
  route: ({ id: string; name: string } | null)[];
  source: SpeedSource;
  curve: CurveParams & { top: number | null };
  /** manual speed sections [km from, km to, km/h], both directions, over the source */
  overrides: [number, number, number][];
  trains: PlanTrain[];
  /** line top speeds to compare (speed-cap scenarios), km/h */
  caps: number[];
  /** minimum cruise time between accelerating and braking, s (0 = off) */
  cruise: number;
  /** block length to generate, m (stations are always block boundaries); 0 = OSM main signals */
  blockSpacing: number;
  /** single track: opposite trains may only cross at stations (null: from the line, 1 track) */
  singleTrack: boolean | null;
  /** show the timetable's trains (Bildfahrplan sheets) in the diagram */
  timetable: boolean;
  /** draw the test trains' blocking times in the diagram */
  showBoxes: boolean;
}

/** vehicle types first (VEHICLE_TYPES), then the older category presets (VEHICLES) */
export const PRESETS = [...Object.keys(VEHICLE_TYPES), ...Object.keys(VEHICLES)];
export const DEFAULT_PRESET = "4744";
/** the preset's vehicle (a copy, without the type's name and group) */
export function presetVehicle(id: string): Vehicle {
  const ty = VEHICLE_TYPES[id];
  if (!ty) return { ...(VEHICLES[id] ?? VEHICLES.R!) };
  const { name: _n, group: _g, length: _l, ...veh } = ty;
  return veh;
}
export const COLORS = ["#c8102e", "#2563eb", "#059669", "#d97706", "#7c3aed", "#0891b2"];

export function newProject(line = "", track = "1"): PlanProject {
  return {
    name: "",
    mode: "line",
    line,
    track,
    route: [null, null],
    timetable: false,
    showBoxes: true,
    source: "osm",
    curve: { ...CURVE_DEFAULTS, top: null },
    overrides: [],
    trains: [],
    caps: [80, 100, 120, 160],
    cruise: 30,
    blockSpacing: 1500,
    singleTrack: null,
  };
}

/** a downloaded plan (JSON) read back, missing fields from the defaults; undefined: not a plan */
export function parseProject(json: string): PlanProject | undefined {
  let data: Partial<PlanProject> | null;
  try {
    data = JSON.parse(json);
  } catch {
    return undefined;
  }
  if (!data || typeof data.line !== "string" || !Array.isArray(data.trains)) return undefined;
  const base = newProject();
  const lists = ["route", "overrides", "caps"] as const;
  if (lists.some((k) => data[k] !== undefined && !Array.isArray(data[k]))) return undefined;
  return {
    ...base,
    ...data,
    name: typeof data.name === "string" ? data.name : "",
    curve: { ...base.curve, ...data.curve },
  };
}

/** file name of the download: the plan's name, else its line or route */
export function projectFilename(p: Pick<PlanProject, "name" | "mode" | "line" | "route">) {
  const what =
    p.name.trim() ||
    (p.mode === "route" ? p.route.flatMap((s) => (s ? [s.name] : [])).join("-") : p.line);
  const slug = what
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return `${["zugx-planung", slug].filter(Boolean).join("-")}.json`;
}

/** the highest permitted speed on the track (OSM) */
export const trackTop = (t: Pick<VzgTrack, "speeds">) =>
  Math.max(0, ...t.speeds.flatMap((s) => [s[2] ?? 0, s[3] ?? 0]));

/**
 * The planning speed profile: per section the km/h in both directions from the source, with the
 * overrides on top (they replace the source on their km range).
 */
export function planSpeeds(
  t: Pick<VzgTrack, "speeds" | "curves" | "kmFrom" | "kmTo">,
  source: SpeedSource,
  curve: CurveParams & { top: number | null },
  overrides: [number, number, number][] = [],
): SpeedSection[] {
  const top = curve.top || trackTop(t) || 160;
  const cp = source === "osm" ? [] : curveProfile(t.curves, t.kmFrom, t.kmTo, top, curve);
  const bounds = new Set<number>([t.kmFrom, t.kmTo]);
  for (const [a, b] of t.speeds) bounds.add(a).add(b);
  for (const [a, b] of cp) bounds.add(a).add(b);
  for (const [a, b] of overrides) bounds.add(Math.min(a, b)).add(Math.max(a, b));
  const ks = [...bounds].filter((k) => k >= t.kmFrom && k <= t.kmTo).sort((x, y) => x - y);
  const osmAt = (k: number) => t.speeds.find((s) => k >= s[0] && k <= s[1]);
  const curveAt = (k: number) => cp.find((s) => k >= s[0] && k <= s[1])?.[2] ?? null;
  const overAt = (k: number) =>
    overrides.findLast(([a, b]) => k >= Math.min(a, b) && k <= Math.max(a, b))?.[2];
  const out: SpeedSection[] = [];
  for (let i = 0; i + 1 < ks.length; i++) {
    const a = ks[i]!;
    const b = ks[i + 1]!;
    if (b - a < 1e-6) continue;
    const m = (a + b) / 2;
    const o = osmAt(m);
    const c = curveAt(m);
    const pick = (v: number | null | undefined): number | null => {
      const osm = v ?? null;
      if (source === "osm") return osm;
      if (source === "curve") return c;
      return osm === null ? c : c === null ? osm : Math.min(osm, c);
    };
    let up = pick(o?.[2]);
    let down = pick(o?.[3]);
    const ov = overAt(m);
    if (ov !== undefined) up = down = ov;
    const last = out.at(-1);
    if (last && last[2] === up && last[3] === down && Math.abs(last[1] - a) < 1e-6) last[1] = b;
    else out.push([a, b, up, down]);
  }
  return out;
}

/** gradient sections [km from, km to, ‰ towards increasing km] from the track's elevation */
export function gradeSections(e: VzgTrackElevation | undefined): [number, number, number][] {
  const r = e?.rail ?? [];
  const out: [number, number, number][] = [];
  for (let q = 1; q < r.length; q++) {
    const [k0, e0] = r[q - 1]!;
    const [k1, e1] = r[q]!;
    if (k1 - k0 > 1e-6) out.push([k0, k1, (e1 - e0) / (k1 - k0)]);
  }
  return out;
}

export interface PlanStop {
  km: number;
  name: string;
  /** minutes after midnight */
  arr: number | null;
  dep: number | null;
}

export interface PlanRun {
  train: PlanTrain;
  /** [km, minute] along the run (stops as vertical pieces) */
  path: [number, number][];
  /** [km, km/h] speed profile */
  speed: [number, number][];
  stops: PlanStop[];
  /** minutes from departure to arrival */
  total: number;
  /** traction energy from the overhead line, kWh (no recovery when braking) */
  energy: number;
}

/** the train's mass, t (older projects: the preset's) */
export const massOf = (tr: PlanTrain) =>
  tr.veh.mass ?? VEHICLE_TYPES[tr.preset]?.mass ?? VEHICLES[tr.preset]?.mass ?? 150;

export interface PlanStation {
  km: number;
  name: string;
  /** a station with tracks to cross or overtake (not a plain halt) */
  station?: boolean;
  /** UIC number (OSM uic_ref = HAFAS id), to match timetable stations */
  uic?: string;
}

/** the stations and halts of the track, km order */
export function stationsOf(t: Pick<VzgTrack, "points">): PlanStation[] {
  const seen = new Set<string>();
  return t.points
    .filter((p) => (p.kind === "station" || p.kind === "halt") && p.label)
    .filter((p) => !seen.has(p.label!) && !!seen.add(p.label!))
    .map((p) => ({
      km: p.km,
      name: p.label!,
      station: p.kind === "station",
      ...(p.uic ? { uic: p.uic } : {}),
    }))
    .sort((a, b) => a.km - b.km);
}

/**
 * A test train over the planning profile: the fastest run between its stops (vehicle, permitted
 * speeds, gradients), each stop-to-stop section stretched by the supplement, dwell at the stops.
 */
/** does the train stop at the station at `km` (between its ends)? */
export const stopsAt = (train: Pick<PlanTrain, "allStops" | "stops">, km: number) =>
  train.stops ? train.stops.some((k) => Math.abs(k - km) < 0.01) : train.allStops;

export function runTrain(
  train: PlanTrain,
  speeds: SpeedSection[],
  grades: [number, number, number][],
  stations: { km: number; name: string }[],
  /** minimum cruise time, s */
  cruise = 0,
): PlanRun | undefined {
  const { from, to } = train;
  if (Math.abs(to - from) < 0.05) return undefined;
  const dir = to > from ? 1 : -1;
  const between = (k: number) => (k - from) * dir > 0.05 && (to - k) * dir > 0.05;
  const mids = stations.filter((s) => between(s.km) && stopsAt(train, s.km));
  if (dir < 0) mids.reverse();
  const nameAt = (km: number) =>
    stations.reduce(
      (best, s) => (Math.abs(s.km - km) < Math.abs(best.km - km) ? s : best),
      stations[0] ?? { km, name: "" },
    ).name;
  // gradients in the direction of travel
  const g = grades.map(([a, b, x]) => [a, b, x * dir] as [number, number, number]);
  const prof = runProfile(
    speeds,
    from,
    to,
    mids.map((s) => s.km),
    train.veh,
    g,
    { cruise },
  );
  const f = 1 + train.supplement / 100;
  const stopKm = [from, ...mids.map((s) => s.km), to];
  const idxOf = (km: number) =>
    Math.min(prof.km.length - 1, Math.max(0, Math.round(Math.abs(km - from) / 0.05)));
  const path: [number, number][] = [];
  const stops: PlanStop[] = [];
  let t = train.dep;
  for (let k = 0; k + 1 < stopKm.length; k++) {
    const i0 = idxOf(stopKm[k]!);
    const i1 = idxOf(stopKm[k + 1]!);
    const t0 = prof.t[i0]!;
    if (k === 0) stops.push({ km: stopKm[0]!, name: nameAt(stopKm[0]!), arr: null, dep: t });
    for (let i = i0; i <= i1; i++) path.push([prof.km[i]!, t + ((prof.t[i]! - t0) / 60) * f]);
    t += ((prof.t[i1]! - t0) / 60) * f;
    const last = k + 2 === stopKm.length;
    stops.push({
      km: stopKm[k + 1]!,
      name: nameAt(stopKm[k + 1]!),
      arr: t,
      dep: last ? null : t + train.dwell,
    });
    if (!last) {
      t += train.dwell;
      path.push([stopKm[k + 1]!, t]);
    }
  }
  return {
    train,
    path,
    speed: prof.km.map((k, i) => [k, prof.v[i]!]),
    stops,
    total: t - train.dep,
    energy: kWh(prof.e.at(-1) ?? 0, massOf(train)),
  };
}

/** the profile capped at `cap` km/h (both directions) */
export const capSpeeds = (speeds: SpeedSection[], cap: number): SpeedSection[] =>
  speeds.map(([a, b, u, d]) => [
    a,
    b,
    u === null ? null : Math.min(u, cap),
    d === null ? null : Math.min(d, cap),
  ]);

export interface Scenario {
  /** line top speed, km/h (null: the profile as set) */
  cap: number | null;
  /** per train: minutes and kWh */
  runs: { id: string; total: number; energy: number }[];
}

/**
 * Speed-cap scenarios: the test trains over the profile with the line's top speed set to each cap
 * — the curve limit (sources "curve" and "min") up to the cap, then every section cut at it. So a
 * cap above today's speeds raises them only where the curves allow it.
 */
export function scenarios(
  t: Pick<VzgTrack, "speeds" | "curves" | "kmFrom" | "kmTo">,
  project: Pick<PlanProject, "source" | "curve" | "overrides" | "trains" | "cruise">,
  grades: [number, number, number][],
  stations: { km: number; name: string }[],
  caps: number[],
): Scenario[] {
  const one = (cap: number | null): Scenario => {
    const sp =
      cap === null
        ? planSpeeds(t, project.source, project.curve, project.overrides)
        : capSpeeds(
            planSpeeds(t, project.source, { ...project.curve, top: cap }, project.overrides),
            cap,
          );
    return {
      cap,
      runs: project.trains.flatMap((tr) => {
        const r = runTrain(tr, sp, grades, stations, project.cruise);
        return r ? [{ id: tr.id, total: r.total, energy: r.energy }] : [];
      }),
    };
  };
  return [one(null), ...caps.map(one)];
}

// ---- blocking times of the test trains (blocking-time theory as in lib/bf-capacity.ts)

const MU_PRESETS = new Set(["S", "R", "REX", "CJX", "WB"]);
/** the train's length, m (set, else the vehicle type's, else multiple unit or loco-hauled default) */
export const lengthOf = (tr: PlanTrain) =>
  tr.length ??
  VEHICLE_TYPES[tr.preset]?.length ??
  (MU_PRESETS.has(tr.preset) ? BLOCK_DEFAULTS.lengthMU : BLOCK_DEFAULTS.lengthLoco);

/**
 * Block boundaries, km increasing: every station (and both ends), between two stations evenly
 * spaced signals so that no block is longer than `spacing` m. `spacing` 0: the OSM main signals
 * of the direction instead (stations where a stretch has none).
 */
export function planBounds(
  stations: PlanStation[],
  kmFrom: number,
  kmTo: number,
  spacing: number,
  signals: number[] = [],
): number[] {
  const ks = [...new Set([kmFrom, kmTo, ...stations.map((s) => s.km)])]
    .filter((k) => k >= kmFrom && k <= kmTo)
    .sort((a, b) => a - b);
  const out: number[] = [];
  for (let i = 0; i + 1 < ks.length; i++) {
    const a = ks[i]!;
    const b = ks[i + 1]!;
    out.push(a);
    if (spacing > 0) {
      const n = Math.ceil(((b - a) * 1000) / spacing);
      for (let j = 1; j < n; j++) out.push(a + ((b - a) * j) / n);
    } else out.push(...signals.filter((x) => x > a + 0.05 && x < b - 0.05).sort((x, y) => x - y));
  }
  if (ks.length) out.push(ks.at(-1)!);
  return out;
}

/** the time the train's head first reaches `km` (undefined outside its run), minutes */
function firstAt(path: [number, number][], km: number, dir: 1 | -1): number | undefined {
  for (let i = 0; i < path.length; i++) {
    const [k, m] = path[i]!;
    if ((k - km) * dir < -1e-9) continue;
    if (i === 0) return Math.abs(k - km) < 1e-6 ? m : undefined;
    const [k0, m0] = path[i - 1]!;
    return k === k0 ? m : m0 + ((m - m0) * (km - k0)) / (k - k0);
  }
  return undefined;
}

export interface PlanBox {
  id: string;
  dir: 1 | -1;
  /** block km range, from < to */
  from: number;
  to: number;
  /** minutes after midnight */
  start: number;
  end: number;
  conflict?: boolean;
}

/**
 * Blocking times of a test train: per block from passing the distant signal (approach distance
 * before the block; or the departure of a stop in between) minus route setting and sight/reaction
 * time, until its tail has cleared the block, plus release time.
 */
export function planBoxes(
  run: PlanRun,
  bounds: number[],
  p: { approach: number; setup: number; release: number } = BLOCK_DEFAULTS,
): PlanBox[] {
  const { train, path, stops } = run;
  const dir: 1 | -1 = train.to > train.from ? 1 : -1;
  const b = dir > 0 ? bounds : [...bounds].reverse();
  const first = train.from;
  const last = train.to;
  const len = lengthOf(train) / 1000;
  const app = p.approach / 1000;
  const out: PlanBox[] = [];
  for (let i = 0; i + 1 < b.length; i++) {
    const x0 = b[i]!;
    const x1 = b[i + 1]!;
    if ((x1 - first) * dir <= 1e-6 || (last - x0) * dir <= 1e-6) continue;
    const xa = x0 - dir * app;
    const stop = stops.findLast(
      (s) => s.dep !== null && (s.km - xa) * dir >= -1e-6 && (x0 - s.km) * dir >= -1e-6,
    );
    const start = stop ? stop.dep! : (firstAt(path, xa, dir) ?? stops[0]!.dep!);
    const end = firstAt(path, x1 + dir * len, dir) ?? stops.at(-1)!.arr!;
    out.push({
      id: train.id,
      dir,
      from: Math.min(x0, x1),
      to: Math.max(x0, x1),
      start: start - p.setup,
      end: end + p.release,
    });
  }
  return out;
}

const overlap = (a: PlanBox, b: PlanBox) => a.start < b.end - 1e-9 && b.start < a.end - 1e-9;
const sameBlock = (a: PlanBox, b: PlanBox) =>
  Math.abs(a.from - b.from) < 1e-6 && Math.abs(a.to - b.to) < 1e-6;

/**
 * Mark conflicts: two trains in the same block at the same time; on single track also opposite
 * trains on the same stretch between two crossing stations.
 */
export function markPlanConflicts(boxes: PlanBox[], crossings: number[], single: boolean) {
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i]!;
      const b = boxes[j]!;
      if (a.id !== b.id && a.dir === b.dir && sameBlock(a, b) && overlap(a, b))
        a.conflict = b.conflict = true;
    }
  if (!single) return;
  const xs = [...crossings].sort((a, b) => a - b);
  for (let k = 0; k + 1 < xs.length; k++) {
    const [lo, hi] = [xs[k]!, xs[k + 1]!];
    const inside = boxes.filter((x) => x.from >= lo - 1e-6 && x.to <= hi + 1e-6);
    const per = new Map<string, PlanBox[]>();
    for (const x of inside) per.set(x.id, [...(per.get(x.id) ?? []), x]);
    const spans = [...per.values()].map((bs) => ({
      bs,
      dir: bs[0]!.dir,
      start: Math.min(...bs.map((x) => x.start)),
      end: Math.max(...bs.map((x) => x.end)),
    }));
    for (let i = 0; i < spans.length; i++)
      for (let j = i + 1; j < spans.length; j++) {
        const a = spans[i]!;
        const b = spans[j]!;
        if (a.dir !== b.dir && a.start < b.end && b.start < a.end)
          for (const x of [...a.bs, ...b.bs]) x.conflict = true;
      }
  }
}

export interface Headway {
  a: string;
  b: string;
  /** minutes between the two at the entry of their first common block */
  gap: number;
  /** the shortest possible gap there without conflict (only blocks, same direction) */
  min: number;
}

/** minimum headway of `b` behind `a` (same direction) over their common blocks */
export function headway(a: PlanBox[], b: PlanBox[], runA: PlanRun, runB: PlanRun) {
  const common = b.filter((y) => a.some((x) => sameBlock(x, y)));
  if (!common.length) return undefined;
  const dir = common[0]!.dir;
  const entry = dir > 0 ? common[0]!.from : common[0]!.to;
  const ta = firstAt(runA.path, entry, dir);
  const tb = firstAt(runB.path, entry, dir);
  if (ta === undefined || tb === undefined) return undefined;
  const delta = Math.max(...common.map((y) => a.find((x) => sameBlock(x, y))!.end - y.start));
  return { a: runA.train.id, b: runB.train.id, gap: tb - ta, min: tb - ta + delta };
}

/** consecutive pairs per direction (order at the first common block) and their headway */
export function headways(runs: PlanRun[], boxesOf: (r: PlanRun) => PlanBox[]): Headway[] {
  const out: Headway[] = [];
  for (const dir of [1, -1] as const) {
    const rs = runs
      .filter((r) => (r.train.to > r.train.from ? 1 : -1) === dir)
      .sort((x, y) => x.train.dep - y.train.dep);
    for (let i = 0; i + 1 < rs.length; i++) {
      const [x, y] = [rs[i]!, rs[i + 1]!];
      const h = headway(boxesOf(x), boxesOf(y), x, y);
      // whichever runs first at the common entry is the leader
      if (h && h.gap < 0) {
        const r = headway(boxesOf(y), boxesOf(x), y, x);
        if (r) out.push(r);
      } else if (h) out.push(h);
    }
  }
  return out;
}
