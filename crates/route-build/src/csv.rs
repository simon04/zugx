//! CSV as csv-parse reads it with minotor's options (`columns: true`, `bom`, `relax_column_count`):
//! records of fields, `"` quotes with `""` inside.
use std::borrow::Cow;

/// calls `f` with every record's values of the columns `names` (None: no such column, or the
/// record is short)
pub fn records<'a>(text: &'a str, names: &[&str], mut f: impl FnMut(&[Option<&str>])) {
    let text = text.strip_prefix('\u{feff}').unwrap_or(text);
    let mut header: Option<Vec<Option<usize>>> = None;
    let mut fields: Vec<Cow<'a, str>> = Vec::new();
    let b = text.as_bytes();
    let mut i = 0;
    let n = b.len();
    while i < n {
        fields.clear();
        // one record
        loop {
            if i < n && b[i] == b'"' {
                // quoted field
                let mut s = String::new();
                i += 1;
                let mut start = i;
                loop {
                    if i >= n {
                        s.push_str(&text[start..n]);
                        break;
                    }
                    if b[i] == b'"' {
                        s.push_str(&text[start..i]);
                        if i + 1 < n && b[i + 1] == b'"' {
                            s.push('"');
                            i += 2;
                            start = i;
                            continue;
                        }
                        i += 1;
                        break;
                    }
                    i += 1;
                }
                fields.push(Cow::Owned(s));
            } else {
                let start = i;
                while i < n && b[i] != b',' && b[i] != b'\n' && b[i] != b'\r' {
                    i += 1;
                }
                fields.push(Cow::Borrowed(&text[start..i]));
            }
            if i < n && b[i] == b',' {
                i += 1;
                continue;
            }
            // end of record
            if i < n && b[i] == b'\r' {
                i += 1;
            }
            if i < n && b[i] == b'\n' {
                i += 1;
            }
            break;
        }
        // csv-parse skips nothing by default; an empty line is one empty field, which with
        // columns: true becomes a record with the first column ""
        match &header {
            None => {
                header = Some(
                    names
                        .iter()
                        .map(|n| fields.iter().position(|h| h.as_ref() == *n))
                        .collect(),
                )
            }
            Some(cols) => {
                let values: Vec<Option<&str>> = cols
                    .iter()
                    .map(|c| c.and_then(|c| fields.get(c)).map(|x| x.as_ref()))
                    .collect();
                f(&values);
            }
        }
    }
}

/// JavaScript's Number() of a field (csv-parse's cast in minotor): trimmed, "" → 0, else the
/// decimal value or NaN
pub fn number(s: &str) -> f64 {
    let t = s.trim_matches(|c: char| c.is_whitespace() || c == '\u{feff}');
    if t.is_empty() {
        return 0.0;
    }
    let ok = t
        .bytes()
        .all(|c| c.is_ascii_digit() || matches!(c, b'.' | b'-' | b'+' | b'e' | b'E'));
    if !ok {
        return f64::NAN;
    }
    t.parse::<f64>().unwrap_or(f64::NAN)
}
