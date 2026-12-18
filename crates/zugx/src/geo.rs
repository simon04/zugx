//! Geometry as the TypeScript build computed it (packages/vzg/src/lines.ts, ported to vzg::lines). `libm` (musl's, from fdlibm) for sin, cos
//! and asin: closest to V8 (sin matches bit for bit; cos and asin differ in the last bit for
//! ~1.5 % of inputs), so outputs rounded to a few digits match all but very rarely.

/// mean Earth radius (km)
const R: f64 = 6371.0088;

pub type Coord = [f64; 2];

/// great-circle distance in km (haversine)
pub fn dist_km(a: Coord, b: Coord) -> f64 {
    let to_rad = std::f64::consts::PI / 180.0;
    let d_lat = (b[0] - a[0]) * to_rad;
    let d_lon = (b[1] - a[1]) * to_rad;
    let s_lat = libm::sin(d_lat / 2.0);
    let s_lon = libm::sin(d_lon / 2.0);
    let h = s_lat * s_lat + libm::cos(a[0] * to_rad) * libm::cos(b[0] * to_rad) * (s_lon * s_lon);
    2.0 * R * libm::asin(h.sqrt().min(1.0))
}
