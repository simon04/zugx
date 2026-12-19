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

/// Knotenanteil: best minute k (0..29) and its share (see `knot_share_at`).
/// Arrivals count before k, departures after it (a knot is "arrive, change, depart").
/// Random minutes give about 0.37.
pub fn knot_share(ev: &[(i32, bool, usize)]) -> (i32, f64) {
    if ev.is_empty() {
        return (0, 0.0);
    }
    let mut best = (0, 0.0);
    for k in 0..30 {
        let s = knot_share_at(ev, k);
        if s > best.1 {
            best = (k, s);
        }
    }
    best
}

/// share of events in the knot at minute k and k+30 (arrivals up to 10′ before, departures up
/// to 10′ after); random minutes give 22/60 ≈ 37 %
pub fn knot_share_at(ev: &[(i32, bool, usize)], k: i32) -> f64 {
    if ev.is_empty() {
        return 0.0;
    }
    {
        let hit = ev
            .iter()
            .filter(|(m, arr, _)| {
                [k, k + 30].iter().any(|&c| {
                    let d = (m - c).rem_euclid(60);
                    let d = if d > 30 { d - 60 } else { d };
                    if *arr {
                        (-10..=0).contains(&d)
                    } else {
                        (0..=10).contains(&d)
                    }
                })
            })
            .count();
        hit as f64 / ev.len() as f64
    }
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
    let mut svg = Svg::new(cols as f64 * cw + 20.0, rows as f64 * ch + 120.0);
    svg.text(16.0, 28.0, title, 16.0, "start", TEXT, 600);
    svg.text(
        16.0,
        48.0,
        "Striche innen: Ankünfte, außen: Abfahrten je Minute der Stunde (30′-Linien doppelt).",
        11.0,
        "start",
        TEXT2,
        400,
    );
    svg.text(
        16.0,
        62.0,
        "Zahl: Anteil der Halte im besten Knoten :k/:k+30 (Ankunft ≤ 10′ vor, Abfahrt ≤ 10′ nach); zufällige Minuten ergäben ≈ 37 %.",
        11.0,
        "start",
        TEXT2,
        400,
    );
    let mut lx = 16.0;
    // legend only for the groups that occur
    let present: Vec<bool> = (0..GROUP_NAMES.len())
        .map(|g| {
            net.dirs
                .iter()
                .any(|d| crate::model::category_group(&d.category) == g)
        })
        .collect();
    for (g, name) in GROUP_NAMES.iter().enumerate() {
        if !present[g] {
            continue;
        }
        svg.line(lx, 80.0, lx + 14.0, 80.0, SERIES[g], 4.0);
        svg.text(lx + 20.0, 84.0, name, 11.0, "start", TEXT, 400);
        lx += 30.0 + name.len() as f64 * 6.5;
    }
    for (i, &n) in nodes.iter().enumerate() {
        let x0 = 10.0 + (i % cols) as f64 * cw;
        let y0 = 100.0 + (i / cols) as f64 * ch;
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

/// strip plot: one row per label, one dot per value; a thick tick marks the row's best value.
/// `ticks`: x axis values to label
pub fn strip(
    title: &str,
    sub: &str,
    xlabel: &str,
    rows: &[(String, Vec<f64>, usize)],
    fmt: &dyn Fn(f64) -> String,
) -> String {
    let (left, right, top, rowh) = (250.0, 40.0, 80.0, 34.0);
    let w = 900.0;
    let h = top + rows.len() as f64 * rowh + 70.0;
    let all: Vec<f64> = rows.iter().flat_map(|r| r.1.iter().copied()).collect();
    let (mut lo, mut hi) = (
        all.iter().cloned().fold(f64::INFINITY, f64::min),
        all.iter().cloned().fold(f64::NEG_INFINITY, f64::max),
    );
    let pad = (hi - lo).max(1.0) * 0.05;
    lo -= pad;
    hi += pad;
    let x = |v: f64| left + (v - lo) / (hi - lo) * (w - left - right);
    let mut svg = Svg::new(w, h);
    svg.text(16.0, 28.0, title, 16.0, "start", TEXT, 600);
    svg.text(16.0, 48.0, sub, 11.0, "start", TEXT2, 400);
    // grid
    let step = nice_step((hi - lo) / 6.0);
    let mut g = (lo / step).ceil() * step;
    while g <= hi {
        svg.line(x(g), top - 10.0, x(g), top + rows.len() as f64 * rowh, GRID, 1.0);
        svg.text(
            x(g),
            top + rows.len() as f64 * rowh + 16.0,
            &fmt(g),
            10.0,
            "middle",
            TEXT2,
            400,
        );
        g += step;
    }
    svg.text(
        (left + w - right) / 2.0,
        h - 20.0,
        xlabel,
        11.0,
        "middle",
        TEXT2,
        400,
    );
    for (i, (label, vals, series)) in rows.iter().enumerate() {
        let y = top + i as f64 * rowh + rowh / 2.0;
        svg.text(left - 12.0, y + 4.0, label, 12.0, "end", TEXT, 400);
        for (j, v) in vals.iter().enumerate() {
            // deterministic jitter so that equal values stay visible
            let jy = ((j * 7919) % 11) as f64 - 5.0;
            svg.raw("<g>");
            svg.title(&format!("{label}: {}", fmt(*v)));
            svg.circle(x(*v), y + jy, 4.0, SERIES[*series], "#ffffff", 1.5);
            svg.raw("</g>");
        }
        if let Some(b) = vals.iter().cloned().reduce(f64::min) {
            svg.line(x(b), y - 11.0, x(b), y + 11.0, TEXT, 2.0);
            svg.text(x(b) - 6.0, y - 8.0, &fmt(b), 10.0, "end", TEXT, 600);
        }
    }
    svg.finish()
}

pub fn nice_step(raw: f64) -> f64 {
    let p = 10f64.powf(raw.log10().floor());
    let f = raw / p;
    let n = if f < 1.5 {
        1.0
    } else if f < 3.5 {
        2.0
    } else if f < 7.5 {
        5.0
    } else {
        10.0
    };
    n * p
}

/// line chart, one y axis; series: (label, points, series slot); labels at the line ends
pub fn lines(
    title: &str,
    sub: &str,
    xlabel: &str,
    ylabel: &str,
    series: &[(String, Vec<(f64, f64)>, usize)],
    ymax: f64,
    fmt: &dyn Fn(f64) -> String,
) -> String {
    let (left, right, top, bottom) = (70.0, 190.0, 80.0, 60.0);
    let (w, h) = (900.0, 460.0);
    let xmax = series
        .iter()
        .flat_map(|s| s.1.iter().map(|p| p.0))
        .fold(1.0, f64::max);
    let x = |v: f64| left + v / xmax * (w - left - right);
    let y = |v: f64| top + (1.0 - v / ymax) * (h - top - bottom);
    let mut svg = Svg::new(w, h);
    svg.text(16.0, 28.0, title, 16.0, "start", TEXT, 600);
    svg.text(16.0, 48.0, sub, 11.0, "start", TEXT2, 400);
    let ys = nice_step(ymax / 5.0);
    let mut g = 0.0;
    while g <= ymax + 1e-9 {
        svg.line(left, y(g), w - right, y(g), GRID, 1.0);
        svg.text(left - 8.0, y(g) + 4.0, &fmt(g), 10.0, "end", TEXT2, 400);
        g += ys;
    }
    let xs = nice_step(xmax / 8.0);
    let mut g = 0.0;
    while g <= xmax + 1e-9 {
        svg.text(
            x(g),
            h - bottom + 18.0,
            &format!("{g:.0}"),
            10.0,
            "middle",
            TEXT2,
            400,
        );
        g += xs;
    }
    svg.text(
        (left + w - right) / 2.0,
        h - 16.0,
        xlabel,
        11.0,
        "middle",
        TEXT2,
        400,
    );
    svg.text(16.0, top - 14.0, ylabel, 11.0, "start", TEXT2, 400);
    let mut ends: Vec<(f64, String, usize)> = Vec::new();
    for (label, pts, s) in series {
        let d: String = pts
            .iter()
            .enumerate()
            .map(|(i, (a, b))| format!("{}{:.1},{:.1}", if i == 0 { "M" } else { "L" }, x(*a), y(*b)))
            .collect();
        svg.raw(&format!(
            r#"<path d="{d}" fill="none" stroke="{}" stroke-width="2" stroke-linejoin="round"/>"#,
            SERIES[*s % SERIES.len()]
        ));
        if let Some(&(a, b)) = pts.last() {
            svg.circle(x(a), y(b), 4.0, SERIES[*s % SERIES.len()], "#ffffff", 1.5);
            ends.push((y(b), label.clone(), *s));
        }
    }
    // end labels, pushed apart
    ends.sort_by(|a, b| a.0.total_cmp(&b.0));
    let mut last = f64::NEG_INFINITY;
    for (yy, label, _) in ends {
        let yy = yy.max(last + 15.0);
        svg.text(w - right + 10.0, yy + 4.0, &label, 11.0, "start", TEXT, 400);
        last = yy;
    }
    svg.finish()
}

/// horizontal bars with value labels; one series
pub fn bars(
    title: &str,
    sub: &str,
    xlabel: &str,
    rows: &[(String, f64)],
    fmt: &dyn Fn(f64) -> String,
) -> String {
    let (left, right, top, rowh) = (210.0, 80.0, 76.0, 26.0);
    let w = 860.0;
    let h = top + rows.len() as f64 * rowh + 60.0;
    let max = rows.iter().map(|r| r.1).fold(0.0, f64::max).max(1e-9);
    let min = rows.iter().map(|r| r.1).fold(0.0, f64::min);
    let x = |v: f64| left + (v - min) / (max - min) * (w - left - right);
    let mut svg = Svg::new(w, h);
    svg.text(16.0, 28.0, title, 16.0, "start", TEXT, 600);
    svg.text(16.0, 48.0, sub, 11.0, "start", TEXT2, 400);
    let step = nice_step((max - min) / 6.0);
    let mut g = (min / step).ceil() * step;
    while g <= max + 1e-9 {
        svg.line(
            x(g),
            top - 6.0,
            x(g),
            top + rows.len() as f64 * rowh,
            crate::svg::GRID,
            1.0,
        );
        svg.text(
            x(g),
            top + rows.len() as f64 * rowh + 16.0,
            &fmt(g),
            10.0,
            "middle",
            TEXT2,
            400,
        );
        g += step;
    }
    svg.text(
        (left + w - right) / 2.0,
        h - 14.0,
        xlabel,
        11.0,
        "middle",
        TEXT2,
        400,
    );
    for (i, (label, v)) in rows.iter().enumerate() {
        let y = top + i as f64 * rowh;
        svg.text(left - 10.0, y + rowh / 2.0 + 4.0, label, 12.0, "end", TEXT, 400);
        let (x0, x1) = (x(0.0).min(x(*v)), x(0.0).max(x(*v)));
        svg.raw(&format!(
            r#"<rect x="{x0:.1}" y="{:.1}" width="{:.1}" height="{:.1}" rx="3" fill="{}"/>"#,
            y + 5.0,
            (x1 - x0).max(1.0),
            rowh - 10.0,
            SERIES[0]
        ));
        svg.text(x1 + 6.0, y + rowh / 2.0 + 4.0, &fmt(*v), 11.0, "start", TEXT, 600);
    }
    svg.finish()
}
