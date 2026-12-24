<script setup lang="ts">
// Infrastructure network map (`/vzg/netz`): all VzG lines of the selected country as a vector map, coloured by an attribute —
// permitted speed, electrification, train protection (ETCS, LZB, PZB …), track count, gauge or operator (`?attr=`). Drawn
// from `packages/vzg/data/network.toml` (OSM, ODbL); fixed colours (ColorBrewer), print and SVG.
import type { NetPiece, VzgBoundaries, VzgIndex, VzgNetwork } from "@zugx/vzg";
import { decodePolyline } from "@zugx/vzg/geo";
import { computed, shallowRef, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useI18n } from "../i18n/index.ts";
import { usePageTitle } from "../lib/title.ts";
import { COUNTRIES, country } from "../lib/country.ts";
import { densityOf, vzgFile } from "../lib/vzg-data.ts";
import { download } from "../lib/svg-export.ts";
import { speedColor } from "../lib/turbo.ts";
import type { TipContent } from "../lib/tip.ts";

const route = useRoute();
const router = useRouter();
const { t, locale } = useI18n();
const network = shallowRef<VzgNetwork>();
const index = shallowRef<VzgIndex>();
const boundaries = shallowRef<VzgBoundaries>();
// trains per day per km section (netz build, GTFS reference day)
interface Density {
  day: string;
  lines: { id: string; km: number[]; n: number[]; takt?: number[]; sym?: number[] }[];
}
const density = shallowRef<Density>();
// the selected country's network (navbar)
watch(
  country,
  async (c) => {
    [network.value, index.value, density.value, boundaries.value] = await Promise.all([
      vzgFile<VzgNetwork>("network", c),
      vzgFile<VzgIndex>("index", c),
      densityOf<Density>(c),
      vzgFile<VzgBoundaries>("boundaries", c),
    ]);
  },
  { immediate: true },
);
/** density classes: ColorBrewer YlOrRd (6), width growing with the trains per day */
const DENSITY_BINS = [10, 25, 50, 100, 200, Infinity];
const DENSITY_COLORS = ["#ffffb2", "#fed976", "#feb24c", "#fd8d3c", "#f03b20", "#bd0026"];
const DENSITY_WIDTHS = [1.6, 2.2, 2.8, 3.6, 4.6, 6];
const densityClass = (n: number) => DENSITY_BINS.findIndex((b) => n <= b);
/** interval classes (basic interval 06–20 h): dense blue to pale, irregular orange */
const TAKT_CLASSES = [15, 30, 60, 120, 0];
const TAKT_COLORS = ["#08306b", "#2171b5", "#6baed6", "#c6dbef", "#fd8d3c"];
const TAKT_WIDTHS = [5, 4, 3, 2.2, 1.8];
/** per line: segments between consecutive km posts with their trains per day (and interval) */
const densitySegments = computed(() => {
  if ((attr.value !== "density" && attr.value !== "takt") || !density.value || !view.value)
    return [];
  const takt = attr.value === "takt";
  const byLine = new Map(density.value.lines.map((l) => [l.id, l]));
  const out: {
    id: string;
    label: string;
    d: string;
    n: number;
    color: string;
    width: number;
    tip: string;
  }[] = [];
  for (const l of network.value?.lines ?? []) {
    const dl = byLine.get(l.id);
    if (!dl || !l.posts) continue;
    const nAt = new Map(dl.km.map((k, i) => [k, dl.n[i]!]));
    const tAt = new Map(dl.km.map((k, i) => [k, [dl.takt?.[i] ?? 0, dl.sym?.[i] ?? -1] as const]));
    const pts = decodePolyline(l.posts.line);
    const km = l.posts.km;
    for (let i = 1; i < pts.length; i++) {
      if (Math.abs(km[i]! - km[i - 1]!) !== 1) continue;
      const k0 = Math.min(km[i]!, km[i - 1]!);
      const n = nAt.get(k0);
      if (!n) continue;
      const day = density.value.day;
      if (takt) {
        const [T, sym] = tAt.get(k0) ?? [0, -1];
        const c = TAKT_CLASSES.indexOf(T) < 0 ? 4 : TAKT_CLASSES.indexOf(T);
        out.push({
          id: l.id,
          label: [l.ref, l.name].filter(Boolean).join(" ") || l.id,
          d: d([pts[i - 1]!, pts[i]!]),
          n: T ? 1000 / T : 0,
          color: TAKT_COLORS[c]!,
          width: TAKT_WIDTHS[c]! * widthScale.value,
          tip: [
            T ? t("vzg.netTaktTip", { t: T }) : t("vzg.netTaktNone"),
            sym >= 0 ? t("vzg.netTaktSym", { m: sym }) : "",
            t("vzg.netDensityTip", { n, day }),
          ]
            .filter(Boolean)
            .join(" · "),
        });
        continue;
      }
      const c = densityClass(n);
      out.push({
        id: l.id,
        label: [l.ref, l.name].filter(Boolean).join(" ") || l.id,
        d: d([pts[i - 1]!, pts[i]!]),
        n,
        color: DENSITY_COLORS[c]!,
        width: DENSITY_WIDTHS[c]! * widthScale.value,
        tip: t("vzg.netDensityTip", { n, day }),
      });
    }
  }
  return out.sort((a, b) => a.n - b.n);
});

