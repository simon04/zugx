//! Two what-if experiments on the passenger objective (`weiss scenarios`):
//!
//! * **Fahrzeuge gegen Reisezeit:** the passenger search with different prices per vehicle
//!   (minutes of mean travel time one vehicle is worth), with and without symmetry. Shows what
//!   a vehicle buys and what the symmetry rule costs.
//! * **Systemzeiten:** every FV/REX run on a stopping segment between two nodes (≥ 10′) is set to
//!   the nearest ITF system time, i.e. running time + transfer time = k · 30′: *stretched* where a
//!   few minutes are spare (costs nothing but running time), *squeezed* where it is a few minutes
//!   too long (needs infrastructure). Then the lines are re-timed for passengers. Asks: does a
//!   deliberately slower but knot-fitting timetable help passengers?

use crate::model::{Net, category_group};
use crate::opt::{Params, Problem};
use crate::svg::{GRID, SERIES, Svg, TEXT, TEXT2, esc};
use crate::travel::{Pax, Travel};

pub struct Point {
    pub label: String,
    pub w_vehicle: f64,
    pub sym: bool,
    pub mean: f64,
    pub vehicles: f64,
    pub conflicts: f64,
}

pub fn pareto(net: &Net, p: &Params, prices: &[f64], rounds: usize) -> (Point, Vec<Point>) {
    let mut out = Vec::new();
    let mut today_pt = None;
    for sym in [true, false] {
        let mut pp = p.clone();
        pp.sym = sym;
        let prob = Problem::new(net, pp.clone());
        let tr = Travel::new(net, pp.mct);
        let today = prob.today();
        if today_pt.is_none() {
            let m = prob.metrics(&today);
            today_pt = Some(Point {
                label: "heute".into(),
                w_vehicle: 0.0,
                sym: true,
                mean: tr.mean(&tr.matrix(net, &today)),
                vehicles: m.vehicles,
                conflicts: m.conflict_min,
            });
        }
        for &w in prices {
            if !sym && w != 0.2 && w != 0.0 && w != 1.0 {
                continue;
            }
            let mut pax = Pax::new(&prob, &tr);
            pax.w_vehicle = w;
            let o = pax.search(&today, rounds, 31);
            let m = prob.metrics(&o);
            let pt = Point {
                label: format!("{w}′ je Fahrzeug{}", if sym { "" } else { ", asymmetrisch" }),
                w_vehicle: w,
                sym,
                mean: tr.mean(&tr.matrix(net, &o)),
                vehicles: m.vehicles,
                conflicts: m.conflict_min,
            };
            eprintln!(
                "  {:16} mean {:.2}′ vehicles {:.0} conflicts {:.0}",
                pt.label, pt.mean, pt.vehicles, pt.conflicts
            );
            out.push(pt);
        }
    }
    (today_pt.unwrap(), out)
}

