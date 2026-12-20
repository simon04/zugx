//! Periodic timetable with fixed running times: every line direction gets an offset (minute of
//! its first departure), everything else is as today. This is PESP (docs/weisser-fahrplan.md § 6.3)
//! with the drive and dwell activities fixed, solved by simulated annealing.
//!
//! Objective (all per hour of the basic Takt, smaller is better):
//! - transfers: Σ weight · (wait − minimum transfer time) over plausible transfers at nodes;
//! - headways: penalty per minute two trains on the same edge and direction are closer than the
//!   minimum headway at either end (this also forbids overtaking between nodes);
//! - vehicles: Σ weight · ⌈cycle / Takt⌉ per line whose two directions turn at the same termini.

use crate::model::{Net, category_group};

#[derive(Clone, Debug)]
pub struct Params {
    /// minimum transfer time (min)
    pub mct: i32,
    /// transfer weight per category group pair (FV, REX/CJX, S/R)
    pub cw: [f64; 3],
    /// minimum headway on an edge (min)
    pub headway: i32,
    /// penalty per minute of headway violation
    pub w_headway: f64,
    /// cost of one vehicle in weighted transfer minutes
    pub w_vehicle: f64,
    /// minimum turnaround per category group (min)
    pub turn: [i32; 3],
    /// keep directions that touch a border node at today's minute
    pub fix_border: bool,
    /// symmetric timetable: the back direction mirrors the forward one around :00
    pub sym: bool,
    pub iterations: u64,
    /// annealing temperature start and end
    pub t0: f64,
    pub t1: f64,
    pub restarts: usize,
}

impl Default for Params {
    fn default() -> Self {
        Params {
            mct: 4,
            cw: [3.0, 2.0, 1.0],
            headway: 3,
            w_headway: 1000.0,
            w_vehicle: 60.0,
            turn: [10, 6, 4],
            fix_border: true,
            sym: false,
            t0: 300.0,
            t1: 0.5,
            iterations: 4_000_000,
            restarts: 16,
        }
    }
}

#[derive(Clone, Debug)]
pub enum Term {
    /// arrival of `a` at relative minute `ta`, departure of `b` at `tb`, common period `g`
    Transfer {
        a: usize,
        ta: i32,
        b: usize,
        tb: i32,
        g: i32,
        w: f64,
        node: usize,
    },
    /// `d1`, `d2` run over the same edge in the same direction: departure and arrival minutes
    Headway {
        d1: usize,
        x1: i32,
        y1: i32,
        d2: usize,
        x2: i32,
        y2: i32,
        g: i32,
        edge: (usize, usize),
    },
    /// directions `f` and `b` of one line turn into each other at both ends
    Turn {
        f: usize,
        fe: i32,
        b: usize,
        be: i32,
        t: i32,
        m: i32,
        line: usize,
    },
}

pub struct Problem<'a> {
    pub net: &'a Net,
    pub p: Params,
    pub terms: Vec<Term>,
    /// term indexes per direction
    pub touch: Vec<Vec<usize>>,
    pub movable: Vec<bool>,
    /// with `sym`: partner direction and constant c, offset(partner) = c − offset(this) (mod Takt)
    pub partner: Vec<Option<(usize, i32)>>,
}

fn md(x: i32, m: i32) -> i32 {
    x.rem_euclid(m)
}

impl<'a> Problem<'a> {
    pub fn new(net: &'a Net, p: Params) -> Self {
        Self::with_headways(net, p, None)
    }

    /// headway pairs (d1, d2, edge) that count; None: those today's timetable keeps
    pub fn headway_pairs(&self) -> std::collections::HashSet<(usize, usize, (usize, usize))> {
        self.terms
            .iter()
            .filter_map(|t| match t {
                Term::Headway { d1, d2, edge, .. } => Some((*d1, *d2, *edge)),
                _ => None,
            })
            .collect()
    }

