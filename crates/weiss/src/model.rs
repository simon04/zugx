//! The Netzgrafik model (`packages/netz/data/netz.toml` and `regions/*/netz.toml`) as periodic
//! line directions with fixed running and dwell times: the input of every experiment here.
//!
//! A *direction* is one direction of a trainrun with a Takt. Its events (arrival and departure at
//! each node) are minutes relative to the departure at its first node; the experiment only moves
//! the whole direction in time (its *offset*), so running and dwell times stay as today.

use std::collections::HashMap;
use toml::Value;

/// all events repeat within this many minutes (120′ is the longest Takt in the data)
pub const H: i32 = 120;

#[derive(Clone, Debug)]
pub struct Node {
    pub id: String,
    pub code: String,
    pub name: String,
    /// geographic position projected like the basemap: km east / south of 47.6°N 13.3°E
    pub x: f64,
    pub y: f64,
    /// number of line directions here (size class)
    pub trainruns: u32,
    /// abroad: times there are fixed by the neighbour
    pub border: bool,
}

#[derive(Clone, Debug)]
pub struct Stop {
    pub node: usize,
    /// relative minutes from the departure at the first stop (consecutive, not modulo)
    pub arr: Option<i32>,
    pub dep: Option<i32>,
    pub non_stop: bool,
}

#[derive(Clone, Debug)]
pub struct Direction {
    pub line: usize,
    /// 0 = fwd, 1 = back
    pub dir: u8,
    pub category: String,
    pub period: i32,
    pub trips: u32,
    pub stops: Vec<Stop>,
    /// departure minute at the first stop today (0..period)
    pub today: i32,
    /// intermediate halts (stations that are no node) per segment
    pub halts: Vec<u32>,
}

impl Direction {
    pub fn run_time(&self) -> i32 {
        self.stops.last().and_then(|s| s.arr).unwrap_or(0)
    }
    pub fn first(&self) -> usize {
        self.stops[0].node
    }
    pub fn last(&self) -> usize {
        self.stops.last().unwrap().node
    }
}

#[derive(Clone, Debug)]
pub struct Line {
    pub id: String,
    pub category: String,
    pub name: String,
    /// indexes into `Net::dirs`
    pub dirs: Vec<usize>,
}

#[derive(Clone, Debug)]
pub struct Edge {
    pub a: usize,
    pub b: usize,
    pub km: Option<f64>,
}

#[derive(Clone, Debug)]
pub struct Net {
    pub day: String,
    pub source: String,
    pub nodes: Vec<Node>,
    pub lines: Vec<Line>,
    pub dirs: Vec<Direction>,
    pub edges: Vec<Edge>,
    /// lines without Takt (not optimised, listed for completeness)
    pub irregular: Vec<String>,
    /// transfers between stations off the rail network: per node, (other node, minutes)
    pub links: Vec<Vec<(usize, i32)>>,
    /// the parsed file, to write a modified copy (`write_json`)
    pub raw: Value,
}

/// stations without a track between them but a frequent link (node ids, minutes door to door):
/// Linz Hbf – Urfahr by tram 3/4, 11′ ride plus waiting
pub const LINKS: &[(&str, &str, i32)] = &[("Pat:44:41164", "Pat:44:41272", 15)];

/// 1: only directions with a Takt in the data (`--strict-takt`), as before
pub static STRICT: std::sync::atomic::AtomicI32 = std::sync::atomic::AtomicI32::new(0);

/// border points: their times are set abroad (Grenzzeiten)
pub const BORDER: &[&str] = &[
    "BRN",
    "BUC",
    "BRV",
    "HEG",
    "PAS",
    "SUM",
    "SPF",
    "Brennero/Brenner",
    "Buchs SG",
    "Břeclav",
    "Hegyeshalom",
    "Passau Hbf",
    "Summerau",
    "München Hbf",
    "Lindau-Reutin",
    "Rosenheim",
    "Freilassing",
    "Tarvisio Boscoverde",
    "Sopron",
    "Jesenice",
    "Maribor",
    "St. Margrethen",
    "Lindau Hbf",
    "Lindau-Insel",
];

