//! Search behind `scripts/stubaitalbahn/pattern.py` and `scripts/zillertalbahn/pattern.py`:
//! periodic simulation of a mixed timetable pattern on a single-track line with passing loops
//! (and optional double-track blocks), brute force over the departure offsets of the downhill
//! trips, in parallel. Reads the problem as JSON on stdin, prints the best offsets as JSON. The
//! algorithm mirrors `simulate()` / `evaluate()` in the STB pattern.py exactly.
//!
//! Exact pruning: a simulation stops as soon as its crossing waits alone need more trams than
//! the best result so far.

use rayon::prelude::*;
use serde::Deserialize;
use std::io::Read;
use std::sync::atomic::{AtomicI64, Ordering};

#[derive(Deserialize)]
struct Problem {
    period: f64,
    /// running time per block between passing loops: [uphill, downhill] (min)
    blocks: Vec<[f64; 2]>,
    /// uphill trips: offset at Stubaitalbf, number of blocks, terminus id
    ups: Vec<(f64, usize, u32)>,
    /// downhill trips: number of blocks, terminus id
    downs: Vec<(usize, u32)>,
    /// minimum turnaround per terminus id
    turn_min: Vec<f64>,
    buf: f64,
    step: f64,
    slack: f64,
    city_out: f64,
    city_back: f64,
    hbf_min: f64,
    horizon: usize,
    /// blocks where opposite directions do not conflict (double track)
    #[serde(default)]
    double: Vec<bool>,
    /// only simulate these offsets and print per trip (start, end, wait, [[block, wait]])
    #[serde(default)]
    eval: Option<Vec<f64>>,
    /// with `eval`: the placement order that produced the offsets (else the greedy simulation)
    #[serde(default)]
    order: Option<Vec<usize>>,
    /// also try periodic placement in every priority order (default: up to 5 trip types)
    #[serde(default)]
    orders: Option<bool>,
}

/// steady-state result per trip: start, end, total wait, waits per block
type Trip = (f64, f64, f64, Vec<(usize, f64)>);

struct Train {
    up: bool,
    nblk: usize,
    release: f64,
    kind: usize, // index into ups, then downs
    k: usize,
}

