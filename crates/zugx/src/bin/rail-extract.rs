//! gtfs:rail: the rail-only extract of a large all-modes GTFS feed (Germany: DELFI, 4.9 GB
//! unpacked, mostly bus): keeps the rail routes (route_type 2 and 100–117), their trips, stop
//! times, shapes, services and agencies, and the stops they use with their parent stations.
//! Writes plain CSV files into a directory, which db:build imports like a zip.
//!
//!   vp run gtfs:rail -- [--lines=STB,BB] [--prefix=vor:] <feed.zip> <out dir>
//!
//! --lines also keeps the non-rail routes of these short names (light railways a feed lists as
//! trams: Stubaitalbahn, Badner Bahn); --prefix prefixes the route, trip, service, shape and
//! agency ids, for a feed merged into another one with clashing ids (Austria: MVO's Verbund feeds
//! next to its rail feed, both with service ids like "TA+hC").
//!
//! Same output byte for byte as the TypeScript version it replaced: the CSV reading of
//! packages/gtfs/src/csv.ts (BOM, quotes, `""`, CRs dropped, quotes inside unquoted
//! fields kept, blank lines skipped), fields quoted on output only where needed.
use indexmap::IndexMap;
use rustc_hash::{FxHashMap, FxHashSet};
use std::borrow::Cow;
use std::fs::File;
use std::io::{BufWriter, Read, Write};
use std::path::{Path, PathBuf};
use std::time::Instant;

/// a record: its fields' bytes one after the other, and where each ends
struct Row<'a> {
    buf: &'a [u8],
    ends: &'a [usize],
}

impl Row<'_> {
    fn field(&self, i: usize) -> Option<&[u8]> {
        let end = *self.ends.get(i)?;
        let start = if i == 0 { 0 } else { self.ends[i - 1] };
        Some(&self.buf[start..end])
    }
    /// the fields as text (invalid UTF-8 replaced, as the TextDecoder does)
    fn strings(&self) -> Vec<String> {
        (0..self.ends.len())
            .map(|i| text(self.field(i).unwrap()).into_owned())
            .collect()
    }
}

fn text(b: &[u8]) -> Cow<'_, str> {
    String::from_utf8_lossy(b)
}

/// the bytes the reader stops at outside quotes
const SPECIAL: [bool; 256] = {
    let mut t = [false; 256];
    t[b',' as usize] = true;
    t[b'\n' as usize] = true;
    t[b'\r' as usize] = true;
    t[b'"' as usize] = true;
    t
};

/// the streaming CSV reader of packages/gtfs/src/csv.ts (CsvParser), on bytes, a row at a time
/// in one buffer
struct Csv {
    buf: Vec<u8>,
    ends: Vec<usize>,
    quoted: bool,
    in_quotes: bool,
    quote_pending: bool,
    /// BOMs dropped at the start (the TextDecoder's and CsvParser's own), 2: done
    start: usize,
}

impl Csv {
    fn new() -> Self {
        Csv {
            buf: Vec::new(),
            ends: Vec::new(),
            quoted: false,
            in_quotes: false,
            quote_pending: false,
            start: 0,
        }
    }

    fn field_empty(&self) -> bool {
        self.buf.len() == self.ends.last().copied().unwrap_or(0)
    }

