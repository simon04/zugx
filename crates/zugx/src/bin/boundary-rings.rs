//! The OSM part of vzg:boundaries (packages/vzg/scripts/extract-boundaries.ts): a country's
//! and its states' boundary relations, assembled into rings of [lat, lon], as JSON on stdout.
//!
//!   COUNTRY=si boundary-rings [.cache/<extract>-YYMMDD.osm.pbf]
//!
//! Three passes over the file (PBF order: nodes, ways, relations — we need them the other way
//! round): relations (boundary=administrative, admin_level 2 with ISO3166-1 = the country,
//! admin_level 4 with ISO3166-2 <CC>-…) → their outer member ways → the ways' node coordinates.
//! Rings are joined from the ways by their shared end nodes. Areas come in file order.

use std::path::PathBuf;
use std::time::Instant;

use osmpbf::{Element, RelMemberType};
use rustc_hash::{FxHashMap, FxHashSet};
use zugx::json::{js_object, number, string};
use zugx::{country, pbf};

struct Area {
    code: String,
    name: String,
    outer: Vec<i64>,
}

/// join ways into closed rings by their end nodes (as the TypeScript `rings`)
fn rings(ids: &[i64], ways: &FxHashMap<i64, Vec<i64>>) -> Vec<Vec<i64>> {
    let mut pool: Vec<&Vec<i64>> = ids
        .iter()
        .filter_map(|id| ways.get(id))
        .filter(|w| w.len() > 1)
        .collect();
    let mut out = Vec::new();
    while !pool.is_empty() {
        let mut ring = pool.remove(0).clone();
        let mut grown = true;
        while grown && ring.first() != ring.last() {
            grown = false;
            for i in 0..pool.len() {
                let w = pool[i];
                let (first, last) = (ring[0], *ring.last().unwrap());
                if w[0] == last {
                    ring.extend_from_slice(&w[1..]);
                } else if *w.last().unwrap() == last {
                    ring.extend(w.iter().rev().skip(1));
                } else if *w.last().unwrap() == first {
                    let mut r = w.clone();
                    r.extend_from_slice(&ring[1..]);
                    ring = r;
                } else if w[0] == first {
                    let mut r: Vec<i64> = w.iter().rev().copied().collect();
                    r.extend_from_slice(&ring[1..]);
                    ring = r;
                } else {
                    continue;
                }
                pool.remove(i);
                grown = true;
                break;
            }
        }
        if ring.len() > 3 {
            out.push(ring);
        }
    }
    out
}

fn main() {
    let t0 = Instant::now();
    let lap = || format!("{:.1} s", t0.elapsed().as_secs_f64());
    let c = country::current();
    let cc = c.id.to_uppercase();
    let input = std::env::args()
        .skip(1)
        .find(|a| a != "--")
        .map_or_else(|| c.osm_pbf(), PathBuf::from);

    let mut areas: Vec<Area> = Vec::new();
    pbf::blocks(
        &input,
        |_| {},
        |block| {
            let mut found = Vec::new();
            for e in block.elements() {
                let Element::Relation(r) = e else { continue };
                let t = js_object(r.tags());
                let get = |k: &str| t.iter().find(|(tk, _)| *tk == k).map(|(_, v)| *v);
                if get("type") != Some("boundary") || get("boundary") != Some("administrative") {
                    continue;
                }
                let level = get("admin_level");
                let code = if level == Some("2") && get("ISO3166-1") == Some(cc.as_str()) {
                    cc.clone()
                } else if level == Some("4")
                    && get("ISO3166-2").is_some_and(|v| v.starts_with(&format!("{cc}-")))
                {
                    get("ISO3166-2").unwrap().to_string()
                } else {
                    continue;
                };
                let name = get("name:de")
                    .or_else(|| get("name"))
                    .unwrap_or(&code)
                    .to_string();
                let outer = r
                    .members()
                    .filter(|m| m.member_type == RelMemberType::Way && m.role().unwrap_or("") != "inner")
                    .map(|m| m.member_id)
                    .collect();
                found.push(Area { code, name, outer });
            }
            found
        },
        |found| areas.extend(found),
    );
    let codes: Vec<&str> = areas.iter().map(|a| a.code.as_str()).collect();
    eprintln!("relations: {} ({})", codes.join(" "), lap());

    let way_ids: FxHashSet<i64> = areas.iter().flat_map(|a| a.outer.iter().copied()).collect();
    let mut ways: FxHashMap<i64, Vec<i64>> = FxHashMap::default();
    pbf::blocks(
        &input,
        |_| {},
        |block| {
            let mut found = Vec::new();
            for e in block.elements() {
                if let Element::Way(w) = e
                    && way_ids.contains(&w.id())
                {
                    found.push((w.id(), w.refs().collect::<Vec<_>>()));
                }
            }
            found
        },
        |found| ways.extend(found),
    );
    let node_ids: FxHashSet<i64> = ways.values().flatten().copied().collect();
    let mut coords: FxHashMap<i64, [f64; 2]> = FxHashMap::default();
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
                if node_ids.contains(&id) {
                    found.push((id, [pbf::degrees(lat), pbf::degrees(lon)]));
                }
            }
            found
        },
        |found| coords.extend(found),
    );
    eprintln!("{} ways, {} nodes ({})", ways.len(), coords.len(), lap());

    let mut out = String::from("[");
    for (i, a) in areas.iter().enumerate() {
        if i > 0 {
            out.push(',');
        }
        out.push_str("{\"code\":");
        string(&mut out, &a.code);
        out.push_str(",\"name\":");
        string(&mut out, &a.name);
        out.push_str(",\"rings\":[");
        for (j, ring) in rings(&a.outer, &ways).iter().enumerate() {
            if j > 0 {
                out.push(',');
            }
            out.push('[');
            let mut first = true;
            for c in ring.iter().filter_map(|n| coords.get(n)) {
                if !first {
                    out.push(',');
                }
                first = false;
                out.push('[');
                number(&mut out, c[0]);
                out.push(',');
                number(&mut out, c[1]);
                out.push(']');
            }
            out.push(']');
        }
        out.push_str("]}");
    }
    out.push(']');
    println!("{out}");
}
