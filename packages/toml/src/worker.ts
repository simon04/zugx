// A worker of the Vite plugin's pool (vite.ts): reads and parses one TOML file per message and
// answers with the module's JSON.parse argument (or the parse error).
import { readFileSync } from "node:fs";
import { parentPort } from "node:worker_threads";
import { fromToml } from "./index.ts";

parentPort!.on("message", ({ id, path }: { id: number; path: string }) => {
  try {
    const json = JSON.stringify(JSON.stringify(fromToml(readFileSync(path, "utf8"))));
    parentPort!.postMessage({ id, json });
  } catch (e) {
    parentPort!.postMessage({ id, error: e instanceof Error ? e.message : String(e) });
  }
});
