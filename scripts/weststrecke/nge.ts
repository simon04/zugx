// Netzgrafiken der Weststrecken-Varianten (docs/weststrecke.md § 3) als Links in den
// Netzgrafik-Editor. V0 sind die Plandaten 2027-10-12 (west.py), alle anderen Varianten Skizzen.
//
// Aufruf: node scripts/weststrecke/nge.ts [--json <dir>]
// Schreibt die Links zwischen <!-- nge:begin --> und <!-- nge:end --> in docs/weststrecke.md.
import { deflateRawSync } from "node:zlib";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { toNge } from "../../packages/netz/src/nge.ts";
import type { NetzModel, Trainrun, TrainrunDirection } from "../../packages/netz/src/types.ts";

const NGE_APP = "https://openrailassociation.github.io/netzgrafik-editor-frontend/";
const DOC = new URL("../../docs/weststrecke.md", import.meta.url).pathname;

// code, name, NGE position (Salzburg links, Wien rechts)
const NODES: [string, string, number, number][] = [
  ["SB", "Salzburg Hbf", 0, 0],
  ["AT", "Attnang-Puchheim", 512, 0],
  ["WE", "Wels Hbf", 1024, 0],
  ["LZ", "Linz/Donau Hbf", 1536, 0],
  ["AM", "Amstetten", 2048, 0],
  ["SP", "St. Pölten Hbf", 2560, 0],
  ["WWB", "Wien Westbahnhof", 3072, -192],
  ["WHB", "Wien Hbf", 3072, 192],
];

/**
 * Fahrt als Wechsel von Knoten und Abschnitten:
 * ["WWB", null, 8], [26, 1], ["SP", 34, 36], … = Knoten (an, ab), Abschnitt (Fahrzeit, Unterwegshalte).
 * an = ab heißt Durchfahrt.
 */
type Spec = ([string, number | null, number | null] | [number, number])[];

function direction(spec: Spec, first: string, frequency: 30 | 60): TrainrunDirection {
  const stops = spec.filter(
    (x): x is [string, number | null, number | null] => typeof x[0] === "string",
  );
  const segs = spec.filter((x): x is [number, number] => typeof x[0] === "number");
  return {
    to: NODES.find((n) => n[0] === stops.at(-1)![0])![1],
    frequency,
    trips: 0,
    numbers: "",
    first,
    last: first,
    stops: stops.map(([node, arr, dep]) => ({
      node,
      arr,
      dep,
      nonStop: arr !== null && arr === dep,
    })),
    travel: segs.map((s) => s[0]),
    halts: segs.map((s) => s[1]),
  };
}

/** Gegenrichtung symmetrisch zu :00 gespiegelt (für Skizzen) */
function mirror(spec: Spec): Spec {
  const m = (v: number | null) => (v === null ? null : (60 - v) % 60);
  return spec
    .toReversed()
    .map((x) =>
      typeof x[0] === "string" ? [x[0], m(x[2] as number | null), m(x[1] as number | null)] : x,
    ) as Spec;
}

interface Run {
  category: string;
  name: string;
  frequency: 30 | 60;
  fwd: Spec;
  back?: Spec;
}

// ---- heute (GTFS 2027-10-12, Mittagsstunde) ------------------------------

