/**
 * Elevation profiles along the VzG tracks: sample points along a track's map geometry with their
 * km, and the track's elevation from the terrain heights there (smoothed, bridges and tunnels
 * spanned straight, simplified to gradient sections). The terrain itself comes from the caller
 * (scripts/elevation.ts: Mapterhorn tiles).
 */
import { decodePolyline } from "./geo.ts";
import type { VzgStructure, VzgTrack, VzgTrackElevation } from "./types.ts";

type Coord = [number, number];
export interface Sample {
  /** metres along the path */
  d: number;
  km: number;
  lat: number;
  lon: number;
}

const round = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d;

/** metres between two points (local equirectangular) */
function dist(a: Coord, b: Coord): number {
  const kx = 111320 * Math.cos((((a[0] + b[0]) / 2) * Math.PI) / 180);
  return Math.hypot((b[0] - a[0]) * 110540, (b[1] - a[1]) * kx);
}

/**
 * points every `stepM` metres along the track's map geometry, with their km: from the whole-km
 * posts (on the path), linear in between and towards the ends (kmFrom/kmTo)
 */
export function trackSamples(tr: VzgTrack, stepM = 20): Sample[] {
  const pts: Coord[] = [];
  for (const s of tr.geo?.segments ?? [])
    for (const p of decodePolyline(s.line)) {
      const q = pts.at(-1);
      if (!q || q[0] !== p[0] || q[1] !== p[1]) pts.push(p);
    }
  if (pts.length < 2) return [];
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1]! + dist(pts[i - 1]!, pts[i]!));
  const total = cum.at(-1)!;
  // anchors (distance along the path, km): each post at its nearest foot on the path
  const anchors: [number, number][] = [];
  for (const [km, la, lo] of tr.geo?.posts ?? []) {
    let best = Infinity;
    let at = 0;
    for (let i = 0; i + 1 < pts.length; i++) {
      const [a, b] = [pts[i]!, pts[i + 1]!];
      const kx = Math.cos((la * Math.PI) / 180);
      const ax = (a[1] - lo) * kx;
      const ay = a[0] - la;
      const dx = (b[1] - a[1]) * kx;
      const dy = b[0] - a[0];
      const f = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1e-18)));
      const d = Math.hypot(ax + f * dx, ay + f * dy) * 110540;
      if (d < best) {
        best = d;
        at = cum[i]! + f * (cum[i + 1]! - cum[i]!);
      }
    }
    if (best < 30) anchors.push([at, km]);
  }
  anchors.sort((x, y) => x[0] - y[0]);
  // the path's ends: kmFrom/kmTo, in the direction the posts run (increasing without posts)
  const up = anchors.length < 2 || anchors.at(-1)![1] >= anchors[0]![1];
  const [k0, k1] = up ? [tr.kmFrom, tr.kmTo] : [tr.kmTo, tr.kmFrom];
  if (!anchors.length || anchors[0]![0] > 1) anchors.unshift([0, k0]);
  if (anchors.at(-1)![0] < total - 1) anchors.push([total, k1]);
  const kmAt = (d: number) => {
    let j = 1;
    while (j < anchors.length - 1 && anchors[j]![0] < d) j++;
    const [a, b] = [anchors[j - 1]!, anchors[j] ?? anchors[j - 1]!];
    return b[0] === a[0] ? a[1] : a[1] + ((d - a[0]) / (b[0] - a[0])) * (b[1] - a[1]);
  };
  const out: Sample[] = [];
  const n = Math.max(1, Math.round(total / stepM));
  let i = 0;
  for (let s = 0; s <= n; s++) {
    const d = (s / n) * total;
    while (i < pts.length - 2 && cum[i + 1]! < d) i++;
    const f = (d - cum[i]!) / (cum[i + 1]! - cum[i]! || 1);
    const [a, b] = [pts[i]!, pts[i + 1]!];
    out.push({
      d: round(d, 1),
      km: round(kmAt(d), 4),
      lat: a[0] + f * (b[0] - a[0]),
      lon: a[1] + f * (b[1] - a[1]),
    });
  }
  return out;
}

