//! JavaScript semantics the TypeScript scripts relied on: string trimming and number parsing,
//! `Math.hypot`, comparators, `localeCompare`, regular expressions (ECMAScript, via regress).

use std::cmp::Ordering;
use std::sync::OnceLock;

/// JavaScript's WhiteSpace and LineTerminator (String.prototype.trim, Number(), `\s`)
pub fn is_space(c: char) -> bool {
    matches!(
        c,
        '\t' | '\n' | '\u{0b}' | '\u{0c}' | '\r' | ' ' | '\u{a0}' | '\u{1680}' | '\u{2000}'
            ..='\u{200a}' | '\u{2028}' | '\u{2029}' | '\u{202f}' | '\u{205f}' | '\u{3000}' | '\u{feff}'
    )
}

/// String.prototype.trim
pub fn trim(s: &str) -> &str {
    s.trim_matches(is_space)
}

/// the longest prefix of `s` that is a decimal literal (StrUnsignedDecimalLiteral with sign)
fn decimal_prefix(s: &str) -> usize {
    let b = s.as_bytes();
    let mut i = 0;
    if i < b.len() && (b[i] == b'+' || b[i] == b'-') {
        i += 1;
    }
    let int_start = i;
    while i < b.len() && b[i].is_ascii_digit() {
        i += 1;
    }
    let mut digits = i > int_start;
    if i < b.len() && b[i] == b'.' {
        let f = i + 1;
        let mut j = f;
        while j < b.len() && b[j].is_ascii_digit() {
            j += 1;
        }
        if j > f || digits {
            digits = true;
            i = j;
        }
    }
    if !digits {
        return 0;
    }
    if i < b.len() && (b[i] == b'e' || b[i] == b'E') {
        let mut j = i + 1;
        if j < b.len() && (b[j] == b'+' || b[j] == b'-') {
            j += 1;
        }
        let e = j;
        while j < b.len() && b[j].is_ascii_digit() {
            j += 1;
        }
        if j > e {
            i = j;
        }
    }
    i
}

fn parse_decimal(s: &str) -> f64 {
    // Rust wants a digit before "." and none of "+" (it accepts both, but be explicit)
    let t = s.strip_prefix('+').unwrap_or(s);
    let (neg, t) = match t.strip_prefix('-') {
        Some(r) => (true, r),
        None => (false, t),
    };
    let t = if t.starts_with('.') {
        format!("0{t}")
    } else {
        t.to_string()
    };
    let t = t.strip_suffix('.').map(str::to_string).unwrap_or(t);
    let t = t.replace(".e", "e").replace(".E", "E");
    let x: f64 = t.parse().unwrap_or(f64::NAN);
    if neg { -x } else { x }
}

/// Number(string)
pub fn number(s: &str) -> f64 {
    let s = trim(s);
    if s.is_empty() {
        return 0.0;
    }
    for (p, radix) in [("0x", 16), ("0X", 16), ("0o", 8), ("0O", 8), ("0b", 2), ("0B", 2)] {
        if let Some(d) = s.strip_prefix(p) {
            if d.is_empty() || !d.chars().all(|c| c.is_digit(radix)) {
                return f64::NAN;
            }
            return d
                .chars()
                .fold(0.0, |a, c| a * radix as f64 + c.to_digit(radix).unwrap() as f64);
        }
    }
    match s {
        "Infinity" | "+Infinity" => return f64::INFINITY,
        "-Infinity" => return f64::NEG_INFINITY,
        _ => {}
    }
    if decimal_prefix(s) == s.len() {
        parse_decimal(s)
    } else {
        f64::NAN
    }
}

/// Number.parseFloat
pub fn parse_float(s: &str) -> f64 {
    let s = s.trim_start_matches(is_space);
    for (p, v) in [
        ("Infinity", f64::INFINITY),
        ("+Infinity", f64::INFINITY),
        ("-Infinity", f64::NEG_INFINITY),
    ] {
        if s.starts_with(p) {
            return v;
        }
    }
    let n = decimal_prefix(s);
    if n == 0 { f64::NAN } else { parse_decimal(&s[..n]) }
}

/// Number.parseInt(s, 10)
pub fn parse_int10(s: &str) -> f64 {
    let s = s.trim_start_matches(is_space);
    let (neg, s) = match s.as_bytes().first() {
        Some(b'-') => (true, &s[1..]),
        Some(b'+') => (false, &s[1..]),
        _ => (false, s),
    };
    let n = s.bytes().take_while(u8::is_ascii_digit).count();
    if n == 0 {
        return f64::NAN;
    }
    let x: f64 = s[..n].parse().unwrap();
    if neg { -x } else { x }
}

