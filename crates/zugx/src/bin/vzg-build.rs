//! Step 2: VzG data per line (Streckennummer) and track from the OSM extract →
//! packages/vzg/data[/<country>]/<id>.toml + index.toml, geometry.toml, network.toml, routing.toml
//! (ODbL, see data/LICENSE.md). Ported from packages/vzg/scripts/build.ts (removed).
//!
//!   COUNTRY=si vp run vzg:build [-- .cache/osm-rail-si.json]

use std::path::PathBuf;
use std::time::Instant;

use zugx::js::{Re, round_to};
use zugx::toml_out::{Value, write_toml};
use zugx::vzg::lines::{Options, build_lines};
use zugx::vzg::polyline::{decode, encode, simplify};
use zugx::vzg::{Coord, Extract, Obj, connections, nums, routing};
use zugx::{country, lap};

fn main() {
    let t0 = Instant::now();
    let c = country::current();
    let input = std::env::args()
        .nth(1)
        .map_or_else(|| c.osm_rail_path(), PathBuf::from);
    let out = c.data_dir("vzg");
    let text = std::fs::read(&input).unwrap_or_else(|e| panic!("{}: {e}", input.display()));
    let ex: Extract = serde_json::from_slice(&text).expect("rail extract");
    drop(text);
    let line_ref = Re::new(c.str("lineRef").expect("lineRef"), "");
    let opts = Options {
        light_rail: c.flag("osmLightRail"),
        min_span: match c.table.get("osmFewPositions") {
            Some(toml::Value::Float(x)) => *x,
            Some(toml::Value::Boolean(true)) => 1.0 / 3.0,
            _ => 0.0,
        },
        plain_tracks: c.flag("osmPlainTracks"),
    };
    let mut lines = build_lines(&ex, &line_ref, &opts);
    // connecting lines at the stations (after all lines are built)
    let conns = connections::connections(&lines);
    for (l, cs) in lines.iter_mut().zip(conns) {
        l.connections = cs;
    }
    std::fs::create_dir_all(&out).expect("output directory");
    // old line files (lines may disappear); boundaries.toml and platforms.toml come from their
    // own scripts, problems.toml is hand-made: they stay
    const KEEP: [&str; 3] = ["boundaries.toml", "platforms.toml", "problems.toml"];
    for f in std::fs::read_dir(&out).expect("output directory").flatten() {
        let name = f.file_name().to_string_lossy().into_owned();
        if name.ends_with(".toml") && !KEEP.contains(&name.as_str()) {
            std::fs::remove_file(f.path()).expect("remove old line file");
        }
    }
    // the network map's pieces go to their own file, not into the line files
    let mut network = Vec::new();
    for l in &mut lines {
        let pieces = l
            .tracks
            .first_mut()
            .and_then(|t| t.net.take())
            .unwrap_or_default();
        for t in &mut l.tracks {
            t.net = None;
        }
        if pieces.is_empty() {
            continue;
        }
        let t = &l.tracks[0];
        let mut o = Obj::default();
        o.put("id", l.id.as_str())
            .opt("ref", l.ref_.as_deref())
            .opt("name", l.name.as_deref())
            .opt("operator", l.operator.as_deref())
            .put("pieces", Value::Arr(pieces.iter().map(|p| p.value()).collect()));
        if t.posts.len() > 1 {
            let km: Vec<f64> = t.posts.iter().map(|p| p[0]).collect();
            let pts: Vec<Coord> = t.posts.iter().map(|p| [p[1], p[2]]).collect();
            o.put(
                "posts",
                Obj::default()
                    .put("km", nums(&km))
                    .put("line", encode(&pts))
                    .done(),
            );
        }
        network.push(o.done());
    }
    let stationish = |k: &str| k == "station" || k == "halt" || k == "stop";
    let mut index = Vec::new();
    for l in &lines {
        let file = format!("{}.toml", l.id);
        write_toml(&out.join(&file), &l.value());
        let t = &l.tracks;
        let covered = |tr: &zugx::vzg::Track| {
            tr.speeds
                .iter()
                .filter(|s| s.2.is_some() || s.3.is_some())
                .fold(0.0, |a, s| a + s.1 - s.0)
                / (tr.km_to - tr.km_from).max(0.001)
        };
        let min = |xs: &mut dyn Iterator<Item = f64>| xs.fold(f64::INFINITY, f64::min);
        let max = |xs: &mut dyn Iterator<Item = f64>| xs.fold(f64::NEG_INFINITY, f64::max);
        let mut names: Vec<String> = Vec::new();
        for tr in t {
            for p in &tr.points {
                if let Some(label) = p.label.as_ref().filter(|l| stationish(&p.kind) && !l.is_empty())
                    && !names.contains(label)
                {
                    names.push(label.clone());
                }
            }
        }
        let stations = t
            .iter()
            .map(|tr| {
                let mut seen: Vec<Option<&str>> = Vec::new();
                for p in tr.points.iter().filter(|p| stationish(&p.kind)) {
                    if !seen.contains(&p.label.as_deref()) {
                        seen.push(p.label.as_deref());
                    }
                }
                seen.len() as f64
            })
            .fold(f64::NEG_INFINITY, f64::max);
        let mut o = Obj::default();
        o.put("id", l.id.as_str())
            .opt("ref", l.ref_.as_deref())
            .put(
                "oebb",
                Value::Bool(line_ref.test(l.ref_.as_deref().unwrap_or(""))),
            )
            .opt("operator", l.operator.as_deref())
            .opt("gauge", l.gauge.as_deref())
            .opt("wikidata", l.wikidata.as_deref())
            .opt("name", l.name.as_deref())
            .opt("from", l.from.as_deref())
            .opt("to", l.to.as_deref())
            .put("file", file.as_str())
            .put(
                "tracks",
                Value::Arr(t.iter().map(|tr| Value::Str(tr.track.clone())).collect()),
            )
            .put("kmFrom", min(&mut t.iter().map(|tr| tr.km_from)))
            .put("kmTo", max(&mut t.iter().map(|tr| tr.km_to)))
            .put("length", max(&mut t.iter().map(|tr| tr.length)))
            .put("speedCoverage", round_to(min(&mut t.iter().map(covered)), 2))
            .put("stations", stations)
            .put(
                "signals",
                max(&mut t
                    .iter()
                    .map(|tr| tr.points.iter().filter(|p| p.kind == "signal").count() as f64)),
            )
            .put("names", Value::Arr(names.into_iter().map(Value::Str).collect()));
        index.push(o.done());
    }
    // all lines' geometry, coarser (~40 m), for the context network on the line maps
    let geometry: Vec<Value> = lines
        .iter()
        .filter_map(|l| {
            let t = l.tracks.first()?;
            let pts: Vec<Coord> = t.segments.iter().flat_map(|s| decode(&s.line)).collect();
            Some(
                Obj::default()
                    .put("id", l.id.as_str())
                    .opt("ref", l.ref_.as_deref())
                    .put("line", encode(&simplify(&pts, 40.0)))
                    .done(),
            )
        })
        .collect();
    write_toml(
        &out.join("geometry.toml"),
        &Obj::default().put("lines", Value::Arr(geometry)).done(),
    );
    write_toml(
        &out.join("network.toml"),
        &Obj::default().put("lines", Value::Arr(network)).done(),
    );
    // stations and junctions per line: routing a train over the lines (Buchfahrplan)
    let routing = routing::routing_data(&lines, |l| line_ref.test(l.ref_.as_deref().unwrap_or("")));
    write_toml(
        &out.join("routing.toml"),
        &Obj::default()
            .put("created", ex.created.as_str())
            .put("lines", Value::Arr(routing))
            .done(),
    );
    write_toml(
        &out.join("index.toml"),
        &Obj::default()
            .put(
                "source",
                format!(
                    "OpenStreetMap ({}), © OpenStreetMap contributors, ODbL 1.0",
                    ex.source
                ),
            )
            .put("created", ex.created.as_str())
            .opt("osmDate", ex.osm_date.as_deref())
            .put("lines", Value::Arr(index))
            .done(),
    );
    println!("{} lines → {} ({})", lines.len(), out.display(), lap(t0));
}
