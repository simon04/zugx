//! VzG lines from the OSM rail extract (vzg:build; ported from packages/vzg/src/lines.ts). The
//! data model mirrors packages/vzg/src/types.ts; geo.ts, connections.ts and routing.ts stay in
//! TypeScript for the web app, and their ports here must keep to them (station keys, polylines).

pub mod connections;
pub mod lines;
pub mod polyline;
pub mod routing;

use crate::toml_out::Value;
use indexmap::IndexMap;
use rustc_hash::FxHashMap;
use serde::Deserialize;

pub use crate::geo::Coord;
pub type Tags = IndexMap<String, String>;

#[derive(Deserialize)]
pub struct Way {
    pub id: i64,
    pub nodes: Vec<i64>,
    pub tags: Tags,
}

#[derive(Deserialize)]
pub struct Rel {
    #[serde(rename = "ref", default)]
    pub ref_: String,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub operator: String,
    pub from: Option<String>,
    pub to: Option<String>,
    pub wikidata: Option<String>,
    pub ways: Vec<i64>,
}

#[derive(Deserialize)]
pub struct Node {
    pub id: i64,
    pub tags: Tags,
}

#[derive(Deserialize)]
pub struct Station {
    pub lat: f64,
    pub lon: f64,
    pub tags: Tags,
}

/// the extract (crates/zugx/src/bin/vzg-extract.rs)
#[derive(Deserialize)]
pub struct Extract {
    pub source: String,
    pub created: String,
    #[serde(rename = "osmDate")]
    pub osm_date: Option<String>,
    pub lines: Vec<Rel>,
    pub ways: Vec<Way>,
    pub nodes: Vec<Node>,
    #[serde(default)]
    pub stations: Vec<Station>,
    pub coords: FxHashMap<i64, Coord>,
}

/// train protection systems besides ETCS and PZB and their OSM keys, after OpenRailwayMap's
/// features/train_protection.yaml (the systems used in Europe); a way has one where a key is set
/// and not "no". Order: continuous systems first, then the intermittent ones
pub const PROTECTION: [(&str, &[&str]); 21] = [
    ("lzb", &["railway:lzb"]),
    ("zsl90", &["railway:zsl90"]),
    ("tvm", &["railway:tvm"]),
    ("zbs", &["railway:zbs"]),
    ("atc", &["railway:atc"]),
    ("scmt", &["railway:scmt"]),
    ("ssc", &["railway:ssc"]),
    (
        "zub",
        &[
            "railway:zub",
            "railway:zub121",
            "railway:zub122",
            "railway:zub123",
            "railway:zub222c",
        ],
    ),
    (
        "atb",
        &[
            "railway:atb",
            "railway:atb-eg",
            "railway:atb-ng",
            "railway:atb-vv",
        ],
    ),
    ("asfa", &["railway:asfa", "railway:asfa_fac", "railway:asfa_200"]),
    ("kvb", &["railway:kvb", "railway:kvbp"]),
    ("tbl", &["railway:tbl"]),
    ("ebicab", &["railway:ebicab"]),
    ("jkv", &["railway:jkv"]),
    ("evm", &["railway:evm"]),
    ("ls", &["railway:ls"]),
    ("shp", &["railway:shp"]),
    ("als", &["railway:als", "railway:alsn"]),
    ("zsi127", &["railway:zsi127"]),
    ("tpws", &["railway:tpws"]),
    ("aws", &["railway:aws"]),
];

/// the train protection systems of PROTECTION a way's tags name
pub fn protection(t: &Tags) -> Vec<&'static str> {
    PROTECTION
        .iter()
        .filter(|(_, keys)| keys.iter().any(|k| truthy(t, k).is_some_and(|v| v != "no")))
        .map(|(name, _)| *name)
        .collect()
}

/// a tag's value if set and not empty (JavaScript truthiness)
pub fn truthy<'a>(t: &'a Tags, k: &str) -> Option<&'a str> {
    t.get(k).map(String::as_str).filter(|v| !v.is_empty())
}

/// an object under construction, keys in insertion order
#[derive(Default)]
pub struct Obj(pub Vec<(String, Value)>);

impl Obj {
    pub fn put(&mut self, k: &str, v: impl Into<Value>) -> &mut Self {
        self.0.push((k.to_string(), v.into()));
        self
    }
    pub fn opt(&mut self, k: &str, v: Option<impl Into<Value>>) -> &mut Self {
        if let Some(v) = v {
            self.put(k, v);
        }
        self
    }
    pub fn done(&mut self) -> Value {
        Value::Obj(std::mem::take(&mut self.0))
    }
}

pub fn nums(xs: &[f64]) -> Value {
    Value::Arr(xs.iter().map(|&x| Value::Num(x)).collect())
}

/// an operating point; keys in the order they were set (as the TypeScript object's)
#[derive(Clone, Debug, Default)]
pub struct Point {
    pub km: f64,
    pub kind: String,
    pub label: Option<String>,
    pub uic: Option<String>,
    pub ele: Option<f64>,
    pub pos: Option<Coord>,
    pub measured: bool,
    pub signal: Option<String>,
    pub dir: Option<i32>,
    pub keys: Vec<&'static str>,
}