/// steady-state trips of period horizon / 2; None once the waits of those trips exceed max_wait,
/// or (if `log` is off) when the next period runs differently: the greedy dispatching has then
/// not settled into a periodic timetable and the middle period alone would hide conflicts
fn simulate(
    p: &Problem,
    down_off: &[f64],
    trains: &mut Vec<Train>,
    max_wait: f64,
    log: bool,
) -> Option<Vec<Trip>> {
    let nu = p.ups.len();
    trains.clear();
    for k in 0..p.horizon {
        let kp = k as f64 * p.period;
        for (t, &(off, nblk, _)) in p.ups.iter().enumerate() {
            trains.push(Train {
                up: true,
                nblk,
                release: off + kp,
                kind: t,
                k,
            });
        }
        for (t, &(nblk, _)) in p.downs.iter().enumerate() {
            trains.push(Train {
                up: false,
                nblk,
                release: down_off[t] + kp,
                kind: nu + t,
                k,
            });
        }
    }
    let n = trains.len();
    let maxdur = p
        .blocks
        .iter()
        .flat_map(|b| b.iter())
        .fold(0.0f64, |a, &b| a.max(b));
    // occupation per block, appended in non-decreasing entry order; head = first one still relevant
    let mut occ: Vec<Vec<(f64, f64, bool)>> = vec![Vec::new(); p.blocks.len()];
    let mut head = vec![0usize; p.blocks.len()];
    let mut pos = vec![0usize; n];
    let mut time: Vec<f64> = trains.iter().map(|t| t.release).collect();
    let mut wait = vec![0.0f64; n];
    let mut end = vec![0.0f64; n];
    let block_of = |tr: &Train, pos: usize| if tr.up { pos } else { tr.nblk - 1 - pos };
    // earliest entry into the next block per train; recomputed only when that block changes
    // `now`: the last chosen entry; no entry can be earlier, so searching from there keeps the
    // pruned occupations irrelevant
    let entry =
        |i: usize, blk: usize, now: f64, time: &[f64], occ: &[Vec<(f64, f64, bool)>], head: &[usize]| {
            let up = trains[i].up;
            let dur = p.blocks[blk][if up { 0 } else { 1 }];
            let double = p.double.get(blk).copied().unwrap_or(false);
            let mut enter = time[i].max(now);
            loop {
                let mut changed = false;
                for &(e, x, d) in &occ[blk][head[blk]..] {
                    if double && d != up {
                        continue;
                    }
                    if e < enter + dur + p.buf && x + p.buf > enter {
                        enter = x + p.buf;
                        changed = true;
                    }
                }
                if !changed {
                    return (enter, dur);
                }
            }
        };
    let kk = p.horizon / 2;
    let mut mid_wait = 0.0;
    let mut wlog: Vec<Vec<(usize, f64)>> = vec![Vec::new(); n];
    // next entry per train, a min-heap on (entry, train) with lazy invalidation by version, and
    // per block the trains waiting to enter it
    let mut next: Vec<(f64, f64, usize)> = Vec::with_capacity(n);
    let mut version = vec![0u32; n];
    let mut heap = std::collections::BinaryHeap::with_capacity(4 * n);
    let mut waiting: Vec<Vec<usize>> = vec![Vec::new(); p.blocks.len()];
    for i in 0..n {
        let blk = block_of(&trains[i], 0);
        let (e, d) = entry(i, blk, f64::NEG_INFINITY, &time, &occ, &head);
        next.push((e, d, blk));
        heap.push(Key(e, i, 0));
        waiting[blk].push(i);
    }
    let mut left = n;
    while left > 0 {
        let Key(_, i, v) = heap.pop().unwrap();
        if v != version[i] {
            continue;
        }
        let (enter, dur, blk) = next[i];
        let w = enter - time[i];
        wait[i] += w;
        if trains[i].k == kk {
            mid_wait += w;
            if mid_wait > max_wait {
                return None;
            }
            if log && w > 1e-9 {
                wlog[i].push((blk, w));
            }
        }
        occ[blk].push((enter, enter + dur, trains[i].up));
        // entries are chosen in non-decreasing order: older occupations can no longer conflict
        while head[blk] < occ[blk].len() && occ[blk][head[blk]].0 + maxdur + p.buf <= enter {
            head[blk] += 1;
        }
        time[i] = enter + dur;
        pos[i] += 1;
        let wl = &mut waiting[blk];
        wl.swap_remove(wl.iter().position(|&j| j == i).unwrap());
        if pos[i] == trains[i].nblk {
            end[i] = time[i];
            left -= 1;
        } else {
            let b = block_of(&trains[i], pos[i]);
            let (e, d) = entry(i, b, enter, &time, &occ, &head);
            next[i] = (e, d, b);
            version[i] += 1;
            heap.push(Key(e, i, version[i]));
            waiting[b].push(i);
        }
        for idx in 0..waiting[blk].len() {
            let j = waiting[blk][idx];
            let (e, d) = entry(j, blk, enter, &time, &occ, &head);
            if e != next[j].0 {
                next[j] = (e, d, blk);
                version[j] += 1;
                heap.push(Key(e, j, version[j]));
            }
        }
    }
    let kp = kk as f64 * p.period;
    if !log {
        let mut run = vec![(0.0f64, 0.0f64); nu + p.downs.len()];
        for (i, tr) in trains.iter().enumerate() {
            if tr.k == kk {
                run[tr.kind].0 = end[i] - tr.release;
            } else if tr.k == kk + 1 {
                run[tr.kind].1 = end[i] - tr.release;
            }
        }
        if run.iter().any(|&(a, b)| (a - b).abs() > 1e-6) {
            return None;
        }
    }
    let mut res: Vec<Trip> = vec![(0.0, 0.0, 0.0, Vec::new()); nu + p.downs.len()];
    for (i, tr) in trains.iter().enumerate() {
        if tr.k == kk {
            res[tr.kind] = (
                tr.release - kp,
                end[i] - kp,
                wait[i],
                std::mem::take(&mut wlog[i]),
            );
        }
    }
    Some(res)
}

