//! Operating-point abbreviations (Betriebsstellen-Kürzel, e.g. "Kt", "Vb", "Vps", "Fel") per HAFAS
//! station from OpenStreetMap `railway:ref` on stations and halts → packages/stations/data[/<country>]/
//! abbr.toml (ODbL). Ported from packages/stations/src/abbr.ts (removed); the output is
//! byte-identical to it.
//!
//!   COUNTRY=si vp run stations:abbr [-- .cache/<extract>-YYMMDD.osm.pbf]
//!
//! Only plain abbreviations (not suffixed ones such as "Abf H1"). OSM's uic_ref holds
//! infrastructure codes, not the HAFAS ids, so stations are matched by position (≤ 600 m) and name
//! (similarity ≥ 0.5); the best-scoring OSM node per HAFAS station wins, and an abbreviation
//! belongs to the station it matches best.

use std::collections::HashMap;
use std::path::PathBuf;
use std::time::Instant;

use osmpbf::Element;
use unicode_normalization::UnicodeNormalization;
use zugx::js::{Re, locale_compare, trim};
use zugx::json::js_object;
use zugx::{country, lap, pbf};

struct Station {
    id: String,
    name: String,
    lat: f64,
    lon: f64,
}

/// packages/stations/src/match.ts
struct Names {
    sankt: Re,
    st_dot: Re,
    wr: Re,
    bf_end: Re,
    non_alnum: Re,
    words: Re,
    spaces: Re,
}

impl Names {
    fn new() -> Names {
        Names {
            sankt: Re::new(r"\bsankt\b", ""),
            st_dot: Re::new(r"\bst\.", ""),
            wr: Re::new(r"\bwr\.\s*", ""),
            bf_end: Re::new(r"\bbf\.?$", ""),
            non_alnum: Re::new(r"[^a-z0-9]+", ""),
            words: Re::new(
                r"\b(bahnhof|bahnhst|bhf|bf|haltestelle|hst|station|bahnsteige?)\b",
                "",
            ),
            spaces: Re::new(r"\s+", ""),
        }
    }

    /// normalizeName(s, true)
    fn normalize(&self, s: &str) -> String {
        let n: String = s.nfd().filter(|c| !('\u{300}'..='\u{36f}').contains(c)).collect();
        let n = n
            .to_lowercase()
            .replace('ß', "ss")
            .replace("hauptbahnhof", " hbf ");
        let n = self.sankt.replace_all(&n, "st");
        let n = self.st_dot.replace_all(&n, "st ");
        let n = self.wr.replace_all(&n, "wiener ");
        let n = self.bf_end.replace_all(&n, "");
        let n = self.non_alnum.replace_all(&n, " ");
        let n = self.words.replace_all(&n, " ");
        trim(&self.spaces.replace_all(&n, " ")).to_string()
    }

    fn tokens(&self, s: &str) -> Vec<String> {
        self.normalize(s)
            .split(' ')
            .filter(|t| !t.is_empty())
            .map(str::to_string)
            .collect()
    }

    fn dice(&self, a: &str, b: &str) -> f64 {
        let ta = self.tokens(a);
        let tb = self.tokens(b);
        if ta.is_empty() || tb.is_empty() {
            return 0.0;
        }
        let mut used = vec![false; tb.len()];
        let mut hits = 0;
        for x in &ta {
            let j = tb.iter().enumerate().position(|(i, y)| {
                !used[i]
                    && (x == y
                        || (x.len() >= 3 && y.starts_with(x.as_str()))
                        || (y.len() >= 3 && x.starts_with(y.as_str())))
            });
            if let Some(j) = j {
                used[j] = true;
                hits += 1;
            }
        }
        f64::from(2 * hits) / (ta.len() + tb.len()) as f64
    }

    /// nameSimilarity: token Dice, the best with å, ä, ö, ø, æ, ü spelled out on either side
    fn similarity(&self, a: &str, b: &str) -> f64 {
        let (sa, sb) = (spelled_out(a), spelled_out(b));
        self.dice(a, b)
            .max(self.dice(&sa, b))
            .max(self.dice(a, &sb))
            .max(self.dice(&sa, &sb))
    }
}

fn spelled_out(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for c in s.chars() {
        let l = match c {
            'å' | 'Å' => "aa",
            'ä' | 'Ä' => "ae",
            'ö' | 'Ö' | 'ø' | 'Ø' => "oe",
            'æ' | 'Æ' => "ae",
            'ü' | 'Ü' => "ue",
            _ => {
                out.push(c);
                continue;
            }
        };
        if c.is_lowercase() {
            out.push_str(l);
        } else {
            out.push(l.as_bytes()[0].to_ascii_uppercase() as char);
            out.push(l.as_bytes()[1] as char);
        }
    }
    out
}

/// distanceMetres (match.ts)
fn distance_metres(a_lat: f64, a_lon: f64, b_lat: f64, b_lon: f64) -> f64 {
    let r = 6_371_000.0;
    let to_rad = std::f64::consts::PI / 180.0;
    let d_lat = (b_lat - a_lat) * to_rad;
    let d_lon = (b_lon - a_lon) * to_rad;
    let s1 = libm::sin(d_lat / 2.0);
    let s2 = libm::sin(d_lon / 2.0);
    let h = s1 * s1 + libm::cos(a_lat * to_rad) * libm::cos(b_lat * to_rad) * (s2 * s2);
    2.0 * r * libm::asin(libm::sqrt(h))
}

