//! Travel times between all nodes of a periodic timetable (Connection Scan over a few hours of
//! the Takt), averaged over the start minute, weighted by a gravity proxy (product of the nodes'
//! number of line directions). Independent of the transfer weights the optimiser uses, so it checks
//! whether "better" in the objective is better for passengers.

use crate::basemap::{self, Basemap, Frame};
use crate::model::Net;
use crate::svg::{Svg, TEXT, TEXT2, diverging};

#[derive(Clone, Copy)]
struct Conn {
    dep: i32,
    arr: i32,
    from: usize,
    to: usize,
    trip: usize,
    /// passengers may board at `from` / alight at `to`
    board: bool,
    alight: bool,
}

pub struct Travel {
    pub mct: i32,
    /// Umsteigewiderstand: minutes added per transfer (0: pure travel time)
    pub penalty: i32,
    pub step: i32,
    /// gravity weight per node
    pub size: Vec<f64>,
}

pub const WINDOW: i32 = 960;

/// default Umsteigewiderstand for every `Travel` (set once from `--penalty`)
pub static PENALTY: std::sync::atomic::AtomicI32 = std::sync::atomic::AtomicI32::new(0);

/// 1: `Pax::coarse` for every search (set once from `--coarse`)
pub static COARSE: std::sync::atomic::AtomicI32 = std::sync::atomic::AtomicI32::new(0);

impl Travel {
    pub fn new(net: &Net, mct: i32) -> Self {
        Travel {
            mct,
            penalty: PENALTY.load(std::sync::atomic::Ordering::Relaxed),
            step: 5,
            size: net.nodes.iter().map(|n| n.trainruns as f64).collect(),
        }
    }

    fn connections(net: &Net, o: &[i32]) -> Vec<Conn> {
        let mut c = Vec::new();
        let mut trip = 0;
        for (d, dir) in net.dirs.iter().enumerate() {
            let run = dir.run_time();
            let mut k = -((run + dir.period) / dir.period) - 1;
            loop {
                let base = o[d] + k * dir.period;
                if base > WINDOW {
                    break;
                }
                for w in dir.stops.windows(2) {
                    let dep = base + w[0].dep.unwrap();
                    let arr = base + w[1].arr.unwrap();
                    if arr < 0 || dep > WINDOW {
                        continue;
                    }
                    c.push(Conn {
                        dep,
                        arr,
                        from: w[0].node,
                        to: w[1].node,
                        trip,
                        board: !w[0].non_stop,
                        alight: !w[1].non_stop,
                    });
                }
                trip += 1;
                k += 1;
            }
        }
        c.sort_by_key(|x| (x.dep, x.arr));
        c
    }

