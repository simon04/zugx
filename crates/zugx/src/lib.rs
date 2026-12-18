//! zugx's native data build tools: helpers shared by the binaries (src/bin).

pub mod country;
pub mod geo;
pub mod js;
pub mod json;
pub mod pbf;
pub mod toml_out;
pub mod vzg;

use std::time::{Instant, SystemTime, UNIX_EPOCH};

/// `YYYY-MM-DD` of a Unix time (UTC), as JavaScript's `toISOString().slice(0, 10)`
pub fn iso_date(unix_seconds: i64) -> String {
    // days → civil date (H. Hinnant, http://howardhinnant.github.io/date_algorithms.html)
    let z = unix_seconds.div_euclid(86_400) + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + i64::from(m <= 2);
    format!("{y:04}-{m:02}-{d:02}")
}

/// today (UTC) as `YYYY-MM-DD`
pub fn today() -> String {
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_secs());
    iso_date(i64::try_from(now).unwrap_or(0))
}

/// JavaScript's `Math.round` (halves toward +∞)
pub fn js_round(x: f64) -> f64 {
    let f = x.floor();
    if x - f >= 0.5 { f + 1.0 } else { f }
}

/// a coordinate rounded to 7 decimals as the TypeScript scripts did: `Math.round(x * 1e7) / 1e7`
pub fn round7(x: f64) -> f64 {
    js_round(x * 1e7) / 1e7
}

/// elapsed time since a start, as the scripts log it ("12.3 s")
pub fn lap(t0: Instant) -> String {
    format!("{:.1} s", t0.elapsed().as_secs_f64())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dates() {
        assert_eq!(iso_date(0), "1970-01-01");
        assert_eq!(iso_date(1_766_016_000), "2025-12-18");
        assert_eq!(iso_date(951_782_400), "2000-02-29");
    }

    #[test]
    fn rounding_like_javascript() {
        assert_eq!(js_round(2.5), 3.0);
        assert_eq!(js_round(-2.5), -2.0);
        assert_eq!(js_round(-2.6), -3.0);
        assert_eq!(round7(47.123_456_75), 47.123_456_8);
    }
}
