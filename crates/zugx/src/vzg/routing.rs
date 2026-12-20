//! Routing data for the Buchfahrplan (packages/vzg/src/routing.ts): per line its stations and the
//! junctions with other lines.

use super::polyline::decode;
use super::{Coord, Line, Obj};
use crate::js::{self, round_to};
use crate::toml_out::Value;
use rustc_hash::{FxHashMap, FxHashSet};

/// position of the station-like point nearest a km (first track)
fn pos_at(l: &Line, km: f64) -> Option<Coord> {
    let mut best: Option<(Coord, f64)> = None;
    for p in l.tracks.first().map_or(&[][..], |t| t.points.as_slice()) {
        let d = (p.km - km).abs();
        if let Some(pos) = p.pos
            && best.is_none_or(|b| d < b.1)
        {
            best = Some((pos, d));
        }
    }
    best.filter(|b| b.1 < 0.5).map(|b| b.0)
}

fn dist_km(a: Coord, b: Coord) -> f64 {
    js::hypot(&[
        (a[0] - b[0]) * 111.2,
        (a[1] - b[1]) * 111.2 * libm::cos((a[0] * std::f64::consts::PI) / 180.0),
    ])
}

/// the first track's two ends: [km, position]
fn ends(l: &Line) -> Vec<(f64, Coord)> {
    let Some(tr) = l.tracks.first() else { return vec![] };
    if tr.segments.is_empty() || tr.posts.is_empty() {
        return vec![];
    }
    let (Some(&a), Some(&b)) = (
        decode(&tr.segments[0].line).first(),
        decode(&tr.segments[tr.segments.len() - 1].line).last(),
    ) else {
        return vec![];
    };
    let low = tr
        .posts
        .iter()
        .skip(1)
        .fold(tr.posts[0], |m, p| if p[0] < m[0] { *p } else { m });
    let lp = [low[1], low[2]];
    let a_low = dist_km(a, lp) <= dist_km(b, lp);
    vec![
        (tr.km_from, if a_low { a } else { b }),
        (tr.km_to, if a_low { b } else { a }),
    ]
}

type Junction = (f64, String, f64);

fn is_standard(l: &Line) -> bool {
    l.gauge.as_deref().is_none_or(|g| g == "1435")
}

/// junctions where a line ends next to another line's station without sharing it
fn end_junctions(lines: &[Line]) -> FxHashMap<String, Vec<Junction>> {
    let mut out: FxHashMap<String, Vec<Junction>> = FxHashMap::default();
    for (li, l) in lines.iter().enumerate() {
        if !is_standard(l) {
            continue;
        }
        for (km, pos) in ends(l) {
            for (oi, o) in lines.iter().enumerate() {
                if oi == li || !is_standard(o) {
                    continue;
                }
                let mut best: Option<(f64, f64)> = None;
                for p in o.tracks.first().map_or(&[][..], |t| t.points.as_slice()) {
                    let Some(pp) = p.pos else { continue };
                    if p.kind != "station" && p.kind != "halt" {
                        continue;
                    }
                    let d = dist_km(pos, pp);
                    if d < 1.5 && best.is_none_or(|b| d < b.1) {
                        best = Some((p.km, d));
                    }
                }
                let Some((bkm, _)) = best else { continue };
                out.entry(l.id.clone())
                    .or_default()
                    .push((round_to(km, 3), o.id.clone(), round_to(bkm, 3)));
                out.entry(o.id.clone())
                    .or_default()
                    .push((round_to(bkm, 3), l.id.clone(), round_to(km, 3)));
            }
        }
    }
    out
}

pub fn routing_data(lines: &[Line], national: impl Fn(&Line) -> bool) -> Vec<Value> {
    let mut by_id: FxHashMap<&str, &Line> = FxHashMap::default();
    for l in lines {
        by_id.insert(&l.id, l);
    }
    let extra = end_junctions(lines);
    let mut out = Vec::new();
    for l in lines {
        let mut seen: FxHashSet<String> = FxHashSet::default();
        let mut stations: Vec<Value> = Vec::new();
        for p in l.tracks.first().map_or(&[][..], |t| t.points.as_slice()) {
            let Some(pos) = p.pos else { continue };
            if !matches!(p.kind.as_str(), "station" | "halt" | "stop") {
                continue;
            }
            let key = p.uic.clone().or_else(|| p.label.clone()).unwrap_or_else(|| {
                let mut s = String::new();
                crate::json::number(&mut s, p.km);
                s
            });
            if !seen.insert(key) {
                continue;
            }
            let mut st = vec![
                Value::Num(round_to(p.km, 3)),
                Value::Num(round_to(pos[0], 5)),
                Value::Num(round_to(pos[1], 5)),
            ];
            if let Some(u) = &p.uic {
                st.push(Value::Str(u.clone()));
            }
            stations.push(Value::Arr(st));
        }
        if stations.is_empty() {
            continue;
        }
        let mut junctions: Vec<Junction> = Vec::new();
        for c in l.connections.iter().flatten() {
            for o in &c.lines {
                let here = pos_at(l, c.km);
                let there = by_id.get(o.id.as_str()).and_then(|other| pos_at(other, o.km));
                if let (Some(h), Some(t)) = (here, there)
                    && dist_km(h, t) < 1.5
                {
                    junctions.push((round_to(c.km, 3), o.id.clone(), round_to(o.km, 3)));
                }
            }
        }
        for j in extra.get(&l.id).map_or(&[][..], Vec::as_slice) {
            if !junctions.iter().any(|x| x.1 == j.1 && (x.0 - j.0).abs() < 2.0) {
                junctions.push(j.clone());
            }
        }
        // permitted speeds of the first track, the higher direction: [km from, km to, km/h]
        let mut speeds: Vec<(f64, f64, f64)> = Vec::new();
        for &(a, b, up, down) in l.tracks.first().map_or(&[][..], |t| t.speeds.as_slice()) {
            let Some(v) = up.into_iter().chain(down).reduce(f64::max) else {
                continue;
            };
            match speeds.last_mut() {
                Some(last) if last.2 == v && (a - last.1).abs() < 0.05 => last.1 = b,
                _ => speeds.push((a, b, v)),
            }
        }
        let mut o = Obj::default();
        o.put("id", l.id.as_str())
            .opt("ref", l.ref_.as_deref())
            .opt("name", l.name.as_deref())
            .opt("gauge", l.gauge.as_deref().filter(|g| *g != "1435"))
            .opt("minor", (!national(l)).then_some(Value::Bool(true)))
            .put("stations", Value::Arr(stations))
            .put(
                "junctions",
                Value::Arr(
                    junctions
                        .into_iter()
                        .map(|(a, id, b)| Value::Arr(vec![Value::Num(a), Value::Str(id), Value::Num(b)]))
                        .collect(),
                ),
            )
            .opt(
                "speeds",
                (!speeds.is_empty()).then(|| {
                    Value::Arr(
                        speeds
                            .into_iter()
                            .map(|(a, b, v)| {
                                Value::Arr(vec![
                                    Value::Num(round_to(a, 3)),
                                    Value::Num(round_to(b, 3)),
                                    Value::Num(v),
                                ])
                            })
                            .collect(),
                    )
                }),
            );
        out.push(o.done());
    }
    out
}
