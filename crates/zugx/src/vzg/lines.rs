//! From the OSM extract to VzG lines (ported from packages/vzg/src/lines.ts, removed; the output
//! is byte-identical): chain the ways of one track into an ordered path, fit kilometres
//! (chainage) to OSM `railway:position` values, derive speed sections per direction, curve radii
//! and operating points.

use super::polyline::{encode, simplify};
use super::*;
use crate::geo::dist_km;
use crate::js::{self, Re, ord, round_to};
use rustc_hash::{FxHashMap, FxHashSet};

fn round(x: f64) -> f64 {
    round_to(x, 3)
}

/// Math.min / Math.max of two (NaN wins)
fn jmin(a: f64, b: f64) -> f64 {
    if a.is_nan() || b.is_nan() {
        f64::NAN
    } else {
        a.min(b)
    }
}
fn jmax(a: f64, b: f64) -> f64 {
    if a.is_nan() || b.is_nan() {
        f64::NAN
    } else {
        a.max(b)
    }
}

fn is_digits(s: &str) -> bool {
    !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit())
}

/// `\d+(?:\.\d+)?`
fn is_decimal(s: &str) -> bool {
    match s.split_once('.') {
        Some((a, b)) => is_digits(a) && is_digits(b),
        None => is_digits(s),
    }
}

/// "35.129", "35,129", "35.1+20" (ÖBB: km + m) → km; None if not parseable
pub fn parse_position(v: Option<&str>) -> Option<f64> {
    let v = v.filter(|v| !v.is_empty())?;
    let s = js::trim(v.split(';').next().unwrap()).replacen(',', ".", 1);
    if let Some((a, b)) = s.split_once('+')
        && is_decimal(a.strip_prefix('-').unwrap_or(a))
        && is_digits(b)
    {
        return Some(js::number(a) + js::number(b) / 1000.0);
    }
    let n = js::number(&s);
    n.is_finite().then_some(n)
}

/// "100", "100 km/h" → 100; "60 mph" → 97; else None
pub fn parse_speed(v: Option<&str>) -> Option<f64> {
    let v = v.filter(|v| !v.is_empty())?;
    let s = js::trim(v.split(';').next().unwrap());
    let n = s.bytes().take_while(u8::is_ascii_digit).count();
    if n == 0 {
        return None;
    }
    let mut end = n;
    let b = s.as_bytes();
    if b.get(n) == Some(&b'.') {
        let f = s[n + 1..].bytes().take_while(u8::is_ascii_digit).count();
        if f > 0 {
            end = n + 1 + f;
        }
    }
    let unit = s[end..].trim_start_matches(js::is_space);
    let factor = match unit {
        "" | "km/h" => 1.0,
        "mph" => 1.609344,
        _ => return None,
    };
    Some(crate::js_round(js::number(&s[..end]) * factor))
}

/// OSM `ele` ("582", "582 m", "582.5") → metres
fn parse_ele(v: Option<&str>) -> Option<f64> {
    let n = v
        .filter(|v| !v.is_empty())
        .map_or(f64::NAN, |v| js::parse_float(&v.replacen(',', ".", 1)));
    n.is_finite().then(|| crate::js_round(n))
}

fn position(t: &Tags) -> Option<f64> {
    parse_position(
        t.get("railway:position:exact")
            .or_else(|| t.get("railway:position"))
            .map(String::as_str),
    )
}

#[derive(Clone, Copy)]
struct Anchor {
    s: f64,
    km: f64,
}

/// kilometres along a path from (distance along path, OSM km) anchors
pub struct Chainage {
    best: Vec<Anchor>,
    dir: f64,
}

impl Chainage {
    fn fit(anchors: &[Anchor]) -> Option<Chainage> {
        if anchors.len() < 2 {
            return None;
        }
        let mut sorted = anchors.to_vec();
        sorted.sort_by(|a, b| ord(a.s - b.s));
        let inc = lms(&sorted, 1.0);
        let dec = lms(&sorted, -1.0);
        let (best, dir) = if inc.len() >= dec.len() {
            (inc, 1.0)
        } else {
            (dec, -1.0)
        };
        if best.len() < 2 {
            return None;
        }
        Some(Chainage { best, dir })
    }
    fn at(&self, s: f64) -> f64 {
        let b = &self.best;
        let (first, last) = (b[0], b[b.len() - 1]);
        if s <= first.s {
            return first.km + self.dir * (s - first.s);
        }
        if s >= last.s {
            return last.km + self.dir * (s - last.s);
        }
        let mut i = 1;
        while b[i].s < s {
            i += 1;
        }
        let (a, c) = (b[i - 1], b[i]);
        let d = c.s - a.s;
        a.km + ((s - a.s) / if d == 0.0 || d.is_nan() { 1.0 } else { d }) * (c.km - a.km)
    }
}

/// longest subsequence with km strictly monotonic in `dir` and plausible steps
fn lms(xs: &[Anchor], dir: f64) -> Vec<Anchor> {
    let mut len = vec![1usize; xs.len()];
    let mut prev = vec![-1isize; xs.len()];
    for i in 0..xs.len() {
        for j in 0..i {
            if dir * (xs[i].km - xs[j].km) > 0.0
                && (xs[i].km - xs[j].km).abs() <= 1.5 * (xs[i].s - xs[j].s) + 0.5
                && len[j] + 1 > len[i]
            {
                len[i] = len[j] + 1;
                prev[i] = j as isize;
            }
        }
    }
    let max = *len.iter().max().unwrap();
    let mut k = len.iter().position(|&l| l == max).unwrap() as isize;
    let mut out = Vec::new();
    while k >= 0 {
        out.push(xs[k as usize]);
        k = prev[k as usize];
    }
    out.reverse();
    out
}

/// curve sections along a polyline: [sFrom, sTo, radius m] for radius < 3000 m.
///
/// Signed curvature every 10 m from the heading change between the chords before and after a
/// point: chords of 100 m, or 30 m where those show a radius below 250 m (long chords smear tight
/// curves). A penalised least-squares fit of piecewise-constant curvature then cuts the line into
/// sections, so an S-bend or a hairpin within a gentler curve keeps its own radius instead of
/// disappearing in one median. The fit runs on asinh(curvature / 0.5 per km): about the log of
/// the radius in tight curves and linear near the straight, so it weighs a 50 vs 60 m difference
/// like a 2000 m curve vs the straight. Curvature next to a reversal of the path (a turn of more
/// than 150° at one node, where the route doubles back at a junction) is ignored.
fn curve_sections(pts: &[Coord], s: &[f64]) -> Vec<[f64; 3]> {
    // sample step (km), short/long half chord (km), radius for the short chord (m), max radius (m)
    let (step, short, long, tight, max) = (0.01, 0.03, 0.1, 250.0, 3000.0);
    // curvature scale (1/km), penalty per section, longest section in samples
    let (scale, penalty, window) = (0.5, 4.0, 300);
    let len = s[s.len() - 1];
    let mut rs: Vec<Coord> = Vec::new();
    let (mut x, mut i) = (0.0f64, 0usize);
    while x <= len {
        while i + 1 < s.len() - 1 && s[i + 1] < x {
            i += 1;
        }
        let d = s[i + 1] - s[i];
        let f = (x - s[i]) / if d == 0.0 || d.is_nan() { 1.0 } else { d };
        rs.push([
            pts[i][0] + f * (pts[i + 1][0] - pts[i][0]),
            pts[i][1] + f * (pts[i + 1][1] - pts[i][1]),
        ]);
        x += step;
    }
    let n = rs.len();
    let heading = |a: Coord, b: Coord| {
        libm::atan2(
            b[0] - a[0],
            (b[1] - a[1]) * libm::cos((a[0] * std::f64::consts::PI) / 180.0),
        )
    };
    // signed curvature (1/km) with half chord `half`
    let curvature = |half: f64| {
        let k = crate::js_round(half / step) as usize;
        let mut out = vec![0.0; n];
        for i in k..n.saturating_sub(k) {
            let d = heading(rs[i], rs[i + k]) - heading(rs[i - k], rs[i]);
            out[i] = libm::atan2(libm::sin(d), libm::cos(d)) / half;
        }
        out
    };
    let (ks, kl) = (curvature(short), curvature(long));
    let mut kappa: Vec<f64> = ks
        .iter()
        .zip(&kl)
        .map(|(&a, &b)| if a.abs() * tight > 1000.0 { a } else { b })
        .collect();
    // reversals of the path: blank the curvature within one long chord
    let mut prev: Option<f64> = None;
    for i in 1..pts.len() {
        if s[i] - s[i - 1] < 1e-6 {
            continue;
        }
        let h = heading(pts[i - 1], pts[i]);
        if let Some(g) = prev {
            let d = h - g;
            if libm::atan2(libm::sin(d), libm::cos(d)).abs() > 150f64.to_radians() {
                let lo = ((s[i - 1] - long) / step).floor().max(0.0) as usize;
                let hi = (((s[i - 1] + long) / step).ceil() as usize).min(n);
                kappa[lo.min(n)..hi].fill(0.0);
            }
        }
        prev = Some(h);
    }

    // optimal partition: cost = Σ squared deviation of the scaled curvature from the section
    // mean + penalty per section; prefix sums of the scaled curvature (u) and its square (q)
    let (mut u, mut q) = (vec![0.0; n + 1], vec![0.0; n + 1]);
    for (i, &v) in kappa.iter().enumerate() {
        let w = libm::asinh(v / scale);
        u[i + 1] = u[i] + w;
        q[i + 1] = q[i] + w * w;
    }
    let mut best = vec![f64::INFINITY; n + 1];
    let mut arg = vec![0usize; n + 1];
    best[0] = 0.0;
    for j in 1..=n {
        for i in j.saturating_sub(window)..j {
            let (m, s1) = ((j - i) as f64, u[j] - u[i]);
            let v = best[i] + q[j] - q[i] - s1 * s1 / m + penalty;
            if v < best[j] {
                best[j] = v;
                arg[j] = i;
            }
        }
    }
    let mut cuts = vec![n];
    while let Some(&j) = cuts.last()
        && j > 0
    {
        cuts.push(arg[j]);
    }
    cuts.reverse();

    // curved sections (from, to, median curvature: the transitions at the ends of a section
    // would pull its mean towards the straight), neighbours within 10 % merged
    let median = |a: usize, b: usize| {
        let mut v = kappa[a..b].to_vec();
        v.sort_by(|x, y| ord(x - y));
        v[v.len() >> 1]
    };
    let mut secs: Vec<(usize, usize, f64)> = Vec::new();
    for w in cuts.windows(2) {
        let (a, b) = (w[0], w[1]);
        if b - a < 3 {
            continue;
        }
        let k = median(a, b);
        if k.abs() * max <= 1000.0 {
            continue;
        }
        if let Some(last) = secs.last_mut()
            && last.1 + 2 >= a
            && last.2 * k > 0.0
            && (last.2 / k).max(k / last.2) < 1.1
        {
            last.2 = median(last.0, b);
            last.1 = b;
            continue;
        }
        secs.push((a, b, k));
    }
    // radius: a circle fitted to the mapped nodes of the section where that fits well; the
    // median of the chord estimates overstates short arcs (long chords and the transitions at
    // the ends pull it outwards; on synthetic arcs with clothoids by 15-60 %, the circle fit by
    // 1-12 %)
    secs.iter()
        .map(|&(a, b, k)| {
            let (from, to) = (a as f64 * step, (b - 1) as f64 * step);
            let r_med = 1000.0 / k.abs();
            let (lo, hi) = (s.partition_point(|&x| x < from), s.partition_point(|&x| x <= to));
            let r = circle_fit(&pts[lo..hi])
                .filter(|&(r, rms)| {
                    rms <= (0.02 * r).max(1.0)
                        && (0.4..=2.5).contains(&(r / r_med))
                        && (to - from) * 1000.0 / r >= 0.03
                })
                .map_or(r_med, |(r, _)| r);
            [from, to, crate::js_round(r / 10.0) * 10.0]
        })
        .collect()
}

