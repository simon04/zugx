//! The quick estimates of docs/weisser-fahrplan.md § 7, without any optimisation:
//! ITF edge check, turnaround slack (Wende-Luft), through-running candidates (Durchbindung) and
//! uneven combined Takt on shared edges (Taktlücken).

use crate::basemap::{self, Basemap, Frame};
use crate::model::{Net, category_group};
use crate::opt::{Problem, Term};
use crate::svg::{Svg, TEXT, TEXT2, diverging};
use std::collections::BTreeMap;
use std::fmt::Write;

pub struct EdgeCheck {
    pub a: usize,
    pub b: usize,
    /// fastest stopping time between the two nodes (min) and its category
    pub t: i32,
    pub cat: String,
    /// t + transfer time folded to the half hour: > 0 minutes too long, < 0 minutes to spare
    pub dev: i32,
}

/// ITF rule: travel + transfer time ≈ k · 30′ between two knots
pub fn itf_edges(net: &Net, mct: i32) -> Vec<EdgeCheck> {
    let mut best: BTreeMap<(usize, usize), (i32, String)> = BTreeMap::new();
    for d in &net.dirs {
        if category_group(&d.category) > 1 {
            continue;
        }
        let stops: Vec<_> = d.stops.iter().filter(|s| !s.non_stop).collect();
        for w in stops.windows(2) {
            let t = w[1].arr.unwrap() - w[0].dep.unwrap();
            // a few minutes apart (Wien Hbf – Meidling): no knot pair
            if t < 10 {
                continue;
            }
            let key = (w[0].node.min(w[1].node), w[0].node.max(w[1].node));
            let e = best.entry(key).or_insert((i32::MAX, String::new()));
            if t < e.0 {
                *e = (t, d.category.clone());
            }
        }
    }
    best.into_iter()
        .map(|((a, b), (t, cat))| {
            let r = (t + mct).rem_euclid(30);
            let dev = if r <= 15 { r } else { r - 30 };
            EdgeCheck { a, b, t, cat, dev }
        })
        .collect()
}

pub fn itf_map(net: &Net, base: &Basemap, edges: &[EdgeCheck], title: &str, sub: &str) -> String {
    let f = Frame::austria(20.0, 90.0, 2.0);
    let mut svg = Svg::new(f.width() + 40.0, f.height() + 160.0);
    svg.text(20.0, 30.0, title, 16.0, "start", TEXT, 600);
    svg.text(20.0, 50.0, sub, 11.0, "start", TEXT2, 400);
    basemap::draw(&mut svg, &f, base);
    let mut sorted: Vec<&EdgeCheck> = edges.iter().collect();
    sorted.sort_by_key(|e| e.dev.abs());
    for e in &sorted {
        let (x1, y1) = f.p(net.nodes[e.a].x, net.nodes[e.a].y);
        let (x2, y2) = f.p(net.nodes[e.b].x, net.nodes[e.b].y);
        svg.raw("<g>");
        svg.title(&format!(
            "{} – {}: {}′ ({}), {}",
            net.nodes[e.a].name,
            net.nodes[e.b].name,
            e.t,
            e.cat,
            if e.dev >= 0 {
                format!("{}′ zu lang", e.dev)
            } else {
                format!("{}′ Luft", -e.dev)
            }
        ));
        svg.line(x1, y1, x2, y2, "#ffffff", 7.0);
        svg.line(x1, y1, x2, y2, &diverging(e.dev as f64 / 12.0), 5.0);
        svg.raw("</g>");
    }
    for e in &sorted {
        if e.dev.abs() >= 3 {
            let (x1, y1) = f.p(net.nodes[e.a].x, net.nodes[e.a].y);
            let (x2, y2) = f.p(net.nodes[e.b].x, net.nodes[e.b].y);
            let s = if e.dev > 0 {
                format!("+{}", e.dev)
            } else {
                format!("{}", e.dev)
            };
            let (mx, my) = ((x1 + x2) / 2.0, (y1 + y2) / 2.0);
            svg.raw(&format!(
                r##"<text x="{mx:.1}" y="{:.1}" font-size="10" text-anchor="middle" fill="{TEXT}" stroke="#ffffff" stroke-width="3" paint-order="stroke" font-weight="600">{s}</text>"##,
                my + 3.5
            ));
        }
    }
    for n in &net.nodes {
        let (x, y) = f.p(n.x, n.y);
        svg.circle(x, y, 3.5, "#ffffff", TEXT, 1.5);
        svg.raw(&format!(
            r##"<text x="{:.1}" y="{:.1}" font-size="9" fill="{TEXT2}" stroke="#ffffff" stroke-width="2.5" paint-order="stroke">{}</text>"##,
            x + 5.0,
            y - 4.0,
            crate::svg::esc(&n.code)
        ));
    }
    // legend
    let ly = f.height() + 120.0;
    svg.text(
        20.0,
        ly - 8.0,
        "Kantenzeit + 4′ Umsteigen, auf die halbe Stunde gefaltet:",
        11.0,
        "start",
        TEXT,
        400,
    );
    for (i, v) in (-12..=12).step_by(3).enumerate() {
        let x = 20.0 + i as f64 * 44.0;
        svg.rect(x, ly, 40.0, 12.0, &diverging(v as f64 / 12.0));
        let s = if v > 0 { format!("+{v}") } else { format!("{v}") };
        svg.text(x + 20.0, ly + 26.0, &s, 10.0, "middle", TEXT2, 400);
    }
    svg.text(
        20.0 + 9.0 * 44.0 + 10.0,
        ly + 10.0,
        "rot: Minuten zu lang für den Knoten · blau: Minuten Luft",
        11.0,
        "start",
        TEXT2,
        400,
    );
    svg.finish()
}

