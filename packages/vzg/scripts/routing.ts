/**
 * data/routing.toml (stations and junctions per line, for the Buchfahrplan) from the line files;
 * vzg:build writes it too, this is for refreshing it without the OSM extract.
 *
 *   COUNTRY=si vpx packages/vzg/scripts/routing.ts
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { dataDir } from "@zugx/gtfs/country";
import { fromToml, writeToml } from "@zugx/toml";
import { routingData } from "../src/routing.ts";
import type { VzgIndex, VzgLine } from "../src/types.ts";

const dir = dataDir("vzg");
const index = fromToml<VzgIndex>(readFileSync(join(dir, "index.toml"), "utf8"));
const lines = index.lines.map((e) => fromToml<VzgLine>(readFileSync(join(dir, e.file), "utf8")));
const national = new Set(index.lines.filter((e) => e.oebb).map((e) => e.id));
const routing = routingData(lines, (l) => national.has(l.id));
writeToml(join(dir, "routing.toml"), { created: index.created, lines: routing });
console.log(`${routing.length} lines → ${join(dir, "routing.toml")}`);
