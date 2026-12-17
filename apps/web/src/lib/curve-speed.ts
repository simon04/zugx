// Curve-limited speed for the VzG chart (docs/planning-features.md, "Later"): the speed a curve
// of radius R allows with cant u and cant deficiency u_f (standard gauge 1435 mm):
//   v = √(R · (u + u_f) / 11.8)   [v km/h, R m, u and u_f mm]
// rounded down to 5 km/h and capped at the line's top speed. A theoretical upper bound from the
// curves alone (switches, level crossings, signal spacing … are not considered); the radii are
// estimated from the OSM geometry.

export interface CurveParams {
  /** cant, mm (usual maximum 160) */
  cant: number;
  /** cant deficiency, mm (130 standard, 150 with approval, ~270–300 tilting trains) */
  deficiency: number;
}
export const CURVE_DEFAULTS: CurveParams = { cant: 160, deficiency: 130 };

/** speed a curve allows, km/h, rounded down to 5 */
export function curveSpeed(radius: number, p: CurveParams = CURVE_DEFAULTS): number {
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
  return out;
}
