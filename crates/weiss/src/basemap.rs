//! Background for maps: Austria's outline (packages/vzg/data/boundaries.toml) and the rail lines
//! (packages/vzg/data/geometry.toml), both Google-polyline encoded, projected like the Netzgrafik
//! node positions (km east / south of 47.6°N 13.3°E).

use crate::svg::Svg;

pub fn decode(s: &str) -> Vec<(f64, f64)> {
    let b = s.as_bytes();
    let (mut i, mut lat, mut lon) = (0usize, 0i64, 0i64);
    let mut out = Vec::new();
    let next = |i: &mut usize| -> i64 {
        let (mut shift, mut result) = (0, 0i64);
        loop {
            let c = b[*i] as i64 - 63;
            *i += 1;
            result |= (c & 0x1f) << shift;
            shift += 5;
            if c < 0x20 {
                break;
            }
        }
        if result & 1 != 0 {
            !(result >> 1)
        } else {
            result >> 1
        }
    };
    while i < b.len() {
        lat += next(&mut i);
        if i >= b.len() {
            break;
        }
        lon += next(&mut i);
        out.push((lat as f64 / 1e5, lon as f64 / 1e5));
    }
    out
}

/// Douglas–Peucker simplification, tolerance in km
pub fn simplify(pts: &[(f64, f64)], tol: f64) -> Vec<(f64, f64)> {
    if pts.len() < 3 {
        return pts.to_vec();
    }
    let mut keep = vec![false; pts.len()];
    keep[0] = true;
    keep[pts.len() - 1] = true;
    let mut stack = vec![(0, pts.len() - 1)];
    while let Some((a, b)) = stack.pop() {
        let (ax, ay) = pts[a];
        let (bx, by) = pts[b];
        let (dx, dy) = (bx - ax, by - ay);
        let len = (dx * dx + dy * dy).sqrt().max(1e-9);
        let mut best = (0.0, a);
        for i in a + 1..b {
            let (px, py) = pts[i];
            let d = ((px - ax) * dy - (py - ay) * dx).abs() / len;
            if d > best.0 {
                best = (d, i);
            }
        }
        if best.0 > tol {
            keep[best.1] = true;
            stack.push((a, best.1));
            stack.push((best.1, b));
        }
    }
    pts.iter()
        .zip(keep)
        .filter(|(_, k)| *k)
        .map(|(p, _)| *p)
        .collect()
}

pub fn project(lat: f64, lon: f64) -> (f64, f64) {
    (
        (lon - 13.3) * 111.32 * (47.6f64).to_radians().cos(),
        -(lat - 47.6) * 110.574,
    )
}

pub struct Basemap {
    pub outline: Vec<Vec<(f64, f64)>>,
    pub rails: Vec<Vec<(f64, f64)>>,
}

/// foreign VzG directories with lines that carry domestic trains (the Korridor Salzburg –
/// Rosenheim – Kufstein on DB lines 5703 and 5702), and those lines
pub const CROSS_BORDER: &[&str] = &["de"];
pub const CROSS_BORDER_LINES: &[&str] = &["de/5702", "de/5703"];

/// a VzG line's track as (lat, lon), from the km posts of its first track
fn line_posts(path: &str) -> Vec<(f64, f64)> {
    let Ok(text) = std::fs::read_to_string(path) else {
        return Vec::new();
    };
    let v: toml::Value = toml::from_str(&text).unwrap();
    let posts = v
        .get("tracks")
        .and_then(|t| t.as_array())
        .and_then(|t| t.first())
        .and_then(|t| t.get("geo"))
        .and_then(|g| g.get("posts"))
        .and_then(|p| p.as_array());
    posts
        .into_iter()
        .flatten()
        .filter_map(|p| {
            let p = p.as_array()?;
            Some((p[1].as_float()?, p[2].as_float()?))
        })
        .collect()
}