pub fn category_group(cat: &str) -> usize {
    match cat {
        "RJX" | "RJ" | "ICE" | "EC" | "IC" | "D" | "IR" | "WB" | "EN" | "NJ" => 0,
        "REX" | "CJX" => 1,
        _ => 2,
    }
}

pub const GROUP_NAMES: [&str; 3] = ["Fernverkehr", "REX/CJX", "S/R/Privatbahn"];

fn int(v: Option<&Value>) -> Option<i32> {
    match v {
        Some(Value::Integer(i)) => Some(*i as i32),
        _ => None,
    }
}

fn str_of(v: Option<&Value>) -> String {
    v.and_then(|v| v.as_str()).unwrap_or("").to_string()
}

fn read(path: &str) -> Value {
    let text = std::fs::read_to_string(path).unwrap_or_else(|e| panic!("{path}: {e}"));
    toml::from_str(&text).unwrap_or_else(|e| panic!("{path}: {e}"))
}

/// `path` is a netz.toml, or `full` for the whole of Austria (see `merge_full`), or `full:DIR` for
/// the same from another build (`DIR/netz.toml`, `DIR/regions/at-*/netz.toml`; netz-tag.sh)
pub fn load(path: &str) -> Net {
    if path == "full" {
        return from_value(merge_full("packages/netz/data"));
    }
    if let Some(dir) = path.strip_prefix("full:") {
        return from_value(merge_full(dir));
    }
    from_value(read(path))
}

/// The national model (FV, REX/CJX complete) plus every S, R and private-railway trainrun of the
/// nine regional models. Nodes are unioned by id; a trainrun in two regions (one that crosses a
/// Bundesland border is listed in both, identically) is taken once. Pieces of one line that a
/// region cut at its border stay separate lines (a handful, e.g. Hochfilzen, Praterstern).
/// train numbers of both directions, from "RJX 11765, 13161, 13165–13169, …" (ranges expanded,
/// a truncated list gives what it shows)
fn train_numbers(t: &Value) -> Vec<u32> {
    let mut out = vec![];
    for key in ["fwd", "back"] {
        let s = t
            .get(key)
            .and_then(|d| d.get("numbers"))
            .and_then(|n| n.as_str())
            .unwrap_or("");
        for part in s.split(',') {
            let part = part.trim().trim_end_matches('…').trim();
            let part = part.rsplit(' ').next().unwrap_or("");
            let mut ab = part.split('–').map(|x| x.trim().parse::<u32>());
            match (ab.next(), ab.next()) {
                (Some(Ok(a)), Some(Ok(b))) if b >= a && b - a < 200 => out.extend(a..=b),
                (Some(Ok(a)), _) => out.push(a),
                _ => {}
            }
        }
    }
    out
}

fn dir_numbers(d: &Value) -> Vec<u32> {
    let mut t = toml::map::Map::new();
    t.insert("fwd".into(), d.clone());
    train_numbers(&Value::Table(t))
}