/// Math.hypot as V8 computes it (scaled by the largest, Kahan-compensated sum)
pub fn hypot(xs: &[f64]) -> f64 {
    let mut max = 0.0f64;
    for &x in xs {
        let a = x.abs();
        if a.is_nan() {
            return f64::NAN;
        }
        if a > max {
            max = a;
        }
    }
    if max == f64::INFINITY {
        return max;
    }
    if max == 0.0 {
        return 0.0;
    }
    let (mut sum, mut comp) = (0.0f64, 0.0f64);
    for &x in xs {
        let n = x.abs() / max;
        let summand = n * n - comp;
        let pre = sum + summand;
        comp = (pre - sum) - summand;
        sum = pre;
    }
    sum.sqrt() * max
}

/// `Math.round(x * 10 ** d) / 10 ** d`
pub fn round_to(x: f64, d: i32) -> f64 {
    let p = 10f64.powi(d);
    crate::js_round(x * p) / p
}

/// a numeric comparator result (`a - b`) as an ordering; NaN counts as equal, as in Array.sort
pub fn ord(d: f64) -> Ordering {
    if d < 0.0 {
        Ordering::Less
    } else if d > 0.0 {
        Ordering::Greater
    } else {
        Ordering::Equal
    }
}

/// String.prototype.localeCompare (ICU root collation, as Node's)
pub fn locale_compare(a: &str, b: &str) -> Ordering {
    static C: OnceLock<icu_collator::CollatorBorrowed<'static>> = OnceLock::new();
    C.get_or_init(|| {
        icu_collator::Collator::try_new(Default::default(), Default::default()).expect("collator")
    })
    .compare(a, b)
}

/// an ECMAScript regular expression
pub struct Re(regress::Regex);

impl Re {
    pub fn new(pattern: &str, flags: &str) -> Re {
        Re(regress::Regex::with_flags(pattern, flags).unwrap_or_else(|e| panic!("/{pattern}/: {e}")))
    }
    pub fn test(&self, s: &str) -> bool {
        self.0.find(s).is_some()
    }
    /// `s.replace(/re/g, with)` (no `$` patterns)
    pub fn replace_all(&self, s: &str, with: &str) -> String {
        let mut out = String::with_capacity(s.len());
        let mut last = 0;
        for m in self.0.find_iter(s) {
            let r = m.range();
            out.push_str(&s[last..r.start]);
            out.push_str(with);
            last = r.end;
        }
        out.push_str(&s[last..]);
        out
    }
}

/// `(Math.imul(h, 31) + code point) >>> 0` over a string, in base 36
pub fn hash36(s: &str) -> String {
    let mut h: u32 = 0;
    for c in s.chars() {
        h = h.wrapping_mul(31).wrapping_add(c as u32);
    }
    let mut digits = Vec::new();
    loop {
        digits.push(std::char::from_digit(h % 36, 36).unwrap());
        h /= 36;
        if h == 0 {
            break;
        }
    }
    digits.iter().rev().collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn numbers() {
        assert_eq!(number(" 35.129 "), 35.129);
        assert_eq!(number(""), 0.0);
        assert_eq!(number(".5"), 0.5);
        assert_eq!(number("5."), 5.0);
        assert_eq!(number("1e3"), 1000.0);
        assert_eq!(number("0x10"), 16.0);
        assert!(number("1,5").is_nan());
        assert!(number("inf").is_nan());
        assert_eq!(number("-Infinity"), f64::NEG_INFINITY);
        assert_eq!(parse_float("582 m"), 582.0);
        assert_eq!(parse_float("5.e"), 5.0);
        assert!(parse_float("m").is_nan());
        assert_eq!(parse_int10("2 (baseline)"), 2.0);
        assert!(parse_int10("x").is_nan());
    }

    #[test]
    fn hypot_and_round() {
        assert_eq!(hypot(&[3.0, 4.0]), 5.0);
        assert_eq!(round_to(1.2345, 3), 1.235);
        assert_eq!(round_to(-0.5, 0), -0.0);
    }

    #[test]
    fn regex_and_hash() {
        let re = Re::new(r"[^\p{L}\p{N}]+", "gu");
        assert_eq!(re.replace_all("a–b c", " "), "a b c");
        assert!(Re::new("brücke", "i").test("Brücke"));
        assert_eq!(hash36("абв"), {
            let mut h: u32 = 0;
            for c in "абв".chars() {
                h = h.wrapping_mul(31).wrapping_add(c as u32);
            }
            let mut n = h;
            let mut s = String::new();
            while n > 0 {
                s.insert(0, std::char::from_digit(n % 36, 36).unwrap());
                n /= 36;
            }
            s
        });
        assert_eq!(locale_compare("a", "B"), Ordering::Less);
    }
}