/// scatter: vehicles (x) against mean travel time (y), symmetric points joined in price order
pub fn pareto_svg(today: &Point, pts: &[Point], title: &str, sub: &str) -> String {
    let (left, right, top, bottom) = (70.0, 150.0, 96.0, 60.0);
    let (w, h) = (900.0, 500.0);
    let all = pts.iter().chain(std::iter::once(today));
    let (mut x0, mut x1, mut y0, mut y1) = (f64::MAX, f64::MIN, f64::MAX, f64::MIN);
    for p in all {
        x0 = x0.min(p.vehicles);
        x1 = x1.max(p.vehicles);
        y0 = y0.min(p.mean);
        y1 = y1.max(p.mean);
    }
    let (x0, x1) = ((x0 - 3.0).floor(), (x1 + 3.0).ceil());
    let (y0, y1) = ((y0 - 1.0).floor(), (y1 + 1.0).ceil());
    let x = |v: f64| left + (v - x0) / (x1 - x0) * (w - left - right);
    let y = |v: f64| top + (1.0 - (v - y0) / (y1 - y0)) * (h - top - bottom);
    let mut svg = Svg::new(w, h);
    svg.text(16.0, 28.0, title, 16.0, "start", TEXT, 600);
    svg.text(16.0, 48.0, sub, 11.0, "start", TEXT2, 400);
    let ys = crate::figures::nice_step((y1 - y0) / 5.0);
    let mut g = (y0 / ys).ceil() * ys;
    while g <= y1 + 1e-9 {
        svg.line(left, y(g), w - right, y(g), GRID, 1.0);
        svg.text(
            left - 8.0,
            y(g) + 4.0,
            &format!("{g:.0}′"),
            10.0,
            "end",
            TEXT2,
            400,
        );
        g += ys;
    }
    let xs = crate::figures::nice_step((x1 - x0) / 8.0);
    let mut g = (x0 / xs).ceil() * xs;
    while g <= x1 + 1e-9 {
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
        "Fahrzeuge im Grundtakt (Umlaufformel)",
        11.0,
        "middle",
        TEXT2,
        400,
    );
    svg.text(16.0, top - 14.0, "mittlere Reisezeit", 11.0, "start", TEXT2, 400);
    let sym: Vec<&Point> = pts.iter().filter(|p| p.sym).collect();
    let d: String = sym
        .iter()
        .enumerate()
        .map(|(i, p)| {
            format!(
                "{}{:.1},{:.1}",
                if i == 0 { "M" } else { "L" },
                x(p.vehicles),
                y(p.mean)
            )
        })
        .collect();
    svg.raw(&format!(
        r#"<path d="{d}" fill="none" stroke="{}" stroke-width="2" stroke-linejoin="round"/>"#,
        SERIES[0]
    ));
    for p in pts {
        let c = if p.sym { SERIES[0] } else { SERIES[1] };
        svg.raw(&format!(
            r##"<circle cx="{:.1}" cy="{:.1}" r="5" fill="{c}" stroke="#ffffff" stroke-width="2"><title>{}: {:.1}′, {:.0} Fahrzeuge</title></circle>"##,
            x(p.vehicles),
            y(p.mean),
            esc(&p.label),
            p.mean,
            p.vehicles
        ));
    }
    // one label per position: prices that land on the same solution are listed together
    let mut labels: Vec<(f64, f64, bool, Vec<String>)> = Vec::new();
    for p in pts {
        let price = format!("{}′", p.w_vehicle);
        match labels
            .iter_mut()
            .find(|l| l.2 == p.sym && (l.0 - p.vehicles).abs() < 0.5 && (l.1 - p.mean).abs() < 0.05)
        {
            Some(l) => l.3.push(price),
            None => labels.push((p.vehicles, p.mean, p.sym, vec![price])),
        }
    }
    for (vx, vy, _, prices) in labels {
        svg.text(
            x(vx) + 8.0,
            y(vy) - 7.0,
            &prices.join(", "),
            10.0,
            "start",
            TEXT,
            400,
        );
    }
    svg.raw(&format!(
        r##"<rect x="{:.1}" y="{:.1}" width="10" height="10" fill="#191919"/>"##,
        x(today.vehicles) - 5.0,
        y(today.mean) - 5.0
    ));
    svg.text(
        x(today.vehicles) + 8.0,
        y(today.mean) + 4.0,
        "heute",
        11.0,
        "start",
        TEXT,
        600,
    );
    // legend
    let lx = w - right + 16.0;
    svg.circle(lx, top + 6.0, 5.0, SERIES[0], "#ffffff", 2.0);
    svg.text(lx + 10.0, top + 10.0, "symmetrisch", 11.0, "start", TEXT, 400);
    svg.circle(lx, top + 26.0, 5.0, SERIES[1], "#ffffff", 2.0);
    svg.text(lx + 10.0, top + 30.0, "asymmetrisch", 11.0, "start", TEXT, 400);
    svg.rect(lx - 5.0, top + 41.0, 10.0, 10.0, TEXT);
    svg.text(lx + 10.0, top + 50.0, "heute", 11.0, "start", TEXT, 400);
    svg.text(
        lx - 5.0,
        top + 76.0,
        "Beschriftung: Preis",
        10.0,
        "start",
        TEXT2,
        400,
    );
    svg.text(
        lx - 5.0,
        top + 90.0,
        "eines Fahrzeugs in",
        10.0,
        "start",
        TEXT2,
        400,
    );
    svg.text(
        lx - 5.0,
        top + 104.0,
        "Minuten Reisezeit",
        10.0,
        "start",
        TEXT2,
        400,
    );
    svg.finish()
}

