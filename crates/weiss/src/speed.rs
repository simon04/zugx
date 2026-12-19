//! Luftlinien-Reisegeschwindigkeit (`weiss speed`): crow-fly distance over door-to-door travel
//! time (including the wait for the next train, averaged over the start minute) per node and per
//! relation, today. Shows where the network is slow, independent of any optimisation: the
//! candidates for faster lines, new direct lines or better knots.

use crate::basemap::{self, Basemap, Frame};
use crate::model::Net;
use crate::svg::{Svg, TEXT, TEXT2, esc, sequential};

pub fn dist(net: &Net, u: usize, v: usize) -> f64 {
    let (a, b) = (&net.nodes[u], &net.nodes[v]);
    ((a.x - b.x).powi(2) + (a.y - b.y).powi(2)).sqrt()
}

/// per node: weighted mean speed (km/h) to and from all others ≥ 30 km away
pub fn per_node(net: &Net, m: &[Vec<f64>], size: &[f64]) -> Vec<f64> {
    let n = net.nodes.len();
    (0..n)
        .map(|u| {
            let (mut d, mut t) = (0.0, 0.0);
            for v in 0..n {
                let k = dist(net, u, v);
                if u == v
                    || k < 30.0
                    || m[u][v] >= crate::travel::WINDOW as f64
                    || m[v][u] >= crate::travel::WINDOW as f64
                {
                    continue;
                }
                d += size[v] * 2.0 * k;
                t += size[v] * (m[u][v] + m[v][u]);
            }
            if t > 0.0 { d / t * 60.0 } else { 0.0 }
        })
        .collect()
}

pub const LO: f64 = 20.0;
pub const HI: f64 = 70.0;

pub fn map(net: &Net, base: &Basemap, speed: &[f64], title: &str, sub: &str) -> String {
    let f = Frame::austria(20.0, 90.0, 2.0);
    let mut svg = Svg::new(f.width() + 40.0, f.height() + 160.0);
    svg.text(20.0, 30.0, title, 16.0, "start", TEXT, 600);
    svg.text(20.0, 50.0, sub, 11.0, "start", TEXT2, 400);
    basemap::draw(&mut svg, &f, base);
    let mut idx: Vec<usize> = (0..net.nodes.len()).filter(|&i| speed[i] > 0.0).collect();
    idx.sort_by_key(|&i| net.nodes[i].trainruns);
    for &i in &idx {
        let n = &net.nodes[i];
        let (x, y) = f.p(n.x, n.y);
        let r = 3.0 + (n.trainruns as f64).sqrt() * 1.3;
        svg.raw("<g>");
        svg.title(&format!("{}: {:.0} km/h Luftlinie im Mittel", n.name, speed[i]));
        // slow = dark: the eye goes to the problems
        svg.circle(
            x,
            y,
            r,
            &sequential(1.0 - (speed[i] - LO) / (HI - LO)),
            "#ffffff",
            1.2,
        );
        svg.raw("</g>");
    }
    // labels for the big nodes and the slowest ones
    let mut lab: Vec<usize> = idx.clone();
    lab.sort_by(|a, b| speed[*a].total_cmp(&speed[*b]));
    let slow: Vec<usize> = lab.iter().take(12).copied().collect();
    for &i in &idx {
        let n = &net.nodes[i];
        if n.trainruns < 20 && !slow.contains(&i) {
            continue;
        }
        let (x, y) = f.p(n.x, n.y);
        let r = 3.0 + (n.trainruns as f64).sqrt() * 1.3;
        svg.raw(&format!(
            r##"<text x="{:.1}" y="{:.1}" font-size="10" fill="{TEXT}" stroke="#ffffff" stroke-width="3" paint-order="stroke">{} {:.0}</text>"##,
            x + r + 3.0,
            y + 4.0,
            esc(&n.name),
            speed[i]
        ));
    }
    let ly = f.height() + 120.0;
    svg.text(
        20.0,
        ly - 8.0,
        "Mittlere Luftlinien-Reisegeschwindigkeit zu allen Knoten ≥ 30 km entfernt (km/h, inkl. Wartezeit auf den nächsten Zug):",
        11.0,
        "start",
        TEXT,
        400,
    );
    for i in 0..6 {
        let v = LO + (HI - LO) * i as f64 / 5.0;
        svg.rect(
            20.0 + i as f64 * 54.0,
            ly,
            50.0,
            12.0,
            &sequential(1.0 - (v - LO) / (HI - LO)),
        );
        svg.text(
            45.0 + i as f64 * 54.0,
            ly + 26.0,
            &format!("{v:.0}"),
            10.0,
            "middle",
            TEXT2,
            400,
        );
    }
    svg.text(
        20.0 + 6.0 * 54.0 + 10.0,
        ly + 10.0,
        "dunkel: langsam · Kreisgröße: Zahl der Linien am Knoten",
        11.0,
        "start",
        TEXT2,
        400,
    );
    svg.finish()
}
