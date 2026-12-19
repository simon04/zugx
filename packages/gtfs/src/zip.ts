// Stream selected entries out of a (large) zip file without loading it into memory: the central
// directory says where each entry is; the picked ones are read from disk and inflated by Node's
// zlib (native), one after the other in file order.
import { createReadStream } from "node:fs";
import { open, type FileHandle } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { createInflateRaw } from "node:zlib";

export interface EntrySink {
  data(chunk: Uint8Array): void;
  end(): void;
}

interface Entry {
  name: string;
  /** 0 = stored, 8 = deflate */
  method: number;
  /** compressed size */
  size: number;
  /** offset of the local header */
  offset: number;
}

const read = async (fh: FileHandle, length: number, position: number) => {
  const buf = Buffer.alloc(length);
  const { bytesRead } = await fh.read(buf, 0, length, position);
  return buf.subarray(0, bytesRead);
};

/** the entries of the central directory (zip64 included), in local header order */
async function entries(fh: FileHandle, path: string): Promise<Entry[]> {
  const { size } = await fh.stat();
  // end of central directory: 22 bytes + comment (≤ 65535), the zip64 locator (20) before it
  const tail = await read(
    fh,
    Math.min(size, 22 + 65535 + 20),
    size - Math.min(size, 22 + 65535 + 20),
  );
  let eocd = -1;
  for (let i = tail.length - 22; i >= 0; i--)
    if (tail.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  if (eocd < 0) throw new Error(`${path}: not a zip file`);
  let count = tail.readUInt16LE(eocd + 10);
  let cdSize = tail.readUInt32LE(eocd + 12);
  let cdOffset = tail.readUInt32LE(eocd + 16);
  if (eocd >= 20 && tail.readUInt32LE(eocd - 20) === 0x07064b50) {
    const z = await read(fh, 56, Number(tail.readBigUInt64LE(eocd - 20 + 8)));
    if (z.readUInt32LE(0) !== 0x06064b50) throw new Error(`${path}: bad zip64 directory`);
    count = Number(z.readBigUInt64LE(32));
    cdSize = Number(z.readBigUInt64LE(40));
    cdOffset = Number(z.readBigUInt64LE(48));
  }
  const cd = await read(fh, cdSize, cdOffset);
  const out: Entry[] = [];
  for (let p = 0, k = 0; k < count; k++) {
    if (cd.readUInt32LE(p) !== 0x02014b50) throw new Error(`${path}: bad central directory`);
    const flags = cd.readUInt16LE(p + 8);
    const method = cd.readUInt16LE(p + 10);
    let csize = cd.readUInt32LE(p + 20);
    let usize = cd.readUInt32LE(p + 24);
    const nameLen = cd.readUInt16LE(p + 28);
    const extraLen = cd.readUInt16LE(p + 30);
    const commentLen = cd.readUInt16LE(p + 32);
    let offset = cd.readUInt32LE(p + 42);
    // names: UTF-8 with flag bit 11, else Latin-1 (as other unzippers)
    const name = cd.toString(flags & 0x800 ? "utf8" : "latin1", p + 46, p + 46 + nameLen);
    // zip64 extra field: the sizes and offset that don't fit 32 bits, in this order
    for (let x = p + 46 + nameLen; x + 4 <= p + 46 + nameLen + extraLen;) {
      const id = cd.readUInt16LE(x);
      const len = cd.readUInt16LE(x + 2);
      if (id === 0x0001) {
        let q = x + 4;
        if (usize === 0xffffffff) {
          usize = Number(cd.readBigUInt64LE(q));
          q += 8;
        }
        if (csize === 0xffffffff) {
          csize = Number(cd.readBigUInt64LE(q));
          q += 8;
        }
        if (offset === 0xffffffff) offset = Number(cd.readBigUInt64LE(q));
      }
      x += 4 + len;
    }
    out.push({ name, method, size: csize, offset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out.sort((a, b) => a.offset - b.offset);
}

/**
 * Stream the zip at `path`; for every entry whose name `pick` returns a sink for,
 * its uncompressed bytes are passed to that sink. Other entries are skipped (not inflated).
 */
export async function streamZip(
  path: string,
  pick: (name: string) => EntrySink | undefined,
): Promise<void> {
  const fh = await open(path);
  try {
    for (const e of await entries(fh, path)) {
      const sink = pick(e.name);
      if (!sink) continue;
      if (e.method !== 0 && e.method !== 8)
        throw new Error(`${path}: ${e.name}: unsupported compression method ${e.method}`);
      const local = await read(fh, 30, e.offset);
      if (local.readUInt32LE(0) !== 0x04034b50) throw new Error(`${path}: ${e.name}: bad header`);
      const start = e.offset + 30 + local.readUInt16LE(26) + local.readUInt16LE(28);
      if (e.size > 0) {
        const input = createReadStream(path, {
          start,
          end: start + e.size - 1,
          highWaterMark: 1 << 20,
        });
        const consume = async (src: AsyncIterable<Buffer>) => {
          for await (const chunk of src) if (chunk.length) sink.data(chunk);
        };
        if (e.method === 8)
          await pipeline(input, createInflateRaw({ chunkSize: 1 << 20 }), consume);
        else await pipeline(input, consume);
      }
      sink.end();
    }
  } finally {
    await fh.close();
  }
}