/// The national model stops only at its own nodes; the same trains in the Länder models also stop
/// in between (St. Anton, Ötztal, Friesach, …). For each pair of consecutive national stops, take
/// the stops in between from a regional direction with a common train number, keeping the
/// national running time between the pair. Returns the number of stops added.
fn add_stops(raw: &mut Value, regional: &[Value], others: &[Value]) -> usize {
    let mut dirs: Vec<Value> = regional
        .iter()
        .flat_map(|t| ["fwd", "back"].into_iter().filter_map(|k| t.get(k).cloned()))
        .collect();
    // pieces of the same trains cut at a Land border: join a piece ending where another with a
    // common train number starts (twice, for trains through three Länder)
    for _ in 0..2 {
        let mut joined = vec![];
        for a in &dirs {
            let na = dir_numbers(a);
            for b in &dirs {
                if let Some(j) = join(a, b, &na) {
                    joined.push(j);
                }
            }
        }
        dirs.extend(joined);
    }
    let mut by_number: HashMap<u32, Vec<&Value>> = HashMap::new();
    for d in &dirs {
        for n in dir_numbers(d) {
            by_number.entry(n).or_default().push(d);
        }
    }
    let ints = |d: &Value, k: &str| -> Vec<i64> {
        d.get(k)
            .and_then(|a| a.as_array())
            .map(|a| a.iter().map(|v| v.as_integer().unwrap_or(0)).collect())
            .unwrap_or_default()
    };
    let dwell = |s: &Value| -> i64 {
        match (
            s.get("arr").and_then(|v| v.as_integer()),
            s.get("dep").and_then(|v| v.as_integer()),
        ) {
            (Some(a), Some(d)) => (d - a).rem_euclid(60),
            _ => 0,
        }
    };
    let mut added = 0;
    // pass 0: stops in between; pass 1: ends, only into nodes where no other line stops
    let mut served: std::collections::HashSet<String> = std::collections::HashSet::new();
    for pass in 0..2 {
        if pass == 1 {
            served = raw["trainruns"]
                .as_array()
                .unwrap()
                .iter()
                .chain(others)
                .flat_map(stopping_nodes)
                .collect();
        }
        for t in raw["trainruns"].as_array_mut().unwrap() {
            let tid = str_of(t.get("id"));
            for key in ["fwd", "back"] {
                let Some(d) = t.get_mut(key) else { continue };
                let mut cands: Vec<&Value> = vec![];
                for n in dir_numbers(d) {
                    for c in by_number.get(&n).into_iter().flatten() {
                        if !cands.iter().any(|x| std::ptr::eq(*x, *c)) {
                            cands.push(c);
                        }
                    }
                }
                if cands.is_empty() {
                    continue;
                }
                let stops = d["stops"].as_array().unwrap().clone();
                let travel = ints(d, "travel");
                let halts = {
                    let h = ints(d, "halts");
                    if h.len() == travel.len() {
                        h
                    } else {
                        vec![0; travel.len()]
                    }
                };
                let ids: Vec<String> = stops.iter().map(|s| str_of(s.get("node"))).collect();
                let (mut ns, mut nt, mut nh) = (vec![stops[0].clone()], vec![], vec![]);
                for i in 0..stops.len() - 1 {
                    let mut done = false;
                    for c in cands.iter().filter(|_| pass == 0) {
                        let cs = c["stops"].as_array().unwrap();
                        let cid: Vec<String> = cs.iter().map(|s| str_of(s.get("node"))).collect();
                        let (Some(pa), Some(pb)) = (
                            cid.iter().position(|x| *x == ids[i]),
                            cid.iter().position(|x| *x == ids[i + 1]),
                        ) else {
                            continue;
                        };
                        if pb <= pa + 1 || cid[pa + 1..pb].iter().any(|x| ids.contains(x)) {
                            continue;
                        }
                        let ct = ints(c, "travel");
                        let ch = ints(c, "halts");
                        if ct.len() + 1 != cs.len() {
                            continue;
                        }
                        let mut segs: Vec<i64> = ct[pa..pb].to_vec();
                        let dw: i64 = cs[pa + 1..pb].iter().map(dwell).sum();
                        let sum: i64 = segs.iter().sum::<i64>() + dw;
                        let last = segs.len() - 1;
                        segs[last] = (segs[last] + travel[i] - sum).max(1);
                        ns.extend(cs[pa + 1..pb].iter().cloned());
                        nt.extend(segs);
                        nh.extend((pa..pb).map(|j| ch.get(j).copied().unwrap_or(0)));
                        added += pb - pa - 1;
                        done = true;
                        break;
                    }
                    if !done {
                        nt.push(travel[i]);
                        nh.push(halts[i]);
                    }
                    ns.push(stops[i + 1].clone());
                }
                // ends: the national line stops at its last node of the model; when at least half of
                // its trains run on in a Land (REX Flughafen Wien → Wolfsthal), take the rest along
                let own: std::collections::HashSet<u32> = dir_numbers(d).into_iter().collect();
                let mut first_shift = 0;
                for c in cands.iter().filter(|_| pass == 1) {
                    let share = dir_numbers(c).iter().filter(|n| own.contains(n)).count();
                    if own.is_empty() || 2 * share < own.len() {
                        continue;
                    }
                    let cs = c["stops"].as_array().unwrap();
                    let ct = ints(c, "travel");
                    let ch = ints(c, "halts");
                    if ct.len() + 1 != cs.len() {
                        continue;
                    }
                    let cid: Vec<String> = cs.iter().map(|s| str_of(s.get("node"))).collect();
                    let have: Vec<String> = ns.iter().map(|s| str_of(s.get("node"))).collect();
                    let h = |j: usize| ch.get(j).copied().unwrap_or(0);
                    // tail
                    if let Some(p) = cid.iter().position(|x| *x == have[have.len() - 1]) {
                        if p + 1 < cs.len()
                            && !cid[p + 1..]
                                .iter()
                                .any(|x| have.contains(x) || served.contains(x))
                        {
                            let last = ns.last_mut().unwrap().as_table_mut().unwrap();
                            if let Some(dep) = cs[p].get("dep") {
                                last.insert("dep".into(), dep.clone());
                            }
                            if std::env::var_os("WEISS_DEBUG").is_some() {
                                eprintln!("tail {} {key}: +{:?}", tid, &cid[p + 1..]);
                            }
                            ns.extend(cs[p + 1..].iter().cloned());
                            nt.extend(&ct[p..]);
                            nh.extend((p..ct.len()).map(h));
                            added += cs.len() - p - 1;
                        }
                    }
                    // head
                    let have: Vec<String> = ns.iter().map(|s| str_of(s.get("node"))).collect();
                    if let Some(p) = cid.iter().position(|x| *x == have[0]) {
                        if p > 0 && !cid[..p].iter().any(|x| have.contains(x) || served.contains(x)) {
                            let f = ns[0].as_table_mut().unwrap();
                            if let Some(arr) = cs[p].get("arr") {
                                f.insert("arr".into(), arr.clone());
                            }
                            let f = Value::Table(f.clone());
                            first_shift += ct[..p].iter().sum::<i64>()
                                + cs[1..p].iter().map(dwell).sum::<i64>()
                                + dwell(&f);
                            if std::env::var_os("WEISS_DEBUG").is_some() {
                                eprintln!("head {} {key}: +{:?}", tid, &cid[..p]);
                            }
                            let mut head = cs[..p].to_vec();
                            head.extend(ns);
                            ns = head;
                            let mut t2 = ct[..p].to_vec();
                            t2.extend(nt);
                            nt = t2;
                            let mut h2: Vec<i64> = (0..p).map(h).collect();
                            h2.extend(nh);
                            nh = h2;
                            added += p;
                        }
                    }
                }
                let tb = d.as_table_mut().unwrap();
                if first_shift > 0 {
                    // the first departure moves earlier; its minute must match the hour in `first`
                    if let Some(f) = tb.get("first").and_then(|v| v.as_str()).and_then(|v| {
                        Some(v.get(..2)?.parse::<i64>().ok()? * 60 + v.get(3..5)?.parse::<i64>().ok()?)
                    }) {
                        let m = (f - first_shift).rem_euclid(1440);
                        tb.insert(
                            "first".into(),
                            Value::String(format!("{:02}:{:02}", m / 60, m % 60)),
                        );
                        if let Some(s0) = ns[0].as_table_mut() {
                            s0.insert("dep".into(), Value::Integer(m % 60));
                        }
                    }
                }
                tb.insert("stops".into(), Value::Array(ns));
                tb.insert(
                    "travel".into(),
                    Value::Array(nt.into_iter().map(Value::Integer).collect()),
                );
                tb.insert(
                    "halts".into(),
                    Value::Array(nh.into_iter().map(Value::Integer).collect()),
                );
            }
        }
    }
    added
}