/// Exact periodic placement: the trips (ups, then downs, as indexes) are placed one after another
/// in `order`, each at the earliest time in every block that does not conflict with the blocks
/// already taken, all modulo the period. For one trip against fixed others the earliest passage is
/// optimal (it can always wait in a loop), so this finds the best timetable for that priority
/// order; trying all orders also finds timetables the first-come-first-served simulation misses.
fn place(p: &Problem, down_off: &[f64], order: &[usize], max_wait: f64) -> Option<Vec<Trip>> {
    let nu = p.ups.len();
    let per = p.period;
    let mut occ: Vec<Vec<(f64, f64, bool)>> = vec![Vec::new(); p.blocks.len()];
    let mut res: Vec<Trip> = vec![(0.0, 0.0, 0.0, Vec::new()); nu + p.downs.len()];
    let mut total_wait = 0.0;
    for &kind in order {
        let (up, nblk, start) = if kind < nu {
            (true, p.ups[kind].1, p.ups[kind].0)
        } else {
            (false, p.downs[kind - nu].0, down_off[kind - nu])
        };
        let mut t = start;
        let mut wl = Vec::new();
        let mut wait = 0.0;
        for pos in 0..nblk {
            let blk = if up { pos } else { nblk - 1 - pos };
            let dur = p.blocks[blk][if up { 0 } else { 1 }];
            let double = p.double.get(blk).copied().unwrap_or(false);
            let mut e = t;
            loop {
                let mut changed = false;
                for &(s, d2, dir) in &occ[blk] {
                    if double && dir != up {
                        continue;
                    }
                    // copies of that occupation, latest first, that start before we leave
                    let mut s3 = s + ((e + dur + p.buf - s) / per).floor() * per;
                    while s3 + d2 + p.buf > e {
                        if s3 < e + dur + p.buf {
                            e = s3 + d2 + p.buf;
                            changed = true;
                            break;
                        }
                        s3 -= per;
                    }
                }
                if e - t > per {
                    return None; // no free slot in this block
                }
                if !changed {
                    break;
                }
            }
            if e - t > 1e-9 {
                wl.push((blk, e - t));
                wait += e - t;
                total_wait += e - t;
                if total_wait > max_wait {
                    return None;
                }
            }
            occ[blk].push((e, dur, up));
            t = e + dur;
        }
        res[kind] = (start, t, wait, wl);
    }
    Some(res)
}

/// heap key: smallest entry first, then smallest train index (as the Python loop over a set of
/// small ints); the version invalidates outdated keys
struct Key(f64, usize, u32);
impl PartialEq for Key {
    fn eq(&self, o: &Self) -> bool {
        self.cmp(o) == std::cmp::Ordering::Equal
    }
}
impl Eq for Key {}
impl PartialOrd for Key {
    fn partial_cmp(&self, o: &Self) -> Option<std::cmp::Ordering> {
        Some(self.cmp(o))
    }
}
impl Ord for Key {
    fn cmp(&self, o: &Self) -> std::cmp::Ordering {
        o.0.total_cmp(&self.0)
            .then(o.1.cmp(&self.1))
            .then(o.2.cmp(&self.2))
    }
}

fn pmod(a: f64, m: f64) -> f64 {
    let r = a % m;
    if r < 0.0 { r + m } else { r }
}

fn permutations(n: usize) -> Vec<Vec<usize>> {
    if n == 0 {
        return vec![vec![]];
    }
    let mut out = Vec::new();
    for rest in permutations(n - 1) {
        for i in 0..=rest.len() {
            let mut v = rest.clone();
            v.insert(i, n - 1);
            out.push(v);
        }
    }
    out
}

/// (total vehicle minutes per period or inf, crossing waits)
fn evaluate(p: &Problem, r: &[Trip], perms: &[Vec<usize>]) -> (f64, f64) {
    let nu = p.ups.len();
    let (mut total, mut waits) = (0.0, 0.0);
    let mut dep = Vec::with_capacity(nu);
    let mut arr = Vec::with_capacity(p.downs.len());
    for (t, &(off, _, _)) in p.ups.iter().enumerate() {
        let (s, e, w) = (r[t].0, r[t].1, r[t].2);
        total += e - s + p.city_out;
        waits += w;
        dep.push(off - p.city_out);
    }
    for t in 0..p.downs.len() {
        let (s, e, w) = (r[nu + t].0, r[nu + t].1, r[nu + t].2);
        total += e - s + p.city_back;
        waits += w;
        arr.push(e + p.city_back);
    }
    for (t, &(_, _, term)) in p.ups.iter().enumerate() {
        let e = r[t].1;
        let mn = p.turn_min[term as usize];
        let best = p
            .downs
            .iter()
            .enumerate()
            .filter(|(_, d)| d.1 == term)
            .map(|(u, _)| pmod(r[nu + u].0 - e - mn, p.period) + mn)
            .fold(f64::INFINITY, f64::min);
        total += best;
    }
    let mut best = f64::INFINITY;
    for perm in perms {
        let s: f64 = perm
            .iter()
            .enumerate()
            .map(|(i, &q)| pmod(dep[q] - arr[i] - p.hbf_min, p.period) + p.hbf_min)
            .sum();
        best = best.min(s);
    }
    total += best;
    let mut a: Vec<f64> = (0..p.downs.len()).map(|u| pmod(r[nu + u].1, p.period)).collect();
    a.sort_by(f64::total_cmp);
    if a.len() > 1 {
        let n = a.len();
        let min_gap = (0..n)
            .map(|i| {
                let g = pmod(a[(i + 1) % n] - a[i], p.period);
                if g == 0.0 { p.period } else { g }
            })
            .fold(f64::INFINITY, f64::min);
        if min_gap < p.period / n as f64 - p.slack - 1e-6 {
            return (f64::INFINITY, waits);
        }
    }
    (total, waits)
}

