//! Figures: Knotenuhren (arrivals and departures per node over the hour), result maps.

use crate::model::{GROUP_NAMES, Net, category_group};
use crate::svg::{GRID, SERIES, Svg, TEXT, TEXT2};
use std::f64::consts::PI;

/// (minute 0..60, arrival?, group) of all stopping events at `node`, a 30′ line twice etc.
pub fn events(net: &Net, o: &[i32], node: usize) -> Vec<(i32, bool, usize)> {
    let mut ev = Vec::new();
    for (d, dir) in net.dirs.iter().enumerate() {
        let g = category_group(&dir.category);
        for s in &dir.stops {
            if s.node != node || s.non_stop {
                continue;
            }
            let reps = if dir.period < 60 { 60 / dir.period } else { 1 };
            for k in 0..reps {
                if let Some(a) = s.arr {
                    ev.push(((a + o[d] + k * dir.period).rem_euclid(60), true, g));
                }
                if let Some(x) = s.dep {
                    ev.push(((x + o[d] + k * dir.period).rem_euclid(60), false, g));
                }
            }
        }
    }
    ev
}

/// Knotenanteil: best minute k (0..29); share of events within ±5′ of k or k+30.
/// Arrivals count before k, departures after it (a knot is "arrive, change, depart").
/// Random minutes give about 0.37.
pub fn knot_share(ev: &[(i32, bool, usize)]) -> (i32, f64) {
    if ev.is_empty() {
        return (0, 0.0);
    }
    let mut best = (0, 0.0);
    for k in 0..30 {
        let hit = ev
            .iter()
            .filter(|(m, arr, _)| {
                [k, k + 30].iter().any(|&c| {
                    let d = (m - c).rem_euclid(60);
                    let d = if d > 30 { d - 60 } else { d };
                    if *arr {
                        (-6..=1).contains(&d)
                    } else {
                        (-1..=6).contains(&d)
                    }
                })
            })
            .count();
        let s = hit as f64 / ev.len() as f64;
        if s > best.1 {
            best = (k, s);
        }
    }
    best
}

fn clock(svg: &mut Svg, cx: f64, cy: f64, r: f64, ev: &[(i32, bool, usize)], label: &str) {
    svg.circle(cx, cy, r, "none", GRID, 1.0);
    for q in 0..4 {
        let a = q as f64 * PI / 2.0 - PI / 2.0;
        svg.line(
            cx + (r - 4.0) * a.cos(),
            cy + (r - 4.0) * a.sin(),
            cx + (r + 4.0) * a.cos(),
            cy + (r + 4.0) * a.sin(),
            TEXT2,
            1.0,
        );
    }
    svg.text(cx, cy - r - 18.0, ":00", 9.0, "middle", TEXT2, 400);
    svg.text(cx, cy + r + 26.0, ":30", 9.0, "middle", TEXT2, 400);
    // stacked ticks: arrivals inside, departures outside the ring
    let mut count = std::collections::HashMap::new();
    let mut sorted = ev.to_vec();
    sorted.sort_by_key(|e| (e.2, e.0));
    for (m, arr, g) in sorted {
        let n = count.entry((m, arr)).or_insert(0);
        let a = m as f64 / 60.0 * 2.0 * PI - PI / 2.0;
        let (r1, r2) = if arr {
            (r - 3.0 - *n as f64 * 5.0, r - 7.0 - *n as f64 * 5.0)
        } else {
            (r + 3.0 + *n as f64 * 5.0, r + 7.0 + *n as f64 * 5.0)
        };
        *n += 1;
        svg.line(
            cx + r1 * a.cos(),
            cy + r1 * a.sin(),
            cx + r2 * a.cos(),
            cy + r2 * a.sin(),
            SERIES[g],
            3.0,
        );
    }
    let (k, s) = knot_share(ev);
    svg.text(cx, cy - 2.0, label, 10.0, "middle", TEXT2, 400);
    svg.text(
        cx,
        cy + 12.0,
        &format!("{:.0} % @:{:02}", 100.0 * s, k),
        11.0,
        "middle",
        TEXT,
        600,
    );
}

/// small multiples: per node two clocks (left today, right the other solution)
pub fn knot_clocks(
    net: &Net,
    nodes: &[usize],
    a: &[i32],
    b: &[i32],
    la: &str,
    lb: &str,
    title: &str,
) -> String {
    let cols = 3;
    let (cw, ch) = (330.0, 190.0);
    let rows = nodes.len().div_ceil(cols);
    let mut svg = Svg::new(cols as f64 * cw + 20.0, rows as f64 * ch + 110.0);
    svg.text(16.0, 28.0, title, 16.0, "start", TEXT, 600);
    svg.text(
        16.0,
        48.0,
        "Striche innen: Ankünfte, außen: Abfahrten je Minute der Stunde (30′-Linien doppelt). Zahl: Anteil der Halte im besten Knoten (:k/:k+30 ±6′), Zufall ≈ 37 %.",
        11.0,
        "start",
        TEXT2,
        400,
    );
    let mut lx = 16.0;
    for (g, name) in GROUP_NAMES.iter().enumerate() {
        svg.line(lx, 68.0, lx + 14.0, 68.0, SERIES[g], 4.0);
        svg.text(lx + 20.0, 72.0, name, 11.0, "start", TEXT, 400);
        lx += 30.0 + name.len() as f64 * 6.5;
    }
    for (i, &n) in nodes.iter().enumerate() {
        let x0 = 10.0 + (i % cols) as f64 * cw;
        let y0 = 90.0 + (i / cols) as f64 * ch;
        svg.text(
            x0 + cw / 2.0,
            y0 + 14.0,
            &net.nodes[n].name,
            13.0,
            "middle",
            TEXT,
            600,
        );
        clock(&mut svg, x0 + 85.0, y0 + 100.0, 48.0, &events(net, a, n), la);
        clock(&mut svg, x0 + 245.0, y0 + 100.0, 48.0, &events(net, b, n), lb);
    }
    svg.finish()
}
