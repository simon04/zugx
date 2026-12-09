/**
 * Minimal PMTiles v3 reader over HTTP range requests (https://github.com/protomaps/PMTiles,
 * spec v3): header, gzip-compressed directories, tile lookup by z/x/y. Only what the elevation
 * build needs — no writing, no other compressions.
 */
import { gunzipSync } from "node:zlib";

export interface PmHeader {
  rootOffset: number;
  rootLength: number;
  leafOffset: number;
  tileDataOffset: number;
  internalCompression: number;
  tileCompression: number;
  tileType: number;
  minZoom: number;
  maxZoom: number;
}
interface Entry {
  tileId: number;
  offset: number;
  length: number;
  runLength: number;
}

const u64 = (v: DataView, o: number) => Number(v.getBigUint64(o, true));

export function parseHeader(b: Uint8Array): PmHeader {
  if (new TextDecoder().decode(b.subarray(0, 7)) !== "PMTiles" || b[7] !== 3)
    throw new Error("not a PMTiles v3 archive");
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  return {
    rootOffset: u64(v, 8),
    rootLength: u64(v, 16),
    leafOffset: u64(v, 40),
    tileDataOffset: u64(v, 56),
    internalCompression: b[97]!,
    tileCompression: b[98]!,
    tileType: b[99]!,
    minZoom: b[100]!,
    maxZoom: b[101]!,
  };
}

function parseDirectory(b: Uint8Array): Entry[] {
  let p = 0;
  const varint = () => {
    let r = 0;
    let m = 1;
    for (;;) {
      const x = b[p++]!;
      r += (x & 0x7f) * m;
      if (x < 0x80) return r;
      m *= 128;
    }
  };
  const n = varint();
  const es: Entry[] = Array.from({ length: n }, () => ({
    tileId: 0,
    offset: 0,
    length: 0,
    runLength: 0,
  }));
  let id = 0;
  for (const e of es) e.tileId = id += varint();
  for (const e of es) e.runLength = varint();
  for (const e of es) e.length = varint();
  es.forEach((e, i) => {
    const o = varint();
    e.offset = o === 0 && i > 0 ? es[i - 1]!.offset + es[i - 1]!.length : o - 1;
  });
  return es;
}

/** Hilbert tile id of z/x/y (PMTiles v3) */
export function tileId(z: number, x: number, y: number): number {
  let acc = 0;
  for (let t = 0; t < z; t++) acc += 4 ** t;
  const n = 2 ** z;
  let d = 0;
  for (let s = n / 2; s >= 1; s /= 2) {
    const rx = (x & s) > 0 ? 1 : 0;
    const ry = (y & s) > 0 ? 1 : 0;
    d += s * s * ((3 * rx) ^ ry);
    // rotate
    if (ry === 0) {
      if (rx === 1) {
        x = s - 1 - x;
        y = s - 1 - y;
      }
      [x, y] = [y, x];
    }
  }
  return acc + d;
}

function find(es: Entry[], id: number): Entry | undefined {
  let lo = 0;
  let hi = es.length - 1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    const c = id - es[m]!.tileId;
    if (c > 0) lo = m + 1;
    else if (c < 0) hi = m - 1;
    else return es[m];
  }
  // a run of equal tiles, or a leaf directory (runLength 0) covering the id
  const e = es[hi];
  if (e && (e.runLength === 0 || id - e.tileId < e.runLength)) return e;
  return undefined;
}

/** a PMTiles archive at a URL; `get` is the (rate-limited, caching) range fetch */
export class PmTiles {
  private header?: PmHeader;
  private root?: Entry[];
  private leaves = new Map<number, Entry[]>();
  private get: (offset: number, length: number) => Promise<Uint8Array>;
  constructor(get: (offset: number, length: number) => Promise<Uint8Array>) {
    this.get = get;
  }

  private dir(b: Uint8Array): Entry[] {
    return parseDirectory(this.header!.internalCompression === 2 ? gunzipSync(b) : b);
  }

  async init(): Promise<PmHeader> {
    if (this.header) return this.header;
    const b = await this.get(0, 16384);
    this.header = parseHeader(b);
    const h = this.header;
    this.root = this.dir(b.subarray(h.rootOffset, h.rootOffset + h.rootLength));
    return h;
  }

  /** where the tile's bytes are (absolute offset, length), undefined if the archive lacks it */
  async locate(z: number, x: number, y: number): Promise<[number, number] | undefined> {
    const h = await this.init();
    const id = tileId(z, x, y);
    let es = this.root!;
    for (let depth = 0; depth < 4; depth++) {
      const e = find(es, id);
      if (!e) return undefined;
      if (e.runLength > 0) return [h.tileDataOffset + e.offset, e.length];
      const key = h.leafOffset + e.offset;
      let leaf = this.leaves.get(key);
      if (!leaf) {
        leaf = this.dir(await this.get(key, e.length));
        this.leaves.set(key, leaf);
      }
      es = leaf;
    }
    return undefined;
  }
}