pub fn load(root: &str) -> Basemap {
    let read = |f: &str| -> toml::Value {
        let t = std::fs::read_to_string(format!("{root}/packages/vzg/data/{f}")).unwrap();
        toml::from_str(&t).unwrap()
    };
    let b = read("boundaries.toml");
    let mut outline = Vec::new();
    for a in b["areas"].as_array().unwrap() {
        if a.get("code").and_then(|c| c.as_str()) == Some("AT") {
            for r in a["rings"].as_array().unwrap() {
                outline.push(
                    decode(r.as_str().unwrap())
                        .into_iter()
                        .map(|(la, lo)| project(la, lo))
                        .collect(),
                );
            }
        }
    }
    let g = read("geometry.toml");
    let mut rails: Vec<Vec<(f64, f64)>> = g["lines"]
        .as_array()
        .unwrap()
        .iter()
        .filter_map(|l| l.get("line").and_then(|s| s.as_str()))
        .map(|s| {
            let pts: Vec<_> = decode(s).into_iter().map(|(la, lo)| project(la, lo)).collect();
            simplify(&pts, 0.6)
        })
        .collect();
    for id in CROSS_BORDER_LINES {
        let pts: Vec<_> = line_posts(&format!("{root}/packages/vzg/data/{id}.toml"))
            .into_iter()
            .map(|(la, lo)| project(la, lo))
            .collect();
        if pts.len() > 1 {
            rails.push(simplify(&pts, 0.6));
        }
    }
    Basemap { outline, rails }
}

/// map frame: km → px
#[derive(Clone, Copy)]
pub struct Frame {
    pub x0: f64,
    pub y0: f64,
    pub scale: f64,
    pub left: f64,
    pub top: f64,
}

impl Frame {
    pub fn austria(left: f64, top: f64, scale: f64) -> Frame {
        Frame {
            x0: -285.0,
            y0: -165.0,
            scale,
            left,
            top,
        }
    }
    pub fn p(&self, x: f64, y: f64) -> (f64, f64) {
        (
            self.left + (x - self.x0) * self.scale,
            self.top + (y - self.y0) * self.scale,
        )
    }
    pub fn width(&self) -> f64 {
        600.0 * self.scale
    }
    pub fn height(&self) -> f64 {
        330.0 * self.scale
    }
}

fn path(f: &Frame, pts: &[(f64, f64)]) -> String {
    let mut s = String::new();
    for (i, (x, y)) in pts.iter().enumerate() {
        let (px, py) = f.p(*x, *y);
        s.push_str(&format!("{}{:.0} {:.0}", if i == 0 { "M" } else { "L" }, px, py));
    }
    s
}

/// the cross-border rails alone as SVG paths in the map frame, styled like draw(): for maps drawn
/// before they were part of the base map (`weiss rails`)
pub fn cross_border_paths(root: &str) -> String {
    let f = Frame::austria(20.0, 90.0, 2.0);
    let mut out = String::new();
    for id in CROSS_BORDER_LINES {
        let pts: Vec<_> = line_posts(&format!("{root}/packages/vzg/data/{id}.toml"))
            .into_iter()
            .map(|(la, lo)| project(la, lo))
            .collect();
        if pts.len() > 1 {
            out.push_str(&format!(
                r##"<path d="{}" fill="none" stroke="#cfcfcf" stroke-width="1"/>"##,
                path(&f, &simplify(&pts, 0.6))
            ));
        }
    }
    out
}

pub fn draw(svg: &mut Svg, f: &Frame, m: &Basemap) {
    for r in &m.outline {
        svg.raw(&format!(
            r##"<path d="{}Z" fill="#f4f4f4" stroke="#c8c8c8" stroke-width="1"/>"##,
            path(f, r)
        ));
    }
    for r in &m.rails {
        svg.raw(&format!(
            r##"<path d="{}" fill="none" stroke="#cfcfcf" stroke-width="1"/>"##,
            path(f, r)
        ));
    }
}
