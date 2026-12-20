//! Minimal SVG writer and the figures of docs/weisser-fahrplan-ergebnisse.md. Colours: the
//! validated categorical slots blue/orange/aqua for the three category groups, a blue↔red
//! diverging scale with grey midpoint, text in neutral inks.

use std::fmt::Write;

pub const SERIES: [&str; 3] = ["#257de0", "#f47230", "#00b894"];
pub const TEXT: &str = "#191919";
pub const TEXT2: &str = "#666666";
pub const GRID: &str = "#d9d9d9";
pub const SURFACE: &str = "#ffffff";

pub struct Svg {
    pub w: f64,
    pub h: f64,
    buf: String,
}

pub fn esc(s: &str) -> String {
    s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;")
}

impl Svg {
    pub fn new(w: f64, h: f64) -> Self {
        let mut buf = String::new();
        write!(
            buf,
            r#"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" font-family="system-ui, -apple-system, Segoe UI, Roboto, sans-serif" font-size="12" fill="{TEXT}"><rect width="{w}" height="{h}" fill="{SURFACE}"/>"#
        )
        .unwrap();
        Svg { w, h, buf }
    }
    pub fn raw(&mut self, s: &str) {
        self.buf.push_str(s);
    }
    pub fn line(&mut self, x1: f64, y1: f64, x2: f64, y2: f64, stroke: &str, width: f64) {
        write!(
            self.buf,
            r#"<line x1="{x1:.1}" y1="{y1:.1}" x2="{x2:.1}" y2="{y2:.1}" stroke="{stroke}" stroke-width="{width}" stroke-linecap="round"/>"#
        )
        .unwrap();
    }
    pub fn circle(&mut self, x: f64, y: f64, r: f64, fill: &str, stroke: &str, width: f64) {
        write!(
            self.buf,
            r#"<circle cx="{x:.1}" cy="{y:.1}" r="{r:.1}" fill="{fill}" stroke="{stroke}" stroke-width="{width}"/>"#
        )
        .unwrap();
    }
    pub fn rect(&mut self, x: f64, y: f64, w: f64, h: f64, fill: &str) {
        write!(
            self.buf,
            r#"<rect x="{x:.1}" y="{y:.1}" width="{w:.1}" height="{h:.1}" fill="{fill}"/>"#
        )
        .unwrap();
    }
    /// anchor: start | middle | end
    pub fn text(&mut self, x: f64, y: f64, s: &str, size: f64, anchor: &str, fill: &str, weight: u32) {
        write!(
            self.buf,
            r#"<text x="{x:.1}" y="{y:.1}" font-size="{size}" text-anchor="{anchor}" fill="{fill}" font-weight="{weight}">{}</text>"#,
            esc(s)
        )
        .unwrap();
    }
    pub fn title(&mut self, s: &str) {
        write!(self.buf, "<title>{}</title>", esc(s)).unwrap();
    }
    pub fn finish(mut self) -> String {
        self.buf.push_str("</svg>\n");
        self.buf
    }
}

/// diverging blue (negative) ↔ grey ↔ red (positive), `v` in [-1, 1]
pub fn diverging(v: f64) -> String {
    let v = v.clamp(-1.0, 1.0);
    let (mid, end) = if v < 0.0 {
        ((0xef, 0xef, 0xef), (0x1b, 0x64, 0xbe))
    } else {
        ((0xef, 0xef, 0xef), (0xc8, 0x2f, 0x30))
    };
    let t = v.abs();
    let c = |a: i32, b: i32| (a as f64 + (b - a) as f64 * t).round() as i32;
    format!(
        "#{:02x}{:02x}{:02x}",
        c(mid.0, end.0),
        c(mid.1, end.1),
        c(mid.2, end.2)
    )
}

/// sequential blue ramp, `v` in [0, 1]
pub fn sequential(v: f64) -> String {
    let stops = [
        (0xcc, 0xe3, 0xfd),
        (0x84, 0xb9, 0xf3),
        (0x33, 0x8c, 0xed),
        (0x23, 0x70, 0xcd),
        (0x0e, 0x3d, 0x7e),
    ];
    let v = v.clamp(0.0, 1.0) * (stops.len() - 1) as f64;
    let i = (v.floor() as usize).min(stops.len() - 2);
    let t = v - i as f64;
    let (a, b) = (stops[i], stops[i + 1]);
    let c = |x: i32, y: i32| (x as f64 + (y - x) as f64 * t).round() as i32;
    format!("#{:02x}{:02x}{:02x}", c(a.0, b.0), c(a.1, b.1), c(a.2, b.2))
}