/// every FV/REX run between two consecutive stopping nodes (≥ 10′ apart) moved to the nearest
/// system time: `stretch` up to so many minutes spare, `squeeze` up to so many minutes too long.
/// Returns the new net, minutes added and removed over all line directions (one trip each).
pub fn system_times(net: &Net, mct: i32, stretch: i32, squeeze: i32) -> (Net, i32, i32) {
    let mut n = net.clone();
    let (mut added, mut removed) = (0, 0);
    for d in n.dirs.iter_mut() {
        if category_group(&d.category) > 1 {
            continue;
        }
        let mut shift = 0;
        let mut last_stop: Option<i32> = None;
        for i in 0..d.stops.len() {
            let st = &mut d.stops[i];
            st.arr = st.arr.map(|x| x + shift);
            if !st.non_stop {
                if let (Some(prev), Some(a)) = (last_stop, st.arr) {
                    let t = a - prev;
                    if t >= 10 {
                        let r = (t + mct).rem_euclid(30);
                        if r > 0 && 30 - r <= stretch {
                            shift += 30 - r;
                            added += 30 - r;
                            st.arr = Some(a + 30 - r);
                        } else if r > 0 && r <= squeeze && t - r >= 10 {
                            shift -= r;
                            removed += r;
                            st.arr = Some(a - r);
                        }
                    }
                }
            }
            st.dep = st.dep.map(|x| x + shift);
            if !st.non_stop {
                last_stop = st.dep;
            }
        }
    }
    (n, added, removed)
}

pub struct Variant {
    pub label: String,
    pub added: i32,
    pub removed: i32,
    pub mean: f64,
    pub vehicles: f64,
    pub knot: f64,
}

/// mean knot share over the given nodes
pub fn knot_mean(net: &Net, o: &[i32], nodes: &[usize]) -> f64 {
    nodes
        .iter()
        .map(|&k| crate::figures::knot_share(&crate::figures::events(net, o, k)).1)
        .sum::<f64>()
        / nodes.len() as f64
}

pub fn system_variants(net: &Net, p: &Params, rounds: usize, knots: &[usize]) -> Vec<Variant> {
    let cases: [(&str, i32, i32); 5] = [
        ("heute (Fahrzeiten wie heute)", 0, 0),
        ("strecken bis 4′", 4, 0),
        ("strecken bis 8′", 8, 0),
        ("kürzen bis 4′ (Ausbau)", 0, 4),
        ("strecken bis 4′ + kürzen bis 4′", 4, 4),
    ];
    let mut out = Vec::new();
    for (label, s, q) in cases {
        let (n2, added, removed) = system_times(net, p.mct, s, q);
        let prob = Problem::new(&n2, p.clone());
        let tr = Travel::new(&n2, p.mct);
        let pax = Pax::new(&prob, &tr);
        let o = pax.search(&prob.today(), rounds, 41);
        let m = prob.metrics(&o);
        let v = Variant {
            label: label.into(),
            added,
            removed,
            mean: tr.mean(&tr.matrix(&n2, &o)),
            vehicles: m.vehicles,
            knot: knot_mean(&n2, &o, knots),
        };
        eprintln!(
            "  {:34} +{} −{} mean {:.2}′ vehicles {:.0} knot {:.0} %",
            v.label,
            v.added,
            v.removed,
            v.mean,
            v.vehicles,
            100.0 * v.knot
        );
        out.push(v);
    }
    out
}