    fn push(&mut self, mut s: &[u8], on_row: &mut impl FnMut(&Row)) {
        // a leading BOM: dropped by the TextDecoder, a second one by CsvParser
        while self.start < 2 && s.starts_with(b"\xEF\xBB\xBF") {
            s = &s[3..];
            self.start += 1;
        }
        if !s.is_empty() {
            self.start = 2;
        }
        let n = s.len();
        let mut i = 0;
        while i < n {
            if self.in_quotes {
                if self.quote_pending {
                    self.quote_pending = false;
                    if s[i] == b'"' {
                        // escaped quote: keep one
                        self.buf.push(b'"');
                        i += 1;
                        continue;
                    }
                    // the previous byte was the closing quote
                    self.in_quotes = false;
                } else {
                    match memchr::memchr(b'"', &s[i..]) {
                        Some(k) => {
                            self.buf.extend_from_slice(&s[i..i + k]);
                            self.quote_pending = true;
                            i += k + 1;
                            continue;
                        }
                        None => {
                            self.buf.extend_from_slice(&s[i..]);
                            return;
                        }
                    }
                }
            }
            let mut j = i;
            while j < n && !SPECIAL[s[j] as usize] {
                j += 1;
            }
            self.buf.extend_from_slice(&s[i..j]);
            if j == n {
                return;
            }
            match s[j] {
                b',' => self.end_field(),
                b'\n' => self.end_row(on_row),
                b'"' => {
                    // a quote opens a quoted field only at its start
                    if self.field_empty() && !self.quoted {
                        self.in_quotes = true;
                        self.quoted = true;
                    } else {
                        self.buf.push(b'"');
                    }
                }
                _ => {} // \r: dropped
            }
            i = j + 1;
        }
    }

    fn end(&mut self, on_row: &mut impl FnMut(&Row)) {
        if self.in_quotes && self.quote_pending {
            self.in_quotes = false;
        }
        if !self.field_empty() || !self.ends.is_empty() {
            self.end_row(on_row);
        }
    }

    fn end_field(&mut self) {
        self.ends.push(self.buf.len());
        self.quoted = false;
    }

    fn end_row(&mut self, on_row: &mut impl FnMut(&Row)) {
        self.end_field();
        // a blank line: one empty field
        if !(self.ends.len() == 1 && self.ends[0] == 0) {
            on_row(&Row {
                buf: &self.buf,
                ends: &self.ends,
            });
        }
        self.buf.clear();
        self.ends.clear();
    }
}

/// a CSV field, quoted when needed
fn cell(v: &str, out: &mut Vec<u8>) {
    if v.bytes().any(|b| matches!(b, b'"' | b',' | b'\n' | b'\r')) {
        out.push(b'"');
        out.extend_from_slice(v.replace('"', "\"\"").as_bytes());
        out.push(b'"');
    } else {
        out.extend_from_slice(v.as_bytes());
    }
}

/// a CSV line of the fields
fn line(fields: &[String]) -> Vec<u8> {
    let mut out = Vec::with_capacity(fields.iter().map(|f| f.len() + 1).sum::<usize>() + 1);
    for (i, f) in fields.iter().enumerate() {
        if i > 0 {
            out.push(b',');
        }
        cell(f, &mut out);
    }
    out.push(b'\n');
    out
}

/// JavaScript's whitespace (String.prototype.trim): Unicode Zs, the ASCII controls, LS, PS, BOM
fn js_space(c: char) -> bool {
    matches!(
        c,
        '\u{9}'..='\u{D}'
            | ' '
            | '\u{A0}'
            | '\u{1680}'
            | '\u{2000}'..='\u{200A}'
            | '\u{2028}'
            | '\u{2029}'
            | '\u{202F}'
            | '\u{205F}'
            | '\u{3000}'
            | '\u{FEFF}'
    )
}

fn js_trim(s: &str) -> &str {
    s.trim_matches(js_space)
}