/// least-squares circle through points (Kåsa fit, in metres around their centroid): radius (m)
/// and the RMS distance of the points from the circle (m); None below 4 points or when collinear
fn circle_fit(pts: &[Coord]) -> Option<(f64, f64)> {
    if pts.len() < 4 {
        return None;
    }
    let n = pts.len() as f64;
    let (lat0, lon0) = (
        pts.iter().map(|p| p[0]).sum::<f64>() / n,
        pts.iter().map(|p| p[1]).sum::<f64>() / n,
    );
    let k = libm::cos(lat0.to_radians());
    let xy: Vec<(f64, f64)> = pts
        .iter()
        .map(|p| ((p[1] - lon0) * 111_320.0 * k, (p[0] - lat0) * 111_320.0))
        .collect();
    // x² + y² + D x + E y + F = 0 → normal equations
    let mut m = [[0.0f64; 3]; 3];
    let mut v = [0.0f64; 3];
    for &(x, y) in &xy {
        let row = [x, y, 1.0];
        let z = -(x * x + y * y);
        for i in 0..3 {
            v[i] += row[i] * z;
            for j in 0..3 {
                m[i][j] += row[i] * row[j];
            }
        }
    }
    let det = |a: &[[f64; 3]; 3]| {
        a[0][0] * (a[1][1] * a[2][2] - a[1][2] * a[2][1]) - a[0][1] * (a[1][0] * a[2][2] - a[1][2] * a[2][0])
            + a[0][2] * (a[1][0] * a[2][1] - a[1][1] * a[2][0])
    };
    let d = det(&m);
    if d.abs() <= 1e-12 * (m[0][0] * m[1][1] * m[2][2]).abs() {
        return None;
    }
    let mut sol = [0.0f64; 3];
    for (i, out) in sol.iter_mut().enumerate() {
        let mut a = m;
        for j in 0..3 {
            a[j][i] = v[j];
        }
        *out = det(&a) / d;
    }
    let (cx, cy) = (-sol[0] / 2.0, -sol[1] / 2.0);
    let r2 = cx * cx + cy * cy - sol[2];
    if r2.is_nan() || r2 <= 0.0 {
        return None;
    }
    let r = r2.sqrt();
    let rms = (xy
        .iter()
        .map(|&(x, y)| ((x - cx).hypot(y - cy) - r).powi(2))
        .sum::<f64>()
        / n)
        .sqrt();
    Some((r, rms))
}

/// one step along a track: from node `a` to node `b` on way `way` (index into the extract's ways)
#[derive(Clone, Copy)]
pub struct Edge {
    pub a: i64,
    pub b: i64,
    pub way: usize,
    /// traversed in the way's own direction
    pub forward: bool,
    pub len: f64,
}

pub type Adj = FxHashMap<i64, Vec<Edge>>;

/// track graph: every consecutive node pair of the ways, directed both ways
fn track_graph(ex: &Extract, ways: impl Iterator<Item = usize>) -> Adj {
    let mut adj: Adj = FxHashMap::default();
    for wi in ways {
        let w = &ex.ways[wi];
        for i in 1..w.nodes.len() {
            let (a, b) = (w.nodes[i - 1], w.nodes[i]);
            let (Some(&ca), Some(&cb)) = (ex.coords.get(&a), ex.coords.get(&b)) else {
                continue;
            };
            let len = dist_km(ca, cb);
            adj.entry(a).or_default().push(Edge {
                a,
                b,
                way: wi,
                forward: true,
                len,
            });
            adj.entry(b).or_default().push(Edge {
                a: b,
                b: a,
                way: wi,
                forward: false,
                len,
            });
        }
    }
    adj
}

/// cheapest path from `from` to `to` (Dijkstra; the binary heap of lines.ts, for its tie order)
fn shortest_path(adj: &Adj, from: i64, to: i64, weight: impl Fn(&Edge) -> f64) -> Option<Vec<Edge>> {
    let mut dist: FxHashMap<i64, f64> = FxHashMap::default();
    dist.insert(from, 0.0);
    let mut prev: FxHashMap<i64, Edge> = FxHashMap::default();
    let mut heap: Vec<(f64, i64)> = vec![(0.0, from)];
    while !heap.is_empty() {
        // pop
        let top = heap[0];
        let last = heap.pop().unwrap();
        if !heap.is_empty() {
            heap[0] = last;
            let mut i = 0;
            loop {
                let l = 2 * i + 1;
                let r = l + 1;
                let mut m = i;
                if l < heap.len() && heap[l].0 < heap[m].0 {
                    m = l;
                }
                if r < heap.len() && heap[r].0 < heap[m].0 {
                    m = r;
                }
                if m == i {
                    break;
                }
                heap.swap(m, i);
                i = m;
            }
        }
        let (d, n) = top;
        if n == to {
            break;
        }
        if d > dist.get(&n).copied().unwrap_or(f64::INFINITY) {
            continue;
        }
        for e in adj.get(&n).map_or(&[][..], Vec::as_slice) {
            let nd = d + weight(e);
            if nd < dist.get(&e.b).copied().unwrap_or(f64::INFINITY) {
                dist.insert(e.b, nd);
                prev.insert(e.b, *e);
                // push
                heap.push((nd, e.b));
                let mut i = heap.len() - 1;
                while i > 0 {
                    let p = (i - 1) >> 1;
                    if heap[p].0 <= heap[i].0 {
                        break;
                    }
                    heap.swap(p, i);
                    i = p;
                }
            }
        }
    }
    if !prev.contains_key(&to) {
        return None;
    }
    let mut out = Vec::new();
    let mut n = to;
    while n != from {
        let e = prev[&n];
        out.push(e);
        n = e.a;
    }
    out.reverse();
    Some(out)
}

fn is_tunnel(w: &Way) -> bool {
    truthy(&w.tags, "tunnel").is_some_and(|t| t != "no")
}

struct Ctx<'a> {
    ex: &'a Extract,
    node_tags: FxHashMap<i64, &'a Tags>,
    re_structure: Re,
    re_signal: Re,
    /// gauge of the track nearest to each station of the extract
    station_gauge: Vec<Option<&'a str>>,
}

