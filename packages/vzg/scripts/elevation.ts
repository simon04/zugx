/**
 * Step 3 (after vzg:build): elevation profiles of the lines → packages/vzg/data/elevation/<id>.toml.
 * Terrain from Mapterhorn (https://mapterhorn.com, Terrarium-encoded WebP tiles in PMTiles;
 * Austria: BEV ALS-DGM 1 m, geoland DEM 10 m, state DGMs, all CC BY 4.0), zoom 12 (~13 m per
 * pixel), read from planet.pmtiles with HTTP range requests: only the tiles under the tracks,
 * throttled (≤ 2 in flight, ≤ 4 requests/s, backoff on 429/5xx), cached in .cache/mapterhorn/.
 * Decodes the tiles natively (crates/zugx/src/bin/terrain-tiles.rs, started once via cargo).
 *
 *   vpx packages/vzg/scripts/elevation.ts [line id …]   (COUNTRY=… for another country)
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { dataDir } from "@zugx/gtfs/country";
import { CACHE_DIR } from "@zugx/gtfs";
import { readToml, writeToml } from "@zugx/toml";
import { trackElevation, trackSamples, type Sample } from "../src/elevation.ts";
import { PmTiles } from "../src/pmtiles.ts";
import type { VzgElevation, VzgLine, VzgTrackElevation } from "../src/types.ts";

const BASE = "https://download.mapterhorn.com";
const ARCHIVE = `${BASE}/planet.pmtiles`;
const UA = "zugx-elevation (https://zugx.legner.me, https://github.com/simon04/zugx)";
const Z = 12;
const SIZE = 512;

// ---- polite HTTP: ≤ 2 requests in flight, starts ≥ 250 ms apart, retry with backoff
let next = 0;
let inFlight = 0;
const waiting: (() => void)[] = [];
let requests = 0;
let bytes = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function politeFetch(url: string, headers: Record<string, string> = {}): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    if (inFlight >= 2) await new Promise<void>((r) => waiting.push(r));
    inFlight++;
    const start = Math.max(Date.now(), next);
    next = start + 250;
    if (start > Date.now()) await sleep(start - Date.now());
    let wait = 0;
    try {
      requests++;
      const res = await fetch(url, { headers: { "User-Agent": UA, ...headers } });
      if (res.status !== 429 && res.status < 500) return res;
      const ra = Number(res.headers.get("retry-after"));
      wait = Number.isFinite(ra) && ra > 0 ? ra * 1000 : 0;
      if (attempt >= 5) throw new Error(`HTTP ${res.status} for ${url}`);
    } catch (e) {
      if (attempt >= 5) throw e;
    } finally {
      inFlight--;
      waiting.shift()?.();
    }
    const backoff = Math.max(wait, Math.min(60_000, 2000 * 2 ** attempt));
    console.warn(`mapterhorn: retry ${attempt + 1}/5 in ${backoff} ms`);
    next = Math.max(next, Date.now() + backoff); // pause everyone
  }
}
async function range(offset: number, length: number): Promise<Uint8Array> {
  const res = await politeFetch(ARCHIVE, { Range: `bytes=${offset}-${offset + length - 1}` });
  if (res.status !== 206) throw new Error(`HTTP ${res.status} (expected 206) for ${ARCHIVE}`);
  const b = new Uint8Array(await res.arrayBuffer());
  bytes += b.length;
  return b;
}

// ---- the archive's version (cache key and source line)
const urls = (await (await politeFetch(`${BASE}/download_urls.json`)).json()) as {
  version: string;
  items: { name: string; md5sum: string }[];
};
const version = urls.version;
const cacheDir = join(CACHE_DIR, "mapterhorn", `v${version}`, String(Z));
const pm = new PmTiles(range);

// ---- the tile decoder: a path per line in, per tile a u32 count and the heights (f32) out
const decoder = spawn("cargo", ["run", "--release", "-q", "--bin", "terrain-tiles"], {
  stdio: ["pipe", "pipe", "inherit"],
});
const received: Buffer[] = [];
let have = 0;
let wake: (() => void) | undefined;
let exited = false;
decoder.stdout.on("data", (b: Buffer) => {
  received.push(b);
  have += b.length;
  wake?.();
});
decoder.on("exit", () => {
  exited = true;
  wake?.();
});
/** the next n bytes from the decoder */
async function take(n: number): Promise<Buffer> {
  while (have < n) {
    if (exited) throw new Error("terrain-tiles exited");
    await new Promise<void>((r) => (wake = r));
  }
  const all = received.length === 1 ? received[0]! : Buffer.concat(received);
  received.length = 0;
  if (all.length > n) received.push(all.subarray(n));
  have -= n;
  return all.subarray(0, n);
}
async function decode(file: string): Promise<Float32Array | null> {
  decoder.stdin.write(`${file}\n`);
  const n = (await take(4)).readUInt32LE(0);
  if (!n) throw new Error(`${file}: not a readable WebP tile`);
  const b = await take(n * 4);
  // a copy: aligned for the Float32Array (little endian, as the decoder writes it)
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + n * 4));
}

// ---- tiles: fetched once (disk cache), decoded heights kept for the most recent 300
const decoded = new Map<string, Float32Array | null>();
let fetched = 0;
async function loadTile(x: number, y: number): Promise<void> {
  const key = `${x}/${y}`;
  if (decoded.has(key)) {
    // most recently used last
    const v = decoded.get(key)!;
    decoded.delete(key);
    decoded.set(key, v);
    return;
  }
  const file = join(cacheDir, `${x}`, `${y}.webp`);
  const none = `${file}.none`;
  if (!existsSync(file) && !existsSync(none)) {
    const loc = await pm.locate(Z, x, y);
    mkdirSync(dirname(file), { recursive: true });
    if (!loc) writeFileSync(none, "");
    else {
      const b = await range(loc[0], loc[1]);
      writeFileSync(file, b);
      fetched++;
    }
  }
  let h: Float32Array | null = null;
  if (existsSync(file)) {
    h = await decode(file);
    if (h!.length !== SIZE * SIZE) throw new Error(`${file}: ${h!.length} pixels`);
  }
  decoded.set(key, h);
  if (decoded.size > 300) decoded.delete(decoded.keys().next().value!);
}