fn main() {
    let t0 = Instant::now();
    let c = country::current();
    let input = std::env::args().nth(1).map_or_else(|| c.osm_pbf(), PathBuf::from);
    let data = c.data_dir("stations");
    let out = data.join("abbr.toml");

    let text = std::fs::read_to_string(data.join("stations.toml")).unwrap_or_default();
    let doc: toml::Table = text.parse().unwrap_or_else(|e| panic!("stations.toml: {e}"));
    let stations: Vec<Station> = doc
        .get("stations")
        .and_then(|s| s.as_array())
        .map(|a| {
            a.iter()
                .filter_map(|s| {
                    let num = |k: &str| {
                        s.get(k)
                            .and_then(|v| v.as_float().or_else(|| v.as_integer().map(|i| i as f64)))
                    };
                    Some(Station {
                        id: s.get("id")?.as_str()?.to_string(),
                        name: s.get("name")?.as_str()?.to_string(),
                        lat: num("lat")?,
                        lon: num("lon")?,
                    })
                })
                .collect()
        })
        .unwrap_or_default();
    // grid for nearby lookups (~0.01° cells)
    let cell = |lat: f64, lon: f64| ((lat * 100.0).floor() as i64, (lon * 100.0).floor() as i64);
    let mut grid: HashMap<(i64, i64), Vec<usize>> = HashMap::new();
    for (i, s) in stations.iter().enumerate() {
        grid.entry(cell(s.lat, s.lon)).or_default().push(i);
    }

    // the OSM nodes with a plain railway:ref on a station, halt or stop, in file order
    let plain = Re::new(r"^\p{Lu}\p{Ll}{0,3}$", "u");
    let mut nodes: Vec<(f64, f64, String, String, bool)> = Vec::new();
    pbf::blocks(
        &input,
        |_| {},
        |block| {
            let mut found = Vec::new();
            for e in block.elements() {
                let (lat, lon, tags) = match &e {
                    Element::DenseNode(n) => (n.nano_lat(), n.nano_lon(), js_object(n.tags())),
                    Element::Node(n) => (n.nano_lat(), n.nano_lon(), js_object(n.tags())),
                    _ => continue,
                };
                let get = |k: &str| tags.iter().find(|(x, _)| *x == k).map(|(_, v)| *v);
                let Some(r) = get("railway:ref").map(trim) else {
                    continue;
                };
                let railway = get("railway").unwrap_or("");
                let name = get("name").unwrap_or("");
                if r.is_empty() || !matches!(railway, "station" | "halt" | "stop") || name.is_empty() {
                    continue;
                }
                // only the plain abbreviation of an operating point ("Kt", "Vps"); refs with a
                // suffix such as "Abf H1" / "Z K1" denote a halt or point of another one
                if !plain.test(r) {
                    continue;
                }
                found.push((
                    pbf::degrees(lat),
                    pbf::degrees(lon),
                    r.to_string(),
                    name.to_string(),
                    railway == "station",
                ));
            }
            found
        },
        |found| nodes.extend(found),
    );

    let names = Names::new();
    // HAFAS id → best match so far (insertion order)
    let mut best: Vec<(&str, String, f64)> = Vec::new();
    let mut best_of: HashMap<&str, usize> = HashMap::new();
    for (lat, lon, r, name, is_station) in &nodes {
        let (a, b) = cell(*lat, *lon);
        for x in a - 1..=a + 1 {
            for y in b - 1..=b + 1 {
                for &si in grid.get(&(x, y)).map_or(&[][..], Vec::as_slice) {
                    let s = &stations[si];
                    let d = distance_metres(*lat, *lon, s.lat, s.lon);
                    if d > 600.0 {
                        continue;
                    }
                    let sim = names.similarity(name, &s.name);
                    if sim < 0.5 {
                        continue;
                    }
                    // name first, then distance; stations before halts
                    let score = sim * 2.0 - d / 600.0 + if *is_station { 0.2 } else { 0.0 };
                    let id = s.id.as_str();
                    match best_of.get(id) {
                        Some(&k) => {
                            if score > best[k].2 {
                                best[k] = (id, r.clone(), score);
                            }
                        }
                        None => {
                            best_of.insert(id, best.len());
                            best.push((id, r.clone(), score));
                        }
                    }
                }
            }
        }
    }
    // an abbreviation belongs to one station: the best-matching one
    let mut top: HashMap<&str, f64> = HashMap::new();
    for (_, r, score) in &best {
        let e = top.entry(r.as_str()).or_insert(f64::NEG_INFINITY);
        *e = e.max(*score);
    }
    let mut kept: Vec<(&str, &str)> = best
        .iter()
        .filter(|(_, r, score)| *score >= top[r.as_str()])
        .map(|(id, r, _)| (*id, r.as_str()))
        .collect();
    kept.sort_by(|a, b| locale_compare(a.0, b.0));
    let mut text = String::from(
        "# operating-point abbreviations (railway:ref) per HAFAS station id, from OpenStreetMap\n# (© OpenStreetMap contributors, ODbL 1.0); built by crates/zugx/src/bin/stations-abbr.rs\n",
    );
    for (id, r) in &kept {
        text.push_str(&serde_json::to_string(id).unwrap());
        text.push_str(" = ");
        text.push_str(&serde_json::to_string(r).unwrap());
        text.push('\n');
    }
    std::fs::write(&out, text).unwrap_or_else(|e| panic!("{}: {e}", out.display()));
    println!(
        "abbr: {} OSM nodes with railway:ref → {} of {} stations → {} ({})",
        nodes.len(),
        kept.len(),
        stations.len(),
        out.display(),
        lap(t0)
    );
}