// ---- attributes and their colours (OpenRailwayMap's Turbo scale for speed, Dark2/Set1 categorical)
const ATTRS = [
  "speed",
  "density",
  "takt",
  "electrified",
  "protection",
  "tracks",
  "gauge",
  "operator",
] as const;
type Attr = (typeof ATTRS)[number];
/** old links: ETCS and PZB were views of their own (?attr=etcs, ?attr=pzb) */
const ATTR_ALIASES: Record<string, Attr> = { etcs: "protection", pzb: "protection" };
const attr = computed<Attr>(() => {
  const a = String(route.query.attr ?? "");
  return ATTRS.includes(a as Attr) ? (a as Attr) : (ATTR_ALIASES[a] ?? "speed");
});
const setAttr = (a: Attr) =>
  void router.replace({ query: { ...route.query, attr: a === "speed" ? undefined : a } });

const GREY = "#b8bcc2";
/** train protection, in OpenRailwayMap's colours: ETCS blue (darker = higher level), PZB amber */
const PROTECTION = { etcs2: "#0052cc", etcs1: "#3d8bff", pzb: "#ffb900", none: "#4b4f55" };
/** the other systems (NetPiece.tp, in the build's order: continuous first): name and
 * OpenRailwayMap's colour (features/train_protection.yaml) */
const SYSTEMS: Record<string, [string, string]> = {
  lzb: ["LZB", "#ff0000"],
  zsl90: ["ZSL 90", "#ffc0cb"],
  tvm: ["TVM", "#009966"],
  zbs: ["ZBS", "#00cc66"],
  atc: ["ATC", "#6600cc"],
  scmt: ["SCMT", "#dd11ff"],
  ssc: ["SSC", "#00cc88"],
  zub: ["ZUB", "#069900"],
  atb: ["ATB", "#ff8c00"],
  asfa: ["ASFA", "#ff9092"],
  kvb: ["KVB", "#66cc33"],
  tbl: ["TBL", "#cc00bb"],
  ebicab: ["EBICAB", "#ffc0cb"],
  jkv: ["JKV", "#ffc0cb"],
  evm: ["EVM", "#00cc44"],
  ls: ["LS", "#cc0088"],
  shp: ["SHP", "#cc7a00"],
  als: ["ALS", "#9100cc"],
  zsi127: ["ZSI 127", "#884400"],
  tpws: ["TPWS", "#ffc0cb"],
  aws: ["AWS", "#ccaa00"],
};
const systemName = (s: string) => SYSTEMS[s]?.[0] ?? s.toUpperCase();
/** the other systems on the lines shown, in the build's order */
const systemsUsed = computed(() => {
  const used = new Set(decoded.value.flatMap((l) => l.pieces.flatMap((x) => x.p.tp ?? [])));
  const order = Object.keys(SYSTEMS);
  return [...used].sort((a, b) => order.indexOf(a) - order.indexOf(b));
});
/** speeds shown in the legend: a subset of OpenRailwayMap's legend steps */
const SPEED_LEGEND = [20, 40, 60, 80, 100, 120, 140, 160, 200, 240, 300];
const GAUGES: Record<string, string> = {
  "1435": "#4d4d4d",
  "1000": "#1b9e77",
  "760": "#d95f02",
  "900": "#7570b3",
};
/**
 * by rank: ÖBB red, then ColorBrewer's Dark2
 * (https://colorbrewer2.org/#type=qualitative&scheme=Dark2&n=7)
 */