    /// mean travel time (min) per (origin, destination), over start minutes 0, step, … < 60;
    /// `2 * WINDOW` where unreachable. One scan per origin carries all start minutes at once
    /// (a label per start, a bit per start in each trip's boarded mask).
    pub fn matrix(&self, net: &Net, o: &[i32]) -> Vec<Vec<f64>> {
        const MAX: i32 = i32::MAX / 2;
        let conns = Self::connections(net, o);
        let ntrips = conns.iter().map(|c| c.trip).max().unwrap_or(0) + 1;
        let n = net.nodes.len();
        let starts: Vec<i32> = (0..60).step_by(self.step as usize).collect();
        let k = starts.len();
        assert!(k <= 64);
        let begin = conns.partition_point(|c| c.dep < 0);
        let mut out = vec![vec![0.0; n]; n];
        let mut arr = vec![MAX; n * k];
        // penalty minutes collected so far (labels) and when on a trip
        let mut pen = vec![0i32; n * k];
        let mut tpen = vec![0i32; ntrips * k];
        let mut on = vec![0u64; ntrips];
        let p = self.penalty;
        for u in 0..n {
            arr.iter_mut().for_each(|a| *a = MAX);
            on.iter_mut().for_each(|t| *t = 0);
            for (j, &s) in starts.iter().enumerate() {
                arr[u * k + j] = s;
                pen[u * k + j] = 0;
                for &(w, d) in &net.links[u] {
                    arr[w * k + j] = s + d;
                    pen[w * k + j] = 0;
                }
            }
            for c in &conns[begin..] {
                let mut m = on[c.trip];
                let tb = c.trip * k;
                if c.board {
                    let base = c.from * k;
                    let (slack, add) = if c.from == u { (0, 0) } else { (self.mct, p) };
                    for j in 0..k {
                        if arr[base + j] + slack <= c.dep {
                            let np = pen[base + j] + add;
                            if m >> j & 1 == 0 {
                                m |= 1 << j;
                                tpen[tb + j] = np;
                            } else if np < tpen[tb + j] {
                                tpen[tb + j] = np;
                            }
                        }
                    }
                    on[c.trip] = m;
                }
                if m != 0 && c.alight {
                    let base = c.to * k;
                    for j in 0..k {
                        if m >> j & 1 == 1 {
                            let g = c.arr + tpen[tb + j];
                            if g < arr[base + j].saturating_add(pen[base + j]) {
                                arr[base + j] = c.arr;
                                pen[base + j] = tpen[tb + j];
                                // onward by tram/foot: one more change
                                for &(w, d) in &net.links[c.to] {
                                    let b = w * k + j;
                                    if g + d + p < arr[b].saturating_add(pen[b]) {
                                        arr[b] = c.arr + d;
                                        pen[b] = tpen[tb + j] + p;
                                    }
                                }
                            }
                        }
                    }
                }
            }
            for v in 0..n {
                let mut t = 0.0;
                for (j, &s) in starts.iter().enumerate() {
                    let a = arr[v * k + j];
                    t += if a >= MAX {
                        (WINDOW * 2) as f64
                    } else {
                        (a + pen[v * k + j] - s) as f64
                    };
                }
                out[u][v] = t / k as f64;
            }
        }
        out
    }

    /// gravity-weighted mean travel time over all pairs of distinct nodes
    pub fn mean(&self, m: &[Vec<f64>]) -> f64 {
        let (mut s, mut w) = (0.0, 0.0);
        for (u, row) in m.iter().enumerate() {
            for (v, t) in row.iter().enumerate() {
                if u != v && *t < WINDOW as f64 {
                    let ww = self.size[u] * self.size[v];
                    s += ww * t;
                    w += ww;
                }
            }
        }
        s / w
    }

    /// per node: weighted mean change of its travel times to and from all others
    pub fn per_node(&self, a: &[Vec<f64>], b: &[Vec<f64>]) -> Vec<f64> {
        let n = a.len();
        (0..n)
            .map(|u| {
                let (mut s, mut w) = (0.0, 0.0);
                for v in 0..n {
                    if u == v || a[u][v] >= WINDOW as f64 || b[u][v] >= WINDOW as f64 {
                        continue;
                    }
                    let ww = self.size[v];
                    s += ww * ((b[u][v] - a[u][v]) + (b[v][u] - a[v][u])) / 2.0;
                    w += ww;
                }
                if w > 0.0 { s / w } else { 0.0 }
            })
            .collect()
    }
}

