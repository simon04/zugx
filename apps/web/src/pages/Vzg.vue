<script setup lang="ts">
// VzG-Grafik: permitted speeds along one line (Streckennummer per VzG/Streckenlisten) and one
// Regelgleis, modelled on ÖBB's VzG pages — vertical km axis in the direction of travel, columns
// km · operating points/signals · km of the speed changes · speed diagram · curve radii · km.
// Data: packages/vzg/data (from OpenStreetMap, ODbL).
import type {
  VzgElevation,
  VzgIndex,
  VzgLine,
  VzgPoint,
  VzgProblems,
  VzgStructure,
  VzgTrack,
} from "@zugx/vzg";
import { computed, nextTick, onMounted, ref, shallowRef, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import VzgIndexView from "../components/VzgIndex.vue";
import VzgAbbr from "../components/VzgAbbr.vue";
import VzgBand from "../components/VzgBand.vue";
import VzgElevationView from "../components/VzgElevation.vue";
import VzgProfile from "../components/VzgProfile.vue";
import SectionPicker from "../components/SectionPicker.vue";
import { useI18n } from "../i18n/index.ts";
import { usePageTitle } from "../lib/title.ts";
import { country } from "../lib/country.ts";
import { lineCountry, vzgElevation, vzgFile, vzgLine, vzgProblem } from "../lib/vzg-data.ts";
import { itemWikidata } from "../lib/wikidata.ts";
import { download, standaloneSvg } from "../lib/svg-export.ts";
import type { TipContent } from "../lib/tip.ts";
import { useLocalStorage } from "@vueuse/core";
import {
  CURVE_DEFAULTS,
  curveProfile,
  curveSpeed,
  deficiencyFor,
  lateralAcc,
  type CurveParams,
} from "../lib/curve-speed.ts";

const route = useRoute();
const router = useRouter();
const index = shallowRef<VzgIndex>();
const data = shallowRef<VzgLine>();
/** elevation profile of the line (Austria; absent where not built) */
const elevation = shallowRef<VzgElevation>();
/** a known problem of the line's data (problems.toml), shown above the chart */
const problem = shallowRef<VzgProblems[string]>();
/** the known problems of the index's country, marked in the line list */
const problems = shallowRef<VzgProblems>();
const missing = ref(false);

const slug = computed(() => (route.params.line ? String(route.params.line) : undefined));

// the index: the selected country's lines (navbar); a line of another country (a link) selects
// its country
watch(
  country,
  async (c) => {
    [index.value, problems.value] = await Promise.all([
      vzgFile<VzgIndex>("index", c),
      vzgFile<VzgProblems>("problems", c),
    ]);
  },
  { immediate: true },
);

watch(
  slug,
  async (s) => {
    data.value = undefined;
    elevation.value = undefined;
    problem.value = undefined;
    missing.value = false;
    if (!s) return;
    const c = lineCountry(s);
    if (!c) return void (missing.value = true);
    country.value = c;
    [data.value, elevation.value, problem.value] = await Promise.all([
      vzgLine<VzgLine>(s),
      vzgElevation<VzgElevation>(s),
      vzgProblem(s),
    ]);
  },
  { immediate: true },
);

function setQuery(patch: Record<string, string | number | undefined>) {
  const q: Record<string, string> = {};
  for (const [k, v] of Object.entries({ ...route.query, ...patch }))
    if (v !== undefined) q[k] = String(v);
  void router.replace({ query: q });
}

// ---- selection: track (?t=), direction (?rev=1), scale (?z= px per km), all signals (?all=1)
const track = computed<VzgTrack | undefined>(() => {
  const ts = data.value?.tracks ?? [];
  return ts.find((t) => t.track === route.query.t) ?? ts[0];
});
const trackElevation = computed(() =>
  elevation.value?.tracks.find((e) => e.track === track.value?.track),
);
/** km increase in the direction of travel: Regelgleis 1 → increasing, 2 → decreasing */
const increasing = computed(() => (track.value?.track === "2") === (route.query.rev === "1"));

// ---- section (?a=, ?b=: names of the stations at its lower and higher km), as in the Bildfahrplan
/** stations and halts of the track, one per name, in km order */
const trackStations = computed(() => {
  const seen = new Set<string>();
  const tr = track.value;
  if (!tr) return [];
  // within the track's km range (as the chart): stray points with a wrong km stay out
  const [lo, hi] = [Math.min(tr.kmFrom, tr.kmTo) - 1, Math.max(tr.kmFrom, tr.kmTo) + 1];
  return tr.points
    .filter(
      (p): p is VzgPoint & { label: string } =>
        !!p.label && (p.kind === "station" || p.kind === "halt") && p.km > lo && p.km < hi,
    )
    .sort((a, b) => a.km - b.km)
    .filter((p) => !seen.has(p.label) && !!seen.add(p.label));
});
const stationKm = (name: unknown) =>
  typeof name === "string" ? trackStations.value.find((p) => p.label === name)?.km : undefined;
/** km range of the chosen section; undefined: the whole track */
const section = computed(() => {
  const a = stationKm(route.query.a);
  const b = stationKm(route.query.b);
  if (a === undefined && b === undefined) return undefined;
  const lo = a ?? trackStations.value[0]?.km ?? 0;
  const hi = b ?? trackStations.value.at(-1)?.km ?? 0;
  return lo === hi ? undefined : { lo: Math.min(lo, hi), hi: Math.max(lo, hi) };
});
/** the pickers' stations in the direction of travel, and the first and last one shown */
const pickerStations = computed(() => {
  const st = trackStations.value.map((p) => ({ id: p.label, name: p.label, km: p.km }));
  return increasing.value ? st : st.reverse();
});
const shownStations = computed(() => {
  const r = section.value;
  return r
    ? pickerStations.value.filter((p) => p.km >= r.lo - 1e-6 && p.km <= r.hi + 1e-6)
    : pickerStations.value;
});
/** first/last station as shown: the direction of travel follows from their order */
function setSection(first: string, last: string) {
  const a = stationKm(first);
  const b = stationKm(last);
  if (a === undefined || b === undefined || first === last) return;
  const inc = a < b;
  const [lo, hi] = inc ? [first, last] : [last, first];
  const st = trackStations.value;
  const t2 = track.value?.track === "2";
  setQuery({
    a: lo === st[0]?.label ? undefined : lo,
    b: hi === st.at(-1)?.label ? undefined : hi,
    rev: (inc ? t2 : !t2) ? "1" : undefined,
  });
}
const swapDirection = () => setQuery({ rev: route.query.rev === "1" ? undefined : "1" });
const resetSection = () => setQuery({ a: undefined, b: undefined, rev: undefined });
const ZOOMS = [15, 40, 100, 250];
const z = computed(() => {
  const v = Number(route.query.z);
  return ZOOMS.includes(v) ? v : 40;
});
const allSignals = computed(() => route.query.all === "1");

// ---- layout
const W = 900;
const TOP = 46;
const BOTTOM = 24;
const COL = { km: 44, sym: 62, label: 72, change: 366, d0: 384, d1: 770, curve: 780, km2: 896 };

const domain = computed(() => {
  const t = track.value;
  if (!t) return { lo: 0, hi: 1 };
  if (section.value) return section.value;
  // points just outside the path's km range (e.g. the first station) still belong on the sheet
  const near = t.points.filter((p) => p.km > t.kmFrom - 1 && p.km < t.kmTo + 1).map((p) => p.km);
  return { lo: Math.min(t.kmFrom, ...near), hi: Math.max(t.kmTo, ...near) };
});
const H = computed(() => TOP + BOTTOM + (domain.value.hi - domain.value.lo) * z.value);
const y = (km: number) =>
  TOP + (increasing.value ? km - domain.value.lo : domain.value.hi - km) * z.value;

/** the highest permitted speed on the track */
const trackTop = computed(() =>
  Math.max(0, ...(track.value?.speeds ?? []).flatMap((s) => [s[2] ?? 0, s[3] ?? 0])),
);
const vmax = computed(() => {
  const v = Math.max(trackTop.value, curveOn.value ? curveTop.value : 0);
  return Math.max(100, Math.ceil(v / 20) * 20);
});

// ---- curve limit (?kurve=1): the speed the curves allow with the given cant and cant
// deficiency, capped at an adjustable line top speed (lib/curve-speed.ts); kept in the browser
const curveOn = computed(() => route.query.kurve === "1");
const curveParams = useLocalStorage<CurveParams & { top: number | null }>(
  "zugx:vzg-curve",
  { ...CURVE_DEFAULTS, top: null },
  { mergeDefaults: true },
);
/** line top speed: as set, else the track's highest permitted speed */
const curveTop = computed(() => curveParams.value.top || trackTop.value || 160);
function setCurve(k: "top" | "cant" | "deficiency" | "smooth" | "acc", v: string) {
  const n = Number(v.replace(",", "."));
  // lateral acceleration: stored as the cant deficiency it stands for
  if (k === "acc") {
    if (Number.isFinite(n) && n >= 0 && n <= 3)
      curveParams.value = { ...curveParams.value, deficiency: Math.round(deficiencyFor(n)) };
    return;
  }
  if (k === "top" && (v === "" || n === 0)) curveParams.value = { ...curveParams.value, top: null };
  else if (Number.isFinite(n) && n >= 0 && n <= (k === "smooth" ? 5000 : 400))
    curveParams.value = { ...curveParams.value, [k]: n };
}
const curveLimitPath = computed(() => {
  const tr = track.value;
  if (!curveOn.value || !tr) return "";
  const { lo, hi } = section.value ?? { lo: tr.kmFrom, hi: tr.kmTo };
  const secs = curveProfile(tr.curves ?? [], lo, hi, curveTop.value, curveParams.value);
  const pts = secs.flatMap(([a, b, v]) => [
    [vx(v), y(a)],
    [vx(v), y(b)],
  ]);
  return pts.length ? `M${pts.map(([px, py]) => `${px},${py}`).join("L")}` : "";
});
const vx = (v: number) => COL.d0 + (v / vmax.value) * (COL.d1 - COL.d0);
const vGrid = computed(() => Array.from({ length: vmax.value / 20 + 1 }, (_, i) => i * 20));

const kmTicks = computed(() => {
  const { lo, hi } = domain.value;
  const step = z.value >= 100 ? 0.1 : z.value >= 15 ? 1 : 5;
  const labelEvery = z.value >= 250 ? 0.5 : z.value >= 40 ? 1 : 5;
  const out: { km: number; label: boolean }[] = [];
  for (let k = Math.ceil(lo / step) * step; k <= hi + 1e-9; k += step) {
    const r = Math.round(k * 10) / 10;
    out.push({ km: r, label: Math.abs(r / labelEvery - Math.round(r / labelEvery)) < 1e-6 });
  }
  return out;
});

// ---- speeds in the direction of travel (solid) and the opposite direction (dash-dot)
type Sec = { a: number; b: number; v: number | null; o: number | null };
const sections = computed<Sec[]>(() => {
  const { lo, hi } = section.value ?? { lo: -Infinity, hi: Infinity };
  return (track.value?.speeds ?? [])
    .filter(([a, b]) => b > lo && a < hi)
    .map(([a, b, up, down]) => ({
      a: Math.max(a, lo),
      b: Math.min(b, hi),
      v: increasing.value ? up : down,
      o: increasing.value ? down : up,
    }));
});
/** step line through the sections: runs of [x, y] points (gaps where the speed is unknown) */
function stepRuns(pick: (s: Sec) => number | null): [number, number][][] {
  const runs: [number, number][][] = [];
  let run: [number, number][] = [];
  let lastB = Number.NaN;
  for (const s of sections.value) {
    const v = pick(s);
    if (v === null || Math.abs(lastB - s.a) > 1e-6) {
      if (run.length) runs.push(run);
      run = [];
    }
    if (v === null) continue;
    run.push([vx(v), y(s.a)], [vx(v), y(s.b)]);
    lastB = s.b;
  }
  if (run.length) runs.push(run);
  return runs;
}
const line = (run: [number, number][]) => `M${run.map(([px, py]) => `${px},${py}`).join("L")}`;
const travelRuns = computed(() => stepRuns((s) => s.v));
const travelPath = computed(() => travelRuns.value.map(line).join(""));
const oppositePath = computed(() =>
  sections.value.some((s) => s.o !== s.v)
    ? stepRuns((s) => s.o)
        .map(line)
        .join("")
    : "",
);
/** area under the speed line: one rectangle per section */
const fillRects = computed(() =>
  sections.value
    .filter((s) => s.v !== null)
    .map((s) => ({
      y: Math.min(y(s.a), y(s.b)),
      h: Math.abs(y(s.b) - y(s.a)),
      w: vx(s.v!) - COL.d0,
    })),
);

/** greedy label placement: keep a label only if it does not overlap one already placed */
function place<T>(items: T[], yOf: (t: T) => number, gap: number): T[] {
  const taken: number[] = [];
  return items.filter((it) => {
    const yy = yOf(it);
    if (taken.some((t) => Math.abs(t - yy) < gap)) return false;
    taken.push(yy);
    return true;
  });
}

/** speed changes in the direction of travel: km (column 6) and the new speed next to the line */
const changes = computed(() => {
  const out: { km: number; v: number | null }[] = [];
  const secs = increasing.value ? sections.value : [...sections.value].reverse();
  let prev: number | null | undefined;
  for (const s of secs) {
    if (s.v !== prev) out.push({ km: increasing.value ? s.a : s.b, v: s.v });
    prev = s.v;
  }
  return place(out, (c) => y(c.km), 11);
});

// ---- operating points and signals
const MINOR = new Set([
  "shunting",
  "minor",
  "electricity",
  "crossing",
  "crossing_distant",
  "train_protection",
]);
/** named stop positions without a station/halt node of that name stand for a halt */
const stopHalts = computed(() => {
  const ps = track.value?.points ?? [];
  const named = new Set(
    ps.filter((p) => p.kind === "station" || p.kind === "halt").map((p) => p.label),
  );
  const seen = new Set<string>();
  return new Set(
    ps.filter((p) => {
      if (p.kind !== "stop" || !p.label || named.has(p.label) || seen.has(p.label)) return false;
      seen.add(p.label);
      return true;
    }),
  );
});
const isMain = (p: VzgPoint) => p.kind === "station" || p.kind === "halt" || stopHalts.value.has(p);
const visiblePoints = computed(() => {
  const t = track.value;
  if (!t) return [];
  return t.points.filter((p) => {
    if (p.km < domain.value.lo || p.km > domain.value.hi) return false;
    if (p.kind === "stop") return stopHalts.value.has(p) || allSignals.value;
    if (p.kind === "signal")
      return allSignals.value || (p.signal ?? "").split(",").some((s) => s && !MINOR.has(s));
    return true;
  });
});
/** labelled points: stations and halts first, then signals where there is room */
const labelled = computed(() => {
  const ps = visiblePoints.value.filter((p) => p.label);
  const ordered = [...ps.filter(isMain), ...ps.filter((p) => !isMain(p))];
  return new Set(place(ordered, (p) => y(p.km), 11));
});
const stationLines = computed(() => visiblePoints.value.filter(isMain));

function signalColor(p: VzgPoint) {
  const s = p.signal ?? "";
  if (s.includes("speed_limit")) return "var(--warn)";
  if (/(^|,)main/.test(s)) return "var(--bad)";
  if (s.includes("distant")) return "var(--good)";
  return "var(--muted)";
}
// ---- tooltips
const { t, tm, locale } = useI18n();
/** km localized with `d` decimals; values that round to zero without a sign ("0", not "-0") */
const kmText = (km: number, d = 3) =>
  (Math.round(km * 10 ** d) === 0 ? 0 : km).toLocaleString(locale.value, {
    minimumFractionDigits: d,
    maximumFractionDigits: d,
  });
const sigName = (s: string) => (tm("vzg.sig") as Record<string, string>)[s] ?? s;
const kindName = (k: string) => (tm("vzg.kind") as Record<string, string>)[k] ?? k;
/** permitted speed at a km, in the direction of travel and the opposite one */
function speedAt(km: number) {
  const s = sections.value.find((x) => km >= Math.min(x.a, x.b) && km <= Math.max(x.a, x.b));
  return s ? { v: s.v, o: s.o } : undefined;
}
function speedLine(km: number): string {
  const s = speedAt(km);
  if (!s || s.v === null) return t("vzg.tipNoSpeed");
  return s.o !== null && s.o !== s.v
    ? t("vzg.tipSpeedBoth", { v: s.v, o: s.o })
    : t("vzg.tipSpeedHere", { v: s.v });
}
function pointTip(p: VzgPoint): TipContent {
  const types =
    p.kind === "signal"
      ? (p.signal ?? "").split(",").filter(Boolean).map(sigName).join(" + ") || kindName("signal")
      : kindName(stopHalts.value.has(p) ? "halt" : p.kind);
  return {
    title: p.label ? (p.kind === "signal" ? `${types} ${p.label}` : p.label) : types,
    lines: [
      p.label && p.kind !== "signal" && types,
      t(p.measured ? "vzg.tipKmMeasured" : "vzg.tipKmInterpolated", { km: kmText(p.km) }),
      p.ele !== undefined && t("vzg.ele", { m: p.ele }),
      speedLine(p.km),
    ],
  };
}
function sectionTip(s: Sec): TipContent {
  const [a, b] = increasing.value ? [s.a, s.b] : [s.b, s.a];
  return {
    title: s.v === null ? t("vzg.tipNoSpeed") : `${s.v} km/h`,
    lines: [
      t("vzg.tipTravel"),
      t("vzg.tipSection", { from: kmText(a), to: kmText(b), len: kmText(Math.abs(b - a), 2) }),
      s.o !== null && s.o !== s.v && t("vzg.tipOpposite", { o: s.o }),
    ],
  };
}
function curveTip(c: [number, number, number]): TipContent {
  return {
    title: t("vzg.tipCurve", { r: c[2] }),
    lines: [
      t("vzg.tipSection", {
        from: kmText(c[0]),
        to: kmText(c[1]),
        len: kmText(Math.abs(c[1] - c[0]), 2),
      }),
      speedLine((c[0] + c[1]) / 2),
      curveOn.value &&
        t("vzg.tipCurveLimit", {
          v: Math.min(curveTop.value, curveSpeed(c[2], curveParams.value)),
          u: curveParams.value.cant,
          uf: curveParams.value.deficiency,
        }),
      t("vzg.tipCurveEst"),
    ],
  };
}

const curves = computed(() =>
  (track.value?.curves ?? [])
    .filter((c) => c[1] >= domain.value.lo && c[0] <= domain.value.hi)
    .map(
      (c) =>
        [Math.max(c[0], domain.value.lo), Math.min(c[1], domain.value.hi), c[2]] as [
          number,
          number,
          number,
        ],
    ),
);
const curveLabels = computed(() => new Set(place(curves.value, (c) => y((c[0] + c[1]) / 2), 11)));
const curveOpacity = (r: number) => Math.max(0.15, Math.min(0.9, 300 / r));

// ---- bridges and tunnels: a bar just left of the speed diagram, at the speed changes' km
const structures = computed(() =>
  (track.value?.structures ?? []).filter(
    (s) => s.kmTo >= domain.value.lo && s.kmFrom <= domain.value.hi,
  ),
);
const clampKm = (km: number) => Math.max(domain.value.lo, Math.min(domain.value.hi, km));
const structY = (s: VzgStructure) => Math.min(y(clampKm(s.kmFrom)), y(clampKm(s.kmTo)));
const structH = (s: VzgStructure) =>
  Math.max(1.5, Math.abs(y(clampKm(s.kmTo)) - y(clampKm(s.kmFrom))));
function structureTip(s: VzgStructure): TipContent {
  const kind = t(s.kind === "bridge" ? "vzg.bandBridge" : "vzg.bandTunnel");
  const [a, b] = increasing.value ? [s.kmFrom, s.kmTo] : [s.kmTo, s.kmFrom];
  return {
    title: s.name ?? kind,
    lines: [
      s.name && kind,
      `${s.length} m`,
      t("vzg.tipSection", { from: kmText(a), to: kmText(b), len: kmText(Math.abs(b - a), 2) }),
      speedLine((s.kmFrom + s.kmTo) / 2),
    ],
  };
}

// ---- SVG export (e.g. for Wikimedia Commons): caption, data sources, link back to this view
const chart = ref<SVGSVGElement>();
/** view: speed chart (default) or Streckenband (?ansicht=band) */
const band = computed(() => route.query.ansicht === "band");
// "VzG-Grafik · 101 01 Westbahn · Gleis 2 · zugx" (Streckenband: "Streckenband · …")
usePageTitle(() => {
  const l = data.value;
  return [
    band.value ? t("vzg.band") : t("nav.vzg"),
    l && [l.ref, l.name].filter(Boolean).join(" "),
    l && l.tracks.length > 1 && track.value && `${t("vzg.track")} ${track.value.track}`,
  ];
});
const bandView = ref<{ svg?: SVGSVGElement }>();
const elevationView = ref<{ svg?: SVGSVGElement }>();
/** download the chart, the Streckenband or (`ele`) the elevation profile as SVG */
function exportSvg(ele = false) {
  const l = data.value;
  const tr = track.value;
  const el = ele ? elevationView.value?.svg : band.value ? bandView.value?.svg : chart.value;
  if (!el || !l || !tr) return;
  // stations in the direction of travel: first and last
  const st = tr.points.filter((p) => p.kind === "station" && p.label).sort((a, b) => a.km - b.km);
  const ends = increasing.value
    ? [st[0]?.label, st.at(-1)?.label]
    : [st.at(-1)?.label, st[0]?.label];
  if (section.value)
    [ends[0], ends[1]] = [shownStations.value[0]?.name, shownStations.value.at(-1)?.name];
  const dir = ends.every(Boolean) ? `${ends[0]} → ${ends[1]}` : "";
  const line = [l.ref, l.name].filter(Boolean).join(" ");
  const kind = ele ? t("vzg.eleProfile") : band.value ? t("vzg.band") : t("vzg.title");
  const caption = `${kind} ${line} – ${t("vzg.track")} ${tr.track}${dir ? `: ${dir}` : ""}`;
  const subtitle = [
    l.operator,
    l.gauge && l.gauge !== "1435" ? `${l.gauge} mm` : "",
    section.value
      ? `km ${kmText(section.value.lo, 1)} – ${kmText(section.value.hi, 1)}`
      : `km ${kmText(Math.min(tr.kmFrom, tr.kmTo), 1)} – ${kmText(Math.max(tr.kmFrom, tr.kmTo), 1)}`,
    `${kmText(section.value ? section.value.hi - section.value.lo : tr.length, 1)} km`,
  ]
    .filter(Boolean)
    .join(" · ");
  const url = `${location.origin}${route.fullPath}`;
  const svg = standaloneSvg(el, {
    title: caption,
    description: ele ? t("vzg.eleExportDesc") : t("vzg.exportDesc"),
    caption,
    subtitle,
    footer: [
      ele ? t("vzg.eleLegend") : band.value ? t("vzg.bandLegend") : t("vzg.exportLegend"),
      t("vzg.exportData", { date: index.value?.osmDate ?? index.value?.created ?? "" }),
      ...(ele ? [t("vzg.eleData")] : []),
      t("vzg.exportMadeWith", { url }),
    ],
  });
  const name = ele ? "Hoehenprofil" : band.value ? "Streckenband" : "VzG";
  const file = `zugx_${name}_${(line || l.id).replace(/[^\p{L}\p{N}]+/gu, "_")}_${t("vzg.track")}_${tr.track}.svg`;
  download(svg, file);
}

// ---- connecting lines (build time: same station on other lines ≥ 5 km)
const connections = computed(() => {
  const d = domain.value;
  return (data.value?.connections ?? [])
    .filter((c) => c.km >= d.lo - 1 && c.km <= d.hi + 1)
    .sort((a, b) => (increasing.value ? a.km - b.km : b.km - a.km));
});
/** link to another line's chart at a km (same track number if it has it) */
const kmParam = (km: number) => String(Math.round(km * 10) / 10 || 0);
const lineLink = (o: { id: string; km: number }) => ({
  path: `/vzg/${o.id}`,
  query: { km: kmParam(o.km) },
});
/** OSM names sometimes repeat the number ("267 01 Pinzgauer Lokalbahn") */
const lineName = (o: { ref?: string; name?: string }) =>
  o.ref && o.name?.startsWith(o.ref) ? o.name.slice(o.ref.length).trim() : o.name;
const lineText = (o: { ref?: string; name?: string; id: string }) =>
  [o.ref, lineName(o)].filter(Boolean).join(" ") || o.id;
/** in the chart: markers at the junction stations whose label is shown */
const connectionMarks = computed(() =>
  connections.value.filter((c) =>
    [...labelled.value].some((p) => p.label === c.station || Math.abs(p.km - c.km) < 0.05),
  ),
);
function openLine(o: { id: string; km: number }, e: MouseEvent) {
  if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
  e.preventDefault();
  void router.push(lineLink(o));
}
// ?km=: scroll the chart to that km (links from other lines' junctions)
const scrolledFor = ref("");
watch(
  [data, track, () => route.query.km],
  async ([d, tr, km]) => {
    if (!d || !tr || typeof km !== "string" || scrolledFor.value === `${d.id}@${km}`) return;
    scrolledFor.value = `${d.id}@${km}`;
    await nextTick();
    const el = chart.value;
    if (!el) return;
    const top = el.getBoundingClientRect().top + scrollY + y(Number(km)) - innerHeight / 3;
    scrollTo({ top: Math.max(0, top), behavior: "smooth" });
  },
  { flush: "post" },
);

const entry = computed(() => index.value?.lines.find((l) => l.id === data.value?.id));
/** km of the speed changes: localized, always three decimals (metres) */
const fmt = (km: number) => kmText(km, 3);
</script>

<template>
  <VzgIndexView v-if="!slug && index" :index="index" :problems="problems" />
  <section v-else-if="slug">
    <div class="flex flex-wrap items-center gap-2">
      <h1 class="m-0 text-xl">
        <RouterLink to="/vzg" class="text-[var(--fg)]"
          ><VzgAbbr :text="$t('vzg.title')"
        /></RouterLink>
      </h1>
      <select
        v-if="index"
        class="input text-sm"
        :value="slug"
        :aria-label="$t('vzg.line')"
        @change="router.push({ path: `/vzg/${($event.target as HTMLSelectElement).value}` })"
      >
        <option v-for="l in index.lines" :key="l.id" :value="l.id">
          {{ [l.ref, l.name].filter(Boolean).join(" · ") }}
        </option>
      </select>
      <span v-if="data" class="flex flex-wrap items-center gap-1 text-xs">
        <span class="muted">{{ $t("vzg.track") }}</span>
        <button
          v-for="t in data.tracks"
          :key="t.track"
          class="btn"
          :class="track?.track === t.track && 'btn-on'"
          :aria-pressed="track?.track === t.track"
          v-tip="$t('vzg.trackTip', { n: t.track })"
          @click="setQuery({ t: t.track === data.tracks[0]?.track ? undefined : t.track })"
        >
          {{ t.track }}
        </button>
        <span class="ml-2 flex gap-1">
          <button
            class="btn"
            :class="!band && 'btn-on'"
            :aria-pressed="!band"
            @click="setQuery({ ansicht: undefined })"
          >
            {{ $t("vzg.bandSpeed") }}
          </button>
          <button
            class="btn"
            :class="band && 'btn-on'"
            :aria-pressed="band"
            v-tip="$t('vzg.bandTip')"
            @click="setQuery({ ansicht: 'band' })"
          >
            {{ $t("vzg.band") }}
          </button>
        </span>
        <template v-if="!band">
          <span class="muted ml-2">{{ $t("vzg.zoom") }}</span>
          <button
            v-for="v in ZOOMS"
            :key="v"
            class="btn"
            :class="z === v && 'btn-on'"
            :aria-pressed="z === v"
            @click="setQuery({ z: v === 40 ? undefined : v })"
          >
            {{ v }} px/km
          </button>
          <label class="ml-2 flex items-center gap-1" v-tip="$t('vzg.allSignalsTip')">
            <input
              type="checkbox"
              :checked="allSignals"
              @change="
                setQuery({ all: ($event.target as HTMLInputElement).checked ? '1' : undefined })
              "
            />
            {{ $t("vzg.allSignals") }}
          </label>
          <label class="ml-2 flex items-center gap-1" v-tip="$t('vzg.curveLimitTip')">
            <input
              type="checkbox"
              :checked="curveOn"
              @change="
                setQuery({ kurve: ($event.target as HTMLInputElement).checked ? '1' : undefined })
              "
            />
            {{ $t("vzg.curveLimit") }}
          </label>
          <template v-if="curveOn">
            <label class="flex items-center gap-1" v-tip="$t('vzg.curveTopTip')">
              {{ $t("vzg.curveTop") }}
              <input
                type="number"
                class="input w-20 py-0"
                min="0"
                max="400"
                step="10"
                :placeholder="String(trackTop || 160)"
                :value="curveParams.top ?? ''"
                @change="setCurve('top', ($event.target as HTMLInputElement).value)"
              />
            </label>
            <label class="flex items-center gap-1" v-tip="$t('vzg.cantTip')">
              u
              <input
                type="number"
                class="input w-20 py-0"
                min="0"
                max="200"
                step="5"
                :value="curveParams.cant"
                @change="setCurve('cant', ($event.target as HTMLInputElement).value)"
              />
            </label>
            <label class="flex items-center gap-1" v-tip="$t('vzg.deficiencyTip')">
              u<sub>f</sub>
              <input
                type="number"
                class="input w-20 py-0"
                min="0"
                max="300"
                step="10"
                :value="curveParams.deficiency"
                @change="setCurve('deficiency', ($event.target as HTMLInputElement).value)"
              />
              mm
            </label>
            <label class="flex items-center gap-1" v-tip="$t('vzg.lateralAccTip')">
              ≙ a<sub>q</sub>
              <input
                type="number"
                class="input w-20 py-0"
                min="0"
                max="3"
                step="0.05"
                :value="lateralAcc(curveParams.deficiency).toFixed(2)"
                @change="setCurve('acc', ($event.target as HTMLInputElement).value)"
              />
              m/s²
            </label>
            <label class="flex items-center gap-1" v-tip="$t('vzg.curveSmoothTip')">
              {{ $t("vzg.curveSmooth") }}
              <input
                type="number"
                class="input w-20 py-0"
                min="0"
                max="5000"
                step="50"
                :value="curveParams.smooth"
                @change="setCurve('smooth', ($event.target as HTMLInputElement).value)"
              />
              m
            </label>
          </template>
        </template>
        <button class="btn ml-2" v-tip="$t('vzg.exportTip')" @click="exportSvg()">⤓ SVG</button>
      </span>
    </div>
    <div
      v-if="data && trackStations.length > 1"
      class="mt-2 flex flex-wrap items-center gap-1 text-xs"
    >
      <SectionPicker
        :stations="pickerStations"
        :first="shownStations[0]?.id"
        :last="shownStations.at(-1)?.id"
        :modified="!!(route.query.a || route.query.b || route.query.rev)"
        @section="setSection"
        @swap="swapDirection"
        @reset="resetSection"
      />
      <span class="muted">
        {{ kmText(domain.hi - domain.lo, 1) }} km · {{ shownStations.length }}
        {{ $t("bf.stations") }}
      </span>
    </div>
    <p v-if="missing" class="muted">{{ $t("vzg.noData") }}</p>
    <template v-if="data && track">
      <p v-if="problem" class="card my-2 border-[var(--warn)] p-2 text-sm" role="note">
        <strong class="text-[var(--warn)]"
          >⚠
          {{
            problem.checked ? $t("vzg.problemAsOf", { date: problem.checked }) : $t("vzg.problem")
          }}:</strong
        >
        {{ problem.note }}
      </p>
      <p class="muted my-1 text-xs">
        <span v-if="data.ref" class="mono">{{ data.ref }}</span>
        {{ data.name }}
        <template v-if="data.operator"> · {{ data.operator }}</template>
        <template v-if="data.gauge && data.gauge !== '1435'"> · {{ data.gauge }} mm</template>
        ·
        <RouterLink :to="`/vzg/${data.id}/map`" v-tip="$t('vzg.mapTip')">{{
          $t("vzg.map")
        }}</RouterLink>
        ·
        <RouterLink to="/planung" v-tip="$t('plan.linkTip')">{{ $t("plan.link") }}</RouterLink>
        <template v-if="data.wikidata">
          ·
          <a
            :href="itemWikidata(data.wikidata)"
            target="_blank"
            rel="noopener"
            v-tip="$t('vzg.wikidataTip')"
            >Wikidata</a
          ></template
        >
        <template v-if="data.from || data.to">
          · {{ [data.from, data.to].filter(Boolean).join(" – ") }}</template
        >
        · km {{ kmText(track.kmFrom, 1) }}–{{ kmText(track.kmTo, 1) }} ·
        {{ kmText(track.length, 1) }} km · <span class="text-[var(--fg)]">━</span>
        {{ $t("vzg.travel") }}
        <span v-if="oppositePath">· ─·─ {{ $t("vzg.opposite") }}</span>
        <span v-if="curveLimitPath"
          >· <span class="curvelimit-key">┄</span>
          {{
            $t("vzg.curveLegend", {
              top: curveTop,
              u: curveParams.cant,
              uf: curveParams.deficiency,
              aq: lateralAcc(curveParams.deficiency).toFixed(2),
            })
          }}</span
        >
        · {{ $t("vzg.asOf", { date: index?.osmDate ?? index?.created ?? "" }) }}
      </p>
      <p class="muted my-1 text-xs">
        <span class="inline-block h-2 w-1.5 bg-[var(--link)] align-middle" aria-hidden="true" />
        {{ $t("vzg.curvesTip") }}
      </p>
      <div v-if="band" class="overflow-x-auto">
        <VzgBand
          ref="bandView"
          :line="data"
          :track="track"
          :increasing="increasing"
          :range="section"
        />
      </div>
      <div v-else class="overflow-x-auto">
        <svg
          :viewBox="`0 0 ${W} ${H}`"
          :width="W"
          :height="H"
          ref="chart"
          class="vzg block font-[inherit]"
          role="img"
          :aria-label="`${$t('vzg.title')} ${data.ref ?? data.name} ${$t('vzg.track')} ${track.track}`"
        >
          <!-- column headers -->
          <g class="hdr" font-size="10">
            <text :x="COL.km" y="14" text-anchor="end">km</text>
            <text :x="COL.label" y="14">{{ $t("vzg.stations") }} / {{ $t("vzg.signals") }}</text>
            <text :x="COL.change" y="14" text-anchor="end">{{ $t("vzg.speedChange") }}</text>
            <text :x="(COL.d0 + COL.d1) / 2" y="14" text-anchor="middle">
              {{ $t("vzg.speed") }}
            </text>
            <text :x="COL.curve + 2" y="14" v-tip="$t('vzg.curvesTip')">
              {{ $t("vzg.curves") }}
            </text>
            <text v-for="v in vGrid" :key="v" :x="vx(v)" y="34" text-anchor="middle" class="mono">
              {{ v }}
            </text>
          </g>
          <line :x1="0" :x2="W" :y1="TOP - 6" :y2="TOP - 6" class="rule" />
          <!-- speed grid -->
          <line
            v-for="v in vGrid"
            :key="`g${v}`"
            :x1="vx(v)"
            :x2="vx(v)"
            :y1="TOP - 6"
            :y2="H - BOTTOM"
            class="grid"
            :class="v % 100 === 0 && 'grid-strong'"
          />
          <!-- km axis (left and right) -->
          <g font-size="10" class="mono">
            <template v-for="t in kmTicks" :key="t.km">
              <line
                :x1="COL.km + 4"
                :x2="COL.km + (t.label ? 12 : 8)"
                :y1="y(t.km)"
                :y2="y(t.km)"
                class="tick"
              />
              <line
                :x1="COL.km2 - 40"
                :x2="COL.km2 - 40 - (t.label ? 8 : 4)"
                :y1="y(t.km)"
                :y2="y(t.km)"
                class="tick"
              />
              <template v-if="t.label">
                <text :x="COL.km" :y="y(t.km) + 3.5" text-anchor="end">
                  {{ kmText(t.km, z >= 250 ? 1 : 0) }}
                </text>
                <text :x="COL.km2" :y="y(t.km) + 3.5" text-anchor="end">
                  {{ kmText(t.km, z >= 250 ? 1 : 0) }}
                </text>
              </template>
            </template>
          </g>
          <!-- stations: faint line across the diagram -->
          <line
            v-for="p in stationLines"
            :key="`sl${p.km}${p.label}`"
            :x1="COL.sym"
            :x2="COL.d1"
            :y1="y(p.km)"
            :y2="y(p.km)"
            class="station-line"
          />
          <!-- speed diagram -->
          <rect
            v-for="(r, i) in fillRects"
            :key="`f${i}`"
            :x="COL.d0"
            :y="r.y"
            :width="r.w"
            :height="r.h"
            class="fill"
          />
          <path v-if="oppositePath" :d="oppositePath" class="opposite" />
          <!-- hover targets per speed section (whole diagram width) -->
          <rect
            v-for="(s, i) in sections"
            :key="`h${i}`"
            v-tip="sectionTip(s)"
            :x="COL.d0"
            :y="Math.min(y(s.a), y(s.b))"
            :width="COL.d1 - COL.d0"
            :height="Math.max(2, Math.abs(y(s.b) - y(s.a)))"
            fill="transparent"
            class="hit"
          />
          <path :d="travelPath" class="travel" />
          <path v-if="curveLimitPath" :d="curveLimitPath" class="curvelimit" />
          <!-- bridges (two rails with splayed ends) and tunnels (a dark bar with portals) -->
          <g>
            <g
              v-for="(s, i) in structures"
              :key="`st${i}`"
              v-tip="structureTip(s)"
              class="hit"
              :class="s.kind"
            >
              <rect
                :x="COL.d0 - 13"
                :y="structY(s) - 2"
                width="12"
                :height="structH(s) + 4"
                fill="transparent"
              />
              <template v-if="s.kind === 'tunnel'">
                <rect :x="COL.d0 - 10" :y="structY(s)" width="6" :height="structH(s)" />
                <path
                  :d="`M${COL.d0 - 12},${structY(s)}h10M${COL.d0 - 12},${structY(s) + structH(s)}h10`"
                />
              </template>
              <path
                v-else
                :d="`M${COL.d0 - 12},${structY(s) - 2}l2,2v${structH(s)}l-2,2M${COL.d0 - 2},${structY(s) - 2}l-2,2v${structH(s)}l2,2`"
              />
            </g>
          </g>
          <!-- speed changes -->
          <g font-size="10" class="mono">
            <template v-for="c in changes" :key="`c${c.km}`">
              <line :x1="COL.change + 4" :x2="COL.d0" :y1="y(c.km)" :y2="y(c.km)" class="tick" />
              <text :x="COL.change" :y="y(c.km) + 3.5" text-anchor="end">{{ fmt(c.km) }}</text>
              <text
                v-if="c.v !== null"
                :x="vx(c.v) + (c.v > vmax - 20 ? -4 : 4)"
                :y="y(c.km) + 11"
                :text-anchor="c.v > vmax - 20 ? 'end' : undefined"
                class="v"
              >
                {{ c.v }}
              </text>
            </template>
          </g>
          <!-- operating points and signals -->
          <g font-size="10">
            <g v-for="(p, i) in visiblePoints" :key="i" v-tip="pointTip(p)" class="hit">
              <!-- hover target: the whole row of symbol and label (a signal mark is 6 px) -->
              <rect
                :x="COL.sym - 8"
                :y="y(p.km) - 5"
                :width="(labelled.has(p) ? COL.change - 40 : COL.label) - COL.sym + 8"
                height="10"
                fill="transparent"
              />
              <rect
                v-if="p.kind === 'station'"
                :x="COL.sym - 4"
                :y="y(p.km) - 4"
                width="8"
                height="8"
                class="station"
              />
              <circle
                v-else-if="p.kind === 'halt' || stopHalts.has(p)"
                :cx="COL.sym"
                :cy="y(p.km)"
                r="3.5"
                class="halt"
              />
              <path
                v-else-if="p.kind === 'signal'"
                :d="`M${COL.sym - 6},${y(p.km)}h6`"
                :stroke="signalColor(p)"
                stroke-width="2"
              />
              <circle v-else :cx="COL.sym" :cy="y(p.km)" r="1.5" class="other" />
              <text
                v-if="labelled.has(p)"
                :x="COL.label"
                :y="y(p.km) + 3.5"
                :class="isMain(p) ? 'name' : 'sig mono'"
              >
                {{ p.label
                }}<tspan v-if="isMain(p) && p.ele !== undefined" class="ele" dx="4">{{
                  $t("vzg.ele", { m: p.ele })
                }}</tspan>
              </text>
            </g>
          </g>
          <!-- connecting lines at junction stations: links to their charts -->
          <g font-size="9" class="conn">
            <a
              v-for="c in connectionMarks"
              :key="`c-${c.station}`"
              :href="`/vzg/${c.lines[0]!.id}?km=${kmParam(c.lines[0]!.km)}`"
              v-tip="{
                title: c.station,
                lines: c.lines.map((o) => `↗ ${lineText(o)}`),
              }"
              @click="openLine(c.lines[0]!, $event)"
            >
              <text :x="COL.change - 44" :y="y(c.km) + 3.5" text-anchor="end">
                ↗
                {{
                  c.lines
                    .slice(0, 2)
                    .map((o) => o.ref ?? lineName(o))
                    .join(" · ")
                }}{{ c.lines.length > 2 ? ` +${c.lines.length - 2}` : "" }}
              </text>
            </a>
          </g>
          <!-- curves -->
          <g font-size="9" class="mono">
            <g v-for="(c, i) in curves" :key="`r${i}`" v-tip="curveTip(c)" class="hit">
              <rect
                :x="COL.curve"
                :y="Math.min(y(c[0]), y(c[1]))"
                width="6"
                :height="Math.max(1, Math.abs(y(c[1]) - y(c[0])))"
                class="curve"
                :fill-opacity="curveOpacity(c[2])"
              />
              <text v-if="curveLabels.has(c)" :x="COL.curve + 10" :y="y((c[0] + c[1]) / 2) + 3">
                {{ c[2] }}
              </text>
            </g>
          </g>
        </svg>
      </div>
      <VzgElevationView
        v-if="trackElevation"
        ref="elevationView"
        :line="data"
        :track="track"
        :elevation="trackElevation"
        :increasing="increasing"
        :range="section"
        @export="exportSvg(true)"
      />
      <VzgProfile :line="data" :elevation="elevation?.tracks[0]" />
      <section v-if="connections.length" class="my-3">
        <h2 class="m-0 mb-1 text-base">{{ $t("vzg.connections") }}</h2>
        <ul class="m-0 list-none p-0 text-sm">
          <li v-for="c in connections" :key="c.station" class="py-0.5">
            <span class="mono muted mr-1">km {{ kmText(c.km, 1) }}</span>
            <span class="font-medium">{{ c.station }}</span>:
            <template v-for="(o, i) in c.lines" :key="o.id"
              ><template v-if="i"> · </template
              ><RouterLink :to="lineLink(o)"
                ><span v-if="o.ref" class="mono">{{ o.ref }}</span
                >{{ o.ref && lineName(o) ? " " : "" }}{{ lineName(o) }}</RouterLink
              ></template
            >
          </li>
        </ul>
      </section>
      <p v-if="entry && entry.speedCoverage < 0.95" class="muted text-xs">
        {{ $t("vzg.coverage", { p: Math.round(entry.speedCoverage * 100) }) }}
      </p>
    </template>
  </section>