const OPERATOR_COLORS = [
  "#c8102e",
  "#1b9e77",
  "#d95f02",
  "#7570b3",
  "#e7298a",
  "#66a61e",
  "#e6ab02",
  "#a6761d",
];
/** operators by network length, the biggest get their own colour */
const operators = computed(() => {
  const len = new Map<string, number>();
  for (const l of network.value?.lines ?? [])
    len.set(l.operator ?? "?", (len.get(l.operator ?? "?") ?? 0) + l.pieces.length);
  return [...len]
    .filter(([o]) => o !== "?")
    .sort((a, b) => b[1] - a[1])
    .slice(0, OPERATOR_COLORS.length)
    .map(([o], i) => [o, OPERATOR_COLORS[i]!] as const);
});

interface Style {
  color: string;
  width: number;
  /** legend key */
  key: string;
}
function style(p: NetPiece, operator?: string): Style {
  switch (attr.value) {
    case "density":
    case "takt":
      // the base network thin and grey, the densities drawn on top
      return { color: "#d5d8dc", width: 1.2, key: "base" };
    case "speed": {
      if (p.v === undefined) return { color: GREY, width: 1.4, key: "?" };
      return { color: speedColor(p.v), width: 2.2, key: String(p.v) };
    }
    case "electrified":
      return p.e === undefined
        ? { color: GREY, width: 1.4, key: "?" }
        : p.e
          ? { color: "#2166ac", width: 2.2, key: "yes" }
          : { color: "#e08214", width: 2.2, key: "no" };
    case "protection":
      // the highest system present (ETCS, then the others such as LZB, then PZB), as
      // OpenRailwayMap's train protection layer
      return p.etcs !== undefined && p.etcs >= 2
        ? { color: PROTECTION.etcs2, width: 2.8, key: "etcs2" }
        : p.etcs === 1
          ? { color: PROTECTION.etcs1, width: 2.6, key: "etcs1" }
          : p.tp?.length
            ? { color: SYSTEMS[p.tp[0]!]?.[1] ?? GREY, width: 2.4, key: p.tp[0]! }
            : p.pzb
              ? { color: PROTECTION.pzb, width: 2.2, key: "pzb" }
              : p.pzb === false
                ? { color: PROTECTION.none, width: 1.8, key: "none" }
                : { color: GREY, width: 1.4, key: "?" };
    case "tracks":
      return p.tr === 2
        ? { color: "#1f2328", width: 3.2, key: "2" }
        : { color: "#7a828c", width: 1.3, key: "1" };
    case "gauge": {
      const c = GAUGES[p.g ?? ""];
      return c
        ? { color: c, width: p.g === "1435" ? 1.6 : 2.6, key: p.g! }
        : { color: p.g ? "#e7298a" : GREY, width: p.g ? 2.6 : 1.4, key: p.g ? "other" : "?" };
    }
    case "operator": {
      const c = operators.value.find(([o]) => o === operator)?.[1];
      return c
        ? { color: c, width: 2.2, key: operator! }
        : { color: GREY, width: 1.6, key: "other" };
    }
  }
}