/// distance (km) of `p` from the segment a-b
fn seg_dist(p: Coord, a: Coord, b: Coord) -> f64 {
    let kx = 111.32 * libm::cos((p[0] * std::f64::consts::PI) / 180.0);
    let ax = (a[1] - p[1]) * kx;
    let ay = (a[0] - p[0]) * 111.32;
    let dx = (b[1] - a[1]) * kx;
    let dy = (b[0] - a[0]) * 111.32;
    let den = dx * dx + dy * dy;
    let den = if den == 0.0 || den.is_nan() { 1e-12 } else { den };
    let f = jmax(0.0, jmin(1.0, -(ax * dx + ay * dy) / den));
    js::hypot(&[ax + f * dx, ay + f * dy])
}

/// the gauge of the track nearest to each station (within 250 m): tells another railway's
/// stations beside a line, e.g. a narrow-gauge terminus next to a main line
fn station_gauges(ex: &Extract) -> Vec<Option<&str>> {
    const CELL: f64 = 0.005;
    let cell = |c: f64| (c / CELL).floor() as i64;
    // segments (ends, way) per grid cell
    type Seg = (Coord, Coord, usize);
    let mut grid: FxHashMap<(i64, i64), Vec<Seg>> = FxHashMap::default();
    for (wi, w) in ex.ways.iter().enumerate() {
        for i in 1..w.nodes.len() {
            let (Some(&a), Some(&b)) = (ex.coords.get(&w.nodes[i - 1]), ex.coords.get(&w.nodes[i])) else {
                continue;
            };
            for y in cell(jmin(a[0], b[0]))..=cell(jmax(a[0], b[0])) {
                for x in cell(jmin(a[1], b[1]))..=cell(jmax(a[1], b[1])) {
                    grid.entry((y, x)).or_default().push((a, b, wi));
                }
            }
        }
    }
    ex.stations
        .iter()
        .map(|st| {
            let p = [st.lat, st.lon];
            let (cy, cx) = (cell(st.lat), cell(st.lon));
            let mut best = (0.25, None);
            for y in cy - 1..=cy + 1 {
                for x in cx - 1..=cx + 1 {
                    for &(a, b, wi) in grid.get(&(y, x)).map_or(&[][..], Vec::as_slice) {
                        let d = seg_dist(p, a, b);
                        if d < best.0 {
                            best = (d, Some(wi));
                        }
                    }
                }
            }
            best.1.and_then(|wi| truthy(&ex.ways[wi].tags, "gauge"))
        })
        .collect()
}

fn edge_v(w: &Way) -> Option<f64> {
    let t = &w.tags;
    ["maxspeed", "maxspeed:forward", "maxspeed:backward"]
        .iter()
        .filter_map(|k| parse_speed(t.get(*k).map(String::as_str)))
        .reduce(jmax)
}