fn main() {
    let mut s = String::new();
    std::io::stdin().read_to_string(&mut s).expect("stdin");
    let p: Problem = serde_json::from_str(&s).expect("problem JSON");
    if let Some(offs) = &p.eval {
        let r = match &p.order {
            Some(o) => place(&p, offs, o, f64::INFINITY).unwrap(),
            None => simulate(&p, offs, &mut Vec::new(), f64::INFINITY, true).unwrap(),
        };
        println!("{}", serde_json::to_string(&r).unwrap());
        return;
    }
    let g = (p.period / p.step) as usize;
    let nd = p.downs.len();
    let combos = g.pow(nd as u32);
    let perms = permutations(p.ups.len());
    // vehicle minutes without any crossing wait: running time, city sections, minimum turnarounds
    let run = |nblk: usize, dir: usize| p.blocks[..nblk].iter().map(|b| b[dir]).sum::<f64>();
    let floor: f64 = p
        .ups
        .iter()
        .map(|&(_, n, t)| run(n, 0) + p.city_out + p.hbf_min + p.turn_min[t as usize])
        .sum::<f64>()
        + p.downs.iter().map(|&(n, _)| run(n, 1) + p.city_back).sum::<f64>();
    let best_k = AtomicI64::new(i64::MAX);
    let ntypes = p.ups.len() + nd;
    let orders = if p.orders.unwrap_or(ntypes <= 5) { permutations(ntypes) } else { Vec::new() };
    // best per chunk: (trams, waits, combo index), lowest wins; same order as itertools.product
    let best = (0..combos)
        .into_par_iter()
        .map_init(Vec::new, |trains, idx| {
            let mut offs = vec![0.0; nd];
            let mut x = idx;
            for d in (0..nd).rev() {
                offs[d] = (x % g) as f64 * p.step;
                x /= g;
            }
            // waits beyond this need more trams than the best result so far (ties stay possible)
            let k = best_k.load(Ordering::Relaxed);
            let max_wait = if k == i64::MAX {
                f64::INFINITY
            } else {
                k as f64 * p.period - floor + 1e-6
            };
            let mut best: Option<(i64, f64, Option<usize>)> = None;
            let mut consider = |r: Option<Vec<Trip>>, o: Option<usize>| {
                if let Some(r) = r {
                    let (total, waits) = evaluate(&p, &r, &perms);
                    if total.is_finite() {
                        let k = (total / p.period - 1e-9).ceil() as i64;
                        if best.map_or(true, |b| (k, waits) < (b.0, b.1)) {
                            best = Some((k, waits, o));
                            best_k.fetch_min(k, Ordering::Relaxed);
                        }
                    }
                }
            };
            consider(simulate(&p, &offs, trains, max_wait, false), None);
            for (oi, o) in orders.iter().enumerate() {
                let k = best_k.load(Ordering::Relaxed);
                let mw = if k == i64::MAX { f64::INFINITY } else { k as f64 * p.period - floor + 1e-6 };
                consider(place(&p, &offs, o, mw), Some(oi));
            }
            best.map(|(k, w, o)| (k, w, idx, offs, o))
        })
        .flatten()
        .reduce_with(|a, b| {
            if (a.0, a.1, a.2) <= (b.0, b.1, b.2)
                && (a.0 < b.0 || (a.0 == b.0 && (a.1 < b.1 || (a.1 == b.1 && a.2 < b.2))))
            {
                a
            } else {
                b
            }
        });
    match best {
        Some((k, w, _, offs, o)) => println!(
            "{}",
            serde_json::json!({"trams": k, "waits": w, "offsets": offs, "order": o.map(|i| &orders[i])})
        ),
        None => println!("null"),
    }
}
