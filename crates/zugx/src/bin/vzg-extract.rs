//! Step 1 of the VzG lines: extract the railway line network from an OSM PBF into a compact JSON
//! (intermediate, `.cache/osm-rail.json`, not committed; ODbL). Ported from
//! packages/vzg/scripts/extract.ts (removed); the output is byte-identical to it (but `created`).
//!
//!   COUNTRY=si vp run vzg:extract [-- .cache/<extract>-YYMMDD.osm.pbf [out.json]]
//!
//! Pass 1 (ways + relations): `railway=rail` ways except yard/siding/spur and industrial/military
//! (line tracks have a line `ref` such as "101 01" or are in a `route=tracks` relation; the others
//! connect them, e.g. station through tracks without ref), and `route=tracks` relations (one per
//! ÖBB line). Pass 2 (nodes): coordinates of their nodes, railway nodes on them (signals, stops,
//! milestones, switches, level crossings, positions), and all named stations/halts (usually placed
//! beside the tracks) with their coordinates.

use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::time::Instant;

use osmpbf::{Element, RelMemberType};
use zugx::js::Re;
use zugx::json::{self, js_object};
use zugx::{country, lap, pbf, round7};

/// way tags kept (the rest is not needed for speed profiles / line diagrams)
const WAY_TAGS: [&str; 22] = [
    "railway",
    "gauge",
    "ref",
    "name",
    "railway:track_ref",
    "maxspeed",
    "maxspeed:forward",
    "maxspeed:backward",
    "railway:preferred_direction",
    "railway:bidirectional",
    "usage",
    "service",
    "tracks",
    "tunnel",
    "tunnel:name",
    "bridge",
    "bridge:name",
    "electrified",
    "railway:pzb",
    "railway:etcs",
    "railway:track_class",
    "operator",
];
const RAIL_KINDS: [&str; 4] = ["rail", "narrow_gauge", "light_rail", "tram"];
const NODE_KINDS: [&str; 10] = [
    "tram_stop",
    "signal",
    "station",
    "halt",
    "stop",
    "milestone",
    "switch",
    "level_crossing",
    "crossing",
    "buffer_stop",
];

type Tags = Vec<(String, String)>;

struct TrainRoute {
    name: String,
    operator: Option<String>,
    from: Option<String>,
    to: Option<String>,
}

struct Line {
    id: i64,
    r#ref: String,
    name: String,
    operator: String,
    from: Option<String>,
    to: Option<String>,
    wikidata: Option<String>,
    ways: Vec<i64>,
}

struct Way {
    id: i64,
    refs: Vec<i64>,
    tags: Tags,
}

enum Bucket {
    Candidate,
    MemberOnly,
    SideOnly,
}

enum Pass1 {
    Way(Bucket, Way),
    /// a route=tracks (or osmTrainRoutes) relation
    Tracks(Line),
    /// a route=railway relation (osmRailwayRoutes, osmRailwayOnly)
    Railway(Line),
}

struct Options {
    line_members: bool,
    railway_only: bool,
    railway_routes: bool,
    /// what to cut from a `ref` (osmRefDrop)
    ref_drop: Option<Re>,
    name_key: String,
    train_routes: HashMap<i64, TrainRoute>,
}

/// a JavaScript object of the element's tags (repeated keys: first place, last value)
fn tag_map<'a>(tags: impl IntoIterator<Item = (&'a str, &'a str)>) -> Vec<(&'a str, &'a str)> {
    js_object(tags)
}

fn get<'a>(t: &[(&'a str, &'a str)], k: &str) -> Option<&'a str> {
    t.iter().find(|(tk, _)| *tk == k).map(|(_, v)| *v)
}

/// JavaScript truthiness of an optional tag value (present and not empty)
fn truthy(v: Option<&str>) -> Option<&str> {
    v.filter(|s| !s.is_empty())
}