/// one track from a continuous path of edges
fn build_track(cx: &Ctx, track: &str, path: &[Edge]) -> Option<Track> {
    let ex = cx.ex;
    if path.is_empty() {
        return None;
    }
    let ids: Vec<i64> = std::iter::once(path[0].a)
        .chain(path.iter().map(|e| e.b))
        .collect();
    let pts: Vec<Coord> = ids.iter().map(|n| ex.coords[n]).collect();
    let mut s = vec![0.0];
    for i in 1..pts.len() {
        s.push(s[i - 1] + path[i - 1].len);
    }
    let length = s[s.len() - 1];
    if length < 0.2 {
        return None;
    }

    // chainage from railway:position on the path's nodes
    let mut anchors = Vec::new();
    for (i, n) in ids.iter().enumerate() {
        if let Some(km) = cx.node_tags.get(n).and_then(|t| position(t)) {
            anchors.push(Anchor { s: s[i], km });
        }
    }
    let chain = Chainage::fit(&anchors);
    let km_of = |x: f64| chain.as_ref().map_or(x, |c| c.at(x));
    let km_at: Vec<f64> = s.iter().map(|&x| km_of(x)).collect();
    let last_km = km_at[km_at.len() - 1];
    let increasing = last_km >= km_at[0];

    // speed sections per edge, relative to increasing km
    let mut speeds: Vec<Speed> = Vec::new();
    for (i, e) in path.iter().enumerate() {
        let t = &ex.ways[e.way].tags;
        let sp = |k: &str| parse_speed(t.get(k).map(String::as_str));
        let v = sp("maxspeed");
        let vf = sp("maxspeed:forward").or(v);
        let vb = sp("maxspeed:backward").or(v);
        let along = e.forward == increasing;
        let (up, down) = if along { (vf, vb) } else { (vb, vf) };
        let (from, to) = if km_at[i] <= km_at[i + 1] {
            (km_at[i], km_at[i + 1])
        } else {
            (km_at[i + 1], km_at[i])
        };
        if let Some(last) = speeds.last_mut() {
            let gap = if increasing {
                (last.1 - from).abs()
            } else {
                (last.0 - to).abs()
            };
            if gap < 0.05 && last.2 == up && last.3 == down {
                if increasing {
                    last.1 = to;
                } else {
                    last.0 = from;
                }
                continue;
            }
        }
        speeds.push((from, to, up, down));
    }
    speeds.sort_by(|x, y| ord(x.0 - y.0));
    for sp in &mut speeds {
        sp.0 = round(sp.0);
        sp.1 = round(sp.1);
    }

    // curves
    let mut curves: Vec<[f64; 3]> = curve_sections(&pts, &s)
        .into_iter()
        .map(|[a, b, r]| [km_of(a), km_of(b), r])
        .collect();
    for c in &mut curves {
        if c[0] > c[1] {
            c.swap(0, 1);
        }
        c[0] = round(c[0]);
        c[1] = round(c[1]);
    }
    curves.sort_by(|x, y| ord(x[0] - y[0]));

    // operating points on the path
    let mut points: Vec<Point> = Vec::new();
    for (i, n) in ids.iter().enumerate() {
        let Some(t) = cx.node_tags.get(n) else { continue };
        let kind = t.get("railway").map_or("", String::as_str);
        let pos = position(t);
        let km = round(pos.unwrap_or(km_at[i]));
        if matches!(kind, "station" | "halt" | "stop" | "tram_stop") {
            let Some(name) = truthy(t, "name") else { continue };
            let k = if kind == "tram_stop" { "halt" } else { kind };
            if k == "halt"
                && points
                    .iter()
                    .any(|p| p.kind == "halt" && p.label.as_deref() == Some(name))
            {
                continue;
            }
            let c = ex.coords.get(n);
            let ele = parse_ele(t.get("ele").map(String::as_str));
            let mut p = Point {
                km,
                kind: k.into(),
                label: Some(name.into()),
                ..Default::default()
            };
            p.keys = vec!["km", "kind", "label"];
            if let Some(u) = truthy(t, "uic_ref") {
                p.uic = Some(u.into());
                p.set("uic");
            }
            if let Some(e) = ele {
                p.ele = Some(e);
                p.set("ele");
            }
            if let Some(c) = c {
                p.pos = Some([round_to(c[0], 5), round_to(c[1], 5)]);
                p.set("pos");
            }
            if pos.is_some() {
                p.measured = true;
                p.set("measured");
            }
            points.push(p);
        } else if kind == "signal" {
            let types: Vec<&str> = t
                .keys()
                .filter(|k| cx.re_signal.test(k) && !k.ends_with("direction") && !k.ends_with("position"))
                .map(|k| &k["railway:signal:".len()..])
                .collect();
            if types.is_empty() {
                continue;
            }
            let e = path.get(i).or_else(|| path.get(i.wrapping_sub(1)));
            let sd = t.get("railway:signal:direction").map(String::as_str);
            let dir = match (e, sd) {
                (Some(e), Some(sd @ ("forward" | "backward"))) => {
                    Some(if ((sd == "forward") == e.forward) == increasing {
                        1
                    } else {
                        -1
                    })
                }
                _ => None,
            };
            let mut p = Point {
                km,
                kind: kind.into(),
                ..Default::default()
            };
            p.keys = vec!["km", "kind"];
            if let Some(r) = truthy(t, "ref") {
                p.label = Some(r.into());
                p.set("label");
            }
            p.signal = Some(types.join(","));
            p.set("signal");
            if dir.is_some() {
                p.dir = dir;
                p.set("dir");
            }
            if pos.is_some() {
                p.measured = true;
                p.set("measured");
            }
            points.push(p);
        }
    }
    // stations and halts beside the track: nearest point of the path within 250 m; those of a
    // narrow-gauge railway (by the gauge of their nearest track, without an operating point code)
    // within 50 m, so a main line does not pick up a narrow-gauge terminus next to it
    let gauge = common(ex, &path.iter().map(|e| e.way).collect::<Vec<_>>(), "gauge");
    let bx = pts.iter().fold([90.0, -90.0, 180.0, -180.0], |b, p| {
        [
            jmin(b[0], p[0]),
            jmax(b[1], p[0]),
            jmin(b[2], p[1]),
            jmax(b[3], p[1]),
        ]
    });
    let mut named: FxHashSet<String> = points
        .iter()
        .filter(|p| p.kind != "signal")
        .filter_map(|p| p.label.clone())
        .collect();
    for (si, st) in ex.stations.iter().enumerate() {
        if st.lat < bx[0] - 0.003
            || st.lat > bx[1] + 0.003
            || st.lon < bx[2] - 0.004
            || st.lon > bx[3] + 0.004
        {
            continue;
        }
        let name = st.tags.get("name").map_or("", String::as_str);
        if named.contains(name) {
            if let Some(p) = points
                .iter_mut()
                .find(|q| q.label.as_deref() == Some(name) && q.kind != "signal")
            {
                if st.tags.get("railway").map(String::as_str) == Some("station") && p.kind != "station" {
                    p.kind = "station".into();
                }
                if p.uic.is_none()
                    && let Some(u) = truthy(&st.tags, "uic_ref")
                {
                    p.uic = Some(u.into());
                    p.set("uic");
                }
                let ele = parse_ele(st.tags.get("ele").map(String::as_str));
                if p.ele.is_none() && ele.is_some() {
                    p.ele = ele;
                    p.set("ele");
                }
                p.pos = Some([round_to(st.lat, 5), round_to(st.lon, 5)]);
                p.set("pos");
            }
            continue;
        }
        let mut best = f64::INFINITY;
        let mut km_foot = 0.0;
        let kx = 111.32 * libm::cos((st.lat * std::f64::consts::PI) / 180.0);
        for i in 0..pts.len() - 1 {
            let (a, b) = (pts[i], pts[i + 1]);
            let ax = (a[1] - st.lon) * kx;
            let ay = (a[0] - st.lat) * 111.32;
            let dx = (b[1] - a[1]) * kx;
            let dy = (b[0] - a[0]) * 111.32;
            let den = dx * dx + dy * dy;
            let den = if den == 0.0 || den.is_nan() { 1e-12 } else { den };
            let f = jmax(0.0, jmin(1.0, -(ax * dx + ay * dy) / den));
            let d = js::hypot(&[ax + f * dx, ay + f * dy]);
            if d < best {
                best = d;
                km_foot = km_at[i] + f * (km_at[i + 1] - km_at[i]);
            }
        }
        let mm = |g: &str| g.split(';').next().and_then(|g| g.trim().parse::<f64>().ok());
        let other = truthy(&st.tags, "railway:ref").is_none()
            && matches!(
                (cx.station_gauge[si].and_then(mm), gauge.as_deref().and_then(mm)),
                (Some(a), Some(b)) if a < b && a < 1435.0
            );
        if best > if other { 0.05 } else { 0.25 } {
            continue;
        }
        let pos = position(&st.tags);
        let mut p = Point {
            km: round(pos.unwrap_or(km_foot)),
            kind: st.tags.get("railway").cloned().unwrap_or_default(),
            label: Some(name.into()),
            ..Default::default()
        };
        p.keys = vec!["km", "kind", "label"];
        if let Some(u) = truthy(&st.tags, "uic_ref") {
            p.uic = Some(u.into());
            p.set("uic");
        }
        if let Some(e) = parse_ele(st.tags.get("ele").map(String::as_str)) {
            p.ele = Some(e);
            p.set("ele");
        }
        p.pos = Some([round_to(st.lat, 5), round_to(st.lon, 5)]);
        p.set("pos");
        if pos.is_some() {
            p.measured = true;
            p.set("measured");
        }
        points.push(p);
        named.insert(name.into());
    }
    points.sort_by(|a, b| ord(a.km - b.km));

    let km_from = round(jmin(km_at[0], last_km));
    let km_to = round(jmax(km_at[0], last_km));

    // bridges and tunnels: runs of consecutive bridge/tunnel edges (same structure name)
    let mut structures: Vec<Structure> = Vec::new();
    {
        struct Cur {
            kind: &'static str,
            name: Option<String>,
            i0: usize,
            len: f64,
        }
        let mut cur: Option<Cur> = None;
        let close = |cur: &mut Option<Cur>, i1: usize, structures: &mut Vec<Structure>| {
            let Some(c) = cur.take() else { return };
            let (a, b) = (km_at[c.i0], km_at[i1]);
            let m = crate::js_round(c.len * 1000.0);
            if m >= if c.kind == "bridge" { 10.0 } else { 50.0 } {
                structures.push(Structure {
                    kind: c.kind,
                    km_from: round(jmin(a, b)),
                    km_to: round(jmax(a, b)),
                    length: m,
                    name: c.name.filter(|n| !n.is_empty()),
                });
            }
        };
        for (i, e) in path.iter().enumerate() {
            let w = &ex.ways[e.way];
            let t = &w.tags;
            let kind = if is_tunnel(w) {
                Some("tunnel")
            } else if truthy(t, "bridge").is_some_and(|b| b != "no") {
                Some("bridge")
            } else {
                None
            };
            let own = match kind {
                Some("tunnel") => t.get("tunnel:name"),
                Some("bridge") => t.get("bridge:name"),
                _ => None,
            };
            let name: Option<String> = own.cloned().or_else(|| {
                truthy(t, "name")
                    .filter(|n| cx.re_structure.test(n))
                    .map(str::to_string)
            });
            if let Some(c) = &cur {
                // cur.name is set only if truthy
                let cur_name = c.name.as_deref().filter(|n| !n.is_empty());
                if Some(c.kind) != kind || cur_name != name.as_deref() {
                    close(&mut cur, i, &mut structures);
                }
            }
            let Some(kind) = kind else { continue };
            let c = cur.get_or_insert(Cur {
                kind,
                name: name.filter(|n| !n.is_empty()),
                i0: i,
                len: 0.0,
            });
            c.len += e.len;
        }
        close(&mut cur, path.len(), &mut structures);
        structures.sort_by(|x, y| ord(x.km_from - y.km_from));
    }

    // map geometry: path pieces by tunnel and permitted speed, simplified; km posts at whole km
    let mut segments: Vec<Segment> = Vec::new();
    let flush = |run: &[Coord], tunnel: bool, v: Option<f64>, segments: &mut Vec<Segment>| {
        segments.push(Segment {
            line: encode(&simplify(run, 10.0)),
            tunnel,
            v,
        });
    };
    let mut run: Vec<Coord> = vec![pts[0]];
    let mut in_tunnel = is_tunnel(&ex.ways[path[0].way]);
    let mut cur_v = edge_v(&ex.ways[path[0].way]);
    for (i, e) in path.iter().enumerate() {
        let w = &ex.ways[e.way];
        let t = is_tunnel(w);
        let v = edge_v(w);
        if t != in_tunnel || v != cur_v {
            flush(&run, in_tunnel, cur_v, &mut segments);
            run = vec![pts[i]];
            in_tunnel = t;
            cur_v = v;
        }
        run.push(pts[i + 1]);
    }
    flush(&run, in_tunnel, cur_v, &mut segments);
    let mut posts: Vec<[f64; 3]> = Vec::new();
    for i in 1..km_at.len() {
        let (k0, k1) = (km_at[i - 1], km_at[i]);
        let lo = jmin(k0, k1);
        let hi = jmax(k0, k1);
        let mut k = lo.ceil();
        while k <= hi && k1 != k0 {
            if !(k == lo && i > 1) {
                let f = (k - k0) / (k1 - k0);
                let [a0, b0] = pts[i - 1];
                let [a1, b1] = pts[i];
                posts.push([
                    k,
                    round_to(a0 + f * (a1 - a0), 5),
                    round_to(b0 + f * (b1 - b0), 5),
                ]);
            }
            k += 1.0;
        }
    }
    Some(Track {
        track: track.into(),
        km_from,
        km_to,
        length: round(length),
        speeds,
        curves,
        points,
        structures,
        segments,
        posts,
        net: None,
    })
}

/// ÖBB section track number "e21" → track 1 ("…1"/"…2" = Regelgleis of direction 1/2); plain
/// (France): "1" or "V1"
fn track_of(r: Option<&str>, plain: bool) -> Option<char> {
    let c: Vec<char> = r?.chars().collect();
    if plain && let ['1' | '2'] | ['V', '1' | '2'] = c[..] {
        return c.last().copied();
    }
    (c.len() == 3 && c[0].is_ascii_alphanumeric() && c[1].is_ascii_digit() && (c[2] == '1' || c[2] == '2'))
        .then(|| c[2])
}

#[derive(Clone, Copy)]
struct Ext {
    lo: i64,
    hi: i64,
    /// farthestEnds: the distance (hi.km)
    km: f64,
}

/// connected components of the track graph (undirected), computed once: kmExtremes restricted
/// them to a line's nodes with positions, the partition is the same
struct Components {
    comp: FxHashMap<i64, u32>,
}

