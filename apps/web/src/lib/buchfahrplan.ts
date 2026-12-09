// Buchfahrplan (driver's timetable): where a train is between its stops. A minimum running-time
// profile along the line (permitted speeds, the train's top speed, accelerating from and braking
// to every stop), stretched per stop-to-stop section to the timetable (or the realtime forecast):
// the times it passes the stations in between and its position at any moment.

/** speed sections [kmFrom, kmTo, km/h towards increasing km, km/h towards decreasing] */
export type SpeedSection = [number, number, number | null, number | null];

export interface RunStop {
  km: number;
  /** arrival / departure, epoch ms (the first stop has no arrival, the last no departure) */
  arr?: number;
  dep?: number;
}

export interface RunProfile {
  /** km at every sample, in the direction of travel */
  km: number[];
  /** minimum running time from the first sample, s */
  t: number[];
  /** modelled speed, km/h */
  v: number[];
}

const STEP = 0.05; // km
const ACCEL = 0.35; // m/s², a loaded passenger train on the climb
const BRAKE = 0.5; // m/s², service braking

/** permitted km/h at a km in the direction of travel (unknown: the last known one) */
function limits(speeds: SpeedSection[], kms: number[], increasing: boolean): number[] {
  const secs = [...speeds].sort((a, b) => a[0] - b[0]);
  let last = 80;
  return kms.map((k) => {
    const s = secs.find((x) => k >= x[0] - 1e-9 && k <= x[1] + 1e-9);
    const v = s ? (increasing ? (s[2] ?? s[3]) : (s[3] ?? s[2])) : null;
    if (v) last = v;
    return last;
  });
}

/**
 * the profile from `from` to `to` km (either way round): every `STEP` km the speed the train can
 * run (forward pass: accelerating, backward pass: braking for limits and stops) and the time
 */
export function runProfile(
  speeds: SpeedSection[],
  from: number,
  to: number,
  stopKms: number[],
  vmax = 160,
): RunProfile {
  const dir = to >= from ? 1 : -1;
  const n = Math.max(1, Math.round(Math.abs(to - from) / STEP));
  const km = Array.from({ length: n + 1 }, (_, i) => from + dir * i * STEP);
  const lim = limits(speeds, km, dir > 0).map((v) => Math.min(v, vmax) / 3.6);
  for (const s of stopKms) {
    const i = Math.round(Math.abs(s - from) / STEP);
    if (i >= 0 && i <= n) lim[i] = 0;
  }
  const ds = STEP * 1000;
  const v = [...lim];
  for (let i = 1; i <= n; i++) v[i] = Math.min(v[i]!, Math.sqrt(v[i - 1]! ** 2 + 2 * ACCEL * ds));
  for (let i = n - 1; i >= 0; i--)
    v[i] = Math.min(v[i]!, Math.sqrt(v[i + 1]! ** 2 + 2 * BRAKE * ds));
  const t = [0];
  for (let i = 1; i <= n; i++) t.push(t[i - 1]! + ds / Math.max(0.5, (v[i - 1]! + v[i]!) / 2));
  return { km, t, v: v.map((x) => x * 3.6) };
}

/** timetable times along the profile: time at a km, km (and modelled speed) at a time */
export function runTimes(p: RunProfile, stops: RunStop[]) {
  const from = p.km[0]!;
  const n = p.km.length - 1;
  const idx = (km: number) => Math.min(n, Math.max(0, Math.round(Math.abs(km - from) / STEP)));
  const arrOf = (s: RunStop) => s.arr ?? s.dep!;
  const depOf = (s: RunStop) => s.dep ?? s.arr!;

  /** the time the train is at `km` (passing, or departing from a stop there), epoch ms */
  function timeAt(km: number): number | undefined {
    const i = idx(km);
    for (let k = 0; k + 1 < stops.length; k++) {
      const a = idx(stops[k]!.km);
      const b = idx(stops[k + 1]!.km);
      if (i < a || i > b) continue;
      const t0 = depOf(stops[k]!);
      const t1 = arrOf(stops[k + 1]!);
      const f = p.t[b]! > p.t[a]! ? (p.t[i]! - p.t[a]!) / (p.t[b]! - p.t[a]!) : 0;
      return t0 + f * (t1 - t0);
    }
    return undefined;
  }

  /** where the train is at `time`: km and modelled km/h (undefined: not on this stretch) */
  function at(time: number): { km: number; v: number; stopped: boolean } | undefined {
    for (let k = 0; k < stops.length; k++) {
      const s = stops[k]!;
      if (time >= arrOf(s) && time <= depOf(s)) return { km: s.km, v: 0, stopped: true };
      const next = stops[k + 1];
      if (!next || time < depOf(s) || time > arrOf(next)) continue;
      const a = idx(s.km);
      const b = idx(next.km);
      const f = (time - depOf(s)) / Math.max(1, arrOf(next) - depOf(s));
      const target = p.t[a]! + f * (p.t[b]! - p.t[a]!);
      let lo = a;
      let hi = b;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (p.t[mid]! <= target) lo = mid;
        else hi = mid;
      }
      const g = p.t[hi]! > p.t[lo]! ? (target - p.t[lo]!) / (p.t[hi]! - p.t[lo]!) : 0;
      return {
        km: p.km[lo]! + g * (p.km[hi]! - p.km[lo]!),
        v: p.v[lo]! + g * (p.v[hi]! - p.v[lo]!),
        stopped: false,
      };
    }
    return undefined;
  }

  return { timeAt, at };
}
