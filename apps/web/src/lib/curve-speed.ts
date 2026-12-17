// Curve-limited speed for the VzG chart (docs/planning-features.md, "Later"): the speed a curve
// of radius R allows with cant u and cant deficiency u_f (standard gauge 1435 mm):
//   v = √(R · (u + u_f) / 11.8)   [v km/h, R m, u and u_f mm]
// rounded down to 5 km/h and capped at the line's top speed. A theoretical upper bound from the
// curves alone (switches, level crossings, signal spacing … are not considered); the radii are
// estimated from the OSM geometry. Short rises are smoothed (smoothRises).

export interface CurveParams {
  /** cant, mm (usual maximum 160) */
  cant: number;
  /** cant deficiency, mm (130 standard, 150 with approval, ~270–300 tilting trains) */
  deficiency: number;
  /**
   * smoothing: a rise of 5 km/h counts only if the higher section is at least this many metres
   * long (a 20 km/h rise needs 4 × that); 0 = off
   */
  smooth: number;
}
export const CURVE_DEFAULTS: CurveParams = { cant: 160, deficiency: 130, smooth: 200 };

/** distance of the wheel–rail contact points, mm (standard gauge) */
const S = 1500;
const G = 9.81;
/** uncompensated lateral acceleration, m/s², of a cant deficiency u_f (mm): a_q = g · u_f / s */
export const lateralAcc = (deficiency: number) => (G * deficiency) / S;
/** cant deficiency, mm, of an uncompensated lateral acceleration a_q (m/s²) */
export const deficiencyFor = (acc: number) => (acc * S) / G;

/** speed a curve allows, km/h, rounded down to 5 */
export function curveSpeed(
  radius: number,
  p: Pick<CurveParams, "cant" | "deficiency"> = CURVE_DEFAULTS,
): number {
  if (!(radius > 0)) return 0;
  const v = Math.sqrt((radius * Math.max(0, p.cant + p.deficiency)) / 11.8);
  return Math.floor(v / 5) * 5;
}

/**
 * The curve limit along a track from `kmFrom` to `kmTo`: sections [km from, km to, km/h] in km
 * order, the top speed on straight track, min(top, curve speed) in the curves.
 */
export function curveProfile(
  curves: [number, number, number][],
  kmFrom: number,
  kmTo: number,
  top: number,
  p: CurveParams = CURVE_DEFAULTS,
): [number, number, number][] {
  const lo = Math.min(kmFrom, kmTo);
  const hi = Math.max(kmFrom, kmTo);
  const cs = curves
    .map(([a, b, r]) => [Math.max(lo, Math.min(a, b)), Math.min(hi, Math.max(a, b)), r] as const)
    .filter(([a, b]) => b > a)
    .sort((x, y) => x[0] - y[0]);
  const out: [number, number, number][] = [];
  const push = (a: number, b: number, v: number) => {
    if (b - a < 1e-6) return;
    const last = out.at(-1);
    if (last && last[2] === v && Math.abs(last[1] - a) < 1e-6) last[1] = b;
    else out.push([a, b, v]);
  };
  let at = lo;
  for (const [a, b, r] of cs) {
    const s = Math.max(a, at);
    if (s > at) push(at, s, top);
    if (b > s) push(s, b, Math.min(top, curveSpeed(r, p)));
    at = Math.max(at, b);
  }
  push(at, hi, top);
  return smoothRises(out, p.smooth);
}

/**
 * Upward steps only where they last: a section higher than its lower neighbour(s) may rise
 * 5 km/h per `per` metres of its length above the higher of those neighbours, else it is lowered
 * to that; repeated until stable (lowered sections merge with their neighbours, which may then
 * be lowered in turn).
 */
export function smoothRises(
  secs: [number, number, number][],
  per: number,
): [number, number, number][] {
  if (!(per > 0)) return secs;
  let cur = secs.map((x) => [...x] as [number, number, number]);
  for (let guard = 0; guard < 1000; guard++) {
    // merge neighbours of equal speed
    const merged: [number, number, number][] = [];
    for (const x of cur) {
      const last = merged.at(-1);
      if (last && last[2] === x[2] && Math.abs(last[1] - x[0]) < 1e-6) last[1] = x[1];
      else merged.push(x);
    }
    cur = merged;
    let changed = false;
    for (let i = 0; i < cur.length; i++) {
      const [a, b, v] = cur[i]!;
      const lower = [cur[i - 1]?.[2], cur[i + 1]?.[2]].filter(
        (n): n is number => n !== undefined && n < v,
      );
      if (!lower.length) continue;
      const base = Math.max(...lower);
      const allowed = base + Math.floor(((b - a) * 1000) / per + 1e-9) * 5;
      if (v > allowed) {
        cur[i]![2] = allowed;
        changed = true;
      }
    }
    if (!changed) break;
  }
  return cur;
}
