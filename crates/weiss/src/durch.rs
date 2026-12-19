//! Durchbindung (through-running), tried one pair at a time (`weiss durch`): two lines that end
//! at the same node become one line (a short dwell there instead of two turnarounds), then the
//! net is re-timed for passengers. Measures what each through-running is worth in mean travel
//! time (no transfer at that node any more) and in vehicles (one turnaround pair less).
//!
//! Headways: only pairs that the timetable before the merge kept count (the merged run inherits
//! the pairs of both parts), so a merge cannot hide a conflict.

use crate::model::{Direction, Net, Stop, category_group};
use crate::opt::{Params, Problem};
use crate::travel::{Pax, Travel};
use std::collections::HashSet;

#[derive(Clone, Debug)]
pub struct Cand {
    /// direction ending at `node`, direction starting there (other line)
    pub a: usize,
    pub b: usize,
    /// their partners: `br` ends at `node`, `ar` starts there
    pub ar: usize,
    pub br: usize,
    pub node: usize,
}

fn other(net: &Net, d: usize) -> Option<usize> {
    let l = &net.lines[net.dirs[d].line];
    if l.dirs.len() != 2 {
        return None;
    }
    Some(if l.dirs[0] == d { l.dirs[1] } else { l.dirs[0] })
}

/// all pairs of two-way lines in the same category group and Takt meeting end to start
pub fn candidates(net: &Net) -> Vec<Cand> {
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for (ai, a) in net.dirs.iter().enumerate() {
        for (bi, b) in net.dirs.iter().enumerate() {
            if a.line == b.line || a.last() != b.first() || a.period != b.period {
                continue;
            }
            if category_group(&a.category) != category_group(&b.category) {
                continue;
            }
            // border times are fixed: the merged run takes its minute from one part, so the
            // other part's border time would move
            let abroad = |d: &Direction| d.stops.iter().any(|s| net.nodes[s.node].border);
            if abroad(a) || abroad(b) {
                continue;
            }
            // no reversal: b must not go back where a came from
            if b.stops[1].node == a.stops[a.stops.len() - 2].node {
                continue;
            }
            let (Some(ar), Some(br)) = (other(net, ai), other(net, bi)) else {
                continue;
            };
            if net.dirs[ar].first() != a.last() || net.dirs[br].last() != a.last() {
                continue;
            }
            if net.dirs[ar].period != a.period || net.dirs[br].period != a.period {
                continue;
            }
            let key = (a.line.min(b.line), a.line.max(b.line), a.last());
            if seen.insert(key) {
                out.push(Cand {
                    a: ai,
                    b: bi,
                    ar,
                    br,
                    node: a.last(),
                });
            }
        }
    }
    out
}

fn concat(x: &Direction, y: &Direction, dwell: i32) -> Direction {
    let mut stops: Vec<Stop> = x.stops[..x.stops.len() - 1].to_vec();
    let arr = x.run_time();
    let shift = arr + dwell;
    stops.push(Stop {
        node: x.last(),
        arr: Some(arr),
        dep: Some(shift),
        non_stop: false,
    });
    for s in &y.stops[1..] {
        stops.push(Stop {
            node: s.node,
            arr: s.arr.map(|t| t + shift),
            dep: s.dep.map(|t| t + shift),
            non_stop: s.non_stop,
        });
    }
    let mut halts = x.halts.clone();
    halts.extend(y.halts.iter());
    Direction {
        line: x.line,
        dir: x.dir,
        category: x.category.clone(),
        period: x.period,
        trips: x.trips.min(y.trips),
        stops,
        today: x.today,
        halts,
    }
}

/// the net with the candidate merged; `map[old direction] = new direction`
pub fn merge(net: &Net, c: &Cand, dwell: i32) -> (Net, Vec<usize>) {
    let mut n = net.clone();
    let mut dirs = Vec::new();
    let mut map = vec![usize::MAX; net.dirs.len()];
    for (i, d) in net.dirs.iter().enumerate() {
        if i == c.b || i == c.ar {
            continue;
        }
        map[i] = dirs.len();
        dirs.push(if i == c.a {
            concat(d, &net.dirs[c.b], dwell)
        } else if i == c.br {
            let mut m = concat(d, &net.dirs[c.ar], dwell);
            m.line = net.dirs[c.a].line;
            m.dir = net.dirs[c.ar].dir;
            m
        } else {
            d.clone()
        });
    }
    map[c.b] = map[c.a];
    map[c.ar] = map[c.br];
    let (la, lb) = (net.dirs[c.a].line, net.dirs[c.b].line);
    for l in n.lines.iter_mut() {
        l.dirs = l
            .dirs
            .iter()
            .filter(|&&d| d != c.b && d != c.ar && d != c.br)
            .map(|&d| map[d])
            .collect();
    }
    n.lines[la].dirs = vec![map[c.a], map[c.br]];
    n.lines[la].name = format!("{} + {}", net.lines[la].name, net.lines[lb].name);
    n.lines[lb].dirs.clear();
    n.dirs = dirs;
    (n, map)
}

pub struct Outcome {
    pub cand: Cand,
    pub mean: f64,
    pub vehicles: f64,
    pub conflicts: f64,
}

pub struct Base {
    pub offsets: Vec<i32>,
    pub mean: f64,
    pub vehicles: f64,
}

pub fn base(net: &Net, p: &Params, rounds: usize) -> Base {
    let prob = Problem::new(net, p.clone());
    let tr = Travel::new(net, p.mct);
    let pax = Pax::new(&prob, &tr);
    let o = pax.search(&prob.today(), rounds, 51);
    Base {
        mean: tr.mean(&tr.matrix(net, &o)),
        vehicles: prob.metrics(&o).vehicles,
        offsets: o,
    }
}

pub fn evaluate(net: &Net, p: &Params, b: &Base, c: &Cand, rounds: usize, dwell: i32) -> Outcome {
    let prob0 = Problem::new(net, p.clone());
    let pairs = prob0.headway_pairs();
    let (n2, map) = merge(net, c, dwell);
    let allowed: HashSet<(usize, usize, (usize, usize))> = pairs
        .iter()
        .filter(|(d1, d2, _)| map[*d1] != map[*d2])
        .map(|(d1, d2, e)| (map[*d1].min(map[*d2]), map[*d1].max(map[*d2]), *e))
        .collect();
    let prob = Problem::with_headways(&n2, p.clone(), Some(&allowed));
    let tr = Travel::new(&n2, p.mct);
    let pax = Pax::new(&prob, &tr);
    let mut start = vec![0; n2.dirs.len()];
    for (old, &new) in map.iter().enumerate() {
        if old != c.b && old != c.ar {
            start[new] = b.offsets[old];
        }
    }
    // keep the symmetry constraint satisfied at the start
    for d in 0..n2.dirs.len() {
        if let Some((q, cc)) = prob.partner[d] {
            if n2.dirs[d].dir == 0 {
                start[q] = (cc - start[d]).rem_euclid(n2.dirs[d].period);
            }
        }
    }
    let o = pax.search(&start, rounds, 52);
    let m = prob.metrics(&o);
    Outcome {
        cand: c.clone(),
        mean: tr.mean(&tr.matrix(&n2, &o)),
        vehicles: m.vehicles,
        conflicts: m.conflict_min,
    }
}
