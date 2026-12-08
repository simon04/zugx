// Norway: Entur's GTFS has no train numbers (no trip_short_name); its NeTEx has them, as each
// ServiceJourney's PrivateCode, under the same id as the GTFS trip. This reads the operators'
// NeTEx files and rewrites the rail extract's trips.txt: "CAT NR" from the line's type (route
// short name "F4" → F, "RE10"/"RX11" → RE, "R40" → R, "L1" → L, "FLY1" → FLY; SJ's lines without
// one: by route type, IC or EN for night trains) and the PrivateCode. Left out: trips without a
// NeTEx journey (operators whose files are not given: Swedish trains in Entur's feed such as
// Öresundståg, Norrtåg, Snälltåget) and rail replacement buses (TransportMode bus).
// Run after gtfs:rail, before db:build:
//   vp run gtfs:no-numbers -- .cache/no-rail .cache/no-download/netex/rb_*.zip
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseCsv } from "./csv.ts";
import { streamZip } from "./zip.ts";

const [dir, ...zips] = process.argv.slice(2).filter((a) => a !== "--");
if (!dir || !zips.length) throw new Error("usage: gtfs:no-numbers <gtfs dir> <netex.zip …>");

/** ServiceJourney id → [PrivateCode, TransportMode] */
const journeys = new Map<string, [string, string]>();
const JOURNEY = /<ServiceJourney [^>]*\bid="([^"]+)"([\s\S]*?)<\/ServiceJourney>/g;
for (const zip of zips) {
  const files: Promise<void>[] = [];
  await streamZip(zip, (name) => {
    if (!name.endsWith(".xml")) return undefined;
    const parts: Uint8Array[] = [];
    let done!: () => void;
    files.push(new Promise((r) => (done = r)));
    return {
      data: (c) => void parts.push(c),
      end: () => {
        const xml = Buffer.concat(parts).toString("utf8");
        for (const m of xml.matchAll(JOURNEY)) {
          const body = m[2]!;
          const code = /<PrivateCode>([^<]*)</.exec(body)?.[1]?.trim() ?? "";
          const mode = /<TransportMode>([^<]*)</.exec(body)?.[1]?.trim() ?? "";
          journeys.set(m[1]!, [code, mode]);
        }
        done();
      },
    };
  });
  await Promise.all(files);
}

const read = (f: string) => parseCsv(readFileSync(join(dir, f), "utf8"));
const cell = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v);
const routes = new Map(read("routes.txt").map((r) => [r.route_id!, r]));

/** the category of a line: its short name's letters ("RX11" → RE), else by route type */
function category(routeId: string): string | undefined {
  const r = routes.get(routeId);
  const m = /^([A-Z]+)\d+x?$/.exec(r?.route_short_name?.trim() ?? "");
  if (m) return m[1] === "RX" ? "RE" : m[1];
  if (r?.route_type === "105") return "EN";
  if (r?.route_type === "101" || r?.route_type === "102") return "IC";
  return undefined;
}

const trips = read("trips.txt");
const cols = Object.keys(trips[0] ?? {});
if (!cols.includes("trip_short_name")) cols.push("trip_short_name");
const lines = [cols.join(",")];
let kept = 0;
let bus = 0;
let unknown = 0;
for (const t of trips) {
  const j = journeys.get(t.trip_id!);
  const cat = category(t.route_id!);
  if (!j || !cat || !/^\d{1,6}$/.test(j[0])) {
    unknown++;
    continue;
  }
  if (j[1] && j[1] !== "rail") {
    bus++;
    continue;
  }
  const name = `${cat} ${j[0]}`;
  lines.push(cols.map((c) => cell(c === "trip_short_name" ? name : (t[c] ?? ""))).join(","));
  kept++;
}
// dropped trips' stop times stay; db:build ignores stop times without trip
writeFileSync(join(dir, "trips.txt"), `${lines.join("\n")}\n`);
console.log(
  `no-numbers: ${journeys.size} NeTEx journeys; ${trips.length} trips — ${kept} kept, ${bus} replacement buses and ${unknown} without number left out → ${join(dir, "trips.txt")}`,
);
