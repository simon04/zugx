//! OSM PBF, decoded in parallel but handed on in file order: blocks are read in chunks, each
//! chunk's blocks are mapped on all cores (`map`), the results consumed one by one in file order
//! (`consume`) — the same order as the TypeScript reader (packages/vzg/src/pbf.ts), so outputs
//! stay byte-identical.

use std::path::Path;

use osmpbf::{BlobDecode, BlobReader, BlobType, PrimitiveBlock};
use rayon::prelude::*;

/// blocks decoded at a time (a block holds 8,000 elements; ~64 MB of decoded blocks per chunk)
const CHUNK: usize = 256;

/// The file's data blocks: `map` per block in parallel, `consume` its results in file order;
/// `header` gets the osmosis_replication_timestamp (seconds) of the header block, if any.
pub fn blocks<T: Send>(
    path: &Path,
    mut header: impl FnMut(Option<i64>),
    map: impl Fn(&PrimitiveBlock) -> T + Sync,
    mut consume: impl FnMut(T),
) {
    let mut reader = BlobReader::from_path(path).unwrap_or_else(|e| panic!("{}: {e}", path.display()));
    loop {
        let chunk: Vec<_> = reader
            .by_ref()
            .take(CHUNK)
            .map(|b| b.expect("PBF blob"))
            .collect();
        if chunk.is_empty() {
            break;
        }
        let out: Vec<Option<T>> = chunk
            .par_iter()
            .map(|blob| match blob.decode().expect("PBF block") {
                BlobDecode::OsmData(block) => Some(map(&block)),
                BlobDecode::OsmHeader(_) | BlobDecode::Unknown(_) => None,
            })
            .collect();
        for blob in chunk.iter().filter(|b| b.get_type() == BlobType::OsmHeader) {
            header(
                blob.to_headerblock()
                    .expect("PBF header")
                    .osmosis_replication_timestamp(),
            );
        }
        out.into_iter().flatten().for_each(&mut consume);
    }
}

/// a node's coordinate in degrees as the TypeScript reader computed it: `(offset + granularity ×
/// value) × 1e-9`
pub fn degrees(nano: i64) -> f64 {
    #[allow(clippy::cast_precision_loss)]
    let n = nano as f64;
    n * 1e-9
}