/// JavaScript's Number(text): trimmed, "" → 0, decimal or 0x/0o/0b literals, else NaN
fn js_number(s: &str) -> f64 {
    let t = js_trim(s);
    if t.is_empty() {
        return 0.0;
    }
    for (p, radix) in [("0x", 16), ("0X", 16), ("0o", 8), ("0O", 8), ("0b", 2), ("0B", 2)] {
        if let Some(d) = t.strip_prefix(p) {
            return if !d.is_empty() && d.chars().all(|c| c.is_digit(radix)) {
                d.chars().fold(0.0, |n, c| {
                    n * f64::from(radix) + f64::from(c.to_digit(radix).unwrap())
                })
            } else {
                f64::NAN
            };
        }
    }
    let body = t.strip_prefix(['+', '-']).unwrap_or(t);
    if body == "Infinity" {
        return if t.starts_with('-') {
            f64::NEG_INFINITY
        } else {
            f64::INFINITY
        };
    }
    // a decimal literal: digits, an optional fraction, an optional exponent
    let b = body.as_bytes();
    let mut i = 0;
    let digits = |i: &mut usize| {
        let s = *i;
        while *i < b.len() && b[*i].is_ascii_digit() {
            *i += 1;
        }
        *i > s
    };
    let int = digits(&mut i);
    let mut frac = false;
    if i < b.len() && b[i] == b'.' {
        i += 1;
        frac = digits(&mut i);
    }
    if !int && !frac {
        return f64::NAN;
    }
    if i < b.len() && (b[i] == b'e' || b[i] == b'E') {
        i += 1;
        if i < b.len() && (b[i] == b'+' || b[i] == b'-') {
            i += 1;
        }
        if !digits(&mut i) {
            return f64::NAN;
        }
    }
    if i != b.len() {
        return f64::NAN;
    }
    t.parse().unwrap_or(f64::NAN)
}

fn is_rail(t: &str) -> bool {
    let n = js_number(t);
    t == "2" || (100.0..=117.0).contains(&n)
}

/// the id columns --prefix changes (stop ids stay: the feeds share them)
const PREFIXED: [&str; 5] = ["route_id", "trip_id", "service_id", "shape_id", "agency_id"];

fn prefix_ids(prefix: &str, raw: Vec<String>, header: &[String]) -> Vec<String> {
    raw.into_iter()
        .enumerate()
        .map(|(i, v)| {
            if !v.is_empty() && header.get(i).is_some_and(|h| PREFIXED.contains(&h.as_str())) {
                format!("{prefix}{v}")
            } else {
                v
            }
        })
        .collect()
}

/// Sweden (Samtrafiken): the train number is in `samtrafiken_internal_trip_number` where
/// trip_short_name is empty (db:build drops the extra column): copied into trip_short_name
fn trip_number(mut raw: Vec<String>, header: &[String]) -> Vec<String> {
    let own = header.iter().position(|h| h == "trip_short_name");
    let nr = header
        .iter()
        .position(|h| h == "samtrafiken_internal_trip_number");
    let (Some(own), Some(nr)) = (own, nr) else {
        return raw;
    };
    if raw.get(own).is_some_and(|v| !js_trim(v).is_empty()) {
        return raw;
    }
    let Some(n) = raw
        .get(nr)
        .map(|v| js_trim(v).to_string())
        .filter(|v| !v.is_empty())
    else {
        return raw;
    };
    if raw.len() <= own {
        // the array's holes come out as empty fields
        raw.resize(own + 1, String::new());
    }
    raw[own] = n;
    raw
}

/// the records of an entry: the header, then each row with its fields by column
struct Table {
    header: Option<Vec<String>>,
    idx: FxHashMap<String, usize>,
}

impl Table {
    fn get<'a>(&self, row: &'a Row, col: &str) -> Cow<'a, str> {
        self.idx
            .get(col)
            .and_then(|&i| row.field(i))
            .map_or(Cow::Borrowed(""), text)
    }
}

/// reads the zip entry `name` (if there is one) record by record
fn read_entry(
    zip: &mut zip::ZipArchive<File>,
    name: &str,
    mut on_row: impl FnMut(&Table, &Row),
) -> Option<Table> {
    let mut f = zip.by_name(name).ok()?;
    let mut t = Table {
        header: None,
        idx: FxHashMap::default(),
    };
    let mut csv = Csv::new();
    let mut buf = vec![0u8; 1 << 20];
    let mut emit = |row: &Row| {
        if t.header.is_none() {
            let h = row.strings();
            t.idx = h.iter().enumerate().map(|(i, c)| (c.clone(), i)).collect();
            t.header = Some(h);
            return;
        }
        on_row(&t, row);
    };
    loop {
        let n = f.read(&mut buf).expect("reading the zip");
        if n == 0 {
            break;
        }
        csv.push(&buf[..n], &mut emit);
    }
    csv.end(&mut emit);
    Some(t)
}