impl Point {
    pub fn set(&mut self, key: &'static str) {
        if !self.keys.contains(&key) {
            self.keys.push(key);
        }
    }
    fn value(&self) -> Value {
        let mut o = Obj::default();
        for &k in &self.keys {
            match k {
                "km" => o.put(k, self.km),
                "kind" => o.put(k, self.kind.as_str()),
                "label" => o.opt(k, self.label.as_deref()),
                "uic" => o.opt(k, self.uic.as_deref()),
                "ele" => o.opt(k, self.ele),
                "pos" => o.opt(k, self.pos.map(|p| nums(&p))),
                "measured" => o.put(k, Value::Bool(self.measured)),
                "signal" => o.opt(k, self.signal.as_deref()),
                "dir" => o.opt(k, self.dir.map(f64::from)),
                _ => unreachable!(),
            };
        }
        o.done()
    }
}

pub struct Structure {
    pub kind: &'static str,
    pub km_from: f64,
    pub km_to: f64,
    pub length: f64,
    pub name: Option<String>,
}

pub struct Segment {
    pub line: String,
    pub tunnel: bool,
    pub v: Option<f64>,
}

/// a network map piece's attributes (NetPiece without `line`)
#[derive(Clone, PartialEq, Debug)]
pub struct NetAttrs {
    pub v: Option<f64>,
    pub e: Option<bool>,
    pub etcs: Option<f64>,
    pub pzb: Option<bool>,
    /// other train protection systems (PROTECTION)
    pub tp: Vec<&'static str>,
    pub g: Option<String>,
    pub tr: f64,
}

pub struct NetPiece {
    pub line: String,
    pub attrs: NetAttrs,
}

impl NetPiece {
    pub fn value(&self) -> Value {
        let a = &self.attrs;
        Obj::default()
            .put("line", self.line.as_str())
            .opt("v", a.v)
            .opt("e", a.e.map(Value::Bool))
            .opt("etcs", a.etcs)
            .opt("pzb", a.pzb.map(Value::Bool))
            .opt(
                "tp",
                (!a.tp.is_empty()).then(|| Value::Arr(a.tp.iter().map(|&x| x.into()).collect())),
            )
            .opt("g", a.g.as_deref())
            .put("tr", a.tr)
            .done()
    }
}

pub type Speed = (f64, f64, Option<f64>, Option<f64>);

pub struct Track {
    pub track: String,
    pub km_from: f64,
    pub km_to: f64,
    pub length: f64,
    pub speeds: Vec<Speed>,
    pub curves: Vec<[f64; 3]>,
    pub points: Vec<Point>,
    pub structures: Vec<Structure>,
    pub segments: Vec<Segment>,
    pub posts: Vec<[f64; 3]>,
    pub net: Option<Vec<NetPiece>>,
}

impl Track {
    fn value(&self) -> Value {
        let opt = |x: Option<f64>| x.map_or(Value::Null, Value::Num);
        let mut o = Obj::default();
        o.put("track", self.track.as_str())
            .put("kmFrom", self.km_from)
            .put("kmTo", self.km_to)
            .put("length", self.length)
            .put(
                "speeds",
                Value::Arr(
                    self.speeds
                        .iter()
                        .map(|s| Value::Arr(vec![Value::Num(s.0), Value::Num(s.1), opt(s.2), opt(s.3)]))
                        .collect(),
                ),
            )
            .put(
                "curves",
                Value::Arr(self.curves.iter().map(|c| nums(c)).collect()),
            )
            .put(
                "points",
                Value::Arr(self.points.iter().map(Point::value).collect()),
            );
        if !self.structures.is_empty() {
            o.put(
                "structures",
                Value::Arr(
                    self.structures
                        .iter()
                        .map(|s| {
                            Obj::default()
                                .put("kind", s.kind)
                                .put("kmFrom", s.km_from)
                                .put("kmTo", s.km_to)
                                .put("length", s.length)
                                .opt("name", s.name.as_deref())
                                .done()
                        })
                        .collect(),
                ),
            );
        }
        let segments = self
            .segments
            .iter()
            .map(|s| {
                Obj::default()
                    .put("line", s.line.as_str())
                    .opt("tunnel", s.tunnel.then_some(Value::Bool(true)))
                    .opt("v", s.v)
                    .done()
            })
            .collect();
        o.put(
            "geo",
            Obj::default()
                .put("segments", Value::Arr(segments))
                .put("posts", Value::Arr(self.posts.iter().map(|p| nums(p)).collect()))
                .done(),
        );
        o.done()
    }
}

pub struct ConnLine {
    pub id: String,
    pub ref_: Option<String>,
    pub name: Option<String>,
    pub km: f64,
}

pub struct Connection {
    pub km: f64,
    pub station: String,
    pub lines: Vec<ConnLine>,
}

pub struct Line {
    pub id: String,
    pub ref_: Option<String>,
    pub name: Option<String>,
    pub operator: Option<String>,
    pub gauge: Option<String>,
    pub wikidata: Option<String>,
    pub from: Option<String>,
    pub to: Option<String>,
    pub source: String,
    pub tracks: Vec<Track>,
    pub connections: Option<Vec<Connection>>,
}