</template>

<style scoped>
.vzg text {
  fill: var(--fg);
}
.vzg .hdr text {
  fill: var(--muted);
}
.vzg .rule,
.vzg .tick {
  stroke: var(--muted);
  stroke-width: 1;
}
.vzg .grid {
  stroke: var(--line);
  stroke-width: 1;
}
.vzg .grid-strong {
  stroke: var(--muted);
  stroke-opacity: 0.5;
}
.vzg .station-line {
  stroke: var(--line);
  stroke-dasharray: 2 3;
}
.vzg .fill {
  fill: var(--accent);
  fill-opacity: 0.08;
}
.vzg .travel {
  fill: none;
  stroke: var(--accent);
  stroke-width: 2;
}
.vzg .curvelimit {
  fill: none;
  stroke: #d97706;
  stroke-width: 1.5;
  stroke-dasharray: 4 2;
}
.curvelimit-key {
  color: #d97706;
  font-weight: 700;
}
.vzg .opposite {
  fill: none;
  stroke: var(--fg);
  stroke-width: 1;
  stroke-dasharray: 8 3 2 3;
}
.vzg .v {
  fill: var(--accent);
  font-weight: 600;
}
.vzg .station {
  fill: var(--fg);
}
.vzg .halt {
  fill: var(--bg);
  stroke: var(--fg);
  stroke-width: 1.5;
}
.vzg .other {
  fill: var(--muted);
}
.vzg .name {
  font-weight: 600;
}
.vzg .sig {
  fill: var(--muted);
  font-size: 9px;
}
.vzg .conn text {
  fill: var(--link);
}
.vzg .conn a:hover text {
  text-decoration: underline;
}
.vzg .ele {
  font-weight: 400;
  font-size: 9px;
  fill: var(--muted);
}
.vzg .hit {
  cursor: help;
}
.vzg .tunnel rect:not([fill]) {
  fill: var(--muted);
}
.vzg .tunnel path {
  stroke: var(--fg);
  stroke-width: 1.5;
}
.vzg .bridge path {
  fill: none;
  stroke: var(--fg);
  stroke-width: 1.2;
}
.vzg .curve {
  fill: var(--link);
}
</style>
