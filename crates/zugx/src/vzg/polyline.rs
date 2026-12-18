//! Geometry helpers for the line maps (packages/vzg/src/geo.ts): Douglas–Peucker simplification
//! and Google polyline encoding (1e5).

use super::Coord;
use crate::js;

/// Douglas–Peucker in metres (local equirectangular projection)
pub fn simplify(pts: &[Coord], tol_m: f64) -> Vec<Coord> {
    if pts.len() < 3 {
        return pts.to_vec();
    }
    let lat0 = (pts[0][0] * std::f64::consts::PI) / 180.0;
    let c = libm::cos(lat0);
    let xy: Vec<(f64, f64)> = pts
        .iter()
        .map(|p| (p[1] * 111320.0 * c, p[0] * 110540.0))
        .collect();
    let mut keep = vec![false; pts.len()];
    keep[0] = true;
    keep[pts.len() - 1] = true;
    let mut stack = vec![(0usize, pts.len() - 1)];
    while let Some((a, b)) = stack.pop() {
        let (ax, ay) = xy[a];
        let (bx, by) = xy[b];
        let dx = bx - ax;
        let dy = by - ay;
        let len = js::hypot(&[dx, dy]);
        let len = if len == 0.0 || len.is_nan() { 1.0 } else { len };
        let mut best = None;
        let mut dmax = tol_m;
        for (i, &(px, py)) in xy.iter().enumerate().take(b).skip(a + 1) {
            let d = (dy * px - dx * py + bx * ay - by * ax).abs() / len;
            if d > dmax {
                dmax = d;
                best = Some(i);
            }
        }
        if let Some(i) = best {
            keep[i] = true;
            stack.push((a, i));
            stack.push((i, b));
        }
    }
    pts.iter()
        .zip(keep)
        .filter(|(_, k)| *k)
        .map(|(p, _)| *p)
        .collect()
}

/// Google encoded polyline, precision 1e5
pub fn encode(pts: &[Coord]) -> String {
    let mut out = String::new();
    let mut enc = |v: i32| {
        let mut n = if v < 0 {
            !(v.wrapping_shl(1))
        } else {
            v.wrapping_shl(1)
        };
        while n >= 0x20 {
            out.push(char::from_u32(((0x20 | (n & 0x1f)) + 63) as u32).unwrap());
            n >>= 5;
        }
        out.push(char::from_u32((n + 63) as u32).unwrap());
    };
    let (mut p_lat, mut p_lon) = (0i32, 0i32);
    for p in pts {
        let lat = crate::js_round(p[0] * 1e5) as i32;
        let lon = crate::js_round(p[1] * 1e5) as i32;
        enc(lat.wrapping_sub(p_lat));
        enc(lon.wrapping_sub(p_lon));
        p_lat = lat;
        p_lon = lon;
    }
    out
}

pub fn decode(s: &str) -> Vec<Coord> {
    let b = s.as_bytes();
    let mut out = Vec::new();
    let mut i = 0;
    let (mut lat, mut lon) = (0i32, 0i32);
    let next = |i: &mut usize| {
        let mut r: i32 = 0;
        let mut shift: u32 = 0;
        loop {
            let c = b[*i] as i32 - 63;
            *i += 1;
            r |= (c & 0x1f).wrapping_shl(shift);
            shift += 5;
            if c < 0x20 {
                break;
            }
        }
        if r & 1 != 0 { !(r >> 1) } else { r >> 1 }
    };
    while i < b.len() {
        lat = lat.wrapping_add(next(&mut i));
        lon = lon.wrapping_add(next(&mut i));
        out.push([lat as f64 / 1e5, lon as f64 / 1e5]);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trip() {
        let pts = [[38.5, -120.2], [40.7, -120.95], [43.252, -126.453]];
        let s = encode(&pts);
        assert_eq!(s, "_p~iF~ps|U_ulLnnqC_mqNvxq`@");
        assert_eq!(decode(&s), pts);
    }
}
