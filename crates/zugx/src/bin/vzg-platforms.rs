//! Platform edges with their track number from the OSM PBF → packages/vzg/data[/<country>]/
//! platforms.toml (ODbL), for placing trains standing at a station on their track (radar). Ported
//! from packages/vzg/scripts/extract-platforms.ts (removed); the output is byte-identical to it.
//!
//!   COUNTRY=si vp run vzg:platforms [-- .cache/<extract>-YYMMDD.osm.pbf]
//!
//! `railway=platform_edge` ways with a `ref` (the passengers' track number, "3", as HAFAS gives
//! it): their midpoint along the way and length. Two passes (ways, then their nodes' coordinates).
//! Platforms as areas with "2;3" (both sides) are not used: which side is which track is unknown.

use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::time::Instant;

use osmpbf::Element;
use zugx::geo::{Coord, dist_km};
use zugx::json::js_object;
use zugx::toml_out::{Value, obj, write_toml};
use zugx::{country, js_round, lap, pbf};

/// JavaScript's `String.prototype.trim` (Unicode white space and the BOM)
fn js_trim(s: &str) -> &str {
    s.trim_matches(|c: char| c.is_whitespace() || c == '\u{feff}')
}

/// the point halfway along a polyline, and its length in metres
fn midpoint(pts: &[Coord]) -> (Coord, f64) {
    let seg: Vec<f64> = pts.windows(2).map(|w| dist_km(w[0], w[1])).collect();
    let len = seg.iter().fold(0.0, |a, b| a + b);
    let mut rest = len / 2.0;
    for (i, &s) in seg.iter().enumerate() {
        if rest <= s || i == seg.len() - 1 {
            let f = if s == 0.0 { 0.0 } else { (rest / s).min(1.0) };
            let (a, b) = (pts[i], pts[i + 1]);
            return ([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f], len * 1000.0);
        }
        rest -= s;
    }
    (pts[0], 0.0)
}

fn r6(x: f64) -> f64 {
    js_round(x * 1e6) / 1e6
}

fn main() {
    let t0 = Instant::now();
    let c = country::current();
    let input = std::env::args()
        .skip(1)
        .find(|a| a != "--")
        .map_or_else(|| c.osm_pbf(), PathBuf::from);
    let out = c.data_dir("vzg").join("platforms.toml");

    let mut edges: Vec<(String, Vec<i64>)> = Vec::new();
    pbf::blocks(
        &input,
        |_| {},
        |block| {
            let mut found = Vec::new();
            for e in block.elements() {
                if let Element::Way(w) = e {
                    let t = js_object(w.tags());
                    let get = |k: &str| t.iter().find(|(tk, _)| *tk == k).map(|(_, v)| *v);
                    let r = get("ref").map(js_trim).unwrap_or("");
                    if get("railway") == Some("platform_edge") && !r.is_empty() {
                        found.push((r.to_string(), w.refs().collect()));
                    }
                }
            }
            found
        },
        |found| edges.extend(found),
    );
    let needed: HashSet<i64> = edges.iter().flat_map(|(_, n)| n.iter().copied()).collect();
    let mut coords: HashMap<i64, Coord> = HashMap::new();
    pbf::blocks(
        &input,
        |_| {},
        |block| {
            let mut found = Vec::new();
            for e in block.elements() {
                let (id, lat, lon) = match e {
                    Element::DenseNode(n) => (n.id(), n.nano_lat(), n.nano_lon()),
                    Element::Node(n) => (n.id(), n.nano_lat(), n.nano_lon()),
                    _ => continue,
                };
                if needed.contains(&id) {
                    found.push((id, [pbf::degrees(lat), pbf::degrees(lon)]));
                }
            }
            found
        },
        |found| coords.extend(found),
    );

    let mut rows: Vec<(String, f64, f64, f64)> = edges
        .iter()
        .filter_map(|(r, nodes)| {
            let pts: Vec<Coord> = nodes.iter().filter_map(|n| coords.get(n).copied()).collect();
            if pts.len() < 2 {
                return None;
            }
            let (at, len) = midpoint(&pts);
            Some((r.clone(), r6(at[0]), r6(at[1]), js_round(len)))
        })
        .collect();
    rows.sort_by(|a, b| a.1.total_cmp(&b.1).then(a.2.total_cmp(&b.2)));
    let source = input
        .file_name()
        .map(|f| f.to_string_lossy().into_owned())
        .unwrap_or_default();
    write_toml(
        &out,
        &obj([
            (
                "source",
                format!("OpenStreetMap ({source}), © OpenStreetMap contributors, ODbL 1.0").into(),
            ),
            // [track number, lat, lon of the edge's midpoint, length in m]
            (
                "edges",
                Value::Arr(
                    rows.iter()
                        .map(|(r, la, lo, l)| {
                            Value::Arr(vec![r.as_str().into(), (*la).into(), (*lo).into(), (*l).into()])
                        })
                        .collect(),
                ),
            ),
        ]),
    );
    println!("{} platform edges → {} ({})", rows.len(), out.display(), lap(t0));
}