/** Douglas–Peucker on plane points (x, y in the same unit): vertical distance to the chord */
export function douglasPeucker(pts: Coord[], tol: number): Coord[] {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, ay] = pts[a]!;
    const [bx, by] = pts[b]!;
    let best = -1;
    let dmax = tol;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = pts[i]!;
      const d = Math.abs(py - (bx === ax ? ay : ay + ((px - ax) / (bx - ax)) * (by - ay)));
      if (d > dmax) {
        dmax = d;
        best = i;
      }
    }
    if (best >= 0) {
      keep[best] = 1;
      stack.push([a, best], [best, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

/**
 * robust local linear regression (LOESS: tricube weights within ±`h`, widened to at least the
 * `k` nearest points, then bisquare reweighting of outliers): smoothed values of `y` at the
 * positions `x` (ascending)
 */
export function loess(x: number[], y: number[], h: number, k = 20, iterations = 2): number[] {
  const n = x.length;
  const robust = new Float64Array(n).fill(1);
  let fit = new Float64Array(n);
  // bandwidth per point: h, or the distance to the k-th nearest point if farther
  const bw = new Float64Array(n);
  {
    let lo = 0;
    for (let i = 0; i < n; i++) {
      const xi = x[i]!;
      // window [lo, lo + k) of the k nearest: slide right while that is closer
      while (lo + k < n && x[lo + k]! - xi < xi - x[lo]!) lo++;
      const far = Math.max(xi - x[lo]!, x[Math.min(n, lo + k) - 1]! - xi);
      bw[i] = Math.max(h, far * 1.001);
    }
  }
  for (let it = 0; it <= iterations; it++) {
    fit = new Float64Array(n);
    let lo = 0;
    for (let i = 0; i < n; i++) {
      const xi = x[i]!;
      const hi_ = bw[i]!;
      while (x[lo]! < xi - hi_) lo++;
      let sw = 0;
      let sx = 0;
      let sy = 0;
      let sxx = 0;
      let sxy = 0;
      // lo only moves right for equal bandwidths: rescan from the left edge of this window
      let j = lo;
      while (j > 0 && x[j - 1]! >= xi - hi_) j--;
      for (; j < n && x[j]! <= xi + hi_; j++) {
        const u = Math.abs(x[j]! - xi) / hi_;
        const w = (1 - u * u * u) ** 3 * robust[j]!;
        const dx = x[j]! - xi;
        sw += w;
        sx += w * dx;
        sy += w * y[j]!;
        sxx += w * dx * dx;
        sxy += w * dx * y[j]!;
      }
      const det = sw * sxx - sx * sx;
      // the fitted line's value at xi (its intercept); a plain weighted mean if degenerate
      fit[i] =
        sw <= 0 ? y[i]! : Math.abs(det) > 1e-9 * sw * sw ? (sy * sxx - sx * sxy) / det : sy / sw;
    }
    if (it === iterations) break;
    const res = y.map((v, i) => Math.abs(v - fit[i]!));
    // (at least 0.5: noise-free stretches would otherwise make every residual an outlier)
    const mad = Math.max(0.5, [...res].sort((a, b) => a - b)[n >> 1]!);
    for (let i = 0; i < n; i++) {
      const u = res[i]! / (6 * mad);
      robust[i] = u < 1 ? (1 - u * u) ** 2 : 0;
    }
  }
  return [...fit];
}

/**
 * the elevation of one track from the terrain at its samples (`ground`, NaN where unknown):
 * terrain series every `step` km and the track's gradient sections
 */
export function trackElevation(
  track: string,
  samples: Sample[],
  ground: number[],
  structures: VzgStructure[] = [],
  opts: { tolM?: number; h?: number } = {},
): VzgTrackElevation | undefined {
  // samples with a height, in path order
  const s = samples
    .map((p, i) => ({ d: p.d, km: p.km, g: ground[i]! }))
    .filter((p) => Number.isFinite(p.g));
  if (s.length < 2) return undefined;
  // the track leaves the terrain on bridges and in tunnels (and their approaches: abutments,
  // portal cuttings)
  const free = s.filter(
    (p) =>
      !structures.some(
        (st) =>
          p.km >= st.kmFrom - (st.kind === "tunnel" ? 0.06 : 0.03) &&
          p.km <= st.kmTo + (st.kind === "tunnel" ? 0.06 : 0.03),
      ),
  );
  const base = free.length >= 2 ? free : s;
  // on the ground: smoothed (cuttings, embankments, DEM noise along hillsides)
  const fd = base.map((p) => p.d);
  const smooth = loess(
    fd,
    base.map((p) => p.g),
    opts.h ?? 600,
  );
  // everywhere: linear between the nearest smoothed samples (straight over bridges, tunnels)
  let j = 0;
  const rail = s.map((p) => {
    while (j < fd.length - 1 && fd[j + 1]! <= p.d) j++;
    if (p.d <= fd[0]!) return smooth[0]!;
    if (j >= fd.length - 1) return smooth.at(-1)!;
    const f = (p.d - fd[j]!) / (fd[j + 1]! - fd[j]! || 1);
    return smooth[j]! + f * (smooth[j + 1]! - smooth[j]!);
  });
  // gradient sections: Douglas–Peucker in (m along, m up); km increasing
  const kmOf = new Map(s.map((p) => [p.d, p.km]));
  let railOut = douglasPeucker(
    s.map((p, i) => [p.d, rail[i]!] as Coord),
    opts.tolM ?? 1.5,
  ).map(([d, e]) => [round(kmOf.get(d)!, 3), round(e, 1)] as [number, number]);
  if (railOut.length > 1 && railOut[0]![0] > railOut.at(-1)![0]) railOut = railOut.reverse();
  // terrain every `step` km (≤ ~1500 values): the mean of the samples around it
  const byKm = [...s].sort((a, b) => a.km - b.km);
  const km = byKm.map((p) => p.km);
  const g = byKm.map((p) => p.g);
  const kmLo = km[0]!;
  const kmHi = km.at(-1)!;
  const span = kmHi - kmLo;
  const step = span <= 150 ? 0.1 : span <= 300 ? 0.2 : 0.5;
  const from = round(Math.ceil(kmLo / step) * step, 3);
  const n = Math.floor((kmHi - from) / step + 1e-9) + 1;
  const series: number[] = [];
  let lo = 0;
  for (let i = 0; i < n; i++) {
    const c = from + i * step;
    while (lo < km.length - 1 && km[lo]! < c - step / 2) lo++;
    let sum = 0;
    let cnt = 0;
    for (let k = lo; k < km.length && km[k]! <= c + step / 2; k++) {
      sum += g[k]!;
      cnt++;
    }
    series.push(cnt ? Math.round(sum / cnt) : Number.NaN);
  }
  // gaps (no sample near a km): from the neighbours
  for (let i = 0; i < series.length; i++)
    if (!Number.isFinite(series[i])) series[i] = series[i - 1] ?? series.find(Number.isFinite)!;
  return { track, from, step, ground: series, rail: railOut };
}

/** gradient sections of a track profile: [kmFrom, kmTo, ‰ towards increasing km] */
export function gradients(rail: [number, number][]): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (let i = 1; i < rail.length; i++) {
    const [[k0, e0], [k1, e1]] = [rail[i - 1]!, rail[i]!];
    if (k1 > k0) out.push([k0, k1, (e1 - e0) / (k1 - k0)]);
  }
  return out;
}

/** elevation of the track profile at a km (linear between the vertices; ends held) */
export function railAt(rail: [number, number][], km: number): number | undefined {
  if (!rail.length) return undefined;
  if (km <= rail[0]![0]) return rail[0]![1];
  for (let i = 1; i < rail.length; i++) {
    const [[k0, e0], [k1, e1]] = [rail[i - 1]!, rail[i]!];
    if (km <= k1) return k1 > k0 ? e0 + ((km - k0) / (k1 - k0)) * (e1 - e0) : e1;
  }
  return rail.at(-1)![1];
}

export interface ElevationSummary {
  /** highest and lowest point of the track: [km, m] */
  top: [number, number];
  bottom: [number, number];
  /** steepest gradient section of at least `minKm` (‰, sign towards increasing km) */
  steepest?: [number, number, number];
  /** total rise and fall towards increasing km (m) */
  up: number;
  down: number;
}
export function elevationSummary(rail: [number, number][], minKm = 0.3): ElevationSummary {
  let top = rail[0]!;
  let bottom = rail[0]!;
  let up = 0;
  let down = 0;
  for (let i = 0; i < rail.length; i++) {
    const p = rail[i]!;
    if (p[1] > top[1]) top = p;
    if (p[1] < bottom[1]) bottom = p;
    if (i) {
      const d = p[1] - rail[i - 1]![1];
      if (d > 0) up += d;
      else down -= d;
    }
  }
  const steepest = gradients(rail)
    .filter((g) => g[1] - g[0] >= minKm)
    .reduce<[number, number, number] | undefined>(
      (a, g) => (!a || Math.abs(g[2]) > Math.abs(a[2]) ? g : a),
      undefined,
    );
  return { top, bottom, ...(steepest ? { steepest } : {}), up, down };
}
