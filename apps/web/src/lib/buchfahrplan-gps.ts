// GPS on the Buchfahrplan: a phone's position fixes projected onto the train's route. Each line's
// map geometry (Google polylines, ~10 m, in path order) gets a km at every vertex, anchored at the
// whole-km posts and interpolated by the distance along the geometry in between; a fix is then
// the nearest point on it.
import { decodePolyline } from "@zugx/vzg/geo";

export interface KmLine {
  pts: [number, number][];
  /** line km at every vertex */
  km: number[];
}

const R = 6371_000;
function meters(a: [number, number], b: [number, number]) {
  const dy = ((b[0] - a[0]) * Math.PI * R) / 180;
  const dx = ((b[1] - a[1]) * Math.PI * R * Math.cos((a[0] * Math.PI) / 180)) / 180;
  return Math.hypot(dx, dy);
}

/** the geometry with a km per vertex (undefined without geometry or posts) */
export function kmLine(geo?: {
  segments: { line: string }[];
  posts: [number, number, number][];
}): KmLine | undefined {
  if (!geo?.segments.length || geo.posts.length < 2) return undefined;
  const pts: [number, number][] = [];
  for (const s of geo.segments)
    for (const p of decodePolyline(s.line)) {
      const last = pts.at(-1);
      if (!last || last[0] !== p[0] || last[1] !== p[1]) pts.push(p);
    }
  if (pts.length < 2) return undefined;
  const d = [0];
  for (let i = 1; i < pts.length; i++) d.push(d[i - 1]! + meters(pts[i - 1]!, pts[i]!));
  // each post at its nearest vertex, in path order (posts are in path order, km rising or falling)
  const anchors: { d: number; km: number }[] = [];
  let from = 0;
  for (const [km, lat, lon] of geo.posts) {
    let best = -1;
    let bd = Infinity;
    for (let i = from; i < pts.length; i++) {
      const m = meters(pts[i]!, [lat, lon]);
      if (m < bd) {
        bd = m;
        best = i;
      }
      // far past the post along the path: stop looking
      if (best >= 0 && d[i]! - d[best]! > 3000) break;
    }
    if (best < 0 || bd > 200) continue;
    if (anchors.length && d[best]! <= anchors.at(-1)!.d) continue;
    anchors.push({ d: d[best]!, km });
    from = best;
  }
  if (anchors.length < 2) return undefined;
  // km between the anchors by distance; beyond them at the first/last section's rate
  const km = d.map((x) => {
    let k = anchors.findIndex((a) => a.d >= x);
    if (k <= 0) k = k === 0 ? 1 : anchors.length - 1;
    const a = anchors[k - 1]!;
    const b = anchors[k]!;
    return a.km + ((x - a.d) / Math.max(1, b.d - a.d)) * (b.km - a.km);
  });
  return { pts, km };
}

/** the nearest point on the line: its km and the distance (m) */
export function project(l: KmLine, lat: number, lon: number): { km: number; dist: number } {
  const cos = Math.cos((lat * Math.PI) / 180);
  const xy = (p: [number, number]) => [
    ((p[1] - lon) * Math.PI * R * cos) / 180,
    ((p[0] - lat) * Math.PI * R) / 180,
  ];
  let best = { km: l.km[0]!, dist: Infinity };
  for (let i = 0; i + 1 < l.pts.length; i++) {
    const [ax, ay] = xy(l.pts[i]!);
    const [bx, by] = xy(l.pts[i + 1]!);
    const dx = bx! - ax!;
    const dy = by! - ay!;
    const len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, -(ax! * dx + ay! * dy) / len2)) : 0;
    const dist = Math.hypot(ax! + t * dx, ay! + t * dy);
    if (dist < best.dist) best = { km: l.km[i]! + t * (l.km[i + 1]! - l.km[i]!), dist };
  }
  return best;
}