/// a file of the extract, created with its first row
struct Out {
    path: PathBuf,
    w: Option<BufWriter<File>>,
    n: usize,
}

impl Out {
    fn new(dir: &Path, name: &str) -> Self {
        Out {
            path: dir.join(name),
            w: None,
            n: 0,
        }
    }
    fn write(&mut self, header: &[String], row: &[String]) {
        let w = self.w.get_or_insert_with(|| {
            let mut w = BufWriter::with_capacity(1 << 20, File::create(&self.path).expect("creating a file"));
            w.write_all(&line(header)).expect("writing");
            w
        });
        w.write_all(&line(row)).expect("writing");
        self.n += 1;
    }
    /// a file written once the header is known, without rows: only the header (pass 1's routes)
    fn header_only(&mut self, header: &[String]) {
        if self.w.is_none() {
            let mut w = BufWriter::new(File::create(&self.path).expect("creating a file"));
            w.write_all(&line(header)).expect("writing");
            self.w = Some(w);
        }
    }
    fn finish(mut self) -> usize {
        if let Some(w) = self.w.as_mut() {
            w.flush().expect("writing");
        }
        self.n
    }
}

fn main() {
    let t0 = Instant::now();
    let mut lines = FxHashSet::default();
    let mut prefix: Option<String> = None;
    let mut pos = Vec::new();
    for a in std::env::args().skip(1).filter(|a| a != "--") {
        if let Some(v) = a.strip_prefix("--lines=") {
            lines.extend(v.split(',').filter(|s| !s.is_empty()).map(str::to_string));
        } else if let Some(v) = a.strip_prefix("--prefix=") {
            prefix = Some(v.to_string()).filter(|p| !p.is_empty());
        } else {
            pos.push(a);
        }
    }
    let [zip_path, out_dir] = pos.as_slice() else {
        eprintln!("usage: gtfs:rail [--lines=STB,BB] [--prefix=p:] <feed.zip> <out dir>");
        std::process::exit(1);
    };
    let out = std::path::absolute(out_dir).expect("out dir");
    let _ = std::fs::remove_dir_all(&out);
    std::fs::create_dir_all(&out).expect("creating the out dir");
    let mut zip =
        zip::ZipArchive::new(File::open(zip_path).expect("opening the zip")).expect("reading the zip");
    let pre = |raw: Vec<String>, h: &[String]| match &prefix {
        Some(p) => prefix_ids(p, raw, h),
        None => raw,
    };
    let secs = || format!("{:.1} s", t0.elapsed().as_secs_f64());

    // pass 1: rail routes and their trips
    let mut routes = FxHashSet::default();
    let mut agencies = FxHashSet::default();
    let mut trips = FxHashSet::default();
    let mut services = FxHashSet::default();
    let mut shapes = FxHashSet::default();
    let mut route_rows = Vec::new();
    let route_table = read_entry(&mut zip, "routes.txt", |t, raw| {
        if !is_rail(&t.get(raw, "route_type")) && !lines.contains(&*t.get(raw, "route_short_name")) {
            return;
        }
        routes.insert(t.get(raw, "route_id").into_owned());
        agencies.insert(t.get(raw, "agency_id").into_owned());
        route_rows.push(raw.strings());
    });
    let mut trip_out = Out::new(&out, "trips.txt");
    let trip_table = read_entry(&mut zip, "trips.txt", |t, raw| {
        let h = t.header.as_deref().unwrap_or_default();
        if !routes.contains(&*t.get(raw, "route_id")) {
            // the file starts with the first row read, kept or not (as the TS did)
            if trip_out.w.is_none() {
                trip_out.header_only(h);
            }
            return;
        }
        trips.insert(t.get(raw, "trip_id").into_owned());
        services.insert(t.get(raw, "service_id").into_owned());
        let shape = t.get(raw, "shape_id");
        if !shape.is_empty() {
            shapes.insert(shape.to_string());
        }
        let row = pre(trip_number(raw.strings(), h), h);
        trip_out.write(h, &row);
    });
    let n = trip_out.finish();
    if trip_table.is_some() {
        println!("rail: trips.txt: {n} rows");
    }
    let route_header = route_table.and_then(|t| t.header).unwrap_or_default();
    {
        let mut w = BufWriter::new(File::create(out.join("routes.txt")).expect("routes.txt"));
        w.write_all(&line(&route_header)).expect("writing");
        for r in route_rows {
            w.write_all(&line(&pre(r, &route_header))).expect("writing");
        }
        w.flush().expect("writing");
    }
    println!(
        "rail: {} routes, {} trips, {} services ({})",
        routes.len(),
        trips.len(),
        services.len(),
        secs()
    );

    // pass 2: everything that hangs off them; stops are buffered to add the parents of used ones
    let mut used_stops = FxHashSet::default();
    type Keep<'a> = Box<dyn Fn(&Table, &Row) -> bool + 'a>;
    let files: [(&str, Keep, bool); 5] = [
        (
            "agency.txt",
            Box::new(|t, r| agencies.contains(&*t.get(r, "agency_id"))),
            true,
        ),
        (
            "calendar.txt",
            Box::new(|t, r| services.contains(&*t.get(r, "service_id"))),
            true,
        ),
        (
            "calendar_dates.txt",
            Box::new(|t, r| services.contains(&*t.get(r, "service_id"))),
            true,
        ),
        ("feed_info.txt", Box::new(|_, _| true), false),
        (
            "shapes.txt",
            Box::new(|t, r| shapes.contains(&*t.get(r, "shape_id"))),
            true,
        ),
    ];
    for (name, keep, edit) in files {
        let mut o = Out::new(&out, name);
        let table = read_entry(&mut zip, name, |t, raw| {
            let h = t.header.as_deref().unwrap_or_default();
            if !keep(t, raw) {
                if o.w.is_none() {
                    o.header_only(h);
                }
                return;
            }
            let row = if edit {
                pre(raw.strings(), h)
            } else {
                raw.strings()
            };
            o.write(h, &row);
        });
        let n = o.finish();
        if table.is_some() {
            println!("rail: {name}: {n} rows");
        }
    }
    {
        let mut o = Out::new(&out, "stop_times.txt");
        let table = read_entry(&mut zip, "stop_times.txt", |t, raw| {
            let h = t.header.as_deref().unwrap_or_default();
            if !trips.contains(&*t.get(raw, "trip_id")) {
                if o.w.is_none() {
                    o.header_only(h);
                }
                return;
            }
            used_stops.insert(t.get(raw, "stop_id").into_owned());
            o.write(h, &pre(raw.strings(), h));
        });
        let n = o.finish();
        if table.is_some() {
            println!("rail: stop_times.txt: {n} rows");
        }
    }
    let mut stop_rows: IndexMap<String, (String, Vec<String>)> = IndexMap::new();
    let stop_table = read_entry(&mut zip, "stops.txt", |t, raw| {
        let id = t.get(raw, "stop_id").into_owned();
        let parent = t.get(raw, "parent_station").into_owned();
        stop_rows.insert(id, (parent, raw.strings()));
    });
    let mut keep = FxHashSet::default();
    for id in &used_stops {
        let mut s = Some(id.as_str());
        while let Some(x) = s.filter(|x| !x.is_empty() && !keep.contains(*x)) {
            keep.insert(x.to_string());
            s = stop_rows.get(x).map(|(p, _)| p.as_str());
        }
    }
    let mut w = BufWriter::new(File::create(out.join("stops.txt")).expect("stops.txt"));
    w.write_all(&line(&stop_table.and_then(|t| t.header).unwrap_or_default()))
        .expect("writing");
    for (id, (_, raw)) in &stop_rows {
        if keep.contains(id) {
            w.write_all(&line(raw)).expect("writing");
        }
    }
    w.flush().expect("writing");
    println!(
        "rail: stops.txt: {} of {} stops; done in {}",
        keep.len(),
        stop_rows.len(),
        secs()
    );
}
