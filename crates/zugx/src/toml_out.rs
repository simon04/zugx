//! TOML written byte for byte as packages/toml's `toToml`: records one per line, rows one per
//! line, the rest as `[table]` / `[[array.of.tables]]` sections; `null` as `""`.

use crate::json;

/// a data value as the TypeScript writer saw it (objects keep their key order)
#[derive(Clone, Debug, PartialEq)]
pub enum Value {
    Null,
    Str(String),
    Num(f64),
    Bool(bool),
    Arr(Vec<Value>),
    Obj(Vec<(String, Value)>),
}

impl From<&str> for Value {
    fn from(s: &str) -> Self {
        Value::Str(s.to_string())
    }
}
impl From<String> for Value {
    fn from(s: String) -> Self {
        Value::Str(s)
    }
}
impl From<f64> for Value {
    fn from(x: f64) -> Self {
        Value::Num(x)
    }
}

/// an object from key/value pairs
pub fn obj<const N: usize>(pairs: [(&str, Value); N]) -> Value {
    Value::Obj(pairs.into_iter().map(|(k, v)| (k.to_string(), v)).collect())
}

fn key(k: &str) -> String {
    if !k.is_empty()
        && k.bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
    {
        k.to_string()
    } else {
        let mut s = String::new();
        json::string(&mut s, k);
        s
    }
}

fn is_obj(v: &Value) -> bool {
    matches!(v, Value::Obj(_))
}

/// inline TOML value; null → ""
fn inline(v: &Value, path: &str) -> String {
    match v {
        Value::Null => "\"\"".into(),
        Value::Str(s) => {
            assert!(
                !s.is_empty(),
                "{path}: empty string can't be stored (it means null in TOML)"
            );
            let mut o = String::new();
            json::string(&mut o, s);
            o
        }
        Value::Num(x) => {
            assert!(x.is_finite(), "{path}: non-finite number {x}");
            let mut o = String::new();
            json::number(&mut o, *x);
            o
        }
        Value::Bool(b) => b.to_string(),
        Value::Arr(a) => {
            let items: Vec<String> = a
                .iter()
                .enumerate()
                .map(|(i, x)| inline(x, &format!("{path}[{i}]")))
                .collect();
            format!("[{}]", items.join(", "))
        }
        Value::Obj(o) => {
            if o.is_empty() {
                return "{}".into();
            }
            let items: Vec<String> = o
                .iter()
                .map(|(k, x)| format!("{} = {}", key(k), inline(x, &format!("{path}.{k}"))))
                .collect();
            format!("{{ {} }}", items.join(", "))
        }
    }
}

fn has_object(v: &Value) -> bool {
    match v {
        Value::Obj(_) => true,
        Value::Arr(a) => a.iter().any(has_object),
        _ => false,
    }
}

/// written on one line: no nested tables at all, or only flat ones and short (≤ 300 UTF-16 units)
fn is_record(o: &[(String, Value)], path: &str) -> bool {
    if !o.iter().any(|(_, v)| has_object(v)) {
        return true;
    }
    let flat_nested = o.iter().all(|(_, x)| match x {
        Value::Obj(inner) => !inner.iter().any(|(_, y)| has_object(y)),
        _ => !has_object(x),
    });
    flat_nested && inline(&Value::Obj(o.to_vec()), path).encode_utf16().count() <= 300
}

fn header_line(out: &[String], h: &str) -> String {
    format!("{}{h}", if out.is_empty() { "" } else { "\n" })
}