/// nodes where a trainrun stops (not just passes)
fn stopping_nodes(t: &Value) -> Vec<String> {
    ["fwd", "back"]
        .iter()
        .filter_map(|k| t.get(*k)?.get("stops")?.as_array())
        .flatten()
        .filter(|s| !s.get("nonStop").and_then(|v| v.as_bool()).unwrap_or(false))
        .map(|s| str_of(s.get("node")))
        .collect()
}

/// `a` then `b`: `b` starts at a stop of `a`, both run the same stops from there until `a` ends
/// (the Länder models cut at a border station or overlap a few stations), and they share a train
/// number
fn join(a: &Value, b: &Value, na: &[u32]) -> Option<Value> {
    let sa = a.get("stops")?.as_array()?;
    let sb = b.get("stops")?.as_array()?;
    let ta = a.get("travel")?.as_array()?;
    let tb = b.get("travel")?.as_array()?;
    if sa.len() < 2 || sb.len() < 2 || ta.len() + 1 != sa.len() || tb.len() + 1 != sb.len() {
        return None;
    }
    let id = |s: &Value| str_of(s.get("node"));
    let k = sa.iter().position(|x| id(x) == id(&sb[0]))?;
    let over = sa.len() - k;
    if sb.len() <= over
        || (0..over).any(|j| id(&sa[k + j]) != id(&sb[j]))
        || !dir_numbers(b).iter().any(|n| na.contains(n))
        || sb[over..].iter().any(|y| sa.iter().any(|x| id(x) == id(y)))
    {
        return None;
    }
    let mut stops = sa[..k].to_vec();
    let mut mid = sb[0].as_table()?.clone();
    if k > 0 {
        if let Some(a) = sa[k].get("arr") {
            mid.insert("arr".into(), a.clone());
        }
    }
    stops.push(Value::Table(mid));
    stops.extend(sb[1..].iter().cloned());
    let ta = &ta[..k];
    let halts = |d: &Value, n: usize| -> Vec<Value> {
        d.get("halts")
            .and_then(|h| h.as_array())
            .filter(|h| h.len() == n)
            .cloned()
            .unwrap_or_else(|| vec![Value::Integer(0); n])
    };
    let mut out = a.as_table()?.clone();
    out.insert("stops".into(), Value::Array(stops));
    out.insert(
        "travel".into(),
        Value::Array(ta.iter().chain(tb).cloned().collect()),
    );
    let mut h = halts(a, sa.len() - 1);
    h.truncate(k);
    h.extend(halts(b, tb.len()));
    out.insert("halts".into(), Value::Array(h));
    let nb = b.get("numbers").and_then(|v| v.as_str()).unwrap_or("");
    let n = format!(
        "{}, {nb}",
        out.get("numbers").and_then(|v| v.as_str()).unwrap_or("")
    );
    out.insert("numbers".into(), Value::String(n));
    Some(Value::Table(out))
}