/** legend entries of the current attribute: [colour, width, label] */
const legend = computed<[string, number, string][]>(() => {
  switch (attr.value) {
    case "density":
      return [
        ...DENSITY_COLORS.map(
          (c, i) =>
            [
              c,
              DENSITY_WIDTHS[i]!,
              i === DENSITY_BINS.length - 1
                ? `> ${DENSITY_BINS[i - 1]} ${t("vzg.netPerDay")}`
                : `${i ? DENSITY_BINS[i - 1]! + 1 : 1}–${DENSITY_BINS[i]} ${t("vzg.netPerDay")}`,
            ] as [string, number, string],
        ),
        ["#d5d8dc", 1.2, t("vzg.netDensityNone")],
      ];
    case "takt":
      return [
        ...TAKT_CLASSES.map(
          (T, i) =>
            [
              TAKT_COLORS[i]!,
              TAKT_WIDTHS[i]!,
              T ? t("vzg.netTaktTip", { t: T }) : t("vzg.netTaktNone"),
            ] as [string, number, string],
        ),
        ["#d5d8dc", 1.2, t("vzg.netDensityNone")],
      ];
    case "speed":
      return [
        ...SPEED_LEGEND.map((v) => [speedColor(v), 2.2, `${v} km/h`] as [string, number, string]),
        [GREY, 1.4, t("vzg.mapSpeedUnknown")],
      ];
    case "electrified":
      return [
        ["#2166ac", 2.2, t("vzg.netElectrified")],
        ["#e08214", 2.2, t("vzg.netNotElectrified")],
        [GREY, 1.4, t("vzg.mapSpeedUnknown")],
      ];
    case "protection":
      return [
        [PROTECTION.etcs2, 2.8, "ETCS Level 2"],
        [PROTECTION.etcs1, 2.6, "ETCS Level 1"],
        ...systemsUsed.value.map(
          (s) => [SYSTEMS[s]?.[1] ?? GREY, 2.4, systemName(s)] as [string, number, string],
        ),
        [PROTECTION.pzb, 2.2, "PZB"],
        [PROTECTION.none, 1.8, t("vzg.netNone")],
        [GREY, 1.4, t("vzg.mapSpeedUnknown")],
      ];
    case "tracks":
      return [
        ["#1f2328", 3.2, t("vzg.double")],
        ["#7a828c", 1.3, t("vzg.single")],
      ];
    case "gauge":
      return [
        ...Object.entries(GAUGES).map(([g, c]) => [c, 2.2, `${g} mm`] as [string, number, string]),
        ["#e7298a", 2.6, t("vzg.netOther")],
      ];
    case "operator":
      return [
        ...operators.value.map(([o, c]) => [c, 2.2, o] as [string, number, string]),
        [GREY, 1.6, t("vzg.netOther")],
      ];
  }
  return [];
});

// ---- projection (equirectangular at the network's mean latitude)
const W = 1100;
const PAD = 20;
const HEAD = 64;
const decoded = computed(() =>
  (network.value?.lines ?? []).map((l) => ({
    ...l,
    pieces: l.pieces.map((p) => ({ p, pts: decodePolyline(p.line) })),
  })),
);
/** borders: the country and its federal states, decoded; on land only (not out to sea) */
const areas = computed(() =>
  (boundaries.value?.areas ?? []).map((a) => ({
    code: a.code,
    name: a.name,
    rings: (a.land?.length ? a.land : a.rings).map((r) => decodePolyline(r)),
  })),
);
/** the whole country's region code ("AT", "SI"; ISO 3166-1) */
const CC = computed(() => country.value.toUpperCase());
const countryName = computed(
  () => COUNTRIES.find((c) => c.id === country.value)?.name[locale.value] ?? CC.value,
);
// region: the country or one of its federal states (?region=AT-7)
const region = computed(() => {
  const r = typeof route.query.region === "string" ? route.query.region : CC.value;
  return areas.value.some((a) => a.code === r) ? r : CC.value;
});
const regionName = computed(() => areas.value.find((a) => a.code === region.value)?.name ?? "");
const states = computed(() =>
  areas.value.filter((a) => a.code !== CC.value).sort((a, b) => a.name.localeCompare(b.name)),
);
const setRegion = (r: string) =>
  void router.replace({ query: { ...route.query, region: r === CC.value ? undefined : r } });
/** lines a bit thicker when zoomed into a state */
const widthScale = computed(() => (region.value === CC.value ? 1 : 1.5));

