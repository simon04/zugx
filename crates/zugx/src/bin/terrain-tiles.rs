//! Terrain heights of Mapterhorn's Terrarium-encoded WebP tiles, for vzg:elevation
//! (packages/vzg/scripts/elevation.ts), which starts it once and asks for tile after tile: a tile
//! path per line on stdin; per path on stdout a u32 (little endian) count of heights, then the
//! heights as f32 (little endian), row by row: (R·256 + G + B/256) − 32768 m. A count of 0: the
//! tile couldn't be read.
use std::io::{BufRead, BufReader, Cursor, Write};

fn heights(path: &str) -> Option<Vec<f32>> {
    let data = std::fs::read(path).ok()?;
    let mut dec = image_webp::WebPDecoder::new(Cursor::new(data)).ok()?;
    let channels = if dec.has_alpha() { 4 } else { 3 };
    let mut px = vec![0u8; dec.output_buffer_size()?];
    dec.read_image(&mut px).ok()?;
    Some(
        px.chunks_exact(channels)
            .map(|p| {
                // in f64 and in this order, then rounded to f32, as the script did it
                (f64::from(p[0]) * 256.0 + f64::from(p[1]) + f64::from(p[2]) / 256.0 - 32768.0) as f32
            })
            .collect(),
    )
}

fn main() {
    let stdin = BufReader::new(std::io::stdin());
    let mut out = std::io::BufWriter::new(std::io::stdout().lock());
    for line in stdin.lines() {
        let path = line.expect("stdin");
        let h = heights(path.trim()).unwrap_or_default();
        let n = u32::try_from(h.len()).expect("tile size");
        out.write_all(&n.to_le_bytes()).expect("stdout");
        let mut bytes = Vec::with_capacity(h.len() * 4);
        for v in &h {
            bytes.extend_from_slice(&v.to_le_bytes());
        }
        out.write_all(&bytes).expect("stdout");
        out.flush().expect("stdout");
    }
}
