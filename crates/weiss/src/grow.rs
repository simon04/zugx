//! The blank-sheet construction of docs/weisser-fahrplan.md § 6.4: start with an empty timetable
//! and add one line (both directions) after the other, each at the best minute given the lines
//! already placed. Different orders give different timetables (path dependence); a final
//! annealing run shows how much of that the local search repairs.

use crate::model::category_group;
use crate::opt::{Problem, Term};

fn dirs_of(t: &Term) -> (usize, usize) {
    match t {
        Term::Transfer { a, b, .. } => (*a, *b),
        Term::Headway { d1, d2, .. } => (*d1, *d2),
        Term::Turn { f, b, .. } => (*f, *b),
    }
}

pub struct Step {
    pub line: usize,
    /// cost of all terms among placed lines
    pub cost: f64,
    /// share of transfer weight among placed lines with wait ≤ mct + 5
    pub good: f64,
}

/// place lines in `order` (indexes into net.lines); returns offsets and the steps
pub fn grow(prob: &Problem, order: &[usize]) -> (Vec<i32>, Vec<Step>) {
    let net = prob.net;
    let mut o = prob.today();
    let mut active = vec![false; net.dirs.len()];
    // directions that cannot move are always there (border lines: fixed by the neighbours)
    for d in 0..net.dirs.len() {
        if !prob.movable[d] {
            active[d] = true;
        }
    }
    let mut steps = Vec::new();
    for &li in order {
        let dirs: Vec<usize> = net.lines[li]
            .dirs
            .iter()
            .copied()
            .filter(|&d| prob.movable[d])
            .collect();
        if dirs.is_empty() {
            continue;
        }
        for &d in &dirs {
            active[d] = true;
        }
        let ks: Vec<usize> = {
            let mut v: Vec<usize> = dirs.iter().flat_map(|&d| prob.touch[d].iter().copied()).collect();
            v.sort_unstable();
            v.dedup();
            v.into_iter()
                .filter(|&k| {
                    let (x, y) = dirs_of(&prob.terms[k]);
                    active[x] && active[y]
                })
                .collect()
        };
        // exhaustive over the first direction's minute; the second follows its symmetry partner
        // or is searched too (independent directions)
        let d0 = dirs[0];
        let p0 = net.dirs[d0].period;
        let mut best = (f64::INFINITY, o.clone());
        let partner = prob.partner[d0];
        let second: Option<usize> = if partner.is_none() {
            dirs.get(1).copied()
        } else {
            None
        };
        for v in 0..p0 {
            o[d0] = v;
            if let Some((q, c)) = partner {
                o[q] = (c - v).rem_euclid(p0);
            }
            let range = second.map(|d| net.dirs[d].period).unwrap_or(1);
            for w in 0..range {
                if let Some(d1) = second {
                    o[d1] = w;
                }
                let c: f64 = ks.iter().map(|&k| prob.term_cost(k, &o)).sum();
                if c < best.0 {
                    best = (c, o.clone());
                }
            }
        }
        o = best.1;
        // bookkeeping over all active terms
        let (mut cost, mut good_w, mut all_w) = (0.0, 0.0, 0.0);
        for (k, t) in prob.terms.iter().enumerate() {
            let (x, y) = dirs_of(t);
            if !(active[x] && active[y]) {
                continue;
            }
            cost += prob.term_cost(k, &o);
            if let Term::Transfer {
                a, ta, b, tb, g, w, ..
            } = t
            {
                let wait = (o[*b] + tb - o[*a] - ta - prob.p.mct).rem_euclid(*g);
                all_w += w;
                if wait <= 5 {
                    good_w += w;
                }
            }
        }
        steps.push(Step {
            line: li,
            cost,
            good: if all_w > 0.0 { good_w / all_w } else { 0.0 },
        });
    }
    (o, steps)
}

/// lines ordered like a planner would: long-distance first, then REX/CJX, then the rest; within
/// a group by trips per day
pub fn planner_order(prob: &Problem, reverse_groups: bool) -> Vec<usize> {
    let net = prob.net;
    let mut v: Vec<usize> = (0..net.lines.len())
        .filter(|&l| !net.lines[l].dirs.is_empty())
        .collect();
    v.sort_by_key(|&l| {
        let g = category_group(&net.lines[l].category) as i32;
        let trips: u32 = net.lines[l].dirs.iter().map(|&d| net.dirs[d].trips).sum();
        (if reverse_groups { -g } else { g }, std::cmp::Reverse(trips))
    });
    v
}