/** global pixel position at zoom Z (Web Mercator), pixel centres at .5 */
function pixel(lat: number, lon: number): [number, number] {
  const n = 2 ** Z * SIZE;
  const s = Math.sin((lat * Math.PI) / 180);
  return [
    ((lon + 180) / 360) * n - 0.5,
    (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n - 0.5,
  ];
}
const tilesOf = (p: Sample): string[] => {
  const [px, py] = pixel(p.lat, p.lon);
  const xs = [Math.floor(px), Math.floor(px) + 1].map((v) => Math.floor(v / SIZE));
  const ys = [Math.floor(py), Math.floor(py) + 1].map((v) => Math.floor(v / SIZE));
  return xs.flatMap((x) => ys.map((y) => `${x}/${y}`));
};
function heightAt(gx: number, gy: number): number {
  const t = decoded.get(`${Math.floor(gx / SIZE)}/${Math.floor(gy / SIZE)}`);
  return t ? t[(gy % SIZE) * SIZE + (gx % SIZE)]! : Number.NaN;
}
/** bilinear terrain height (needs the tiles loaded) */
function sample(p: Sample): number {
  const [px, py] = pixel(p.lat, p.lon);
  const [x0, y0] = [Math.floor(px), Math.floor(py)];
  const [fx, fy] = [px - x0, py - y0];
  return (
    (heightAt(x0, y0) * (1 - fx) + heightAt(x0 + 1, y0) * fx) * (1 - fy) +
    (heightAt(x0, y0 + 1) * (1 - fx) + heightAt(x0 + 1, y0 + 1) * fx) * fy
  );
}

// ---- the lines
const dir = dataDir("vzg");
const OTHER = new Set(["index", "geometry", "network", "boundaries", "platforms", "routing"]);
const only = new Set(process.argv.slice(2));
const ids = readdirSync(dir)
  .filter((f) => f.endsWith(".toml"))
  .map((f) => f.slice(0, -5))
  .filter((id) => !OTHER.has(id) && (!only.size || only.has(id)))
  .sort();
const out = join(dir, "elevation");
mkdirSync(out, { recursive: true });
const created = new Date().toISOString().slice(0, 10);
const source = `Mapterhorn v${version} (https://mapterhorn.com/attribution), z${Z}; Austria: BEV ALS-DGM, geoland.at DEM, Länder DGMs (CC BY 4.0)`;
const check: number[] = [];
const t0 = Date.now();
for (const [n, id] of ids.entries()) {
  const line = readToml<VzgLine | undefined>(join(dir, `${id}.toml`), undefined);
  if (!line) continue;
  const tracks: VzgTrackElevation[] = [];
  for (const tr of line.tracks) {
    const samples = trackSamples(tr);
    if (!samples.length) continue;
    // in path order: each sample's tiles (disk cache, the most recent 300 decoded)
    const heights: number[] = [];
    for (const p of samples) {
      for (const k of tilesOf(p)) {
        const [x, y] = k.split("/").map(Number) as [number, number];
        await loadTile(x, y);
      }
      heights.push(sample(p));
    }
    // raw samples (to tune src/elevation.ts without decoding the tiles again)
    if (process.env.ELEVATION_RAW) {
      mkdirSync(join(CACHE_DIR, "elevation-raw"), { recursive: true });
      writeFileSync(
        join(CACHE_DIR, "elevation-raw", `${id}-${tr.track}.json`),
        JSON.stringify({ samples, heights, structures: tr.structures ?? [], points: tr.points }),
      );
    }
    const e = trackElevation(tr.track, samples, heights, tr.structures);
    if (!e) continue;
    tracks.push(e);
    // validation: OSM station elevations vs. the track profile there
    for (const p of tr.points) {
      if (p.ele === undefined || p.kind !== "station") continue;
      const r = e.rail;
      const j = r.findIndex((v) => v[0] >= p.km);
      if (j <= 0) continue;
      const [[k0, e0], [k1, e1]] = [r[j - 1]!, r[j]!];
      check.push(e0 + ((p.km - k0) / (k1 - k0 || 1)) * (e1 - e0) - p.ele);
    }
  }
  if (!tracks.length) continue;
  const file: VzgElevation = { id, source, created, tracks };
  writeToml(join(out, `${id}.toml`), file);
  console.log(
    `${n + 1}/${ids.length} ${id}: ${tracks.map((t) => `track ${t.track} ${t.rail.length} sections`).join(", ")} · ${fetched} tiles, ${(bytes / 1e6).toFixed(1)} MB, ${requests} requests`,
  );
}
const abs = check.map(Math.abs).sort((a, b) => a - b);
console.log(
  `${ids.length} lines → ${out} (${Math.round((Date.now() - t0) / 1000)} s; ${fetched} tiles fetched, ${(bytes / 1e6).toFixed(1)} MB, ${requests} requests)`,
);
if (abs.length)
  console.log(
    `track profile vs. OSM station ele (${abs.length} stations): median |Δ| ${abs[abs.length >> 1]!.toFixed(1)} m, 90 % ≤ ${abs[Math.floor(abs.length * 0.9)]!.toFixed(1)} m`,
  );
// the decoder ends with its input
decoder.stdin.end();