const view = computed(() => {
  // the frame: the region's outline (else all lines), with a small margin
  const outline = areas.value.find((a) => a.code === region.value)?.rings.flat();
  const all = outline?.length
    ? outline
    : decoded.value.flatMap((l) => l.pieces.flatMap((x) => x.pts));
  if (!all.length) return undefined;
  let [s, n, w, e] = [90, -90, 180, -180];
  for (const [la, lo] of all) {
    s = Math.min(s, la);
    n = Math.max(n, la);
    w = Math.min(w, lo);
    e = Math.max(e, lo);
  }
  const m = 0.04 * (n - s);
  [s, n, w, e] = [s - m, n + m, w - m * 1.5, e + m * 1.5];
  const kx = Math.cos((((s + n) / 2) * Math.PI) / 180);
  // at least 1.2 : 1 (tall states such as Vorarlberg get wider, not taller)
  const minW = ((n - s) * 1.2) / kx;
  if (e - w < minW) {
    const c = (w + e) / 2;
    [w, e] = [c - minW / 2, c + minW / 2];
  }
  const mapW = W - 2 * PAD;
  const k = mapW / ((e - w) * kx);
  const mapH = Math.round((n - s) * k);
  return {
    mapH,
    x: (lo: number) => PAD + (lo - w) * kx * k,
    y: (la: number) => HEAD + (n - la) * k,
    kmPerPx: 111.32 / k,
  };
});
/** legend rows; entries fill column by column, up to 5 columns */
const LEG_ROWS = computed(() => Math.ceil(legend.value.length / 5));
const FOOT = computed(() => 34 + LEG_ROWS.value * 18);
const H = computed(() => (view.value ? HEAD + view.value.mapH + FOOT.value : 300));
const d = (pts: [number, number][]) => {
  const v = view.value!;
  return pts
    .map(([la, lo], i) => `${i ? "L" : "M"}${v.x(lo).toFixed(1)},${v.y(la).toFixed(1)}`)
    .join("");
};
/** per line its pieces, drawn thin first (grey/unknown below coloured) */
const drawn = computed(() =>
  decoded.value.map((l) => ({
    id: l.id,
    label: [l.ref, l.name].filter(Boolean).join(" ") || l.id,
    operator: l.operator,
    pieces: l.pieces
      .map((x) => {
        const st = style(x.p, l.operator);
        return { d: d(x.pts), ...st, width: st.width * widthScale.value, p: x.p };
      })
      .sort((a, b) => a.width - b.width),
  })),
);
const scale = computed(() => {
  const v = view.value;
  if (!v) return undefined;
  const target = (W / 8) * v.kmPerPx;
  const km = [5, 10, 20, 25, 50, 100].reduce((a, b) =>
    Math.abs(b - target) < Math.abs(a - target) ? b : a,
  );
  return { km, px: km / v.kmPerPx };
});

const ATTR_LABEL: Record<Attr, string> = {
  speed: "vzg.netSpeed",
  density: "vzg.netDensity",
  takt: "vzg.netTakt",
  electrified: "vzg.netElectrification",
  protection: "vzg.netProtection",
  tracks: "vzg.netTracks",
  gauge: "vzg.netGauge",
  operator: "vzg.netOperator",
};
const attrLabel = (a: Attr) =>
  ATTR_LABEL[a].startsWith("vzg.") ? t(ATTR_LABEL[a] as never) : ATTR_LABEL[a];
// "Infrastrukturnetzkarte · Tirol · Geschwindigkeit · zugx"
usePageTitle(() => [
  t("vzg.netTitle"),
  region.value === CC.value ? countryName.value : regionName.value,
  attrLabel(attr.value),
]);
const title = computed(
  () =>
    `${t("vzg.netTitle")}${region.value === CC.value ? "" : ` ${regionName.value}`} – ${attrLabel(attr.value)}`,
);

function tip(l: { label: string; operator?: string }, p: NetPiece): TipContent {
  return {
    title: l.label,
    lines: [
      l.operator,
      p.v !== undefined && t("vzg.tipSpeedHere", { v: p.v }),
      p.e !== undefined && (p.e ? t("vzg.netElectrified") : t("vzg.netNotElectrified")),
      !!p.etcs && `ETCS Level ${p.etcs}`,
      [...(p.tp ?? []).map(systemName), ...(p.pzb ? ["PZB"] : [])].join(", ") || false,
      p.tr === 2 ? t("vzg.double") : t("vzg.single"),
      p.g && p.g !== "1435" && `${p.g} mm`,
    ],
  };
}
function go(id: string, e: MouseEvent) {
  if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
  e.preventDefault();
  void router.push(`/vzg/${id}/map`);
}