fn table(o: &[(String, Value)], path: &[String], out: &mut Vec<String>) {
    let p = path.iter().map(|k| key(k)).collect::<Vec<_>>().join(".");
    let mut sub: Vec<(&String, &[(String, Value)])> = Vec::new();
    let mut sub_arrays: Vec<(&String, &[Value])> = Vec::new();
    let mut lines: Vec<String> = Vec::new();
    let big_flat = |m: &[(String, Value)]| m.len() > 20 && !m.iter().any(|(_, x)| has_object(x));
    for (k, v) in o {
        let here = path
            .iter()
            .chain(std::iter::once(k))
            .cloned()
            .collect::<Vec<_>>()
            .join(".");
        match v {
            Value::Obj(m) if !is_record(m, &here) => sub.push((k, m)),
            Value::Arr(a) if !a.is_empty() && a.iter().all(is_obj) => {
                let records = a.iter().enumerate().all(|(i, x)| match x {
                    Value::Obj(m) => is_record(m, &format!("{here}[{i}]")),
                    _ => false,
                });
                if records {
                    lines.push(rows(k, a, &here));
                } else {
                    sub_arrays.push((k, a));
                }
            }
            Value::Arr(a)
                if a.len() > 1
                    && a.iter().all(
                        |x| matches!(x, Value::Arr(r) if r.iter().any(|y| matches!(y, Value::Str(_)))),
                    ) =>
            {
                // rows (arrays with text, e.g. a sheet's trains in format 2): one per line
                lines.push(rows(k, a, &here));
            }
            // big flat maps (e.g. station id → name): a section with one entry per line
            Value::Obj(m) if big_flat(m) => sub.push((k, m)),
            _ => lines.push(format!("{} = {}", key(k), inline(v, &here))),
        }
    }
    if !path.is_empty() && (!lines.is_empty() || (sub.is_empty() && sub_arrays.is_empty())) {
        let h = header_line(out, &format!("[{p}]"));
        out.push(h);
    }
    out.extend(lines);
    for (k, v) in sub {
        let child: Vec<String> = path.iter().chain(std::iter::once(k)).cloned().collect();
        if big_flat(v) {
            let h = header_line(
                out,
                &format!("[{}]", child.iter().map(|x| key(x)).collect::<Vec<_>>().join(".")),
            );
            out.push(h);
            for (kk, x) in v {
                out.push(format!("{} = {}", key(kk), inline(x, &format!("{p}.{k}.{kk}"))));
            }
        } else {
            table(v, &child, out);
        }
    }
    for (k, arr) in sub_arrays {
        let child: Vec<String> = path.iter().chain(std::iter::once(k)).cloned().collect();
        let header = format!("[{}]", child.iter().map(|x| key(x)).collect::<Vec<_>>().join("."));
        for x in arr {
            let Value::Obj(m) = x else { continue };
            let mut inner: Vec<String> = Vec::new();
            table(m, &child, &mut inner);
            // the first line of `inner` is the [path] header of x; turn it into [[path]]
            match inner.iter().position(|l| l.trim() == header) {
                Some(i) => inner[i] = inner[i].replacen(&header, &format!("[{header}]"), 1),
                None => inner.insert(0, format!("[{header}]")),
            }
            let joined = inner.join("\n");
            let joined = joined.strip_prefix('\n').unwrap_or(&joined);
            let h = header_line(out, joined);
            out.push(h);
        }
    }
}

fn rows(k: &str, a: &[Value], here: &str) -> String {
    let items: Vec<String> = a
        .iter()
        .enumerate()
        .map(|(i, x)| format!("  {},", inline(x, &format!("{here}[{i}]"))))
        .collect();
    format!("{} = [\n{}\n]", key(k), items.join("\n"))
}

/// TOML text for a data object (root must be an object)
pub fn to_toml(data: &Value) -> String {
    let Value::Obj(o) = data else {
        panic!("TOML data root must be an object")
    };
    let mut out = Vec::new();
    table(o, &[], &mut out);
    format!("{}\n", out.join("\n"))
}

/// writes TOML (creating the directory) and returns the text
pub fn write_toml(path: &std::path::Path, data: &Value) -> String {
    let text = to_toml(data);
    if let Some(d) = path.parent() {
        std::fs::create_dir_all(d).expect("output directory");
    }
    std::fs::write(path, &text).unwrap_or_else(|e| panic!("{}: {e}", path.display()));
    text
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn layout() {
        let v = obj([
            ("source", "OSM".into()),
            (
                "edges",
                Value::Arr(vec![
                    Value::Arr(vec!["3".into(), 47.5.into(), 13.0.into(), 220.0.into()]),
                    Value::Arr(vec!["4".into(), 48.0.into(), 16.25.into(), 180.0.into()]),
                ]),
            ),
            (
                "lines",
                Value::Arr(vec![obj([
                    ("id", "1".into()),
                    ("km", 2.0.into()),
                    ("x", Value::Null),
                ])]),
            ),
            ("meta", obj([("a b", Value::Bool(true))])),
        ]);
        assert_eq!(
            to_toml(&v),
            "source = \"OSM\"\nedges = [\n  [\"3\", 47.5, 13, 220],\n  [\"4\", 48, 16.25, 180],\n]\nlines = [\n  { id = \"1\", km = 2, x = \"\" },\n]\nmeta = { \"a b\" = true }\n"
        );
    }
}