pub fn node_map(net: &Net, base: &Basemap, delta: &[f64], title: &str, sub: &str) -> String {
    let f = Frame::austria(20.0, 90.0, 2.0);
    let mut svg = Svg::new(f.width() + 40.0, f.height() + 160.0);
    svg.text(20.0, 30.0, title, 16.0, "start", TEXT, 600);
    svg.text(20.0, 50.0, sub, 11.0, "start", TEXT2, 400);
    basemap::draw(&mut svg, &f, base);
    let max = 15.0;
    let mut idx: Vec<usize> = (0..net.nodes.len()).collect();
    idx.sort_by(|a, b| delta[*a].abs().total_cmp(&delta[*b].abs()));
    let radius = |n: &crate::model::Node| {
        if net.nodes.len() > 100 {
            3.0 + (n.trainruns as f64).sqrt() * 1.2
        } else {
            4.0 + (n.trainruns as f64).sqrt() * 1.6
        }
    };
    for &i in &idx {
        let n = &net.nodes[i];
        let (x, y) = f.p(n.x, n.y);
        svg.raw("<g>");
        svg.title(&format!(
            "{}: {:+.1}′ im Mittel zu allen anderen Knoten",
            n.name, delta[i]
        ));
        svg.circle(x, y, radius(n), &diverging(delta[i] / max), "#ffffff", 1.5);
        svg.raw("</g>");
    }
    // labels: big nodes first, then the largest changes; none that would overlap another
    let mut order: Vec<usize> = (0..net.nodes.len())
        .filter(|&i| delta[i].abs() >= 2.0 || net.nodes[i].trainruns >= 16)
        .collect();
    order.sort_by(|&a, &b| {
        // big nodes by size, the rest by size of the change
        let big = |i: usize| net.nodes[i].trainruns >= 16;
        big(b).cmp(&big(a)).then(if big(a) && big(b) {
            net.nodes[b].trainruns.cmp(&net.nodes[a].trainruns)
        } else {
            delta[b].abs().total_cmp(&delta[a].abs())
        })
    });
    let mut boxes: Vec<(f64, f64, f64, f64)> = Vec::new();
    let max_labels = if net.nodes.len() > 100 { 45 } else { 60 };
    for i in order {
        if boxes.len() >= max_labels {
            break;
        }
        let n = &net.nodes[i];
        let (x, y) = f.p(n.x, n.y);
        let r = radius(n);
        // big nets: regional codes are cryptic, names are clearer
        let name = if net.nodes.len() > 100 {
            let s: String = n.name.chars().take(18).collect();
            if n.name.chars().count() > 18 {
                format!("{s}…")
            } else {
                s
            }
        } else {
            n.code.clone()
        };
        let label = format!("{name} {:+.1}′", delta[i]);
        let w = 6.0 * label.chars().count() as f64;
        let b = (x + r + 2.0, y - 6.0, x + r + 4.0 + w, y + 6.0);
        if boxes
            .iter()
            .any(|o| b.0 < o.2 && o.0 < b.2 && b.1 < o.3 && o.1 < b.3)
        {
            continue;
        }
        boxes.push(b);
        svg.raw(&format!(
            r##"<text x="{:.1}" y="{:.1}" font-size="10" fill="{TEXT}" stroke="#ffffff" stroke-width="3" paint-order="stroke">{}</text>"##,
            x + r + 3.0,
            y + 4.0,
            crate::svg::esc(&label)
        ));
    }
    let ly = f.height() + 120.0;
    svg.text(
        20.0,
        ly - 8.0,
        "Mittlere Reisezeitänderung zu allen anderen Knoten (gewichtet nach Größe):",
        11.0,
        "start",
        TEXT,
        400,
    );
    for i in 0..9 {
        let v = (i as f64 - 4.0) / 4.0 * max;
        svg.rect(20.0 + i as f64 * 44.0, ly, 40.0, 12.0, &diverging(v / max));
        svg.text(
            40.0 + i as f64 * 44.0,
            ly + 26.0,
            &format!("{v:+.1}′"),
            10.0,
            "middle",
            TEXT2,
            400,
        );
    }
    svg.text(
        20.0 + 9.0 * 44.0 + 10.0,
        ly + 10.0,
        "blau: schneller · rot: langsamer · Kreisgröße: Zahl der Linien am Knoten",
        11.0,
        "start",
        TEXT2,
        400,
    );
    svg.finish()
}

