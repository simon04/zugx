/**
 * Traffic density: trains per day on each 1-km section of the VzG lines. Every trip of the day
 * is sampled along its GTFS shape every 500 m; a sample counts for the nearest km section (between
 * two km posts of a VzG line) within 400 m. Each trip counts once per section.
 */
import type { VzgLine } from "@zugx/vzg";
import type { Shape, Trip } from "./gtfs.ts";
import { detectTakt, mod } from "./takt.ts";

type Coord = [number, number];
interface Section {
  line: string;
  /** km of the post where the section starts (whole km) */
  km: number;
  a: Coord;
  b: Coord;
}

const KM_LAT = 111.32;

/** distance (km) from p to the segment a–b, local equirectangular */
function segDist(p: Coord, a: Coord, b: Coord, kx: number): number {
  const ax = a[1] * kx;
  const ay = a[0];
  const bx = b[1] * kx;
  const by = b[0];
  const px = p[1] * kx;
  const py = p[0];
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy || 1e-12;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy)) * KM_LAT;
}

export interface Density {
  /** reference day */
  day: string;
  /**
   * per line: section start km → trains on the day; the basic interval there (minutes, 06–20 h,
   * the busier direction; 0 = none) and, where both directions run at that interval, the
   * symmetry minute (the axis nearest to the full hour, minute 0–59; -1 = none)
   */
  lines: { id: string; km: number[]; n: number[]; takt?: number[]; sym?: number[] }[];
}

/** a trip's time (minutes) at a distance along its shape (metres), from its stop times */
function timeAlong(trip: Trip): ((m: number) => number | undefined) | undefined {
  const pts = trip.stops.filter((s) => Number.isFinite(s.dist));
  if (pts.length < 2) return undefined;
  return (m) => {
    for (let k = 1; k < pts.length; k++) {
      const a = pts[k - 1]!;
      const b = pts[k]!;
      if (m < a.dist || m > b.dist) continue;
      const f = b.dist > a.dist ? (m - a.dist) / (b.dist - a.dist) : 0;
      return a.dep + f * (b.arr - a.dep);
    }
    return undefined;
  };
}