impl Components {
    fn new(adj: &Adj) -> Components {
        let mut comp: FxHashMap<i64, u32> = FxHashMap::default();
        let mut c = 0;
        let mut stack = Vec::new();
        for &start in adj.keys() {
            if comp.contains_key(&start) {
                continue;
            }
            comp.insert(start, c);
            stack.push(start);
            while let Some(n) = stack.pop() {
                for e in adj.get(&n).map_or(&[][..], Vec::as_slice) {
                    if let std::collections::hash_map::Entry::Vacant(v) = comp.entry(e.b) {
                        v.insert(c);
                        stack.push(e.b);
                    }
                }
            }
            c += 1;
        }
        Components { comp }
    }
    /// a node's component; nodes outside the graph are their own
    fn of(&self, n: i64) -> (u32, i64) {
        self.comp.get(&n).map_or((u32::MAX, n), |&c| (c, 0))
    }
}

/// start and end of a line track: the nodes with the smallest / largest OSM kilometre
fn km_extremes(cx: &Ctx, ways: &[usize], comps: Option<&Components>) -> Option<Ext> {
    let mut pos: Vec<(i64, f64)> = Vec::new();
    for &wi in ways {
        for &n in &cx.ex.ways[wi].nodes {
            if let Some(km) = cx.node_tags.get(&n).and_then(|t| position(t)) {
                pos.push((n, km));
            }
        }
    }
    if pos.len() < 2 {
        return None;
    }
    let mut cand = pos;
    if let Some(comps) = comps {
        // component sizes in the order of first appearance; the first biggest wins
        let mut order: Vec<((u32, i64), usize)> = Vec::new();
        let mut at: FxHashMap<(u32, i64), usize> = FxHashMap::default();
        for &(n, _) in &cand {
            let c = comps.of(n);
            let i = *at.entry(c).or_insert_with(|| {
                order.push((c, 0));
                order.len() - 1
            });
            order[i].1 += 1;
        }
        let max = order.iter().map(|o| o.1).max().unwrap();
        let best = order.iter().find(|o| o.1 == max).unwrap().0;
        cand.retain(|&(n, _)| comps.of(n) == best);
    }
    cand.sort_by(|a, b| ord(a.1 - b.1));
    let mut best_run = (0usize, 0usize);
    let mut start = 0;
    for i in 0..cand.len() {
        if i > 0 {
            let dkm = cand[i].1 - cand[i - 1].1;
            let d = match (cx.ex.coords.get(&cand[i - 1].0), cx.ex.coords.get(&cand[i].0)) {
                (Some(&a), Some(&b)) => dist_km(a, b),
                _ => dkm,
            };
            if dkm > 20.0 || d > dkm * 1.5 + 3.0 {
                start = i;
            }
        }
        if i - start > best_run.1 - best_run.0 {
            best_run = (start, i);
        }
    }
    let (lo, hi) = (cand[best_run.0], cand[best_run.1]);
    (lo.0 != hi.0).then_some(Ext {
        lo: lo.0,
        hi: hi.0,
        km: hi.1,
    })
}

/// the ends of a track (nodes used by one end of its ways only) nearest to a node, with their
/// distance from it: up to 4 within 10 km
fn track_ends(ex: &Extract, ways: &[usize], near: i64) -> Vec<(i64, f64)> {
    let Some(&c) = ex.coords.get(&near) else {
        return Vec::new();
    };
    let mut deg: FxHashMap<i64, u32> = FxHashMap::default();
    for &wi in ways {
        let w = &ex.ways[wi];
        for n in [w.nodes[0], w.nodes[w.nodes.len() - 1]] {
            *deg.entry(n).or_default() += 1;
        }
    }
    let mut ends: Vec<(i64, f64)> = deg
        .into_iter()
        .filter(|&(n, k)| k == 1 && n != near)
        .filter_map(|(n, _)| ex.coords.get(&n).map(|&p| (n, dist_km(c, p))))
        .filter(|e| e.1 <= 10.0)
        .collect();
    ends.sort_by(|a, b| ord(a.1 - b.1).then(a.0.cmp(&b.0)));
    ends.truncate(4);
    ends
}

/// the two ends of a line's ways (nodes used by one way end only) that are farthest apart
fn farthest_ends(ex: &Extract, ways: &[usize]) -> Option<Ext> {
    let mut deg: Vec<(i64, u32)> = Vec::new();
    let mut at: FxHashMap<i64, usize> = FxHashMap::default();
    for &wi in ways {
        let w = &ex.ways[wi];
        for n in [w.nodes[0], w.nodes[w.nodes.len() - 1]] {
            let i = *at.entry(n).or_insert_with(|| {
                deg.push((n, 0));
                deg.len() - 1
            });
            deg[i].1 += 1;
        }
    }
    let ends: Vec<(i64, Coord)> = deg
        .iter()
        .filter(|d| d.1 == 1)
        .filter_map(|&(n, _)| ex.coords.get(&n).map(|&c| (n, c)))
        .collect();
    let mut best = None;
    let mut max = 0.0;
    for i in 0..ends.len() {
        for j in i + 1..ends.len() {
            let d = dist_km(ends[i].1, ends[j].1);
            if d > max {
                max = d;
                best = Some(Ext {
                    lo: ends[i].0,
                    hi: ends[j].0,
                    km: d,
                });
            }
        }
    }
    best
}

/// the connected part of the ways (sharing nodes) with the most ways
fn biggest_part(ex: &Extract, ways: &[usize]) -> Vec<usize> {
    let mut parent: FxHashMap<i64, i64> = FxHashMap::default();
    fn find(parent: &mut FxHashMap<i64, i64>, n: i64) -> i64 {
        let mut r = n;
        while let Some(&p) = parent.get(&r) {
            if p == r {
                break;
            }
            r = p;
        }
        parent.insert(n, r);
        r
    }
    for &wi in ways {
        let w = &ex.ways[wi];
        for &n in &w.nodes {
            parent.entry(n).or_insert(n);
            let a = find(&mut parent, n);
            let b = find(&mut parent, w.nodes[0]);
            parent.insert(a, b);
        }
    }
    let mut parts: Vec<Vec<usize>> = Vec::new();
    let mut at: FxHashMap<i64, usize> = FxHashMap::default();
    for &wi in ways {
        let r = find(&mut parent, ex.ways[wi].nodes[0]);
        let i = *at.entry(r).or_insert_with(|| {
            parts.push(Vec::new());
            parts.len() - 1
        });
        parts[i].push(wi);
    }
    let max = parts.iter().map(Vec::len).max().unwrap_or(0);
    parts.into_iter().find(|p| p.len() == max).unwrap_or_default()
}

/// the path as pieces of equal attributes for the network map, simplified to ~30 m
fn network_pieces(ex: &Extract, path: &[Edge], other: Option<&FxHashSet<i64>>) -> Vec<NetPiece> {
    let attrs = |e: &Edge| {
        let w = &ex.ways[e.way];
        let t = &w.tags;
        let etcs = js::parse_int10(t.get("railway:etcs").map_or("", String::as_str));
        let pd = t.get("railway:preferred_direction").map(String::as_str);
        NetAttrs {
            v: edge_v(w),
            e: truthy(t, "electrified").map(|x| x != "no"),
            etcs: (etcs.is_finite() && etcs > 0.0).then_some(etcs),
            pzb: truthy(t, "railway:pzb").map(|x| x != "no"),
            tp: protection(t),
            g: truthy(t, "gauge").map(str::to_string),
            tr: if pd == Some("forward")
                || pd == Some("backward")
                || other.is_some_and(|o| !o.contains(&w.id))
            {
                2.0
            } else {
                1.0
            },
        }
    };
    let mut out = Vec::new();
    let mut run: Vec<Coord> = Vec::new();
    let mut cur: Option<NetAttrs> = None;
    let flush = |cur: &Option<NetAttrs>, run: &[Coord], out: &mut Vec<NetPiece>| {
        if let Some(c) = cur
            && run.len() > 1
        {
            out.push(NetPiece {
                line: encode(&simplify(run, 30.0)),
                attrs: c.clone(),
            });
        }
    };
    for e in path {
        let a = attrs(e);
        let (pa, pb) = (ex.coords[&e.a], ex.coords[&e.b]);
        if cur.as_ref() != Some(&a) {
            flush(&cur, &run, &mut out);
            run = vec![pa];
            cur = Some(a);
        }
        run.push(pb);
    }
    flush(&cur, &run, &mut out);
    out
}

/// cost of a crossover (km): worth it only to leave ≥ ~0.6 km of the other direction's track
const CROSSOVER_KM: f64 = 2.0;

struct Graphs {
    adj: Adj,
    /// adj with the crossovers, for the paths
    paths: Adj,
    comps: Components,
}