const RJX_NAT: Run = {
  category: "RJX",
  name: "860",
  frequency: 60,
  fwd: [
    ["WHB", null, 28],
    [29, 1],
    ["SP", 57, 59],
    [21, 0],
    ["AM", 20, 20],
    [24, 0],
    ["LZ", 44, 46],
    [12, 0],
    ["WE", 58, 58],
    [12, 0],
    ["AT", 10, 10],
    [43, 0],
    ["SB", 53, null],
  ],
  back: [
    ["SB", null, 7],
    [43, 0],
    ["AT", 50, 50],
    [13, 0],
    ["WE", 3, 3],
    [12, 0],
    ["LZ", 15, 17],
    [24, 0],
    ["AM", 41, 41],
    [20, 0],
    ["SP", 1, 3],
    [29, 1],
    ["WHB", 32, null],
  ],
};
const RJX_V0: Run = { ...RJX_NAT, name: "60/860" };
const WB: Run = {
  category: "WB",
  name: "",
  frequency: 30,
  fwd: [
    ["WWB", null, 8],
    [26, 1],
    ["SP", 34, 36],
    [23, 0],
    ["AM", 59, 0],
    [24, 0],
    ["LZ", 24, 26],
    [13, 0],
    ["WE", 39, 41],
    [12, 0],
    ["AT", 53, 54],
    [44, 1],
    ["SB", 38, null],
  ],
  back: [
    ["SB", null, 22],
    [44, 1],
    ["AT", 6, 7],
    [12, 0],
    ["WE", 19, 20],
    [14, 0],
    ["LZ", 34, 36],
    [24, 0],
    ["AM", 0, 1],
    [22, 0],
    ["SP", 23, 25],
    [27, 1],
    ["WWB", 52, null],
  ],
};
const IC: Run = {
  category: "IC",
  name: "",
  frequency: 60,
  fwd: [
    ["WHB", null, 57],
    [32, 2],
    ["SP", 29, 31],
    [23, 0],
    ["AM", 54, 55],
    [33, 1],
    ["LZ", 28, 30],
    [14, 0],
    ["WE", 44, 46],
    [13, 0],
    ["AT", 59, 0],
    [49, 2],
    ["SB", 49, null],
  ],
  back: [
    ["SB", null, 11],
    [49, 2],
    ["AT", 0, 1],
    [13, 0],
    ["WE", 14, 16],
    [14, 0],
    ["LZ", 30, 32],
    [33, 1],
    ["AM", 5, 6],
    [22, 0],
    ["SP", 28, 30],
    [33, 2],
    ["WHB", 3, null],
  ],
};
// Wien – Passau, hier nur bis Linz; fährt 60–120′
const ICE: Run = {
  category: "ICE",
  name: "",
  frequency: 60,
  fwd: [
    ["WHB", null, 13],
    [31, 1],
    ["SP", 44, 46],
    [21, 0],
    ["AM", 7, 7],
    [25, 0],
    ["LZ", 32, null],
  ],
  back: [
    ["LZ", null, 28],
    [25, 0],
    ["AM", 53, 53],
    [21, 0],
    ["SP", 14, 16],
    [32, 1],
    ["WHB", 48, null],
  ],
};

// ---- Skizzen ------------------------------------------------------------

// Grundprodukt: Knoten Wels :45, Attnang :00; ohne (V1) oder mit Halt St. Pölten außerhalb des Knotens
const GP_V1: Run = {
  category: "IC",
  name: "",
  frequency: 30,
  fwd: [
    ["WWB", null, 11],
    [24, 1],
    ["SP", 35, 35],
    [25, 0],
    ["AM", 0, 1],
    [27, 0],
    ["LZ", 28, 30],
    [14, 0],
    ["WE", 44, 46],
    [13, 0],
    ["AT", 59, 0],
    [44, 1],
    ["SB", 44, null],
  ],
};
const GP: Run = {
  ...GP_V1,
  fwd: [
    ["WWB", null, 8],
    [26, 1],
    ["SP", 34, 36],
    [24, 0],
    ["AM", 0, 1],
    [27, 0],
    ["LZ", 28, 30],
    [14, 0],
    ["WE", 44, 46],
    [13, 0],
    ["AT", 59, 0],
    [44, 1],
    ["SB", 44, null],
  ],
};
// Express ohne Knotenbedienung, ohne Halt St. Pölten
const EXPRESS_V1: Run = {
  category: "RJX",
  name: "",
  frequency: 60,
  fwd: [
    ["WHB", null, 28],
    [28, 1],
    ["SP", 56, 56],
    [21, 0],
    ["AM", 17, 17],
    [23, 0],
    ["LZ", 40, 42],
    [12, 0],
    ["WE", 54, 54],
    [12, 0],
    ["AT", 6, 6],
    [43, 0],
    ["SB", 49, null],
  ],
};
// internationaler Express als Paket 4′ vor dem nationalen
const RJX_INT: Run = {
  category: "RJX",
  name: "60",
  frequency: 60,
  fwd: [
    ["WHB", null, 24],
    [29, 1],
    ["SP", 53, 55],
    [21, 0],
    ["AM", 16, 16],
    [24, 0],
    ["LZ", 40, 42],
    [12, 0],
    ["WE", 54, 54],
    [12, 0],
    ["AT", 6, 6],
    [43, 0],
    ["SB", 49, null],
  ],
  back: [
    ["SB", null, 3],
    [43, 0],
    ["AT", 46, 46],
    [13, 0],
    ["WE", 59, 59],
    [12, 0],
    ["LZ", 11, 13],
    [24, 0],
    ["AM", 37, 37],
    [20, 0],
    ["SP", 57, 59],
    [29, 1],
    ["WHB", 28, null],
  ],
};