const svgEl = shallowRef<SVGSVGElement>();
function exportSvg() {
  if (!svgEl.value) return;
  const svg = svgEl.value.cloneNode(true) as SVGSVGElement;
  for (const a of ["class", "role", "aria-label"]) svg.removeAttribute(a);
  for (const el of svg.querySelectorAll("a")) el.removeAttribute("href");
  for (const el of svg.querySelectorAll("[aria-description],[aria-label],[data-tip-label]")) {
    el.removeAttribute("aria-description");
    el.removeAttribute("aria-label");
    el.removeAttribute("data-tip-label");
  }
  const meta = document.createElementNS("http://www.w3.org/2000/svg", "title");
  meta.textContent = title.value;
  svg.prepend(meta);
  download(
    `<?xml version="1.0" encoding="UTF-8"?>\n${new XMLSerializer().serializeToString(svg)}`,
    `zugx_Infrastrukturnetzkarte_${(region.value === CC.value ? (COUNTRIES.find((c) => c.id === country.value)?.name.de ?? CC.value) : regionName.value).replace(/[^\p{L}\p{N}]+/gu, "_")}_${attr.value}.svg`,
  );
}
const SANS = "Liberation Sans, Arial, Nimbus Sans L, Helvetica, sans-serif";
const url = computed(() => {
  const q = new URLSearchParams();
  if (attr.value !== "speed") q.set("attr", attr.value);
  if (region.value !== CC.value) q.set("region", region.value);
  return `${location.origin}/vzg/netz${q.size ? `?${q}` : ""}`;
});
</script>