impl Line {
    /// the line file's content (data/<id>.toml)
    pub fn value(&self) -> Value {
        let mut o = Obj::default();
        o.put("id", self.id.as_str())
            .opt("ref", self.ref_.as_deref())
            .opt("name", self.name.as_deref())
            .opt("operator", self.operator.as_deref())
            .opt("gauge", self.gauge.as_deref())
            .opt("wikidata", self.wikidata.as_deref())
            .opt("from", self.from.as_deref())
            .opt("to", self.to.as_deref())
            .put("source", self.source.as_str())
            .put(
                "tracks",
                Value::Arr(self.tracks.iter().map(Track::value).collect()),
            );
        if let Some(cs) = &self.connections {
            o.put(
                "connections",
                Value::Arr(
                    cs.iter()
                        .map(|c| {
                            let lines = c
                                .lines
                                .iter()
                                .map(|l| {
                                    Obj::default()
                                        .put("id", l.id.as_str())
                                        .opt("ref", l.ref_.as_deref())
                                        .opt("name", l.name.as_deref())
                                        .put("km", l.km)
                                        .done()
                                })
                                .collect();
                            Obj::default()
                                .put("km", c.km)
                                .put("station", c.station.as_str())
                                .put("lines", Value::Arr(lines))
                                .done()
                        })
                        .collect(),
                ),
            );
        }
        o.done()
    }
}

/// Cyrillic → Latin (Ukrainian, Russian, Bulgarian, Serbian letters; for line ids)
const CYRILLIC: [(char, &str); 43] = {
    const FROM: [char; 42] = [
        'а', 'б', 'в', 'г', 'д', 'е', 'з', 'и', 'й', 'к', 'л', 'м', 'н', 'о', 'п', 'р', 'с', 'т', 'у', 'ф',
        'х', 'ц', 'ч', 'ш', 'щ', 'ъ', 'ы', 'ь', 'э', 'ю', 'я', 'є', 'і', 'ї', 'ґ', 'ё', 'ђ', 'ј', 'љ', 'њ',
        'ћ', 'џ',
    ];
    const TO: [&str; 42] = [
        "a", "b", "v", "h", "d", "e", "z", "y", "i", "k", "l", "m", "n", "o", "p", "r", "s", "t", "u", "f",
        "kh", "ts", "ch", "sh", "shch", "", "y", "", "e", "yu", "ya", "ye", "i", "yi", "g", "yo", "dj", "j",
        "lj", "nj", "c", "dz",
    ];
    let mut out = [('ж', "zh"); 43];
    let mut i = 0;
    while i < 42 {
        out[i] = (FROM[i], TO[i]);
        i += 1;
    }
    out
};

/// URL/file id of a line: "101 01" → "101-01", "Lokalbahn Wien – Baden" → "lokalbahn-wien-baden"
pub fn line_id(ref_or_name: &str) -> String {
    use unicode_normalization::UnicodeNormalization;
    let b = ref_or_name.as_bytes();
    if b.len() == 6
        && b[..3].iter().all(u8::is_ascii_digit)
        && b[3] == b' '
        && b[4..].iter().all(u8::is_ascii_digit)
    {
        return ref_or_name.replace(' ', "-");
    }
    let mut s = String::new();
    for c in ref_or_name.to_lowercase().chars() {
        if ('\u{400}'..='\u{4ff}').contains(&c) {
            s.push_str(CYRILLIC.iter().find(|(f, _)| *f == c).map_or("", |(_, t)| t));
        } else {
            match c {
                'ä' => s.push_str("ae"),
                'ö' => s.push_str("oe"),
                'ü' => s.push_str("ue"),
                'ß' => s.push_str("ss"),
                'ø' => s.push_str("oe"),
                'æ' => s.push_str("ae"),
                _ => s.push(c),
            }
        }
    }
    let mut id = String::new();
    let mut dash = false;
    for c in s.nfd().filter(|c| !('\u{300}'..='\u{36f}').contains(c)) {
        if c.is_ascii_lowercase() || c.is_ascii_digit() {
            id.push(c);
            dash = false;
        } else if !dash {
            id.push('-');
            dash = true;
        }
    }
    let id = id.strip_prefix('-').unwrap_or(&id);
    let id = id.strip_suffix('-').unwrap_or(id);
    if !id.is_empty() {
        return id.to_string();
    }
    format!("line-{}", crate::js::hash36(ref_or_name))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ids() {
        assert_eq!(line_id("101 01"), "101-01");
        assert_eq!(line_id("Lokalbahn Wien – Baden"), "lokalbahn-wien-baden");
        assert_eq!(line_id("Østfoldbanen"), "oestfoldbanen");
        assert_eq!(line_id("Frederiksværkbanen"), "frederiksvaerkbanen");
        assert_eq!(line_id("Ålbanen"), "albanen");
        assert_eq!(line_id("Київ"), "kyyiv");
        assert_eq!(line_id("Đakovo – Žepče"), "akovo-zepce");
    }
}