const VARIANTS: { id: string; title: string; text: string; runs: Run[] }[] = [
  {
    id: "V0",
    title: "Weststrecke V0: heute",
    text: "Plandaten 2027-10-12 (Bahn-GTFS der Mobilitätsverbünde), Mittagsstunde. RJX 60/860 vereinigt. ICE Wien – Passau nur bis Linz gezeichnet.",
    runs: [RJX_V0, WB, IC, ICE],
  },
  {
    id: "V1",
    title: "Weststrecke V1: Idee aus dem Herbst 2026",
    text: "Skizze. IC = Grundprodukt 30′ ohne Halt St. Pölten, Knoten Wels :45 und Attnang :00. Express ohne Knotenbedienung. Nicht gegen Sperrzeiten geprüft.",
    runs: [GP_V1, EXPRESS_V1, ICE],
  },
  {
    id: "V2",
    title: "Weststrecke V2: Halt ja, Knoten nein in St. Pölten",
    text: "Skizze. IC = Grundprodukt 30′ mit Halt St. Pölten :34/:36 außerhalb des Knotens. Express wie heute im Knoten St. Pölten :00 und Salzburg :00. Nicht gegen Sperrzeiten geprüft.",
    runs: [GP, RJX_V0, ICE],
  },
  {
    id: "V4",
    title: "Weststrecke V4: Express als Paket",
    text: "Skizze. Wie heute, aber RJX 60 (international) fährt getrennt 4′ vor RJX 860 (national). Nicht gegen Sperrzeiten geprüft.",
    runs: [RJX_NAT, RJX_INT, WB, IC, ICE],
  },
  {
    id: "V5",
    title: "Weststrecke V5: Kombination",
    text: "Skizze. IC = Grundprodukt 30′ (Betreiber offen, V3), Halt St. Pölten außerhalb des Knotens. RJX 860 national im Knoten, RJX 60 international als Paket. Nicht gegen Sperrzeiten geprüft.",
    runs: [GP, RJX_NAT, RJX_INT, ICE],
  },
];

const nodeTimes = { arr: [], dep: [], minutes: [], type: null, share: 0 };

function model(runs: Run[]): NetzModel {
  const trainruns: Trainrun[] = runs.map((r, i) => {
    const first = (spec: Spec) =>
      `12:${String((spec[0] as [string, null, number])[2]).padStart(2, "0")}`;
    const back = r.back ?? mirror(r.fwd);
    return {
      id: `${r.category}-${i}`,
      category: r.category,
      name: r.name,
      frequency: r.frequency,
      fwd: direction(r.fwd, first(r.fwd), r.frequency),
      back: direction(back, first(back), r.frequency),
      symmetry: null,
    };
  });
  return {
    day: "2027-10-12",
    source: "zugx",
    categories: [...new Set(runs.map((r) => r.category))],
    nodes: NODES.map(([code, name, x, y]) => ({
      id: code,
      code,
      name,
      lat: 0,
      lon: 0,
      x: x / 6,
      y: y / 6,
      trainruns: 0,
      nodeTimes,
    })),
    trainruns,
    edges: [],
  };
}

const json = process.argv.includes("--json")
  ? process.argv[process.argv.indexOf("--json") + 1]
  : null;
const links: string[] = [];
for (const v of VARIANTS) {
  const dto = toNge(model(v.runs), undefined, new Map(NODES.map(([c, , x, y]) => [c, { x, y }])));
  v.runs.forEach((r, i) => (dto.trainruns[i]!.name = r.name));
  for (const c of dto.metadata.trainrunCategories)
    if (c.shortName === "WB")
      Object.assign(c, { name: "WESTbahn", colorRef: "IR", fachCategory: "HaltezeitA" });
  Object.assign(dto.freeFloatingTexts[0]!, { title: v.title, text: v.text, width: 640 });
  const data = JSON.stringify(dto);
  if (json) {
    mkdirSync(json, { recursive: true });
    writeFileSync(join(json, `weststrecke-${v.id}.json`), `${data}\n`);
  }
  const url = `${NGE_APP}#netzgrafik=${deflateRawSync(data).toString("base64url")}`;
  console.log(`${v.id}: ${url.length} Zeichen`);
  links.push(`- [${v.title.replace("Weststrecke ", "")}](${url})`);
}

const doc = readFileSync(DOC, "utf8");
const re = /(<!-- nge:begin -->\n)[\s\S]*?(<!-- nge:end -->)/;
if (!re.test(doc)) throw new Error("Marker <!-- nge:begin --> fehlt in docs/weststrecke.md");
writeFileSync(DOC, doc.replace(re, `$1\n${links.join("\n")}\n\n$2`));