    pub fn with_headways(
        net: &'a Net,
        p: Params,
        allowed: Option<&std::collections::HashSet<(usize, usize, (usize, usize))>>,
    ) -> Self {
        let mut terms = Vec::new();
        let nd = net.dirs.len();
        // transfers
        for (ai, a) in net.dirs.iter().enumerate() {
            for (i, sa) in a.stops.iter().enumerate().skip(1) {
                if sa.non_stop {
                    continue;
                }
                let prev = a.stops[i - 1].node;
                let next_a = a.stops.get(i + 1).map(|s| s.node);
                for (bi, b) in net.dirs.iter().enumerate() {
                    if b.line == a.line {
                        continue;
                    }
                    for (j, sb) in b.stops.iter().enumerate() {
                        if sb.node != sa.node || sb.non_stop || j + 1 == b.stops.len() {
                            continue;
                        }
                        let next_b = b.stops[j + 1].node;
                        // back where we came from, or where `a` goes anyway
                        if next_b == prev || Some(next_b) == next_a {
                            continue;
                        }
                        // `b` itself comes from where `a` comes from: no transfer needed
                        if j > 0 && b.stops[j - 1].node == prev {
                            continue;
                        }
                        let w = p.cw[category_group(&a.category)] * p.cw[category_group(&b.category)];
                        terms.push(Term::Transfer {
                            a: ai,
                            ta: sa.arr.unwrap(),
                            b: bi,
                            tb: sb.dep.unwrap(),
                            g: a.period.min(b.period),
                            w,
                            node: sa.node,
                        });
                    }
                }
            }
        }
        // headways on shared edges
        for d1 in 0..nd {
            for d2 in d1 + 1..nd {
                let (a, b) = (&net.dirs[d1], &net.dirs[d2]);
                for i in 0..a.stops.len() - 1 {
                    for j in 0..b.stops.len() - 1 {
                        if a.stops[i].node == b.stops[j].node && a.stops[i + 1].node == b.stops[j + 1].node {
                            terms.push(Term::Headway {
                                d1,
                                x1: a.stops[i].dep.unwrap(),
                                y1: a.stops[i + 1].arr.unwrap(),
                                d2,
                                x2: b.stops[j].dep.unwrap(),
                                y2: b.stops[j + 1].arr.unwrap(),
                                g: a.period.min(b.period),
                                edge: (a.stops[i].node, a.stops[i + 1].node),
                            });
                        }
                    }
                }
            }
        }
        // turnarounds
        for (li, l) in net.lines.iter().enumerate() {
            if l.dirs.len() != 2 {
                continue;
            }
            let (f, b) = (&net.dirs[l.dirs[0]], &net.dirs[l.dirs[1]]);
            if f.period != b.period || f.last() != b.first() || b.last() != f.first() {
                continue;
            }
            terms.push(Term::Turn {
                f: l.dirs[0],
                fe: f.run_time(),
                b: l.dirs[1],
                be: b.run_time(),
                t: f.period,
                m: p.turn[category_group(&l.category)],
                line: li,
            });
        }
        // what runs today must stay possible: headway pairs that today's timetable already
        // breaks evidently have their own tracks or an overtaking station the node model can't see
        let today: Vec<i32> = net.dirs.iter().map(|d| d.today).collect();
        let probe = Problem {
            net,
            p: p.clone(),
            terms: terms.clone(),
            touch: vec![],
            movable: vec![],
            partner: vec![],
        };
        let terms: Vec<Term> = terms
            .iter()
            .enumerate()
            .filter(|(k, t)| match t {
                Term::Headway { d1, d2, edge, .. } => match allowed {
                    Some(set) => set.contains(&(*d1, *d2, *edge)),
                    None => probe.term_cost(*k, &today) == 0.0,
                },
                _ => true,
            })
            .map(|(_, t)| t.clone())
            .collect();
        let mut touch = vec![Vec::new(); nd];
        for (k, t) in terms.iter().enumerate() {
            let (x, y) = match t {
                Term::Transfer { a, b, .. } => (*a, *b),
                Term::Headway { d1, d2, .. } => (*d1, *d2),
                Term::Turn { f, b, .. } => (*f, *b),
            };
            touch[x].push(k);
            if y != x {
                touch[y].push(k);
            }
        }
        let movable: Vec<bool> = net
            .dirs
            .iter()
            .map(|d| !(p.fix_border && d.stops.iter().any(|s| net.nodes[s.node].border)))
            .collect();
        let mut partner = vec![None; nd];
        if p.sym {
            for l in &net.lines {
                if l.dirs.len() != 2 {
                    continue;
                }
                let (fi, bi) = (l.dirs[0], l.dirs[1]);
                let (f, b) = (&net.dirs[fi], &net.dirs[bi]);
                if f.period != b.period || !(movable[fi] && movable[bi]) {
                    continue;
                }
                let t = f.period;
                // θ_b ≡ −θ_f − dep_f(n) − arr_b(n) for every node both serve (and arr_f/dep_b)
                let mut cs = Vec::new();
                for sf in &f.stops {
                    for sb in &b.stops {
                        if sf.node != sb.node {
                            continue;
                        }
                        if let (Some(df), Some(ab)) = (sf.dep, sb.arr) {
                            cs.push(md(-df - ab, t));
                        }
                        if let (Some(af), Some(db)) = (sf.arr, sb.dep) {
                            cs.push(md(-af - db, t));
                        }
                    }
                }
                if cs.is_empty() {
                    continue;
                }
                let c = (0..t)
                    .min_by_key(|&c| {
                        cs.iter()
                            .map(|&x| {
                                let d = md(x - c, t);
                                d.min(t - d)
                            })
                            .sum::<i32>()
                    })
                    .unwrap();
                partner[fi] = Some((bi, c));
                partner[bi] = Some((fi, c));
            }
        }
        Problem {
            net,
            p,
            terms,
            touch,
            movable,
            partner,
        }
    }