/// passenger objective J = mean travel time + 0.2′ per vehicle + 1′ per minute of headway conflict
/// (all in minutes of mean travel time), and an iterated local search on it
pub struct Pax<'a> {
    pub prob: &'a crate::opt::Problem<'a>,
    pub tr: &'a Travel,
    pub w_vehicle: f64,
    pub w_conflict: f64,
    /// forced knot: node, penalty per unit of (1 − knot share at :00/:30)
    pub knot: Option<(usize, f64)>,
    /// try only every 5th minute and ±5′ around the current one (big nets)
    pub coarse: bool,
}

impl<'a> Pax<'a> {
    pub fn new(prob: &'a crate::opt::Problem<'a>, tr: &'a Travel) -> Self {
        Pax {
            prob,
            tr,
            w_vehicle: 0.2,
            w_conflict: 1.0,
            knot: None,
            coarse: COARSE.load(std::sync::atomic::Ordering::Relaxed) == 1,
        }
    }

    pub fn j(&self, o: &[i32]) -> f64 {
        let k = match self.knot {
            Some((n, w)) => {
                w * (1.0 - crate::figures::knot_share_at(&crate::figures::events(self.prob.net, o, n), 0))
            }
            None => 0.0,
        };
        self.j_plain(o) + k
    }

    /// J without the knot penalty
    pub fn j_plain(&self, o: &[i32]) -> f64 {
        let m = self.prob.metrics(o);
        self.tr.mean(&self.tr.matrix(self.prob.net, o))
            + self.w_vehicle * m.vehicles
            + self.w_conflict * m.conflict_min
    }

    fn set(&self, o: &mut [i32], d: usize, v: i32) {
        o[d] = v;
        if let Some((q, c)) = self.prob.partner[d] {
            o[q] = (c - v).rem_euclid(self.prob.net.dirs[d].period);
        }
    }

    /// coordinate descent: per direction the best minute, until no change
    pub fn descend(&self, start: &[i32]) -> (Vec<i32>, f64) {
        use rayon::prelude::*;
        let net = self.prob.net;
        let mut o = start.to_vec();
        let mut cur = self.j(&o);
        loop {
            let mut improved = false;
            for d in 0..net.dirs.len() {
                if !self.prob.movable[d] || (self.prob.partner[d].is_some() && net.dirs[d].dir == 1) {
                    continue;
                }
                let per = net.dirs[d].period;
                let cur_v = o[d];
                let cand: Vec<i32> = (0..per)
                    .filter(|&v| {
                        let dist = (v - cur_v).rem_euclid(per).min((cur_v - v).rem_euclid(per));
                        !self.coarse || v % 5 == 0 || dist <= 5
                    })
                    .collect();
                let (jv, v) = cand
                    .into_par_iter()
                    .map(|v| {
                        let mut x = o.clone();
                        self.set(&mut x, d, v);
                        (self.j(&x), v)
                    })
                    .min_by(|a, b| a.0.total_cmp(&b.0))
                    .unwrap();
                if jv < cur - 1e-6 {
                    self.set(&mut o, d, v);
                    cur = jv;
                    improved = true;
                }
            }
            if !improved {
                return (o, cur);
            }
        }
    }

    /// iterated local search: descend, kick a few random lines, descend, keep if better
    pub fn search(&self, start: &[i32], rounds: usize, seed: u64) -> Vec<i32> {
        let net = self.prob.net;
        let mut rng = crate::opt::Rng(seed.wrapping_mul(0x9E3779B97F4A7C15) | 1);
        let (mut best, mut bj) = self.descend(start);
        let movable: Vec<usize> = (0..net.dirs.len())
            .filter(|&d| self.prob.movable[d] && !(self.prob.partner[d].is_some() && net.dirs[d].dir == 1))
            .collect();
        for _ in 0..rounds {
            let mut x = best.clone();
            for _ in 0..3 {
                let d = movable[rng.below(movable.len())];
                let v = rng.below(net.dirs[d].period as usize) as i32;
                self.set(&mut x, d, v);
            }
            let (y, jy) = self.descend(&x);
            if jy < bj - 1e-6 {
                best = y;
                bj = jy;
            }
        }
        best
    }
}
