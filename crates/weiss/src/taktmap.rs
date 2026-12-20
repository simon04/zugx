//! Map of today's basic Takt per kilometre (packages/netz/data/density.toml), drawn along the
//! km posts of the VzG lines (packages/vzg/data/<line>.toml, `posts = [[km, lat, lon], …]`).

use crate::basemap::{self, Basemap, Frame, project};
use crate::svg::{Svg, TEXT, TEXT2};
use std::collections::HashMap;

/// takt class: (minutes, colour, width, label); ordinal blue ramp, grey for no Takt
pub const CLASSES: [(i64, &str, f64, &str); 5] = [
    (15, "#0e3d7e", 4.5, "15′ oder dichter"),
    (30, "#1b64be", 3.5, "30′"),
    (60, "#338ced", 2.5, "60′"),
    (120, "#84b9f3", 2.0, "120′"),
    (0, "#a8a8a8", 1.5, "ohne Takt"),
];

pub struct Segment {
    pub a: (f64, f64),
    pub b: (f64, f64),
    pub takt: i64,
    pub n: i64,
}

/// density: a density.toml of the netz build (packages/netz/data or a day's .cache/netz-DAY)
pub fn load(root: &str, density: &str) -> Vec<Segment> {
    let d: toml::Value = toml::from_str(&std::fs::read_to_string(density).unwrap()).unwrap();
    let mut out = Vec::new();
    for l in d["lines"].as_array().unwrap() {
        let id = l["id"].as_str().unwrap();
        // Austrian lines, or a foreign one carrying domestic trains (basemap::CROSS_BORDER)
        let Some(text) = std::iter::once(format!("{root}/packages/vzg/data/{id}.toml"))
            .chain(basemap::CROSS_BORDER.iter().map(|d| format!("{root}/packages/vzg/data/{d}/{id}.toml")))
            .find_map(|p| std::fs::read_to_string(p).ok())
        else {
            continue;
        };
        let line: toml::Value = toml::from_str(&text).unwrap();
        let mut posts: HashMap<i64, (f64, f64)> = HashMap::new();
        for t in line
            .get("tracks")
            .and_then(|t| t.as_array())
            .into_iter()
            .flatten()
        {
            for p in t
                .get("geo")
                .and_then(|g| g.get("posts"))
                .and_then(|p| p.as_array())
                .into_iter()
                .flatten()
            {
                let p = p.as_array().unwrap();
                let km = p[0]
                    .as_integer()
                    .unwrap_or(p[0].as_float().unwrap_or(-1.0) as i64);
                let lat = p[1].as_float().unwrap();
                let lon = p[2].as_float().unwrap();
                posts.entry(km).or_insert(project(lat, lon));
            }
        }
        let kms = l["km"].as_array().unwrap();
        let takt = l["takt"].as_array().unwrap();
        let n = l["n"].as_array().unwrap();
        for i in 0..kms.len() {
            let k = kms[i].as_integer().unwrap();
            let (Some(a), Some(b)) = (
                posts.get(&(k - 1)).or(posts.get(&k)),
                posts.get(&k).or(posts.get(&(k + 1))),
            ) else {
                continue;
            };
            let b = if posts.contains_key(&(k - 1)) {
                *b
            } else {
                *posts.get(&(k + 1)).unwrap_or(b)
            };
            // km jumps (Kilometrierungssprung) would draw a long straight line
            if ((a.0 - b.0).powi(2) + (a.1 - b.1).powi(2)).sqrt() > 3.0 {
                continue;
            }
            out.push(Segment {
                a: *a,
                b,
                takt: takt[i].as_integer().unwrap_or(0),
                n: n[i].as_integer().unwrap_or(0),
            });
        }
    }
    out
}

pub fn map(base: &Basemap, segs: &[Segment], title: &str, sub: &str) -> String {
    let f = Frame::austria(20.0, 90.0, 2.0);
    let mut svg = Svg::new(f.width() + 40.0, f.height() + 150.0);
    svg.text(20.0, 30.0, title, 16.0, "start", TEXT, 600);
    svg.text(20.0, 50.0, sub, 11.0, "start", TEXT2, 400);
    basemap::draw(&mut svg, &f, base);
    let class = |t: i64| CLASSES.iter().position(|c| c.0 == t).unwrap_or(4);
    // one path per class, sparse classes first so that dense lines stay on top
    for ci in (0..CLASSES.len()).rev() {
        let c = CLASSES[ci];
        let mut d = String::new();
        for s in segs.iter().filter(|s| class(s.takt) == ci) {
            let (x1, y1) = f.p(s.a.0, s.a.1);
            let (x2, y2) = f.p(s.b.0, s.b.1);
            d.push_str(&format!("M{x1:.0} {y1:.0}L{x2:.0} {y2:.0}"));
        }
        svg.raw(&format!(
            r#"<path d="{d}" fill="none" stroke="{}" stroke-width="{}" stroke-linecap="round"/>"#,
            c.1, c.2
        ));
    }
    let ly = f.height() + 110.0;
    let mut km = [0usize; 5];
    for s in segs {
        km[class(s.takt)] += 1;
    }
    let mut x = 20.0;
    for (i, c) in CLASSES.iter().enumerate() {
        svg.line(x, ly, x + 24.0, ly, c.1, c.2 + 1.0);
        let label = format!("{} ({} km)", c.3, km[i]);
        svg.text(x + 30.0, ly + 4.0, &label, 11.0, "start", TEXT, 400);
        x += 50.0 + label.chars().count() as f64 * 6.2;
    }
    svg.finish()
}