pub fn report(net: &Net, prob: &Problem, o: &[i32]) -> String {
    let mut s = String::new();
    // Wende-Luft
    writeln!(s, "### Wende-Luft\n").unwrap();
    writeln!(
        s,
        "| Linie | Takt | Fahrzeit hin + zurück | Wenden heute | Fahrzeuge heute | mit Mindestwende | Luft |"
    )
    .unwrap();
    writeln!(s, "| --- | --- | --- | --- | --- | --- | --- |").unwrap();
    let (mut tot, mut totmin, mut nlines) = (0, 0, 0);
    let mut rows = Vec::new();
    for t in &prob.terms {
        if let Term::Turn {
            f,
            fe,
            b,
            be,
            t,
            m,
            line,
        } = t
        {
            let tx = (o[*b] - o[*f] - fe - m).rem_euclid(*t) + m;
            let ty = (o[*f] - o[*b] - be - m).rem_euclid(*t) + m;
            let veh = (fe + be + tx + ty + t - 1) / t;
            let vmin = (fe + be + 2 * m + t - 1) / t;
            tot += veh;
            totmin += vmin;
            nlines += 1;
            rows.push((
                veh - vmin,
                format!(
                    "| {} | {}′ | {}′ | {}′ / {}′ | {} | {} | {} |",
                    net.lines[*line].name,
                    t,
                    fe + be,
                    tx,
                    ty,
                    veh,
                    vmin,
                    veh - vmin
                ),
            ));
        }
    }
    rows.sort_by_key(|r| std::cmp::Reverse(r.0));
    for (_, r) in rows.iter().filter(|r| r.0 > 0) {
        writeln!(s, "{r}").unwrap();
    }
    writeln!(
        s,
        "\n{nlines} Linien mit Wende an beiden Enden: {tot} Fahrzeuge im Grundtakt, {totmin} mit Mindestwendezeiten ({} weniger).\n",
        tot - totmin
    )
    .unwrap();
    // Durchbindung
    writeln!(s, "### Durchbindungskandidaten\n").unwrap();
    writeln!(s, "| Knoten | endet | beginnt | Übergang |").unwrap();
    writeln!(s, "| --- | --- | --- | --- |").unwrap();
    let mut n = 0;
    for (ai, a) in net.dirs.iter().enumerate() {
        for (bi, b) in net.dirs.iter().enumerate() {
            if a.line == b.line || a.last() != b.first() || a.period != b.period {
                continue;
            }
            if category_group(&a.category) != category_group(&b.category) {
                continue;
            }
            // `b` must not go back where `a` came from
            if b.stops[1].node == a.stops[a.stops.len() - 2].node {
                continue;
            }
            let m = prob.p.turn[category_group(&a.category)];
            let gap = (o[bi] - o[ai] - a.run_time()).rem_euclid(a.period);
            if gap >= m.min(4) && gap <= 15 {
                n += 1;
                writeln!(
                    s,
                    "| {} | {} {} | {} {} | {}′ |",
                    net.nodes[a.last()].name,
                    a.category,
                    net.lines[a.line].name,
                    b.category,
                    net.lines[b.line].name,
                    gap
                )
                .unwrap();
            }
        }
    }
    writeln!(
        s,
        "\n{n} Kandidaten (gleiche Gattungsgruppe und gleicher Takt, Übergang 4–15′).\n"
    )
    .unwrap();
    s
}

/// Taktlücken: edges served by several line directions in the same direction whose departures
/// bunch instead of spreading over the hour
pub fn uneven(net: &Net, o: &[i32], groups: &[usize]) -> String {
    let mut by_edge: BTreeMap<(usize, usize), Vec<(i32, String)>> = BTreeMap::new();
    for (d, dir) in net.dirs.iter().enumerate() {
        if !groups.contains(&category_group(&dir.category)) || dir.period > 60 {
            continue;
        }
        for w in dir.stops.windows(2) {
            let reps = 60 / dir.period;
            for k in 0..reps {
                by_edge.entry((w[0].node, w[1].node)).or_default().push((
                    (w[0].dep.unwrap() + o[d] + k * dir.period).rem_euclid(60),
                    dir.category.clone(),
                ));
            }
        }
    }
    let mut rows = Vec::new();
    for ((a, b), mut v) in by_edge {
        if v.len() < 2 {
            continue;
        }
        v.sort();
        let n = v.len();
        let gaps: Vec<i32> = (0..n)
            .map(|i| (v[(i + 1) % n].0 - v[i].0).rem_euclid(60))
            .collect();
        let maxg = *gaps.iter().max().unwrap();
        let ideal = 60.0 / n as f64;
        if maxg as f64 >= 1.5 * ideal {
            let mins: Vec<String> = v.iter().map(|(m, c)| format!(":{m:02} {c}")).collect();
            rows.push((
                maxg as f64 / ideal,
                format!(
                    "| {} → {} | {} | {}′ | {:.0}′ | {} |",
                    net.nodes[a].name,
                    net.nodes[b].name,
                    n,
                    maxg,
                    ideal,
                    mins.join(", ")
                ),
            ));
        }
    }
    rows.sort_by(|x, y| y.0.total_cmp(&x.0));
    let mut s = String::new();
    writeln!(
        s,
        "| Abschnitt | Züge/h | größte Lücke | gleichmäßig | Abfahrten |"
    )
    .unwrap();
    writeln!(s, "| --- | --- | --- | --- | --- |").unwrap();
    for (_, r) in rows.iter().take(40) {
        writeln!(s, "{r}").unwrap();
    }
    writeln!(
        s,
        "\n{} Abschnitte mit einer Lücke ≥ 1,5 × gleichmäßigem Abstand.",
        rows.len()
    )
    .unwrap();
    s
}