fn stop_count(t: &Value) -> usize {
    ["fwd", "back"]
        .iter()
        .filter_map(|k| t.get(*k)?.get("stops")?.as_array().map(|a| a.len()))
        .max()
        .unwrap_or(0)
}

pub fn merge_full(dir: &str) -> Value {
    let mut raw = read(&format!("{dir}/netz.toml"));
    let mut node_ids: std::collections::HashSet<String> = raw["nodes"]
        .as_array()
        .unwrap()
        .iter()
        .map(|n| str_of(n.get("id")))
        .collect();
    let mut run_ids: std::collections::HashSet<String> = raw["trainruns"]
        .as_array()
        .unwrap()
        .iter()
        .map(|t| str_of(t.get("id")))
        .collect();
    let mut edge_ids: std::collections::HashSet<(String, String)> = std::collections::HashSet::new();
    let (mut nodes, mut runs, mut edges) = (vec![], vec![], vec![]);
    // regional long-distance and REX lines the national model lacks (WestBahn, REX Wien –
    // Bratislava, …): taken when none of their train numbers runs in the national model
    let mut fv: Vec<Value> = vec![];
    for r in 1..=9 {
        let reg = read(&format!("{dir}/regions/at-{r}/netz.toml"));
        for n in reg["nodes"].as_array().unwrap() {
            if node_ids.insert(str_of(n.get("id"))) {
                nodes.push(n.clone());
            }
        }
        for t in reg["trainruns"].as_array().unwrap() {
            if category_group(&str_of(t.get("category"))) == 2 {
                if run_ids.insert(str_of(t.get("id"))) {
                    runs.push(t.clone());
                }
            } else if !run_ids.contains(&str_of(t.get("id"))) {
                fv.push(t.clone());
            }
        }
        for e in reg.get("edges").and_then(|e| e.as_array()).into_iter().flatten() {
            let k = (str_of(e.get("source")), str_of(e.get("target")));
            if edge_ids.insert(k) {
                edges.push(e.clone());
            }
        }
    }
    let added = add_stops(&mut raw, &fv, &runs);
    eprintln!("full network: {added} intermediate stops added to national lines from the Länder");
    let mut taken: std::collections::HashSet<u32> = raw["trainruns"]
        .as_array()
        .unwrap()
        .iter()
        .flat_map(train_numbers)
        .collect();
    let mut served: std::collections::HashSet<String> = raw["trainruns"]
        .as_array()
        .unwrap()
        .iter()
        .chain(runs.iter())
        .flat_map(stopping_nodes)
        .collect();
    // lines in both directions first, then the longest
    fv.sort_by_key(|t| {
        let both = t.get("fwd").is_some() && t.get("back").is_some();
        std::cmp::Reverse((both, stop_count(t)))
    });
    for t in fv {
        let n = train_numbers(&t);
        // most of its trains already in (national line or another Land's piece): leave it out,
        // unless it is the only line stopping somewhere (Eisenstadt, Wolfsthal, …)
        let dup = n.iter().filter(|x| taken.contains(x)).count();
        let new_stop = stopping_nodes(&t).iter().any(|x| !served.contains(x));
        if std::env::var_os("WEISS_DEBUG").is_some() {
            eprintln!("{} {dup}/{} new stop: {new_stop}", str_of(t.get("id")), n.len());
        }
        if n.is_empty() || (2 * dup >= n.len() && !new_stop) {
            continue;
        }
        served.extend(stopping_nodes(&t));
        taken.extend(n);
        run_ids.insert(str_of(t.get("id")));
        runs.push(t);
    }
    let t = raw.as_table_mut().unwrap();
    t.get_mut("nodes").unwrap().as_array_mut().unwrap().extend(nodes);
    t.get_mut("trainruns")
        .unwrap()
        .as_array_mut()
        .unwrap()
        .extend(runs);
    if let Some(Value::Array(a)) = t.get_mut("edges") {
        a.extend(edges);
    }
    // node size = number of trainruns stopping there, over the merged set
    let mut count: HashMap<String, i64> = HashMap::new();
    for tr in t["trainruns"].as_array().unwrap() {
        let mut seen = std::collections::HashSet::new();
        for key in ["fwd", "back"] {
            for s in tr
                .get(key)
                .and_then(|d| d.get("stops"))
                .and_then(|s| s.as_array())
                .into_iter()
                .flatten()
            {
                let id = str_of(s.get("node"));
                if seen.insert(id.clone()) {
                    *count.entry(id).or_default() += 1;
                }
            }
        }
    }
    for n in t.get_mut("nodes").unwrap().as_array_mut().unwrap() {
        let c = count.get(&str_of(n.get("id"))).copied().unwrap_or(0);
        n.as_table_mut()
            .unwrap()
            .insert("trainruns".into(), Value::Integer(c));
    }
    raw
}