    pub fn term_cost(&self, k: usize, o: &[i32]) -> f64 {
        match &self.terms[k] {
            Term::Transfer {
                a, ta, b, tb, g, w, ..
            } => *w * md(o[*b] + tb - o[*a] - ta - self.p.mct, *g) as f64,
            Term::Headway {
                d1,
                x1,
                y1,
                d2,
                x2,
                y2,
                g,
                ..
            } => {
                let h = self.p.headway;
                let dx = md(o[*d2] + x2 - o[*d1] - x1, *g);
                // arrival difference of the same pair of trains (no modulo: overtaking shows)
                let dy = dx + (y2 - x2) - (y1 - x1);
                let v = (h - dx).max(0) + (dx - (g - h)).max(0) + (h - dy).max(0) + (dy - (g - h)).max(0);
                self.p.w_headway * v as f64
            }
            Term::Turn {
                f, fe, b, be, t, m, ..
            } => {
                let tx = md(o[*b] - o[*f] - fe - m, *t) + m;
                let ty = md(o[*f] - o[*b] - be - m, *t) + m;
                let veh = (fe + be + tx + ty + t - 1) / t;
                self.p.w_vehicle * veh as f64
            }
        }
    }

    pub fn cost(&self, o: &[i32]) -> f64 {
        (0..self.terms.len()).map(|k| self.term_cost(k, o)).sum()
    }

    pub fn metrics(&self, o: &[i32]) -> Metrics {
        let mut m = Metrics::default();
        for (k, t) in self.terms.iter().enumerate() {
            match t {
                Term::Transfer {
                    a, ta, b, tb, g, w, ..
                } => {
                    let wait = md(o[*b] + tb - o[*a] - ta - self.p.mct, *g) + self.p.mct;
                    m.transfers += 1;
                    m.transfer_weight += w;
                    m.weighted_wait += w * wait as f64;
                    if wait <= self.p.mct + 5 {
                        m.good += 1;
                        m.good_weight += w;
                    }
                }
                Term::Headway { .. } => {
                    let c = self.term_cost(k, o) / self.p.w_headway;
                    if c > 0.0 {
                        m.conflicts += 1;
                        m.conflict_min += c;
                    }
                }
                Term::Turn { t, .. } => {
                    let v = self.term_cost(k, o) / self.p.w_vehicle;
                    m.vehicles += v;
                    m.vehicle_hours += v * *t as f64 / 60.0;
                }
            }
        }
        m.cost = self.cost(o);
        m
    }