<template>
  <section class="vzg-map">
    <div class="no-print mb-2 flex flex-wrap items-center gap-2">
      <h1 class="m-0 text-xl">{{ $t("vzg.netTitle") }}</h1>
      <select
        class="input text-sm"
        :value="region"
        :aria-label="$t('vzg.netRegion')"
        @change="setRegion(($event.target as HTMLSelectElement).value)"
      >
        <option :value="CC">{{ countryName }}</option>
        <option v-for="a in states" :key="a.code" :value="a.code">{{ a.name }}</option>
      </select>
      <span class="ml-auto flex flex-wrap gap-1 text-xs">
        <button
          v-for="a in ATTRS"
          :key="a"
          class="btn"
          :class="attr === a && 'btn-on'"
          :aria-pressed="attr === a"
          @click="setAttr(a)"
        >
          {{ attrLabel(a) }}
        </button>
        <button class="btn" @click="exportSvg">⤓ SVG</button>
      </span>
    </div>
    <div v-if="view" class="map-card overflow-x-auto">
      <svg
        ref="svgEl"
        xmlns="http://www.w3.org/2000/svg"
        :viewBox="`0 0 ${W} ${H}`"
        :width="W"
        :height="H"
        :font-family="SANS"
        role="img"
        :aria-label="title"
        class="block h-auto max-w-full"
      >
        <rect :width="W" :height="H" fill="#ffffff" />
        <text :x="PAD" y="30" font-size="20" font-weight="700" fill="#1f2328">{{ title }}</text>
        <text :x="PAD" y="50" font-size="11" fill="#5b636c">
          {{ $t("vzg.netSubtitle", { n: drawn.length })
          }}{{
            attr === "density"
              ? ` · ${$t("vzg.netDensitySubtitle", { day: density?.day ?? "" })}`
              : attr === "takt"
                ? ` · ${$t("vzg.netTaktSubtitle", { day: density?.day ?? "" })}`
                : ""
          }}
        </text>
        <!-- land and borders (OSM): Austria filled, federal states dashed -->
        <defs>
          <clipPath id="net-clip">
            <rect :x="PAD" :y="HEAD" :width="W - 2 * PAD" :height="view.mapH" />
          </clipPath>
        </defs>
        <g clip-path="url(#net-clip)">
          <path
            v-for="a in areas.filter((x) => x.code === 'AT')"
            :key="a.code"
            :d="a.rings.map((r) => `${d(r)}Z`).join('')"
            :fill="region === 'AT' ? '#f4f3ee' : '#fafaf7'"
            stroke="none"
          />
          <path
            v-for="a in areas.filter((x) => x.code === region && region !== 'AT')"
            :key="`r${a.code}`"
            :d="a.rings.map((r) => `${d(r)}Z`).join('')"
            fill="#f1efe7"
            stroke="none"
          />
          <path
            v-for="a in areas.filter((x) => x.code !== 'AT')"
            :key="a.code"
            :d="a.rings.map((r) => `${d(r)}Z`).join('')"
            fill="none"
            stroke="#a7adb4"
            stroke-width="0.8"
            stroke-dasharray="4 3"
          />
          <path
            v-for="a in areas.filter((x) => x.code === 'AT')"
            :key="`b${a.code}`"
            :d="a.rings.map((r) => `${d(r)}Z`).join('')"
            fill="none"
            stroke="#6b7280"
            stroke-width="1.4"
          />
        </g>
        <g fill="none" stroke-linecap="round" stroke-linejoin="round" clip-path="url(#net-clip)">
          <a
            v-for="l in drawn"
            :key="l.id"
            :href="`/vzg/${l.id}/map`"
            class="net-line"
            @click="go(l.id, $event)"
          >
            <!-- speed: a dark edge, the light yellow-green classes would vanish on white -->
            <template v-if="attr === 'speed'">
              <path
                v-for="(x, i) in l.pieces"
                :key="`c${i}`"
                :d="x.d"
                stroke="#3a3f45"
                :stroke-width="x.width + 1.6"
              />
            </template>
            <path
              v-for="(x, i) in l.pieces"
              :key="i"
              v-tip="tip(l, x.p)"
              data-tip-at="pointer"
              :d="x.d"
              :stroke="x.color"
              :stroke-width="x.width"
            />
          </a>
        </g>
        <!-- trains per day (density mode), busiest on top; casing for the pale classes -->
        <g
          v-if="attr === 'density' || attr === 'takt'"
          fill="none"
          stroke-linecap="round"
          clip-path="url(#net-clip)"
        >
          <path
            v-for="(x, i) in densitySegments"
            :key="`dc${i}`"
            :d="x.d"
            stroke="#5b636c"
            :stroke-width="x.width + 1.2"
          />
          <a
            v-for="(x, i) in densitySegments"
            :key="`d${i}`"
            :href="`/vzg/${x.id}/map`"
            class="net-line"
            @click="go(x.id, $event)"
          >
            <path
              v-tip="{ title: x.label, lines: [x.tip] }"
              data-tip-at="pointer"
              :d="x.d"
              :stroke="x.color"
              :stroke-width="x.width"
            />
          </a>
        </g>
        <!-- scale bar -->
        <g
          v-if="scale"
          :transform="`translate(${PAD + 6} ${HEAD + view.mapH - 10})`"
          font-size="10"
          fill="#1f2328"
        >
          <rect :width="scale.px" height="5" fill="#ffffff" stroke="#1f2328" stroke-width="1" />
          <rect :width="scale.px / 2" height="5" fill="#1f2328" />
          <text y="-4">0</text>
          <text :x="scale.px" y="-4" text-anchor="middle">{{ scale.km }} km</text>
        </g>
        <!-- legend -->
        <g :transform="`translate(${PAD} ${HEAD + view.mapH + 22})`" font-size="11" fill="#1f2328">
          <g
            v-for="([c, w, label], i) in legend"
            :key="i"
            :transform="`translate(${Math.floor(i / LEG_ROWS) * 210} ${(i % LEG_ROWS) * 18})`"
          >
            <line x1="0" x2="26" y1="-4" y2="-4" :stroke="c" :stroke-width="w + 1" />
            <text x="32">{{ label }}</text>
          </g>
        </g>
        <text :x="PAD" :y="H - 10" font-size="9.5" fill="#5b636c">
          {{ $t("vzg.mapSources", { date: index?.osmDate ?? index?.created ?? "" }) }} ·
          {{ $t("vzg.exportMadeWith", { url }) }}
        </text>
      </svg>
    </div>
  </section>
</template>

<style>
.vzg-map .net-line {
  cursor: pointer;
}
.vzg-map .net-line:hover path {
  stroke-width: 4;
}
</style>