fn from_value(raw: Value) -> Net {
    let mut nodes = Vec::new();
    let mut index = HashMap::new();
    for n in raw["nodes"].as_array().unwrap() {
        let code = str_of(n.get("code"));
        let name = str_of(n.get("name"));
        let border = BORDER.contains(&code.as_str()) || BORDER.contains(&name.as_str());
        index.insert(str_of(n.get("id")), nodes.len());
        nodes.push(Node {
            id: str_of(n.get("id")),
            code,
            name,
            x: crate::basemap::project(
                n["lat"].as_float().unwrap_or(0.0),
                n["lon"].as_float().unwrap_or(0.0),
            )
            .0,
            y: crate::basemap::project(
                n["lat"].as_float().unwrap_or(0.0),
                n["lon"].as_float().unwrap_or(0.0),
            )
            .1,
            trainruns: int(n.get("trainruns")).unwrap_or(0) as u32,
            border,
        });
    }
    let mut lines = Vec::new();
    let mut dirs = Vec::new();
    let mut irregular = Vec::new();
    for t in raw["trainruns"].as_array().unwrap() {
        let id = str_of(t.get("id"));
        let category = str_of(t.get("category"));
        let li = lines.len();
        let mut line = Line {
            id: id.clone(),
            category: category.clone(),
            name: str_of(t.get("name")),
            dirs: vec![],
        };
        let regular: Vec<Option<i32>> = ["fwd", "back"]
            .iter()
            .map(|k| t.get(*k).and_then(|d| int(d.get("frequency"))))
            .collect();
        // a direction counts as all-day if it has ≥ 4 trips over ≥ 8 hours
        let all_day = ["fwd", "back"].iter().any(|k| {
            t.get(*k).is_some_and(|d| {
                let m = |f: &str| -> Option<i32> {
                    let v = d.get(f)?.as_str()?;
                    Some(v.get(..2)?.parse::<i32>().ok()? * 60 + v.get(3..5)?.parse::<i32>().ok()?)
                };
                int(d.get("trips")).unwrap_or(0) >= 4
                    && matches!((m("first"), m("last")), (Some(a), Some(b)) if b - a >= 480)
            })
        });
        for (k, key) in ["fwd", "back"].iter().enumerate() {
            let Some(d) = t.get(*key) else { continue };
            // without a Takt: the partner direction's Takt, or 120′ for an all-day line (the
            // two-hourly long-distance lines with gaps: Arlberg, Innsbruck–Graz, …); peak-only
            // and single trains stay out
            let period = match (regular[k], regular[1 - k]) {
                (Some(p), _) => p,
                (None, Some(p)) if STRICT.load(std::sync::atomic::Ordering::Relaxed) == 0 => p,
                (None, None) if all_day && STRICT.load(std::sync::atomic::Ordering::Relaxed) == 0 => 120,
                _ => {
                    irregular.push(format!("{id} {key}"));
                    continue;
                }
            };
            let travel: Vec<i32> = d["travel"]
                .as_array()
                .unwrap()
                .iter()
                .map(|v| v.as_integer().unwrap_or(0) as i32)
                .collect();
            let halts: Vec<u32> = d
                .get("halts")
                .and_then(|h| h.as_array())
                .map(|a| a.iter().map(|v| v.as_integer().unwrap_or(0) as u32).collect())
                .unwrap_or_else(|| vec![0; travel.len()]);
            let raw_stops = d["stops"].as_array().unwrap();
            let mut stops = Vec::new();
            let mut t0 = 0;
            let mut today = int(raw_stops[0].get("dep")).unwrap_or(0);
            // 120′: the minute alone loses which hour; take it from the first departure
            if period > 60 {
                if let Some(h) = d
                    .get("first")
                    .and_then(|v| v.as_str())
                    .and_then(|v| v.get(..2)?.parse::<i32>().ok())
                {
                    today += 60 * h;
                }
            }
            let mut ok = true;
            for (i, s) in raw_stops.iter().enumerate() {
                let Some(&node) = index.get(&str_of(s.get("node"))) else {
                    ok = false;
                    break;
                };
                let non_stop = s.get("nonStop").and_then(|v| v.as_bool()).unwrap_or(false);
                let (arr, dep) = if i == 0 {
                    (None, Some(0))
                } else {
                    let arr = t0 + travel[i - 1];
                    let last = i + 1 == raw_stops.len();
                    let dwell = match (int(s.get("arr")), int(s.get("dep"))) {
                        (Some(a), Some(d)) => (d - a).rem_euclid(60),
                        _ => 0,
                    };
                    (Some(arr), if last { None } else { Some(arr + dwell) })
                };
                if let Some(d) = dep {
                    t0 = d;
                }
                stops.push(Stop {
                    node,
                    arr,
                    dep,
                    non_stop,
                });
            }
            if !ok || stops.len() < 2 {
                continue;
            }
            line.dirs.push(dirs.len());
            dirs.push(Direction {
                line: li,
                dir: k as u8,
                category: category.clone(),
                period,
                trips: int(d.get("trips")).unwrap_or(0) as u32,
                stops,
                today: today.rem_euclid(period),
                halts,
            });
        }
        lines.push(line);
    }
    let edges = raw
        .get("edges")
        .and_then(|e| e.as_array())
        .map(|a| {
            a.iter()
                .filter_map(|e| {
                    Some(Edge {
                        a: *index.get(&str_of(e.get("source")))?,
                        b: *index.get(&str_of(e.get("target")))?,
                        km: e.get("km").and_then(|k| k.as_float()),
                    })
                })
                .collect()
        })
        .unwrap_or_default();
    let mut links = vec![Vec::new(); nodes.len()];
    // WEISS_NO_LINKS=1: without them, to compare
    let use_links = std::env::var_os("WEISS_NO_LINKS").is_none();
    for (a, b, m) in LINKS.iter().filter(|_| use_links) {
        if let (Some(&a), Some(&b)) = (index.get(*a), index.get(*b)) {
            links[a].push((b, *m));
            links[b].push((a, *m));
        }
    }
    Net {
        day: str_of(raw.get("day")),
        source: str_of(raw.get("source")),
        nodes,
        lines,
        dirs,
        edges,
        irregular,
        links,
        raw,
    }
}

