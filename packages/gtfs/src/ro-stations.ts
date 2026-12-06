// Romania: coordinates of the CFR stations where trains stop (the "Mers tren" XML has only codes
// and names) from ÖBB HAFAS: a name search per station, a Romanian result (id 53…) accepted —
// "53" + the CFR code where HAFAS has it (Cluj Napoca Est 31982 → 5331982), else the best name
// match (big stations have short ids: Braşov → 5300005). Cached: only new stations are looked up.
// Run: vp run gtfs:ro-stations -- <dir with the operators' .xml> <stations.json>
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createClient } from "@zugx/hafas";

const [dir, file] = process.argv.slice(2).filter((a) => a !== "--");
if (!dir || !file) {
  console.error("usage: vp run gtfs:ro-stations -- <xml dir> <stations.json>");
  process.exit(1);
}
type Entry = { name: string; lat: number; lon: number; hafas: string; hafasName: string };
/** the raw HAFAS answers (cached: only new stations are looked up) */
const cacheFile = file.replace(/\.json$/, ".hafas.json");
const cache: Record<string, Entry | null> = existsSync(cacheFile)
  ? JSON.parse(readFileSync(cacheFile, "utf8"))
  : {};

// stations where a train stops (first station, stops C/A, last station), with the XML's name
const wanted = new Map<string, string>();
for (const f of readdirSync(dir).filter((x) => x.endsWith(".xml"))) {
  const text = readFileSync(join(dir, f), "utf8");
  for (const t of text.matchAll(/<Trasa\b[^>]*>([\s\S]*?)<\/Trasa>/g)) {
    const els = [...t[1]!.matchAll(/<ElementTrasa\b([^>]*)\/>/g)].map((m) =>
      Object.fromEntries([...m[1]!.matchAll(/(\w+)="([^"]*)"/g)].map((a) => [a[1], a[2]])),
    );
    els.forEach((e, i) => {
      if (i === 0) wanted.set(e.CodStaOrigine, e.DenStaOrigine);
      if (e.TipOprire === "C" || e.TipOprire === "A" || i === els.length - 1)
        wanted.set(e.CodStaDest, e.DenStaDestinatie);
    });
  }
}

/** search text: without the CFR abbreviations of the stop kind ("hc.", "Hm.", "h.", "Gr.A") */
const query = (name: string) =>
  name
    .replace(/\b(hc|hm|h|hal|gr|gr\.a|gr\.b)\.?$/i, "")
    .replace(/\s+/g, " ")
    .trim();

const client = createClient();
const todo = [...wanted].filter(([code]) => !(code in cache));
console.log(`ro-stations: ${wanted.size} stations, ${todo.length} to look up`);
let n = 0;
for (const [code, name] of todo) {
  try {
    const found = (await client.locations(query(name), 5)).filter(
      (l) => l.type === "station" && l.id.startsWith("53") && l.lat !== undefined,
    );
    const hit = found.find((l) => l.id === `53${code}`) ?? found[0];
    cache[code] = hit
      ? { name, lat: hit.lat!, lon: hit.lon!, hafas: hit.id, hafasName: hit.name }
      : null;
  } catch {
    cache[code] = null;
  }
  if (++n % 100 === 0) {
    console.log(`ro-stations: ${n}/${todo.length}`);
    writeFileSync(cacheFile, JSON.stringify(cache, null, 0));
  }
}
writeFileSync(cacheFile, JSON.stringify(cache, null, 0));
// accepted: the exact id (53 + code), or a name that agrees once diacritics and the CFR stop-kind
// abbreviations are gone (HAFAS's best match is sometimes another place: "Gura Văii" → Gura
// Humorului); else a station of that name in OSM (unique); else none (mostly signals and
// junctions: "Semnal …", "Ram. …")
const norm = (n: string) =>
  query(n)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const osmFile = join(dirname(file), "osm-rail-ro.json");
const osm = new Map<string, { lat: number; lon: number }[]>();
if (existsSync(osmFile)) {
  const ex = JSON.parse(readFileSync(osmFile, "utf8")) as {
    stations: { lat: number; lon: number; tags: Record<string, string> }[];
  };
  for (const st of ex.stations) {
    const k = norm(st.tags.name ?? "");
    if (k) osm.set(k, [...(osm.get(k) ?? []), { lat: st.lat, lon: st.lon }]);
  }
}
const out: Record<string, { name: string; lat: number; lon: number; hafas?: string }> = {};
let byId = 0;
let byName = 0;
let byOsm = 0;
for (const [code, name] of wanted) {
  const h = cache[code];
  if (h && (h.hafas === `53${code}` || norm(h.hafasName) === norm(name))) {
    out[code] = { name, lat: h.lat, lon: h.lon, hafas: h.hafas };
    if (h.hafas === `53${code}`) byId++;
    else byName++;
    continue;
  }
  const o = osm.get(norm(name));
  if (o?.length === 1) {
    out[code] = { name, lat: o[0]!.lat, lon: o[0]!.lon };
    byOsm++;
  }
}
writeFileSync(file, JSON.stringify(out, null, 0));
console.log(
  `ro-stations: ${Object.keys(out).length}/${wanted.size} with coordinates (${byId} HAFAS by id, ${byName} by name, ${byOsm} OSM) → ${file}`,
);