fn way(o: &Options, id: i64, refs: Vec<i64>, t: &[(&str, &str)]) -> Option<Pass1> {
    // standard and narrow gauge (Mariazellerbahn, Pinzgaubahn …), light rail and trams
    if matches!(get(t, "usage"), Some("industrial" | "military" | "test")) {
        return None;
    }
    // tracks under construction or renewal: kept where a line relation lists them
    let railway = get(t, "railway");
    let kind = if railway == Some("construction") {
        get(t, "construction:railway").or_else(|| get(t, "construction"))
    } else {
        railway
    };
    let kind = kind.filter(|k| RAIL_KINDS.contains(k))?;
    let mut tags: Tags = WAY_TAGS
        .iter()
        .filter_map(|k| get(t, k).map(|v| ((*k).to_string(), v.to_string())))
        .chain(
            zugx::vzg::PROTECTION
                .iter()
                .flat_map(|(_, keys)| keys.iter())
                .filter_map(|k| get(t, k).map(|v| ((*k).to_string(), v.to_string()))),
        )
        .collect();
    if let Some(drop) = &o.ref_drop
        && let Some(e) = tags.iter_mut().find(|(k, _)| k == "ref")
    {
        e.1 = drop.replace_all(&e.1, "");
    }
    // osmRailwayOnly: a way's ref is the other numbering (not the relations' line numbers)
    if o.railway_only {
        tags.retain(|(k, _)| k != "ref");
    }
    if Some(kind) != railway {
        match tags.iter_mut().find(|(k, _)| k == "railway") {
            Some(e) => e.1 = kind.to_string(),
            None => tags.push(("railway".into(), kind.into())),
        }
        // marked (vzg::lines): such a track closes a gap in its own line only — except with
        // osmLineMembers (Slovenia: renewed tracks of lines in service, used like any track)
        if !o.line_members {
            tags.push(("construction".into(), "yes".into()));
        }
    }
    let side = matches!(get(t, "service"), Some("yard" | "siding" | "spur"));
    let w = Way { id, refs, tags };
    if side && !o.line_members {
        // station tracks of the osmTrainRoutes lines (their train runs over them)
        return (!o.train_routes.is_empty()).then_some(Pass1::Way(Bucket::SideOnly, w));
    }
    let bucket = if side || Some(kind) != railway {
        Bucket::MemberOnly
    } else {
        Bucket::Candidate
    };
    Some(Pass1::Way(bucket, w))
}

fn relation(o: &Options, id: i64, ways: Vec<i64>, t: &[(&str, &str)]) -> Option<Pass1> {
    if get(t, "type") != Some("route") {
        return None;
    }
    let s = |k: &str| get(t, k).map(str::to_string);
    let opt = |k: &str| truthy(get(t, k)).map(str::to_string);
    if let Some(train) = o.train_routes.get(&id) {
        return Some(Pass1::Tracks(Line {
            id,
            r#ref: String::new(),
            name: train.name.clone(),
            operator: train
                .operator
                .clone()
                .or_else(|| s("operator"))
                .unwrap_or_default(),
            from: train.from.clone().filter(|v| !v.is_empty()),
            to: train.to.clone().filter(|v| !v.is_empty()),
            wikidata: opt("wikidata"),
            ways,
        }));
    }
    let route = get(t, "route");
    let tracks = route == Some("tracks");
    if !tracks && !(o.railway_routes && route == Some("railway")) {
        return None;
    }
    if o.railway_only && tracks {
        return None;
    }
    // (a CFR section without name, "300": "Secția 300 <from> - <to>")
    let name = s(&o.name_key).or_else(|| s("name")).unwrap_or_else(|| {
        match (
            truthy(get(t, "ref")),
            truthy(get(t, "from")),
            truthy(get(t, "to")),
        ) {
            (Some(r), Some(f), Some(to)) if o.railway_only => format!("Secția {r} {f} - {to}"),
            _ => String::new(),
        }
    });
    let line = Line {
        id,
        r#ref: s("ref").map_or_else(String::new, |r| match &o.ref_drop {
            Some(drop) => drop.replace_all(&r, ""),
            None => r,
        }),
        name,
        operator: s("operator").unwrap_or_default(),
        from: opt("from"),
        to: opt("to"),
        wikidata: opt("wikidata"),
        ways,
    };
    Some(if tracks {
        Pass1::Tracks(line)
    } else {
        Pass1::Railway(line)
    })
}

