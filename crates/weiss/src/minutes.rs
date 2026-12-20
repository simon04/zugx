//! "Was ist eine Minute wert?" (docs/weisser-fahrplan.md § 6.11): for every segment between two
//! nodes, make all runs over it a few minutes faster, re-optimise the offsets and compare with the
//! re-optimised base. The gain says where faster running (infrastructure, vehicles, fewer stops)
//! pays off in the timetable, not just in travel time.

use crate::basemap::{self, Basemap, Frame};
use crate::model::Net;
use crate::opt::{Params, Problem};
use crate::svg::{Svg, TEXT, TEXT2, diverging};
use rayon::prelude::*;
use std::collections::BTreeSet;

pub struct Gain {
    pub a: usize,
    pub b: usize,
    pub runs: usize,
    pub cost: f64,
    /// base cost minus cost with the faster segment (positive = better)
    pub gain: f64,
    pub vehicles: f64,
}

fn best(prob: &Problem, start: &[i32], seeds: u64) -> (f64, Vec<i32>) {
    (0..seeds)
        .into_par_iter()
        .map(|s| {
            let (o, c) = prob.anneal(start, 500 + s);
            (c, o)
        })
        .min_by(|a, b| a.0.total_cmp(&b.0))
        .unwrap()
}

pub fn run(net: &Net, p: &Params, m: i32, seeds: u64) -> (f64, f64, Vec<Gain>) {
    let base = Problem::new(net, p.clone());
    // the base starts from its own best: the faster variants start from the same offsets
    let (c0, o0) = best(&base, &base.today(), seeds * 2);
    let (c_base, o_base) = best(&base, &o0, seeds);
    let c_base = c_base.min(c0);
    let v_base = base.metrics(&o_base).vehicles;
    let pairs = base.headway_pairs();
    let mut segs = BTreeSet::new();
    for (i, d) in net.dirs.iter().enumerate() {
        if !base.movable[i] {
            continue;
        }
        for w in d.stops.windows(2) {
            // short hops (Wien Hbf – Meidling) cannot lose 3 minutes
            if w[1].arr.unwrap() - w[0].dep.unwrap() < 10 {
                continue;
            }
            segs.insert((w[0].node.min(w[1].node), w[0].node.max(w[1].node)));
        }
    }
    let gains = segs
        .into_iter()
        .map(|(a, b)| {
            let (n2, runs) = net.faster(a, b, m);
            let prob = Problem::with_headways(&n2, p.clone(), Some(&pairs));
            let (c, o) = best(&prob, &o_base, seeds);
            let v = prob.metrics(&o).vehicles;
            eprintln!(
                "  {} – {}: {:.0}",
                net.nodes[a].code,
                net.nodes[b].code,
                c_base - c
            );
            Gain {
                a,
                b,
                runs,
                cost: c,
                gain: c_base - c,
                vehicles: v_base - v,
            }
        })
        .collect();
    (c_base, v_base, gains)
}

pub fn map(net: &Net, base: &Basemap, gains: &[Gain], title: &str, sub: &str) -> String {
    map_with(
        net,
        base,
        gains,
        title,
        sub,
        "Gewinn an Kosten (Hundert) bei 3′ kürzerer Fahrzeit auf dem Abschnitt, nach neuer Optimierung:",
        "blau: Fahrplan wird besser · rot: schlechter (Kante passt danach schlechter in den Knoten) · |Wert| < 1,5 ≈ Rauschen",
        150.0,
        &|v| format!("{:+.0}", v / 100.0),
    )
}

