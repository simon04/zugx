//! Connecting lines per line (packages/vzg/src/connections.ts): at which of its stations other
//! major lines (≥ 5 km) meet it, matched by station name and position (within 1 km).

use super::{ConnLine, Connection, Coord, Line};
use crate::js::{self, Re};
use rustc_hash::{FxHashMap, FxHashSet};

fn dist_km(a: Coord, b: Coord) -> f64 {
    let d_lat = (b[0] - a[0]) * 111.32;
    let d_lon = (b[1] - a[1]) * 111.32 * libm::cos(((a[0] + b[0]) / 2.0) * (std::f64::consts::PI / 180.0));
    js::hypot(&[d_lat, d_lon])
}

pub struct StationKey {
    space: Re,
    paren: Re,
    hbf: Re,
    bf: Re,
    other: Re,
}

impl Default for StationKey {
    fn default() -> Self {
        StationKey {
            space: Re::new("\\u202f|\\u00a0", "g"),
            paren: Re::new("\\([^)]*\\)", "g"),
            hbf: Re::new("\\bhauptbahnhof\\b", "g"),
            bf: Re::new("\\bbahnhof\\b|\\bbf\\b|\\bbahnhst\\b|\\bhaltestelle\\b", "g"),
            other: Re::new("[^\\p{L}\\p{N}]+", "gu"),
        }
    }
}

impl StationKey {
    /// station name for comparisons: "Salzburg Hauptbahnhof (S-Bahn)" = "Salzburg Hbf"
    pub fn key(&self, name: &str) -> String {
        let s = name.to_lowercase();
        let s = self.space.replace_all(&s, " ");
        let s = self.paren.replace_all(&s, " ");
        let s = self.hbf.replace_all(&s, "hbf");
        let s = self.bf.replace_all(&s, " ");
        let s = self.other.replace_all(&s, " ");
        js::trim(&s).to_string()
    }
}

fn stationish(kind: &str) -> bool {
    matches!(kind, "station" | "halt" | "stop")
}

/// the connections of each line (by index)
pub fn connections(lines: &[Line]) -> Vec<Option<Vec<Connection>>> {
    let (max_km, min_length_km) = (1.0, 5.0);
    let sk = StationKey::default();
    let strip = Re::new("\\s*\\([^)]*\\)", "g");
    // every major line's station-like points by name (first track)
    let mut by_name: FxHashMap<String, Vec<(usize, f64, Coord)>> = FxHashMap::default();
    for (li, l) in lines.iter().enumerate() {
        let len = l
            .tracks
            .iter()
            .map(|t| t.length)
            .fold(f64::NEG_INFINITY, f64::max);
        if len < min_length_km {
            continue;
        }
        for p in l.tracks.first().map_or(&[][..], |t| t.points.as_slice()) {
            let (Some(pos), Some(label)) = (p.pos, &p.label) else {
                continue;
            };
            if !stationish(&p.kind) {
                continue;
            }
            let list = by_name.entry(sk.key(label)).or_default();
            if !list.iter().any(|x| x.0 == li) {
                list.push((li, p.km, pos));
            }
        }
    }
    let rid = |l: &Line| l.ref_.clone().unwrap_or_else(|| l.id.clone());
    lines
        .iter()
        .enumerate()
        .map(|(li, l)| {
            let mut seen: FxHashSet<String> = FxHashSet::default();
            let mut list: Vec<Connection> = Vec::new();
            for p in l.tracks.first().map_or(&[][..], |t| t.points.as_slice()) {
                let (Some(pos), Some(label)) = (p.pos, &p.label) else {
                    continue;
                };
                if !stationish(&p.kind) {
                    continue;
                }
                let k = sk.key(label);
                if !seen.insert(k.clone()) {
                    continue;
                }
                let mut other: Vec<&(usize, f64, Coord)> = by_name
                    .get(&k)
                    .map_or(&[][..], Vec::as_slice)
                    .iter()
                    .filter(|q| q.0 != li && dist_km(q.2, pos) <= max_km)
                    .collect();
                if other.is_empty() {
                    continue;
                }
                other.sort_by(|a, b| js::locale_compare(&rid(&lines[a.0]), &rid(&lines[b.0])));
                list.push(Connection {
                    km: p.km,
                    station: strip.replace_all(label, ""),
                    lines: other
                        .iter()
                        .map(|&&(oi, km, _)| {
                            let o = &lines[oi];
                            ConnLine {
                                id: o.id.clone(),
                                ref_: o.ref_.clone(),
                                name: o.name.clone(),
                                km,
                            }
                        })
                        .collect(),
                });
            }
            // a line running alongside for several stations: only where it joins and leaves
            let mut at: Vec<(String, Vec<usize>)> = Vec::new();
            let mut at_i: FxHashMap<String, usize> = FxHashMap::default();
            for (i, c) in list.iter().enumerate() {
                for o in &c.lines {
                    let j = *at_i.entry(o.id.clone()).or_insert_with(|| {
                        at.push((o.id.clone(), Vec::new()));
                        at.len() - 1
                    });
                    at[j].1.push(i);
                }
            }
            for (id, idx) in &at {
                if idx.len() >= 3 {
                    for &i in &idx[1..idx.len() - 1] {
                        list[i].lines.retain(|o| &o.id != id);
                    }
                }
            }
            list.retain(|c| !c.lines.is_empty());
            (!list.is_empty()).then_some(list)
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keys() {
        let sk = StationKey::default();
        assert_eq!(sk.key("Salzburg Hauptbahnhof (S-Bahn)"), sk.key("Salzburg Hbf"));
        assert_eq!(sk.key("Wien Westbahnhof"), "wien westbahnhof");
        assert_eq!(sk.key("St. Pölten Hbf"), "st pölten hbf");
    }
}