export function trafficDensity(
  lines: VzgLine[],
  trips: Trip[],
  shapes: Map<string, Shape>,
  day: string,
  maxKm = 0.4,
  stepKm = 0.5,
): Density {
  // km sections from consecutive whole-km posts of each line's first track, in a 0.02° grid
  const grid = new Map<number, Section[]>();
  // a cell's number (row and column of 0.02°: |row| ≤ 4500, |column| ≤ 9000)
  const key = (i: number, j: number) => (i + 5000) * 20000 + (j + 10000);
  const cell = (la: number, lo: number) => key(Math.floor(la / 0.02), Math.floor(lo / 0.02));
  for (const l of lines) {
    const posts = l.tracks[0]?.geo?.posts ?? [];
    for (let i = 1; i < posts.length; i++) {
      const [k0, la0, lo0] = posts[i - 1]!;
      const [k1, la1, lo1] = posts[i]!;
      if (Math.abs(k1 - k0) !== 1) continue;
      const s: Section = { line: l.id, km: Math.min(k0, k1), a: [la0, lo0], b: [la1, lo1] };
      const cells = new Set([cell(la0, lo0), cell(la1, lo1)]);
      for (const c of cells) {
        const list = grid.get(c) ?? [];
        list.push(s);
        grid.set(c, list);
      }
    }
  }
  const near = (p: Coord): Section | undefined => {
    const kx = Math.cos((p[0] * Math.PI) / 180);
    const ci = Math.floor(p[0] / 0.02);
    const cj = Math.floor(p[1] / 0.02);
    let best: Section | undefined;
    let dmin = maxKm;
    for (let i = ci - 1; i <= ci + 1; i++)
      for (let j = cj - 1; j <= cj + 1; j++)
        for (const s of grid.get(key(i, j)) ?? []) {
          const d = segDist(p, s.a, s.b, kx);
          if (d < dmin) {
            dmin = d;
            best = s;
          }
        }
    return best;
  };
  /**
   * a shape resampled every stepKm along its polyline: the samples near a section (point index,
   * fraction of the segment before it, section key), in order; the same for every trip on it
   */
  const sampled = new Map<Shape, { i: number; f: number; sec: Section; key: string }[]>();
  const samplesOf = (sh: Shape) => {
    let out = sampled.get(sh);
    if (out) return out;
    out = [];
    let carry = 0;
    for (let i = 1; i < sh.lat.length; i++) {
      const a: Coord = [sh.lat[i - 1]!, sh.lon[i - 1]!];
      const b: Coord = [sh.lat[i]!, sh.lon[i]!];
      const kx = Math.cos((a[0] * Math.PI) / 180);
      const len = Math.hypot((b[0] - a[0]) * KM_LAT, (b[1] - a[1]) * KM_LAT * kx);
      for (let s = carry; s < len; s += stepKm) {
        const f = len ? s / len : 0;
        const sec = near([a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1])]);
        if (sec) out.push({ i, f, sec, key: `${sec.line}@${sec.km}` });
      }
      carry = (((carry - len) % stepKm) + stepKm) % stepKm;
    }
    sampled.set(sh, out);
    return out;
  };
  const counts = new Map<string, number>();
  /** section → passing times (minutes) towards increasing / decreasing km */
  const times = new Map<string, [number[], number[]]>();
  for (const trip of trips) {
    const sh = trip.shape ? shapes.get(trip.shape) : undefined;
    if (!sh || sh.lat.length < 2) continue;
    const hit = new Set<string>();
    const timeAt = timeAlong(trip);
    /** first time at each section, in the order passed */
    const passed: { line: string; km: number; t: number }[] = [];
    for (const { i, f, sec, key } of samplesOf(sh)) {
      if (!hit.has(key) && timeAt) {
        const m = sh.dist[i - 1]! + f * (sh.dist[i]! - sh.dist[i - 1]!);
        const t = Number.isFinite(m) ? timeAt(m) : undefined;
        if (t !== undefined) passed.push({ line: sec.line, km: sec.km, t });
      }
      hit.add(key);
    }
    for (const k of hit) counts.set(k, (counts.get(k) ?? 0) + 1);
    // direction on each line: from the next (or previous) section passed on the same line
    for (let q = 0; q < passed.length; q++) {
      const p = passed[q]!;
      const o =
        passed.slice(q + 1).find((x) => x.line === p.line) ??
        passed.slice(0, q).findLast((x) => x.line === p.line);
      if (!o || o.km === p.km) continue;
      const up = (o.km - p.km) * (o.t - p.t) > 0;
      const key = `${p.line}@${p.km}`;
      let tt = times.get(key);
      if (!tt) times.set(key, (tt = [[], []]));
      tt[up ? 0 : 1].push(p.t);
    }
  }
  /** basic interval and symmetry minute of a section */
  const taktAt = (key: string): [number, number] => {
    const tt = times.get(key);
    if (!tt) return [0, -1];
    const [u, d] = tt.map((x) => detectTakt(x));
    const main = tt[0].length >= tt[1].length ? u! : d!;
    const T = main.takt ?? 0;
    if (!T || u!.takt !== T || d!.takt !== T) return [T, -1];
    // the symmetry axis repeats every T/2: as the minute of the hour nearest to :00 (59, 0, 1 …)
    const m = mod((u!.phase + d!.phase) / 2, T / 2);
    const cands = Array.from({ length: Math.ceil(120 / T) }, (_, k) => mod(m + (k * T) / 2, 60));
    const best = cands.reduce((a, b) => (Math.min(b, 60 - b) < Math.min(a, 60 - a) ? b : a));
    return [T, Math.round(best) % 60];
  };
  const byLine = new Map<string, [number, number][]>();
  for (const [k, n] of counts) {
    const [id, km] = k.split("@") as [string, string];
    const list = byLine.get(id) ?? [];
    list.push([Number(km), n]);
    byLine.set(id, list);
  }
  return {
    day,
    lines: [...byLine]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([id, list]) => {
        list.sort((x, y) => x[0] - y[0]);
        const tk = list.map(([km]) => taktAt(`${id}@${km}`));
        return {
          id,
          km: list.map((x) => x[0]),
          n: list.map((x) => x[1]),
          takt: tk.map((x) => x[0]),
          sym: tk.map((x) => x[1]),
        };
      }),
  };
}
