//! Search behind `scripts/stubaitalbahn/pattern.py`: periodic single-track simulation of a
//! mixed timetable pattern, brute force over the departure offsets of the downhill trips, in
//! parallel. Reads the problem as JSON on stdin (written by pattern.py), prints the best offsets
//! as JSON. The algorithm mirrors `simulate()` / `evaluate()` in pattern.py exactly.

use rayon::prelude::*;
use serde::Deserialize;
use std::io::Read;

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
    /// debug: only simulate these offsets and print (start, end, wait) per trip
    #[serde(default)]
    eval: Option<Vec<f64>>,
}

struct Train {
    up: bool,
    nblk: usize,
    release: f64,
    kind: usize, // index into ups, then downs
    k: usize,
}

/// steady-state (start, end, wait) per trip of period horizon / 2
fn simulate(p: &Problem, down_off: &[f64], trains: &mut Vec<Train>) -> Vec<(f64, f64, f64)> {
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
    let mut occ: Vec<Vec<(f64, f64)>> = vec![Vec::new(); p.blocks.len()];
    let mut head = vec![0usize; p.blocks.len()];
    let mut pos = vec![0usize; n];
    let mut time: Vec<f64> = trains.iter().map(|t| t.release).collect();
    let mut wait = vec![0.0f64; n];
    let mut end = vec![0.0f64; n];
    let mut active: Vec<usize> = (0..n).collect();
    let block_of = |tr: &Train, pos: usize| if tr.up { pos } else { tr.nblk - 1 - pos };
    // earliest entry into the next block per train; recomputed only when that block changes
    // `now`: the last chosen entry; no entry can be earlier, so searching from there keeps the
    // pruned occupations irrelevant
    let entry = |i: usize, blk: usize, now: f64, time: &[f64], occ: &[Vec<(f64, f64)>], head: &[usize]| {
        let dur = p.blocks[blk][if trains[i].up { 0 } else { 1 }];
        let mut enter = time[i].max(now);
        loop {
            let mut changed = false;
            for &(e, x) in &occ[blk][head[blk]..] {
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
    let mut next: Vec<(f64, f64, usize)> = (0..n)
        .map(|i| {
            let blk = block_of(&trains[i], 0);
            let (e, d) = entry(i, blk, f64::NEG_INFINITY, &time, &occ, &head);
            (e, d, blk)
        })
        .collect();
    while !active.is_empty() {
        let mut slot = 0;
        for s in 1..active.len() {
            if next[active[s]].0 < next[active[slot]].0 {
                slot = s;
            }
        }
        let i = active[slot];
        let (enter, dur, blk) = next[i];
        wait[i] += enter - time[i];
        occ[blk].push((enter, enter + dur));
        // entries are chosen in non-decreasing order: older occupations can no longer conflict
        while head[blk] < occ[blk].len() && occ[blk][head[blk]].0 + maxdur + p.buf <= enter {
            head[blk] += 1;
        }
        time[i] = enter + dur;
        pos[i] += 1;
        if pos[i] == trains[i].nblk {
            end[i] = time[i];
            active.remove(slot); // keeps ascending order, as Python's set of small ints
        } else {
            let b = block_of(&trains[i], pos[i]);
            let (e, d) = entry(i, b, enter, &time, &occ, &head);
            next[i] = (e, d, b);
        }
        for &j in &active {
            if j != i && next[j].2 == blk {
                let (e, d) = entry(j, blk, enter, &time, &occ, &head);
                next[j] = (e, d, blk);
            }
        }
    }
    let kk = p.horizon / 2;
    let kp = kk as f64 * p.period;
    let mut res = vec![(0.0, 0.0, 0.0); nu + p.downs.len()];
    for (i, tr) in trains.iter().enumerate() {
        if tr.k == kk {
            res[tr.kind] = (tr.release - kp, end[i] - kp, wait[i]);
        }
    }
    res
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
fn evaluate(p: &Problem, r: &[(f64, f64, f64)], perms: &[Vec<usize>]) -> (f64, f64) {
    let nu = p.ups.len();
    let (mut total, mut waits) = (0.0, 0.0);
    let mut dep = Vec::with_capacity(nu);
    let mut arr = Vec::with_capacity(p.downs.len());
    for (t, &(off, _, _)) in p.ups.iter().enumerate() {
        let (s, e, w) = r[t];
        total += e - s + p.city_out;
        waits += w;
        dep.push(off - p.city_out);
    }
    for t in 0..p.downs.len() {
        let (s, e, w) = r[nu + t];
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
        let r = simulate(&p, offs, &mut Vec::new());
        println!("{}", serde_json::to_string(&r).unwrap());
        return;
    }
    let g = (p.period / p.step) as usize;
    let nd = p.downs.len();
    let combos = g.pow(nd as u32);
    let perms = permutations(p.ups.len());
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
            let r = simulate(&p, &offs, trains);
            let (total, waits) = evaluate(&p, &r, &perms);
            if total.is_infinite() {
                return None;
            }
            Some(((total / p.period - 1e-9).ceil() as i64, waits, idx, offs))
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
        Some((k, w, _, offs)) => println!("{}", serde_json::json!({"trams": k, "waits": w, "offsets": offs})),
        None => println!("null"),
    }
}