/// the first match of `\s*\(direzi?one (nord|sud|est|ovest)\)` (case-insensitive): its byte
/// range and whether the direction is nord or ovest
fn direction(name: &str) -> Option<(usize, usize, bool)> {
    let lower = name.to_ascii_lowercase();
    let mut from = 0;
    while let Some(i) = lower[from..].find('(').map(|i| i + from) {
        from = i + 1;
        let rest = &lower[i + 1..];
        let Some(rest) = rest
            .strip_prefix("direzione ")
            .or_else(|| rest.strip_prefix("direzone "))
        else {
            continue;
        };
        for (word, north_west) in [("nord", true), ("sud", false), ("est", false), ("ovest", true)] {
            if rest.strip_prefix(word).is_some_and(|r| r.starts_with(')')) {
                let end = lower.len() - rest.len() + word.len() + 1;
                let start = name[..i].trim_end_matches(char::is_whitespace).len();
                return Some((start, end, north_west));
            }
        }
    }
    None
}

fn main() {
    let t0 = Instant::now();
    let c = country::current();
    let args: Vec<String> = std::env::args().skip(1).filter(|a| a != "--").collect();
    // default: the newest extract of the country (COUNTRY, default at) → its rail extract
    let input = args.first().map_or_else(|| c.osm_pbf(), PathBuf::from);
    let output = args.get(1).map_or_else(|| c.osm_rail_path(), PathBuf::from);
    let railway_only = c.flag("osmRailwayOnly");
    let train_routes = match c.table.get("osmTrainRoutes") {
        Some(toml::Value::Array(a)) => a
            .iter()
            .filter_map(|r| {
                let r = r.as_table()?;
                let s = |k: &str| r.get(k).and_then(toml::Value::as_str).map(str::to_string);
                Some((
                    r.get("id")?.as_integer()?,
                    TrainRoute {
                        name: s("name").unwrap_or_default(),
                        operator: s("operator"),
                        from: s("from"),
                        to: s("to"),
                    },
                ))
            })
            .collect(),
        _ => HashMap::new(),
    };
    let o = Options {
        line_members: c.flag("osmLineMembers"),
        railway_only,
        railway_routes: railway_only || c.flag("osmRailwayRoutes"),
        ref_drop: c.str("osmRefDrop").map(|p| Re::new(p, "")),
        name_key: c.str("osmNameKey").unwrap_or("name").to_string(),
        train_routes,
    };

    // ---- pass 1: ways and relations (PBF order: ways before relations, so collect all candidate
    // rail ways and filter afterwards)
    let mut relations: Vec<Line> = Vec::new();
    let mut railway_rels: Vec<Line> = Vec::new();
    let mut candidates: Vec<Way> = Vec::new();
    let mut member_only: Vec<Way> = Vec::new();
    let mut side_only: Vec<Way> = Vec::new();
    let mut osm_date: Option<String> = None;
    pbf::blocks(
        &input,
        |ts| {
            if let Some(ts) = ts.filter(|&t| t != 0) {
                osm_date = Some(zugx::iso_date(ts));
            }
        },
        |block| {
            let mut out = Vec::new();
            for e in block.elements() {
                match e {
                    Element::Way(w) => {
                        let t = tag_map(w.tags());
                        out.extend(way(&o, w.id(), w.refs().collect(), &t));
                    }
                    Element::Relation(r) => {
                        let t = tag_map(r.tags());
                        let ways = r
                            .members()
                            .filter(|m| m.member_type == RelMemberType::Way)
                            .map(|m| m.member_id)
                            .collect();
                        out.extend(relation(&o, r.id(), ways, &t));
                    }
                    _ => {}
                }
            }
            out
        },
        |items| {
            for it in items {
                match it {
                    Pass1::Way(Bucket::Candidate, w) => candidates.push(w),
                    Pass1::Way(Bucket::MemberOnly, w) => member_only.push(w),
                    Pass1::Way(Bucket::SideOnly, w) => side_only.push(w),
                    Pass1::Tracks(l) => relations.push(l),
                    Pass1::Railway(l) => railway_rels.push(l),
                }
            }
        },
    );
    // route=railway relations (osmRailwayRoutes) whose ways aren't mostly a route=tracks line's;
    // (osmRailwayOnly: all whose ways are mostly in the extract, i.e. not a neighbour's line)
    let in_tracks: HashSet<i64> = relations.iter().flat_map(|r| r.ways.iter().copied()).collect();
    let in_extract: HashSet<i64> = candidates
        .iter()
        .chain(&member_only)
        .chain(&side_only)
        .map(|w| w.id)
        .collect();
    for r in railway_rels {
        let n = r.ways.len();
        let keep = if railway_only {
            2 * r.ways.iter().filter(|w| in_extract.contains(w)).count() >= n
        } else {
            2 * r.ways.iter().filter(|w| in_tracks.contains(w)).count() < n
        };
        if keep {
            relations.push(r);
        }
    }
    // one relation per direction ("Ferrovia del Brennero (direzione Nord)" / "(… Sud)"): the
    // southbound one stands for the line, named without the suffix
    for i in (0..relations.len()).rev() {
        let Some((start, end, north_west)) = direction(&relations[i].name) else {
            continue;
        };
        if north_west {
            relations.remove(i);
        } else {
            let n = &relations[i].name;
            relations[i].name = format!("{}{}", &n[..start], &n[end..]);
        }
    }
    let members: HashSet<i64> = relations.iter().flat_map(|r| r.ways.iter().copied()).collect();
    candidates.extend(member_only.into_iter().filter(|w| members.contains(&w.id)));
    let train_members: HashSet<i64> = relations
        .iter()
        .filter(|r| o.train_routes.contains_key(&r.id))
        .flat_map(|r| r.ways.iter().copied())
        .collect();
    candidates.extend(side_only.into_iter().filter(|w| train_members.contains(&w.id)));
    let ways = candidates;
    println!(
        "pass 1: {} line track ways, {} route=tracks relations ({})",
        ways.len(),
        relations.len(),
        lap(t0)
    );

    // ---- pass 2: node coordinates + railway nodes on the line tracks
    let needed: HashSet<i64> = ways.iter().flat_map(|w| w.refs.iter().copied()).collect();
    let mut coords: Vec<(i64, f64, f64)> = Vec::new();
    let mut nodes: Vec<(i64, Tags)> = Vec::new();
    let mut stations: Vec<(i64, f64, f64, Tags)> = Vec::new();
    type Pass2 = (Vec<(i64, f64, f64, Tags)>, Vec<(i64, f64, f64)>, Vec<(i64, Tags)>);
    let node = |out: &mut Pass2, id: i64, nano_lat: i64, nano_lon: i64, t: Vec<(&str, &str)>| {
        let kind = get(&t, "railway");
        let (lat, lon) = (round7(pbf::degrees(nano_lat)), round7(pbf::degrees(nano_lon)));
        let keep = |f: &dyn Fn(&str) -> bool| -> Tags {
            t.iter()
                .filter(|(k, _)| f(k))
                .map(|(k, v)| ((*k).to_string(), (*v).to_string()))
                .collect()
        };
        if matches!(kind, Some("station" | "halt")) && truthy(get(&t, "name")).is_some() {
            let tags = keep(&|k| {
                k == "railway" || k == "name" || k == "uic_ref" || k == "ele" || k.starts_with("railway:")
            });
            out.0.push((id, lat, lon, tags));
        }
        if !needed.contains(&id) {
            return;
        }
        out.1.push((id, lat, lon));
        if kind.is_some_and(|k| NODE_KINDS.contains(&k))
            || truthy(get(&t, "railway:position")).is_some()
            || truthy(get(&t, "railway:position:exact")).is_some()
        {
            let tags = keep(&|k| {
                k == "railway"
                    || k == "name"
                    || k == "ref"
                    || k == "uic_ref"
                    || k.starts_with("railway:")
                    || k == "public_transport"
            });
            out.2.push((id, tags));
        }
    };
    pbf::blocks(
        &input,
        |_| {},
        |block| {
            let mut out: Pass2 = (Vec::new(), Vec::new(), Vec::new());
            for e in block.elements() {
                match e {
                    Element::DenseNode(n) => {
                        node(&mut out, n.id(), n.nano_lat(), n.nano_lon(), tag_map(n.tags()))
                    }
                    Element::Node(n) => node(&mut out, n.id(), n.nano_lat(), n.nano_lon(), tag_map(n.tags())),
                    _ => {}
                }
            }
            out
        },
        |(s, c, n)| {
            stations.extend(s);
            coords.extend(c);
            nodes.extend(n);
        },
    );
    // the order of a JavaScript object's keys: array indexes (ids < 2³²−1) ascending, then the
    // others as inserted
    let (mut small, large): (Vec<_>, Vec<_>) = coords.into_iter().partition(|c| c.0 < 4_294_967_295);
    small.sort_by_key(|c| c.0);
    small.extend(large);
    let coords = small;
    println!(
        "pass 2: {} coordinates, {} railway nodes, {} stations ({})",
        coords.len(),
        nodes.len(),
        stations.len(),
        lap(t0)
    );

    let source = input
        .file_name()
        .map(|f| f.to_string_lossy().into_owned())
        .unwrap_or_default();
    // data as of: from the PBF header, else the Geofabrik file name (austria-YYMMDD)
    let osm_date = osm_date.or_else(|| {
        let d = source.strip_suffix(".osm.pbf")?.rsplit('-').next()?;
        (d.len() == 6 && d.bytes().all(|b| b.is_ascii_digit()))
            .then(|| format!("20{}-{}-{}", &d[0..2], &d[2..4], &d[4..6]))
    });
    let mut s = String::with_capacity(64 << 20);
    s.push_str("{\"source\":");
    json::string(&mut s, &source);
    s.push_str(",\"created\":");
    json::string(&mut s, &zugx::today());
    if let Some(d) = &osm_date {
        s.push_str(",\"osmDate\":");
        json::string(&mut s, d);
    }
    s.push_str(",\"lines\":[");
    for (i, l) in relations.iter().enumerate() {
        if i > 0 {
            s.push(',');
        }
        s.push_str("{\"id\":");
        json::int(&mut s, l.id);
        for (k, v) in [
            ("ref", Some(&l.r#ref)),
            ("name", Some(&l.name)),
            ("operator", Some(&l.operator)),
            ("from", l.from.as_ref()),
            ("to", l.to.as_ref()),
            ("wikidata", l.wikidata.as_ref()),
        ] {
            if let Some(v) = v {
                s.push_str(&format!(",\"{k}\":"));
                json::string(&mut s, v);
            }
        }
        s.push_str(",\"ways\":");
        int_array(&mut s, &l.ways);
        s.push('}');
    }
    s.push_str("],\"ways\":[");
    for (i, w) in ways.iter().enumerate() {
        if i > 0 {
            s.push(',');
        }
        s.push_str("{\"id\":");
        json::int(&mut s, w.id);
        s.push_str(",\"nodes\":");
        int_array(&mut s, &w.refs);
        s.push_str(",\"tags\":");
        json::string_object(&mut s, &w.tags);
        s.push('}');
    }
    s.push_str("],\"nodes\":[");
    for (i, (id, tags)) in nodes.iter().enumerate() {
        if i > 0 {
            s.push(',');
        }
        s.push_str("{\"id\":");
        json::int(&mut s, *id);
        s.push_str(",\"tags\":");
        json::string_object(&mut s, tags);
        s.push('}');
    }
    s.push_str("],\"stations\":[");
    for (i, (id, lat, lon, tags)) in stations.iter().enumerate() {
        if i > 0 {
            s.push(',');
        }
        s.push_str("{\"id\":");
        json::int(&mut s, *id);
        s.push_str(",\"lat\":");
        json::number(&mut s, *lat);
        s.push_str(",\"lon\":");
        json::number(&mut s, *lon);
        s.push_str(",\"tags\":");
        json::string_object(&mut s, tags);
        s.push('}');
    }
    s.push_str("],\"coords\":{");
    for (i, (id, lat, lon)) in coords.iter().enumerate() {
        if i > 0 {
            s.push(',');
        }
        s.push('"');
        json::int(&mut s, *id);
        s.push_str("\":[");
        json::number(&mut s, *lat);
        s.push(',');
        json::number(&mut s, *lon);
        s.push(']');
    }
    s.push_str("}}");
    std::fs::write(&output, s).unwrap_or_else(|e| panic!("{}: {e}", output.display()));
    println!("→ {} ({})", output.display(), lap(t0));
}

fn int_array(s: &mut String, xs: &[i64]) {
    s.push('[');
    for (i, x) in xs.iter().enumerate() {
        if i > 0 {
            s.push(',');
        }
        json::int(s, *x);
    }
    s.push(']');
}

#[cfg(test)]
mod tests {
    use super::direction;

    #[test]
    fn direction_suffix() {
        let n = "Ferrovia del Brennero (direzione Nord)";
        assert_eq!(direction(n), Some((21, n.len(), true)));
        let n = "Linea X  (Direzone Sud) bis";
        let (a, b, nw) = direction(n).unwrap();
        assert_eq!((&n[..a], &n[b..], nw), ("Linea X", " bis", false));
        assert_eq!(direction("Linea (direzione Ovestx)"), None);
    }
}
