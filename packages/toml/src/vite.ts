// Vite plugin: `import data from "./x.toml"` works like a JSON import (parsed at build time,
// "" → null as in fromToml; emitted as JSON.parse of a string literal, fast for big files).
// A generated data file (packages/*/data/**) that doesn't parse doesn't fail the build: it becomes a
// module that throws when loaded (with a build warning), so only what reads it fails — the app
// loads each country's data on its own and leaves a broken country out. Other TOML (config such as
// countries.toml) stays strict.
// Parsing runs in a pool of worker threads (worker.ts): ~560 MB of data TOML on one thread took
// most of the build.
import { readFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { Worker } from "node:worker_threads";
import { fromToml } from "./index.ts";

/** minimal structural type of a Vite plugin (avoids depending on a particular Vite build) */
interface TomlPlugin {
  name: string;
  load(
    this: { addWatchFile(file: string): void; warn(msg: string): void },
    id: string,
  ): Promise<{ code: string; map: { mappings: string } } | null>;
}

type Reply = { json?: string; error?: string };

/** parse here, on the main thread */
function parseHere(path: string): Reply {
  try {
    return { json: JSON.stringify(JSON.stringify(fromToml(readFileSync(path, "utf8")))) };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * parses TOML files on all cores; workers start on first use and keep the process alive only
 * while busy. If a worker fails, its files and all later ones are parsed on the main thread.
 */
function pool() {
  const waiting = new Map<number, { path: string; resolve: (r: Reply) => void }>();
  const workers: Worker[] = [];
  let next = 0;
  let broken = false;
  const fail = () => {
    if (broken) return;
    broken = true;
    for (const w of workers) void w.terminate();
    for (const { path, resolve } of waiting.values()) resolve(parseHere(path));
    waiting.clear();
  };
  return (path: string) =>
    new Promise<Reply>((resolve) => {
      if (broken) return resolve(parseHere(path));
      if (!workers.length)
        for (let i = 0; i < Math.max(1, availableParallelism() - 1); i++) {
          const w = new Worker(new URL("./worker.ts", import.meta.url));
          w.on("message", (r: Reply & { id: number }) => {
            waiting.get(r.id)?.resolve(r);
            waiting.delete(r.id);
            if (!waiting.size) for (const w of workers) w.unref();
          });
          w.on("error", fail);
          w.on("exit", fail);
          workers.push(w);
        }
      if (!waiting.size) for (const w of workers) w.ref();
      const id = next++;
      waiting.set(id, { path, resolve });
      workers[id % workers.length]!.postMessage({ id, path });
    });
}

export function toml(): TomlPlugin {
  const parse = pool();
  return {
    name: "zugx:toml",
    async load(id) {
      const [path, query] = id.split("?");
      if (!path!.endsWith(".toml") || query) return null;
      this.addWatchFile(path!);
      const { json, error } = await parse(path!);
      if (error !== undefined) {
        if (!/\/packages\/[^/]+\/data\//.test(path!)) throw new Error(error);
        const msg = `${path}: not valid TOML, left out (${error})`;
        this.warn(msg);
        return { code: `throw new Error(${JSON.stringify(msg)});\n`, map: { mappings: "" } };
      }
      return {
        code: `export default JSON.parse(${json});\n`,
        map: { mappings: "" },
      };
    },
  };
}
