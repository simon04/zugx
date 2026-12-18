// Vite plugin: after the build, writes gzip (.gz) and zstd (.zst) siblings of the text assets in
// the output directory, served by Caddy's `file_server { precompressed }` instead of compressing
// on every request. Maximum compression levels (done once per build); files under 1 KB or not
// getting smaller are skipped. ZUGX_NO_PRECOMPRESS=1 skips it (e2e: vite preview serves no
// precompressed files, and it takes a minute).
//
// Cached by content (SHA-1) in node_modules/.cache/zugx-precompress (ZUGX_PRECOMPRESS_CACHE; CI
// keeps it between runs): the assets are content-hashed, so between two builds nearly all are the
// same and only the changed ones are compressed. Entries this build didn't use are removed.
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { constants, gzip, zstdCompress } from "node:zlib";
import type { Plugin, ResolvedConfig } from "vite";

const gz = promisify(gzip);
const zst = promisify(zstdCompress);
// .bin: the journey search's timetables (public/route, route:build; ~6 MB a day, 1.3 MB zstd):
// served as application/octet-stream, which Cloudflare doesn't compress on its own
const COMPRESSIBLE = /\.(?:js|mjs|css|html|svg|json|webmanifest|txt|xml|toml|map|wasm|bin)$/;

async function* files(dir: string): AsyncGenerator<string> {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* files(p);
    else yield p;
  }
}

/** a file's gzip and zstd, from the cache or compressed (and cached) */
async function compressed(cache: string, data: Buffer, used: Set<string>) {
  const key = createHash("sha1").update(data).digest("hex");
  used.add(`${key}.gz`).add(`${key}.zst`);
  const [g, z] = [join(cache, `${key}.gz`), join(cache, `${key}.zst`)];
  try {
    return { g: await readFile(g), z: await readFile(z), hit: true };
  } catch {
    const [gd, zd] = await Promise.all([
      gz(data, { level: 9 }),
      zst(data, { params: { [constants.ZSTD_c_compressionLevel]: 19 } }),
    ]);
    await Promise.all([writeFile(g, gd), writeFile(z, zd)]);
    return { g: gd, z: zd, hit: false };
  }
}

export function precompress(): Plugin {
  let config: ResolvedConfig;
  return {
    name: "zugx:precompress",
    apply: (_, env) => env.command === "build" && process.env.ZUGX_NO_PRECOMPRESS !== "1",
    enforce: "post",
    configResolved(c) {
      config = c;
    },
    async closeBundle() {
      const dir = resolve(config.root, config.build.outDir);
      const cache = resolve(
        process.env.ZUGX_PRECOMPRESS_CACHE ??
          join(config.root, "node_modules", ".cache", "zugx-precompress"),
      );
      await mkdir(cache, { recursive: true });
      const used = new Set<string>();
      const jobs: Promise<void>[] = [];
      let raw = 0;
      let packed = 0;
      let hits = 0;
      for await (const f of files(dir)) {
        if (!COMPRESSIBLE.test(f)) continue;
        jobs.push(
          (async () => {
            const data = await readFile(f);
            if (data.length < 1024) return;
            const { g, z, hit } = await compressed(cache, data, used);
            if (hit) hits++;
            if (g.length < data.length) await writeFile(`${f}.gz`, g);
            if (z.length < data.length) await writeFile(`${f}.zst`, z);
            raw += data.length;
            packed += z.length;
          })(),
        );
      }
      await Promise.all(jobs);
      for (const f of await readdir(cache)) if (!used.has(f)) await rm(join(cache, f));
      config.logger.info(
        `precompressed ${jobs.length} files (${hits} cached): ${(raw / 1e6).toFixed(1)} MB → ${(packed / 1e6).toFixed(1)} MB zstd (+ gzip)`,
      );
    },
  };
}