    /// simulated annealing from `start`; returns the best offsets found
    pub fn anneal(&self, start: &[i32], seed: u64) -> (Vec<i32>, f64) {
        let mut rng = Rng(seed.wrapping_mul(0x9E3779B97F4A7C15) | 1);
        let mut o = start.to_vec();
        for d in 0..o.len() {
            if let Some((q, c)) = self.partner[d] {
                if self.net.dirs[d].dir == 0 {
                    o[q] = md(c - o[d], self.net.dirs[d].period);
                }
            }
        }
        let mut cost = self.cost(&o);
        let mut best = (o.clone(), cost);
        let movable: Vec<usize> = (0..o.len()).filter(|&d| self.movable[d]).collect();
        if movable.is_empty() {
            return best;
        }
        let n = self.p.iterations;
        let (t0, t1) = (self.p.t0, self.p.t1);
        let mut stamp = vec![0u64; self.terms.len()];
        let mut iter_id = 0u64;
        let mut ks: Vec<usize> = Vec::new();
        for it in 0..n {
            let temp = t0 * (t1 / t0).powf(it as f64 / n as f64);
            // move: one direction, or both directions of its line by the same shift
            let d = movable[rng.below(movable.len())];
            let per = self.net.dirs[d].period;
            let line = &self.net.lines[self.net.dirs[d].line];
            let both = !self.p.sym
                && rng.below(3) == 0
                && line.dirs.len() == 2
                && line.dirs.iter().all(|&x| self.movable[x]);
            let shift = if rng.below(2) == 0 {
                rng.below(per as usize) as i32
            } else {
                let s = 1 + rng.below(5) as i32;
                if rng.below(2) == 0 { s } else { per - s }
            };
            let moved: Vec<usize> = match self.partner[d] {
                Some((q, _)) => vec![d, q],
                None if both => line.dirs.clone(),
                None => vec![d],
            };
            iter_id += 1;
            ks.clear();
            for &x in &moved {
                for &k in &self.touch[x] {
                    if stamp[k] != iter_id {
                        stamp[k] = iter_id;
                        ks.push(k);
                    }
                }
            }
            let before: f64 = ks.iter().map(|&k| self.term_cost(k, &o)).sum();
            let old: Vec<i32> = moved.iter().map(|&x| o[x]).collect();
            o[d] = md(o[d] + shift, per);
            for &x in &moved {
                if x == d {
                    continue;
                }
                o[x] = match self.partner[d] {
                    Some((_, c)) => md(c - o[d], per),
                    None => md(o[x] + shift, self.net.dirs[x].period),
                };
            }
            let after: f64 = ks.iter().map(|&k| self.term_cost(k, &o)).sum();
            let delta = after - before;
            if delta <= 0.0 || rng.unit() < (-delta / temp).exp() {
                cost += delta;
                if cost < best.1 - 1e-9 {
                    best = (o.clone(), cost);
                }
            } else {
                for (&x, &v) in moved.iter().zip(old.iter()) {
                    o[x] = v;
                }
            }
        }
        // final greedy polish: best single offset per direction until no improvement
        let mut o = best.0;
        loop {
            let mut improved = false;
            for &d in &movable {
                let per = self.net.dirs[d].period;
                let cur = o[d];
                let mut ks: Vec<usize> = self.touch[d].clone();
                if let Some((q, _)) = self.partner[d] {
                    ks.extend(self.touch[q].iter().copied());
                    ks.sort_unstable();
                    ks.dedup();
                }
                let set = |o: &mut Vec<i32>, v: i32| {
                    o[d] = v;
                    if let Some((q, c)) = self.partner[d] {
                        o[q] = md(c - v, per);
                    }
                };
                let base: f64 = ks.iter().map(|&k| self.term_cost(k, &o)).sum();
                let mut bestv = (cur, base);
                for v in 0..per {
                    set(&mut o, v);
                    let c: f64 = ks.iter().map(|&k| self.term_cost(k, &o)).sum();
                    if c < bestv.1 - 1e-9 {
                        bestv = (v, c);
                    }
                }
                set(&mut o, bestv.0);
                if bestv.0 != cur {
                    improved = true;
                }
            }
            if !improved {
                break;
            }
        }
        let c = self.cost(&o);
        (o, c)
    }

    pub fn today(&self) -> Vec<i32> {
        self.net.dirs.iter().map(|d| d.today).collect()
    }

    /// random offsets for movable directions (the "blank sheet"), today's for fixed ones
    pub fn random(&self, seed: u64) -> Vec<i32> {
        let mut rng = Rng(seed.wrapping_mul(0xD1B54A32D192ED03) | 1);
        self.net
            .dirs
            .iter()
            .enumerate()
            .map(|(i, d)| {
                if self.movable[i] {
                    rng.below(d.period as usize) as i32
                } else {
                    d.today
                }
            })
            .collect()
    }
}

#[derive(Clone, Debug, Default)]
pub struct Metrics {
    pub cost: f64,
    pub transfers: usize,
    pub transfer_weight: f64,
    pub weighted_wait: f64,
    pub good: usize,
    pub good_weight: f64,
    pub conflicts: usize,
    pub conflict_min: f64,
    pub vehicles: f64,
    pub vehicle_hours: f64,
}

impl Metrics {
    pub fn avg_wait(&self) -> f64 {
        self.weighted_wait / self.transfer_weight.max(1e-9)
    }
    pub fn good_share(&self) -> f64 {
        self.good_weight / self.transfer_weight.max(1e-9)
    }
}

/// xorshift64*, enough for annealing
pub struct Rng(pub u64);

impl Rng {
    pub fn next(&mut self) -> u64 {
        self.0 ^= self.0 >> 12;
        self.0 ^= self.0 << 25;
        self.0 ^= self.0 >> 27;
        self.0.wrapping_mul(0x2545F4914F6CDD1D)
    }
    pub fn below(&mut self, n: usize) -> usize {
        (self.next() % n as u64) as usize
    }
    pub fn unit(&mut self) -> f64 {
        (self.next() >> 11) as f64 / (1u64 << 53) as f64
    }
}
