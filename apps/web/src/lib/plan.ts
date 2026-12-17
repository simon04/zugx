// Planning view (/planung): a VzG line with a chosen speed profile — the VzG from OpenStreetMap,
// the theoretical one from the curves (lib/curve-speed.ts), the lower of both — plus manual
// overrides, and test trains with an adjustable vehicle run over it (@zugx/vzg/dynamics, with the
// gradients of the elevation profile). Kept in the browser only. See docs/planning-features.md.
import type { VzgTrack, VzgTrackElevation } from "@zugx/vzg";
import { kWh, VEHICLES, type Vehicle } from "@zugx/vzg/dynamics";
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
  /** minutes at intermediate stops */
  dwell: number;
  /** running-time supplement, % */
  supplement: number;
  color: string;
}

export interface PlanProject {
  line: string;
  track: string;
  source: SpeedSource;
  curve: CurveParams & { top: number | null };
  /** manual speed sections [km from, km to, km/h], both directions, over the source */
  overrides: [number, number, number][];
  trains: PlanTrain[];
  /** line top speeds to compare (speed-cap scenarios), km/h */
  caps: number[];
  /** minimum cruise time between accelerating and braking, s (0 = off) */
  cruise: number;
}

export const PRESETS = Object.keys(VEHICLES);
export const COLORS = ["#c8102e", "#2563eb", "#059669", "#d97706", "#7c3aed", "#0891b2"];

export function newProject(line = "", track = "1"): PlanProject {
  return {
    line,
    track,
    source: "osm",
    curve: { ...CURVE_DEFAULTS, top: null },
    overrides: [],
    trains: [],
    caps: [80, 100, 120, 160],
    cruise: 30,
  };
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
export const massOf = (tr: PlanTrain) => tr.veh.mass ?? VEHICLES[tr.preset]?.mass ?? 150;

/** the stations and halts of the track, km order */
export function stationsOf(t: Pick<VzgTrack, "points">): { km: number; name: string }[] {
  const seen = new Set<string>();
  return t.points
    .filter((p) => (p.kind === "station" || p.kind === "halt") && p.label)
    .filter((p) => !seen.has(p.label!) && !!seen.add(p.label!))
    .map((p) => ({ km: p.km, name: p.label! }))
    .sort((a, b) => a.km - b.km);
}

/**
 * A test train over the planning profile: the fastest run between its stops (vehicle, permitted
 * speeds, gradients), each stop-to-stop section stretched by the supplement, dwell at the stops.
 */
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
  const mids = train.allStops ? stations.filter((s) => between(s.km)) : [];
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