impl Net {
    pub fn node_by_code(&self, code: &str) -> Option<usize> {
        self.nodes.iter().position(|n| n.code == code)
    }

    /// the model with the given offsets as JSON in the shape of `NetzModel` (packages/netz/src/types.ts),
    /// so that the TypeScript NGE export can read it
    pub fn to_json(&self, offsets: &[i32], title: &str) -> serde_json::Value {
        let mut raw = self.raw.clone();
        let mut di = 0;
        let trainruns = raw.get_mut("trainruns").unwrap().as_array_mut().unwrap();
        for (li, t) in trainruns.iter_mut().enumerate() {
            for d in self.lines[li].dirs.iter() {
                let dir = &self.dirs[*d];
                let key = if dir.dir == 0 { "fwd" } else { "back" };
                let off = offsets[*d];
                let td = t.get_mut(key).unwrap();
                let stops = td.get_mut("stops").unwrap().as_array_mut().unwrap();
                for (s, st) in stops.iter_mut().zip(dir.stops.iter()) {
                    let tbl = s.as_table_mut().unwrap();
                    if let Some(a) = st.arr {
                        tbl.insert("arr".into(), Value::Integer(((a + off).rem_euclid(60)) as i64));
                    }
                    if let Some(d) = st.dep {
                        tbl.insert("dep".into(), Value::Integer(((d + off).rem_euclid(60)) as i64));
                    }
                }
                // first departure keeps its hour
                let first = td
                    .get("first")
                    .and_then(|v| v.as_str())
                    .unwrap_or("06:00")
                    .to_string();
                let h: i32 = first[..2].parse().unwrap_or(6);
                td.as_table_mut().unwrap().insert(
                    "first".into(),
                    Value::String(format!("{:02}:{:02}", h, off.rem_euclid(60))),
                );
                di += 1;
            }
        }
        let _ = di;
        let mut j: serde_json::Value = serde_json::to_value(&raw).unwrap();
        // `""` (no time) → null, as NetzModel expects
        fn nullify(v: &mut serde_json::Value) {
            match v {
                serde_json::Value::Object(m) => {
                    for (k, x) in m.iter_mut() {
                        if (k == "arr" || k == "dep" || k == "frequency" || k == "symmetry") && x == "" {
                            *x = serde_json::Value::Null;
                        } else {
                            nullify(x);
                        }
                    }
                }
                serde_json::Value::Array(a) => a.iter_mut().for_each(nullify),
                _ => {}
            }
        }
        nullify(&mut j);
        j["title"] = serde_json::Value::String(title.to_string());
        j
    }
}

impl Net {
    /// the same net with every run over the stopping segment a–b (either direction) `m` minutes
    /// faster; later stops of that run move up accordingly. Returns the number of runs changed.
    pub fn faster(&self, a: usize, b: usize, m: i32) -> (Net, usize) {
        let mut n = self.clone();
        let mut changed = 0;
        for d in n.dirs.iter_mut() {
            let mut shift = 0;
            for i in 0..d.stops.len() {
                if i > 0 {
                    let (p, q) = (d.stops[i - 1].node, d.stops[i].node);
                    if (p == a && q == b) || (p == b && q == a) {
                        let run = d.stops[i].arr.unwrap() - d.stops[i - 1].dep.unwrap();
                        let s = m.min(run - 1).max(0);
                        if s > 0 {
                            shift += s;
                            changed += 1;
                        }
                    }
                }
                let st = &mut d.stops[i];
                st.arr = st.arr.map(|x| x - shift);
                st.dep = st.dep.map(|x| x - shift);
            }
        }
        (n, changed)
    }
}
