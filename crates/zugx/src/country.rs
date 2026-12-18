//! The country of a run (`COUNTRY`, default "at") from packages/gtfs/countries.toml, and its
//! paths — as packages/gtfs/src/country.ts.

use std::path::{Path, PathBuf};

pub struct Country {
    pub id: String,
    pub table: toml::Table,
}

/// the repository root: the nearest directory up from the working directory with
/// pnpm-workspace.yaml (vp runs the tasks from the root)
pub fn repo_root() -> PathBuf {
    let start = std::env::current_dir().expect("working directory");
    let mut d: &Path = &start;
    loop {
        if d.join("pnpm-workspace.yaml").exists() {
            return d.to_path_buf();
        }
        d = d.parent().expect("not inside the zugx repository");
    }
}

pub fn cache_dir() -> PathBuf {
    repo_root().join(".cache")
}

/// all countries of countries.toml
pub fn countries() -> toml::Table {
    let path = repo_root().join("packages/gtfs/countries.toml");
    let text = std::fs::read_to_string(&path).expect("packages/gtfs/countries.toml");
    text.parse().expect("countries.toml")
}

/// the country of this run (COUNTRY, default "at")
pub fn current() -> Country {
    let id = std::env::var("COUNTRY")
        .unwrap_or_else(|_| "at".into())
        .to_lowercase();
    let all = countries();
    let Some(toml::Value::Table(table)) = all.get(&id) else {
        let known: Vec<&str> = all.keys().map(String::as_str).collect();
        panic!("unknown COUNTRY \"{id}\" (known: {})", known.join(", "));
    };
    Country {
        id,
        table: table.clone(),
    }
}

impl Country {
    pub fn str(&self, key: &str) -> Option<&str> {
        self.table.get(key).and_then(toml::Value::as_str)
    }

    pub fn flag(&self, key: &str) -> bool {
        self.table
            .get(key)
            .and_then(toml::Value::as_bool)
            .unwrap_or(false)
    }

    /// the newest Geofabrik extract of the country in .cache (`<osm>-YYMMDD.osm.pbf`)
    pub fn osm_pbf(&self) -> PathBuf {
        let osm = self.str("osm").expect("countries.toml: osm");
        let dir = cache_dir();
        let mut names: Vec<String> = std::fs::read_dir(&dir)
            .map(|rd| {
                rd.filter_map(|e| e.ok()?.file_name().into_string().ok())
                    .filter(|n| {
                        n.strip_prefix(osm)
                            .and_then(|r| r.strip_prefix('-'))
                            .and_then(|r| r.strip_suffix(".osm.pbf"))
                            .is_some_and(|d| d.len() == 6 && d.bytes().all(|b| b.is_ascii_digit()))
                    })
                    .collect()
            })
            .unwrap_or_default();
        names.sort();
        let Some(f) = names.pop() else {
            panic!(
                "no OSM extract for {}: download https://download.geofabrik.de/europe/{osm}-latest.osm.pbf to {}/{osm}-YYMMDD.osm.pbf",
                self.id,
                dir.display()
            );
        };
        dir.join(f)
    }

    /// a package's data directory: `packages/<pkg>/data` for Austria, `…/data/<country>` else
    pub fn data_dir(&self, pkg: &str) -> PathBuf {
        let base = repo_root().join("packages").join(pkg).join("data");
        if self.id == "at" {
            base
        } else {
            base.join(&self.id)
        }
    }

    /// the rail extract of the OSM data (vzg:extract; .cache/osm-rail.json for Austria)
    pub fn osm_rail_path(&self) -> PathBuf {
        let name = if self.id == "at" {
            "osm-rail.json".into()
        } else {
            format!("osm-rail-{}.json", self.id)
        };
        cache_dir().join(name)
    }
}