#[allow(clippy::too_many_arguments)]
fn line_tracks(
    cx: &Ctx,
    g: &Graphs,
    r: &str,
    line_ways: &[usize],
    members: &FxHashSet<i64>,
    opts: &Options,
) -> Vec<Track> {
    let ex = cx.ex;
    let on_line = |w: &Way| w.tags.get("ref").map(String::as_str) == Some(r) || members.contains(&w.id);
    let cost = |e: &Edge, d: Option<char>| -> f64 {
        let w = &ex.ways[e.way];
        if w.tags.get("service").map(String::as_str) == Some("crossover") {
            return if d.is_some() {
                e.len + CROSSOVER_KM
            } else {
                f64::INFINITY
            };
        }
        if truthy(&w.tags, "construction").is_some() {
            return if on_line(w) { e.len * 4.0 } else { f64::INFINITY };
        }
        if !on_line(w) {
            return e.len
                * if truthy(&w.tags, "ref").is_some() {
                    6.0
                } else {
                    2.0
                };
        }
        let t = track_of(
            w.tags.get("railway:track_ref").map(String::as_str),
            opts.plain_tracks,
        );
        e.len
            * if d.is_some() && t == d {
                0.5
            } else if d.is_some() && t.is_some() {
                4.0
            } else {
                1.0
            }
    };
    let seeds = |d: char| -> Vec<usize> {
        line_ways
            .iter()
            .copied()
            .filter(|&wi| {
                let r = ex.ways[wi].tags.get("railway:track_ref").map(String::as_str);
                track_of(r, opts.plain_tracks) == Some(d)
            })
            .collect()
    };
    let seeds = [seeds('1'), seeds('2')];
    let directions: Vec<char> = ['1', '2']
        .into_iter()
        .filter(|d| seeds[(*d as u8 - b'1') as usize].len() >= 2)
        .collect();
    let double = directions.len() == 2;
    let runs: Vec<(char, Option<char>)> = if double {
        directions.iter().map(|&d| (d, Some(d))).collect()
    } else {
        vec![('1', None)]
    };
    let in_service: Vec<usize> = line_ways
        .iter()
        .copied()
        .filter(|&wi| truthy(&ex.ways[wi].tags, "construction").is_none())
        .collect();
    let rel: Vec<usize> = in_service
        .iter()
        .copied()
        .filter(|&wi| members.contains(&ex.ways[wi].id))
        .collect();
    let far = farthest_ends(ex, &in_service);
    let span = |e: &Option<Ext>| match (e, &far) {
        (Some(e), Some(far)) if opts.min_span > 0.0 => {
            dist_km(ex.coords[&e.lo], ex.coords[&e.hi]) >= far.km * opts.min_span
        }
        _ => true,
    };
    let mut candidates: Vec<Option<Ext>> = vec![if rel.is_empty() {
        None
    } else {
        farthest_ends(ex, &rel)
    }];
    // ends spanning too little (and the biggest connected piece's): only if the others give no
    // track at all (a line in separate pieces)
    let mut short: Vec<Option<Ext>> = Vec::new();
    for &d in &directions {
        let e = km_extremes(cx, &seeds[(d as u8 - b'1') as usize], Some(&g.comps));
        if span(&e) { &mut candidates } else { &mut short }.push(e);
    }
    let e = km_extremes(cx, &in_service, Some(&g.comps));
    if span(&e) { &mut candidates } else { &mut short }.push(e);
    candidates.push(far);
    candidates.push(if rel.is_empty() {
        None
    } else {
        farthest_ends(ex, &biggest_part(ex, &rel))
    });
    let full = candidates.len();
    if opts.min_span > 0.5 {
        candidates.push(farthest_ends(ex, &biggest_part(ex, &in_service)));
        candidates.append(&mut short);
    }

    let mut fallback: Option<(Vec<Track>, f64)> = None;
    for (i, ext) in candidates.into_iter().enumerate() {
        if i >= full && fallback.is_some() {
            break;
        }
        let Some(ext) = ext else { continue };
        let mut ts: Vec<Track> = Vec::new();
        let mut paths: Vec<Vec<Edge>> = Vec::new();
        let mut ratios: Vec<f64> = Vec::new();
        let ratio_of = |t: &Track| (t.length - 2.0) / jmax(1.0, t.km_to - t.km_from);
        for &(track, d) in &runs {
            let route = |lo: i64, hi: i64| {
                let mut path = shortest_path(&g.adj, lo, hi, |e| cost(e, d));
                // the path the candidate is judged by: a much shorter path over crossovers drops a
                // detour (via another line's station tracks), but must not change which candidate wins
                let mut judged: Option<Vec<Edge>> = None;
                if let (Some(p), Some(_)) = (&path, d)
                    && let Some(alt) = shortest_path(&g.paths, lo, hi, |e| cost(e, d))
                {
                    let len = |p: &[Edge]| p.iter().fold(0.0, |s, e| s + e.len);
                    let sum = |p: &[Edge]| p.iter().fold(0.0, |s, e| s + cost(e, d));
                    let tol = 0.005 * len(p) + 0.3;
                    if sum(&alt) < sum(p) - 1.0 && len(&alt) - len(p) <= tol {
                        if len(p) - len(&alt) > tol {
                            judged = path.take();
                        }
                        path = Some(alt);
                    }
                }
                (path, judged)
            };
            let (mut path, mut judged) = route(ext.lo, ext.hi);
            // the ends lie on one of the two tracks: the other one's path starts on it and changes
            // over at the first crossover (LGV 566000: 21 km on track 2, then 170 km/h over the
            // points). It gets the end of its own track instead, where that is cheaper: moving the
            // end costs more per km than the wrong track (4), so cutting a stretch never pays.
            if let (true, Some(own)) = (opts.plain_tracks, d) {
                let score = |p: &[Edge], moved: f64| p.iter().fold(5.0 * moved, |s, e| s + cost(e, d));
                let wrong = |p: &[Edge]| {
                    p.iter().any(|e| {
                        let t = &ex.ways[e.way].tags;
                        t.get("service").map(String::as_str) == Some("crossover")
                            || track_of(t.get("railway:track_ref").map(String::as_str), true)
                                .is_some_and(|x| x != own)
                    })
                };
                let (mut lo, mut hi) = (ext.lo, ext.hi);
                for low in [true, false] {
                    let Some(p) = path.as_ref().filter(|p| wrong(p)) else {
                        break;
                    };
                    let mut best = score(p, 0.0);
                    let from = if low { ext.lo } else { ext.hi };
                    let (mut end, mut found) = (from, None);
                    for (n, km) in track_ends(ex, &seeds[(own as u8 - b'1') as usize], from) {
                        let (a, b) = if low { (n, hi) } else { (lo, n) };
                        if a == b {
                            continue;
                        }
                        let r = route(a, b);
                        if let Some(p) = &r.0
                            && score(p, km) < best - 1.0
                        {
                            best = score(p, km);
                            end = n;
                            found = Some(r);
                        }
                    }
                    if let Some(r) = found {
                        (path, judged) = r;
                    }
                    *(if low { &mut lo } else { &mut hi }) = end;
                }
            }
            if let Some(path) = path
                && let Some(t) = build_track(cx, &track.to_string(), &path)
            {
                let judged = judged.and_then(|j| build_track(cx, &track.to_string(), &j));
                ratios.push(ratio_of(judged.as_ref().unwrap_or(&t)));
                ts.push(t);
                paths.push(path);
            }
        }
        if ts.is_empty() {
            continue;
        }
        let other: Option<FxHashSet<i64>> = paths
            .get(1)
            .map(|p| p.iter().map(|e| ex.ways[e.way].id).collect());
        ts[0].net = Some(network_pieces(ex, &paths[0], other.as_ref()));
        let ratio = ratios.into_iter().fold(f64::NEG_INFINITY, jmax);
        if ratio <= 1.3 {
            return ts;
        }
        if fallback.as_ref().is_none_or(|f| ratio < f.1) {
            fallback = Some((ts, ratio));
        }
    }
    fallback.map(|f| f.0).unwrap_or_default()
}

/// most common value of a way tag (the first of equally common ones)
fn common(ex: &Extract, ways: &[usize], key: &str) -> Option<String> {
    let mut c: Vec<(&str, usize)> = Vec::new();
    let mut at: FxHashMap<&str, usize> = FxHashMap::default();
    for &wi in ways {
        if let Some(v) = truthy(&ex.ways[wi].tags, key) {
            let i = *at.entry(v).or_insert_with(|| {
                c.push((v, 0));
                c.len() - 1
            });
            c[i].1 += 1;
        }
    }
    let max = c.iter().map(|x| x.1).max()?;
    c.iter().find(|x| x.1 == max).map(|x| x.0.to_string())
}

pub struct Options {
    pub light_rail: bool,
    /// the share of a line its km positions must span to give its ends, else the ways give them
    /// (osmFewPositions: a third, or the number given); 0 = any span will do
    pub min_span: f64,
    /// `railway:track_ref` is just "1" and "2" for the two directions (osmPlainTracks)
    pub plain_tracks: bool,
}

/// a line's name without its number in front: OSM names often repeat it ("1: Budapest-Keleti –
/// Hegyeshalom", "L101 Čakovec – …", "048 - Bifurcación …"); "10: …" is not line "1"
fn without_ref(name: &str, ref_: Option<&str>) -> String {
    let sep = |c: char| c.is_whitespace() || matches!(c, ':' | '-' | '–');
    match ref_.and_then(|r| name.strip_prefix(r)) {
        Some(rest) if rest.starts_with(sep) => rest.trim_start_matches(sep).to_string(),
        _ => name.to_string(),
    }
}