#[allow(clippy::too_many_arguments)]
pub fn map_with(
    net: &Net,
    base: &Basemap,
    gains: &[Gain],
    title: &str,
    sub: &str,
    legend: &str,
    note: &str,
    threshold: f64,
    fmt: &dyn Fn(f64) -> String,
) -> String {
    let f = Frame::austria(20.0, 90.0, 2.0);
    let mut svg = Svg::new(f.width() + 40.0, f.height() + 160.0);
    svg.text(20.0, 30.0, title, 16.0, "start", TEXT, 600);
    svg.text(20.0, 50.0, sub, 11.0, "start", TEXT2, 400);
    basemap::draw(&mut svg, &f, base);
    let max = gains.iter().map(|g| g.gain.abs()).fold(1.0, f64::max);
    let mut sorted: Vec<&Gain> = gains.iter().collect();
    sorted.sort_by(|a, b| a.gain.abs().total_cmp(&b.gain.abs()));
    for g in &sorted {
        let (x1, y1) = f.p(net.nodes[g.a].x, net.nodes[g.a].y);
        let (x2, y2) = f.p(net.nodes[g.b].x, net.nodes[g.b].y);
        let v = g.gain.abs() / max;
        svg.raw("<g>");
        svg.title(&format!(
            "{} – {}: {:+.0} ({} Fahrten, Fahrzeuge {:+.0})",
            net.nodes[g.a].name, net.nodes[g.b].name, g.gain, g.runs, -g.vehicles
        ));
        svg.line(x1, y1, x2, y2, "#ffffff", 3.0 + 9.0 * v + 2.0);
        svg.line(x1, y1, x2, y2, &diverging(-g.gain / max), 3.0 + 9.0 * v);
        svg.raw("</g>");
    }
    for g in sorted.iter().rev().filter(|g| g.gain.abs() >= threshold) {
        let (x1, y1) = f.p(net.nodes[g.a].x, net.nodes[g.a].y);
        let (x2, y2) = f.p(net.nodes[g.b].x, net.nodes[g.b].y);
        svg.raw(&format!(
            r##"<text x="{:.1}" y="{:.1}" font-size="10" text-anchor="middle" fill="{TEXT}" stroke="#ffffff" stroke-width="3" paint-order="stroke" font-weight="600">{}</text>"##,
            (x1 + x2) / 2.0,
            (y1 + y2) / 2.0 + 3.5,
            fmt(g.gain)
        ));
    }
    for n in &net.nodes {
        let (x, y) = f.p(n.x, n.y);
        svg.circle(x, y, 3.0, "#ffffff", TEXT, 1.5);
        svg.raw(&format!(
            r##"<text x="{:.1}" y="{:.1}" font-size="9" fill="{TEXT2}" stroke="#ffffff" stroke-width="2.5" paint-order="stroke">{}</text>"##,
            x + 5.0,
            y - 4.0,
            crate::svg::esc(&n.code)
        ));
    }
    let ly = f.height() + 120.0;
    svg.text(20.0, ly - 8.0, legend, 11.0, "start", TEXT, 400);
    for i in 0..9 {
        let v = (i as f64 - 4.0) / 4.0;
        svg.rect(20.0 + i as f64 * 44.0, ly, 40.0, 12.0, &diverging(-v));
        svg.text(
            40.0 + i as f64 * 44.0,
            ly + 26.0,
            &fmt(v * max),
            10.0,
            "middle",
            TEXT2,
            400,
        );
    }
    svg.text(
        20.0 + 9.0 * 44.0 + 10.0,
        ly + 10.0,
        note,
        11.0,
        "start",
        TEXT2,
        400,
    );
    svg.finish()
}

pub struct PaxGain {
    pub a: usize,
    pub b: usize,
    pub runs: usize,
    /// mean travel time saved without re-timing (pure running time)
    pub direct: f64,
    /// … and after re-timing all lines (passenger objective J)
    pub total: f64,
}

/// the same in passenger terms: change of J (≈ mean travel time in minutes) when every run over a
/// segment is `m` minutes faster, first with today's minutes kept, then re-timed by descent
pub fn run_pax(net: &Net, p: &Params, m: i32, start: &[i32]) -> (Vec<i32>, f64, Vec<PaxGain>) {
    use crate::travel::{Pax, Travel};
    let base = Problem::new(net, p.clone());
    let tr = Travel::new(net, p.mct);
    // pure travel time and vehicles: headway conflicts are not comparable once runs get faster
    let mut pax = Pax::new(&base, &tr);
    pax.w_conflict = 0.0;
    let (o0, j0) = pax.descend(start);
    let pairs = base.headway_pairs();
    let mut segs = BTreeSet::new();
    for (i, d) in net.dirs.iter().enumerate() {
        if !base.movable[i] {
            continue;
        }
        for w in d.stops.windows(2) {
            if w[1].arr.unwrap() - w[0].dep.unwrap() < 10 {
                continue;
            }
            segs.insert((w[0].node.min(w[1].node), w[0].node.max(w[1].node)));
        }
    }
    let gains = segs
        .into_iter()
        .map(|(a, b)| {
            let (n2, runs) = net.faster(a, b, m);
            let prob = Problem::with_headways(&n2, p.clone(), Some(&pairs));
            let tr2 = Travel::new(&n2, p.mct);
            let mut pax2 = Pax::new(&prob, &tr2);
            pax2.w_conflict = 0.0;
            let direct = j0 - pax2.j(&o0);
            let total = j0 - pax2.descend(&o0).1;
            eprintln!(
                "  {} – {}: direkt {:+.2}, neu gelegt {:+.2}",
                net.nodes[a].code, net.nodes[b].code, direct, total
            );
            PaxGain {
                a,
                b,
                runs,
                direct,
                total,
            }
        })
        .collect();
    (o0, j0, gains)
}

pub fn pax_map(net: &Net, base: &Basemap, gains: &[PaxGain], title: &str, sub: &str) -> String {
    let as_gain: Vec<Gain> = gains
        .iter()
        .map(|g| Gain {
            a: g.a,
            b: g.b,
            runs: g.runs,
            cost: 0.0,
            gain: g.total,
            vehicles: 0.0,
        })
        .collect();
    map_with(
        net,
        base,
        &as_gain,
        title,
        sub,
        "Mittlere Reisezeit im ganzen Netz bei 3′ kürzerer Fahrzeit auf dem Abschnitt, Linien neu gelegt (Minuten):",
        "blau: Netz wird schneller · rot: langsamer",
        0.5,
        &|v| format!("{v:+.1}′"),
    )
}
