//! JSON written byte for byte as JavaScript's `JSON.stringify`: numbers as ECMAScript prints them
//! (`47`, not `47.0`), object keys in JavaScript's enumeration order.

/// a JSON string literal (JSON.stringify and serde_json escape the same characters)
pub fn string(out: &mut String, s: &str) {
    out.push_str(&serde_json::to_string(s).expect("string"));
}

/// a number as ECMAScript's Number::toString
pub fn number(out: &mut String, x: f64) {
    out.push_str(ryu_js::Buffer::new().format(x));
}

pub fn int(out: &mut String, x: i64) {
    out.push_str(&x.to_string());
}

/// an integer-like key that JavaScript enumerates first, ascending ("array index": 0 … 2³²−2)
pub fn array_index(k: &str) -> Option<u32> {
    if k.is_empty() || (k.len() > 1 && k.starts_with('0')) || !k.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    k.parse::<u32>().ok().filter(|&i| i != u32::MAX)
}

/// key/value pairs as a JavaScript object built from them in order would hold them: a repeated
/// key keeps its first place with the last value; array-index keys first, ascending
pub fn js_object<'a>(pairs: impl IntoIterator<Item = (&'a str, &'a str)>) -> Vec<(&'a str, &'a str)> {
    let mut out: Vec<(&str, &str)> = Vec::new();
    for (k, v) in pairs {
        match out.iter_mut().find(|(ok, _)| *ok == k) {
            Some(e) => e.1 = v,
            None => out.push((k, v)),
        }
    }
    let (mut idx, rest): (Vec<_>, Vec<_>) = out.into_iter().partition(|(k, _)| array_index(k).is_some());
    idx.sort_by_key(|(k, _)| array_index(k));
    idx.extend(rest);
    idx
}

/// an object of string values, in the given order
pub fn string_object<K: AsRef<str>, V: AsRef<str>>(out: &mut String, pairs: &[(K, V)]) {
    out.push('{');
    for (i, (k, v)) in pairs.iter().enumerate() {
        if i > 0 {
            out.push(',');
        }
        string(out, k.as_ref());
        out.push(':');
        string(out, v.as_ref());
    }
    out.push('}');
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn numbers_as_javascript() {
        let mut s = String::new();
        number(&mut s, 47.0);
        s.push(' ');
        number(&mut s, 55.963_057_3);
        s.push(' ');
        number(&mut s, -0.000_000_1);
        assert_eq!(s, "47 55.9630573 -1e-7");
    }

    #[test]
    fn object_order() {
        let o = js_object([("b", "1"), ("10", "x"), ("a", "2"), ("2", "y"), ("b", "3")]);
        assert_eq!(o, vec![("2", "y"), ("10", "x"), ("b", "3"), ("a", "2")]);
        assert_eq!(array_index("01"), None);
        assert_eq!(array_index("4294967295"), None);
    }
}