/// all lines: the national lines by their number (`line_ref`), the other named `route=tracks`
/// relations, and named railways without relation; merged by name
pub fn build_lines(ex: &Extract, line_ref: &Re, opts: &Options) -> Vec<Line> {
    let numbered = |s: &str| line_ref.test(s);
    let mut node_tags: FxHashMap<i64, &Tags> = FxHashMap::default();
    for n in &ex.nodes {
        node_tags.insert(n.id, &n.tags);
    }
    let cx = Ctx {
        ex,
        node_tags,
        re_structure: Re::new("brücke|viadukt|tunnel|galerie|bridge", "i"),
        re_signal: Re::new("^railway:signal:[a-z_]+$", ""),
        station_gauge: station_gauges(ex),
    };
    let mut by_id: FxHashMap<i64, usize> = FxHashMap::default();
    for (i, w) in ex.ways.iter().enumerate() {
        by_id.insert(w.id, i);
    }
    let is_crossover = |wi: usize| ex.ways[wi].tags.get("service").map(String::as_str) == Some("crossover");
    let all = 0..ex.ways.len();
    let adj = track_graph(ex, all.clone().filter(|&wi| !is_crossover(wi)));
    let crossovers = track_graph(ex, all.clone().filter(|&wi| is_crossover(wi)));
    let mut paths = adj.clone();
    for (n, es) in crossovers {
        paths.entry(n).or_default().extend(es);
    }
    let comps = Components::new(&adj);
    let graphs = Graphs { adj, paths, comps };

    struct Group {
        key: String,
        oebb: bool,
        rels: Vec<usize>,
        ways: Vec<usize>,
        has: FxHashSet<usize>,
    }
    let mut groups: Vec<Group> = Vec::new();
    let mut group_at: FxHashMap<String, usize> = FxHashMap::default();
    let mut group = |groups: &mut Vec<Group>, key: &str, oebb: bool| -> usize {
        *group_at.entry(key.to_string()).or_insert_with(|| {
            groups.push(Group {
                key: key.into(),
                oebb,
                rels: vec![],
                ways: vec![],
                has: FxHashSet::default(),
            });
            groups.len() - 1
        })
    };
    let ref_of = |wi: usize| truthy(&ex.ways[wi].tags, "ref").filter(|r| numbered(r));
    for wi in all.clone() {
        if let Some(r) = ref_of(wi) {
            let g = group(&mut groups, r, true);
            groups[g].ways.push(wi);
            groups[g].has.insert(wi);
        }
    }
    let mut oebb_ways: FxHashSet<i64> = all
        .clone()
        .filter(|&wi| ref_of(wi).is_some())
        .map(|wi| ex.ways[wi].id)
        .collect();
    for r in ex.lines.iter().filter(|r| numbered(&r.ref_)) {
        oebb_ways.extend(r.ways.iter().copied());
    }
    for (ri, rel) in ex.lines.iter().enumerate() {
        let members: Vec<usize> = rel.ways.iter().filter_map(|id| by_id.get(id).copied()).collect();
        let g = if numbered(&rel.ref_) {
            group(&mut groups, &rel.ref_, true)
        } else {
            if rel.name.is_empty()
                || numbered(&rel.name)
                || (members.len() as f64) < jmax(1.0, rel.ways.len() as f64 / 2.0)
            {
                continue;
            }
            let oebb = members
                .iter()
                .filter(|&&wi| oebb_ways.contains(&ex.ways[wi].id))
                .count();
            if oebb as f64 >= members.len() as f64 / 2.0 {
                continue;
            }
            group(&mut groups, &rel.name, false)
        };
        let g = &mut groups[g];
        g.rels.push(ri);
        for wi in members {
            if g.has.insert(wi) {
                g.ways.push(wi);
            }
        }
    }
    // railways without a route=tracks relation: their named ways
    let in_rel: FxHashSet<i64> = ex.lines.iter().flat_map(|r| r.ways.iter().copied()).collect();
    let mut taken: FxHashSet<String> = groups.iter().map(|g| g.key.clone()).collect();
    for r in &ex.lines {
        taken.insert(r.name.clone());
    }
    for w in &ex.ways {
        if oebb_ways.contains(&w.id)
            && let Some(n) = w.tags.get("name")
        {
            taken.insert(n.clone());
        }
    }
    let kinds: &[&str] = if opts.light_rail {
        &["rail", "narrow_gauge", "light_rail"]
    } else {
        &["rail", "narrow_gauge"]
    };
    let mut named: Vec<(&str, Vec<usize>)> = Vec::new();
    let mut named_at: FxHashMap<&str, usize> = FxHashMap::default();
    for (wi, w) in ex.ways.iter().enumerate() {
        let t = &w.tags;
        let Some(name) = truthy(t, "name") else { continue };
        if truthy(t, "tunnel").is_some()
            || truthy(t, "bridge").is_some()
            || in_rel.contains(&w.id)
            || oebb_ways.contains(&w.id)
        {
            continue;
        }
        if !kinds.contains(&t.get("railway").map_or("", String::as_str)) {
            continue;
        }
        let usage = t.get("usage").map(String::as_str);
        if usage != Some("main") && usage != Some("branch") {
            continue;
        }
        let i = *named_at.entry(name).or_insert_with(|| {
            named.push((name, Vec::new()));
            named.len() - 1
        });
        named[i].1.push(wi);
    }
    let draisine = Re::new("draisine", "i");
    let way_km = |w: &Way| {
        let mut s = 0.0;
        for i in 1..w.nodes.len() {
            if let (Some(&a), Some(&b)) = (ex.coords.get(&w.nodes[i - 1]), ex.coords.get(&w.nodes[i])) {
                s += dist_km(a, b);
            }
        }
        s
    };
    for (name, ws) in named {
        if taken.contains(name) || draisine.test(name) || common(ex, &ws, "operator").is_none() {
            continue;
        }
        if ws.iter().fold(0.0, |s, &wi| s + way_km(&ex.ways[wi])) < 5.0 {
            continue;
        }
        let g = group(&mut groups, name, false);
        for wi in ws {
            groups[g].has.insert(wi);
            groups[g].ways.push(wi);
        }
    }
    groups.sort_by(|a, b| {
        (b.oebb as i32 - a.oebb as i32)
            .cmp(&0)
            .then_with(|| js::locale_compare(&a.key, &b.key))
    });

    let source = format!(
        "OpenStreetMap ({}), © OpenStreetMap contributors, ODbL 1.0",
        ex.source
    );
    let built: Vec<Option<Line>> = {
        use rayon::prelude::*;
        groups
            .par_iter()
            .map(|g| {
                let line_ways: Vec<usize> = g.ways.iter().copied().filter(|&wi| !is_crossover(wi)).collect();
                let members: FxHashSet<i64> = if !g.rels.is_empty() {
                    g.rels
                        .iter()
                        .flat_map(|&ri| ex.lines[ri].ways.iter().copied())
                        .collect()
                } else if g.oebb {
                    FxHashSet::default()
                } else {
                    g.ways.iter().map(|&wi| ex.ways[wi].id).collect()
                };
                let r = if g.oebb {
                    g.key.clone()
                } else {
                    format!("\u{0}{}", g.key)
                };
                let tracks = line_tracks(&cx, &graphs, &r, &line_ways, &members, opts);
                if tracks.is_empty() {
                    return None;
                }
                let rel = g.rels.first().map(|&ri| &ex.lines[ri]);
                let name = if g.oebb {
                    match rel {
                        Some(r) if !r.name.is_empty() && r.name != g.key => Some(r.name.clone()),
                        _ => g
                            .ways
                            .iter()
                            .map(|&wi| &ex.ways[wi].tags)
                            .find(|t| {
                                truthy(t, "name").is_some()
                                    && truthy(t, "tunnel").is_none()
                                    && truthy(t, "bridge").is_none()
                            })
                            .or_else(|| {
                                g.ways
                                    .iter()
                                    .map(|&wi| &ex.ways[wi].tags)
                                    .find(|t| truthy(t, "name").is_some())
                            })
                            .and_then(|t| t.get("name").cloned()),
                    }
                } else {
                    Some(g.key.clone())
                };
                let gauge = common(ex, &line_ways, "gauge");
                let operator = rel
                    .map(|r| r.operator.clone())
                    .filter(|o| !o.is_empty())
                    .or_else(|| common(ex, &line_ways, "operator"));
                let nonempty = |s: Option<&String>| s.filter(|s| !s.is_empty()).cloned();
                let ref_ = if g.oebb {
                    Some(g.key.clone())
                } else {
                    g.rels
                        .iter()
                        .map(|&ri| &ex.lines[ri].ref_)
                        .find(|r| !r.is_empty())
                        .cloned()
                };
                Some(Line {
                    id: line_id(&g.key),
                    name: name
                        .map(|n| without_ref(&n, ref_.as_deref()))
                        .filter(|n| !n.is_empty()),
                    ref_: ref_.filter(|r| !r.is_empty()),
                    operator,
                    gauge,
                    wikidata: g
                        .rels
                        .iter()
                        .find_map(|&ri| nonempty(ex.lines[ri].wikidata.as_ref())),
                    from: nonempty(rel.and_then(|r| r.from.as_ref())),
                    to: nonempty(rel.and_then(|r| r.to.as_ref())),
                    source: source.clone(),
                    tracks,
                    connections: None,
                })
            })
            .collect()
    };
    built.into_iter().flatten().collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_without_ref() {
        let w = |n, r| without_ref(n, Some(r));
        assert_eq!(
            w("1: Budapest-Keleti–Hegyeshalom oh.", "1"),
            "Budapest-Keleti–Hegyeshalom oh."
        );
        assert_eq!(
            w("L101 Čakovec – Mursko Središće", "L101"),
            "Čakovec – Mursko Središće"
        );
        assert_eq!(w("048 - Bifurcación Vinalopó", "048"), "Bifurcación Vinalopó");
        assert_eq!(w("10: Győr–Celldömölk", "1"), "10: Győr–Celldömölk");
        assert_eq!(w("118 01", "118 01"), "118 01");
        assert_eq!(without_ref("Raaberbahn", None), "Raaberbahn");
    }

    #[test]
    fn parsing() {
        assert_eq!(parse_position(Some("35,129")), Some(35.129));
        assert_eq!(parse_position(Some("35.1+20")), Some(35.1 + 20.0 / 1000.0));
        assert_eq!(parse_position(Some(" 12.5 ; 13")), Some(12.5));
        assert_eq!(parse_position(Some(";5")), Some(0.0));
        assert_eq!(parse_position(Some("abc")), None);
        assert_eq!(parse_speed(Some("100")), Some(100.0));
        assert_eq!(parse_speed(Some("100 km/h")), Some(100.0));
        assert_eq!(parse_speed(Some("60 mph")), Some(97.0));
        assert_eq!(parse_speed(Some("60mph")), Some(97.0));
        assert_eq!(parse_speed(Some("signals")), None);
        assert_eq!(parse_ele(Some("582,5 m")), Some(583.0));
        assert_eq!(track_of(Some("e21"), false), Some('1'));
        assert_eq!(track_of(Some("E22"), false), Some('2'));
        assert_eq!(track_of(Some("e23"), false), None);
        assert_eq!(track_of(Some("312"), false), Some('2'));
        assert_eq!(track_of(Some("3"), false), None);
        assert_eq!(track_of(None, false), None);
        assert_eq!(track_of(Some("2"), false), None);
        assert_eq!(track_of(Some("2"), true), Some('2'));
        assert_eq!(track_of(Some("2bis"), true), None);
        assert_eq!(parse_position(Some("-0.264")), Some(-0.264));
        assert_eq!(parse_position(None), None);
    }

    fn close(a: f64, b: f64) -> bool {
        (a - b).abs() < 0.005
    }

    #[test]
    fn chainage() {
        let a = |s, km| Anchor { s, km };
        // the third is a wrong position (another line)
        let f = Chainage::fit(&[a(0.0, 10.0), a(1.0, 11.0), a(1.5, 99.0), a(2.0, 12.2)]).unwrap();
        assert!(close(f.at(0.5), 10.5));
        assert!(close(f.at(1.5), 11.6));
        assert!(close(f.at(3.0), 13.2)); // slope 1 beyond
        let f = Chainage::fit(&[a(0.0, 20.0), a(2.0, 18.0)]).unwrap();
        assert!(close(f.at(1.0), 19.0));
        assert!(close(f.at(3.0), 17.0));
        assert!(Chainage::fit(&[a(0.0, 1.0)]).is_none());
    }

    #[test]
    fn curve_radius() {
        // arc of radius 500 m, 1 km long, preceded and followed by straights
        let r = 0.5 / 111.32;
        let k = (47f64).to_radians().cos();
        let mut pts: Vec<Coord> = Vec::new();
        let mut x = -1.0;
        while x < 0.0 {
            pts.push([47.0, 11.0 + x / 111.32 / k]);
            x += 0.01;
        }
        let mut a: f64 = 0.0;
        while a <= 2.0 {
            pts.push([47.0 + r - r * a.cos(), 11.0 + (r * a.sin()) / k]);
            a += 0.01;
        }
        let mut s = vec![0.0];
        for i in 1..pts.len() {
            s.push(s[i - 1] + dist_km(pts[i - 1], pts[i]));
        }
        let curves = curve_sections(&pts, &s);
        assert_eq!(curves.len(), 1);
        let [from, to, radius] = curves[0];
        assert!(radius > 470.0 && radius < 530.0);
        assert!(from > 0.8 && to - from > 0.8);
    }

    #[test]
    fn short_arc_with_transitions() {
        // straight, 20 m clothoid, 80 m arc R 100 m, 20 m clothoid, straight; nodes every 5 m:
        // the chord median alone gave 130 m
        let k = (47f64).to_radians().cos();
        let (mut x, mut y, mut h) = (0.0f64, 0.0f64, 0.0f64);
        let mut xy = vec![(x, y)];
        let mut acc = 0.0;
        for (len, k0, k1) in [
            (300.0, 0.0, 0.0),
            (20.0, 0.0, 0.01),
            (80.0, 0.01, 0.01),
            (20.0, 0.01, 0.0),
            (300.0, 0.0, 0.0),
        ] {
            let n = (len / 0.5) as usize;
            for i in 0..n {
                h += (k0 + (k1 - k0) * (i as f64 + 0.5) / n as f64) * 0.5;
                x += 0.5 * h.cos();
                y += 0.5 * h.sin();
                acc += 0.5;
                if acc >= 5.0 {
                    xy.push((x, y));
                    acc = 0.0;
                }
            }
        }
        let pts: Vec<Coord> = xy
            .iter()
            .map(|&(x, y)| [47.0 + y / 111_320.0, 11.0 + x / 111_320.0 / k])
            .collect();
        let mut s = vec![0.0];
        for i in 1..pts.len() {
            s.push(s[i - 1] + dist_km(pts[i - 1], pts[i]));
        }
        let r = curve_sections(&pts, &s)
            .iter()
            .map(|c| c[2])
            .fold(f64::INFINITY, f64::min);
        assert!((95.0..=110.0).contains(&r), "{r}");
    }

    #[test]
    fn hairpin_in_s_bend() {
        // straight, R 200 left (0.8 rad), R 50 right (3 rad), R 200 left, straight: the hairpin
        // must keep its own radius instead of vanishing in the median of the whole bend
        let k = (47f64).to_radians().cos();
        let (mut p, mut h) = ([0.0f64, 0.0f64], 0.0f64); // x/y km, heading
        let mut xy = vec![p];
        let mut go = |len: f64, r: f64, xy: &mut Vec<[f64; 2]>| {
            let mut d = 0.0;
            while d < len {
                if r != 0.0 {
                    h += 0.002 / r;
                }
                p = [p[0] + 0.002 * h.cos(), p[1] + 0.002 * h.sin()];
                xy.push(p);
                d += 0.002;
            }
        };
        go(0.5, 0.0, &mut xy);
        go(0.2 * 0.8, 0.2, &mut xy);
        go(0.05 * 3.0, -0.05, &mut xy);
        go(0.2 * 0.8, 0.2, &mut xy);
        go(0.5, 0.0, &mut xy);
        let pts: Vec<Coord> = xy
            .iter()
            .map(|q| [47.0 + q[1] / 111.32, 11.0 + q[0] / 111.32 / k])
            .collect();
        let mut s = vec![0.0];
        for i in 1..pts.len() {
            s.push(s[i - 1] + dist_km(pts[i - 1], pts[i]));
        }
        let radii: Vec<f64> = curve_sections(&pts, &s).iter().map(|c| c[2]).collect();
        assert!(radii.iter().any(|&r| (45.0..=55.0).contains(&r)), "{radii:?}");
        assert!(radii.iter().any(|&r| (180.0..=220.0).contains(&r)), "{radii:?}");
    }

    #[test]
    fn cheapest_path() {
        let ex: Extract = serde_json::from_str(
            r#"{"source":"","created":"","lines":[],"nodes":[],
            "ways":[{"id":1,"nodes":[1,2,3],"tags":{"ref":"101 01"}},{"id":2,"nodes":[1,4,3],"tags":{"ref":""}}],
            "coords":{"1":[47,11],"2":[47,11.01],"3":[47,11.02],"4":[47.01,11.01]}}"#,
        )
        .unwrap();
        let adj = track_graph(&ex, 0..2);
        let has_ref = |e: &Edge| truthy(&ex.ways[e.way].tags, "ref").is_some();
        let p = shortest_path(&adj, 1, 3, |e| e.len * if has_ref(e) { 1.0 } else { 0.1 }).unwrap();
        assert_eq!(p.iter().map(|e| e.b).collect::<Vec<_>>(), [4, 3]);
        let q = shortest_path(&adj, 1, 3, |e| e.len).unwrap();
        assert_eq!(q.iter().map(|e| e.b).collect::<Vec<_>>(), [2, 3]);
        assert!(shortest_path(&adj, 1, 99, |e| e.len).is_none());
    }
}
