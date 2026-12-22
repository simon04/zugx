<script setup lang="ts">
// Planning view (/planung, a first try): one VzG line and track, the speed profile from
// OpenStreetMap, from the curves (theoretical) or the lower of both, manual overrides, and test
// trains with an adjustable vehicle — their speed over the line and their paths in a
// time–distance diagram. Everything is kept in this browser (localStorage), export/import as
// JSON. Calculation: lib/plan.ts.
import type { VzgElevation, VzgIndex, VzgLine } from "@zugx/vzg";
import type { Routing } from "@zugx/vzg/routing";
import type { Corridor } from "@zugx/netz";
import { decodeCorridor } from "@zugx/netz/format";
import { corridorFiles, corridorIndexFiles } from "../lib/corridor-files.ts";
import { viennaDate } from "../lib/format.ts";
import { sheetsOn, timetablePaths } from "../lib/plan-timetable.ts";
import StationInput from "../components/StationInput.vue";
import { routeStops } from "../lib/buchfahrplan-route.ts";
import { buildSheet } from "../lib/buchfahrplan-sheet.ts";
import { routeTrack, type RouteTrack } from "../lib/plan-route.ts";
import { loadStations, stationById } from "../lib/stations.ts";
import type { SavedStation } from "../lib/store.ts";
import { VEHICLE_TYPES, VEHICLES } from "@zugx/vzg/dynamics";
import { useLocalStorage } from "@vueuse/core";
import { computed, ref, shallowRef, watch } from "vue";
import { useI18n } from "../i18n/index.ts";
import { country } from "../lib/country.ts";
import { hhmm } from "../lib/bf-table.ts";
import { deficiencyFor, lateralAcc } from "../lib/curve-speed.ts";
import { download } from "../lib/svg-export.ts";
import { usePageTitle } from "../lib/title.ts";
import { vzgElevation, vzgFile, vzgLine } from "../lib/vzg-data.ts";
import {
  COLORS,
  DEFAULT_PRESET,
  gradeSections,
  headways,
  lengthOf,
  markPlanConflicts,
  massOf,
  newProject,
  parseProject,
  planBounds,
  planBoxes,
  planSpeeds,
  presetVehicle,
  projectFilename,
  runTrain,
  scenarios,
  stationsOf,
  stopsAt,
  trackTop,
  type PlanBox,
  type PlanProject,
  type PlanRun,
  type PlanTrain,
  type SpeedSource,
} from "../lib/plan.ts";

const { t } = useI18n();

const project = useLocalStorage<PlanProject>("zugx:planung", newProject(), {
  mergeDefaults: true,
});
const p = computed(() => project.value);
usePageTitle(() => [t("plan.title"), p.value.name.trim()]);
function update(patch: Partial<PlanProject>) {
  project.value = { ...project.value, ...patch };
}

// ---- data: line index, the chosen line and its elevation
const index = shallowRef<VzgIndex>();
watch(
  country,
  async (c) => {
    index.value = await vzgFile<VzgIndex>("index", c);
    defaultLine();
  },
  { immediate: true },
);
/** no line chosen (first visit, after a reset): the country's default line */
function defaultLine() {
  if (p.value.line || !index.value?.lines.length) return;
  const def = index.value.lines.find((l) => l.id === "141-01") ?? index.value.lines[0]!;
  update({ line: def.id, track: def.tracks[0] ?? "1" });
}
const lines = computed(() => {
  const natural = new Intl.Collator("de", { numeric: true }).compare;
  return [...(index.value?.lines ?? [])].sort((a, b) =>
    natural(a.ref ?? a.name ?? a.id, b.ref ?? b.name ?? b.id),
  );
});
const line = shallowRef<VzgLine>();
const elevation = shallowRef<VzgElevation>();
watch(
  () => p.value.line,
  async (id) => {
    if (!id) return;
    const [l, e] = await Promise.all([vzgLine<VzgLine>(id), vzgElevation<VzgElevation>(id)]);
    line.value = l;
    elevation.value = e;
  },
  { immediate: true },
);
const lineTrack = computed(
  () => line.value?.tracks.find((x) => x.track === p.value.track) ?? line.value?.tracks[0],
);

/** the stations changed (new line or route): the trains run between the new ends */
const pendingEnds = ref(false);

// ---- route mode: start, via points, end routed over the lines → one virtual track
const route = shallowRef<RouteTrack>();
/** need: fewer than two stations; partial: some stations aren't on the lines (abroad, no data) */
const routeState = ref<"need" | "loading" | "ok" | "partial" | "none">("need");
let routing: Promise<Routing | undefined> | undefined;
const routeKey = computed(() =>
  p.value.mode === "route" ? p.value.route.map((s) => s?.id ?? "").join() : "",
);
/** the route of a plan just uploaded: it comes with its own overrides and train ends */
let uploadedRoute: string | undefined;
watch(
  routeKey,
  async (key, old) => {
    const uploaded = key === uploadedRoute;
    uploadedRoute = undefined;
    if (!key) return;
    const stops = p.value.route.filter((s): s is SavedStation => !!s);
    if (stops.length < 2) {
      route.value = undefined;
      routeState.value = "need";
      return;
    }
    routeState.value = "loading";
    await loadStations();
    routing ??= vzgFile<Routing>("routing", "at");
    const r = await routing;
    const refs = stops.map((s) => {
      const st = stationById(s.id);
      return { id: s.id, ...(st ? { lat: st.lat, lon: st.lon } : {}) };
    });
    const chains = r ? routeStops(r.lines, refs) : [];
    // the longest connected part
    const chain = chains.toSorted((a, b) => b.stops.length - a.stops.length)[0];
    if (!chain) {
      if (routeKey.value === key) {
        route.value = undefined;
        routeState.value = "none";
      }
      return;
    }
    const ids = [...new Set(chain.legs.map((l) => l.line))];
    const [ls, es] = await Promise.all([
      Promise.all(ids.map((id) => vzgLine<VzgLine>(id))),
      Promise.all(ids.map((id) => vzgElevation<VzgElevation>(id))),
    ]);
    if (routeKey.value !== key) return; // changed meanwhile
    const lines = new Map(ids.flatMap((id, i) => (ls[i] ? [[id, ls[i]!] as const] : [])));
    const elevations = new Map(ids.flatMap((id, i) => (es[i] ? [[id, es[i]!] as const] : [])));
    const sheet = buildSheet(
      [chain],
      lines,
      stops.map((s) => s.name),
      elevations,
    );
    // a new route (not the page load or an uploaded plan): the trains run between its ends, old overrides go
    if (old !== undefined && !uploaded) {
      pendingEnds.value = true;
      update({ overrides: [] });
    }
    route.value = routeTrack(sheet);
    routeState.value = chain.stops.length < stops.length ? "partial" : "ok";
  },
  { immediate: true },
);
/** km with one decimal, no "-0.0" */
const km1 = (k: number) => (Math.abs(k) < 0.05 ? 0 : k).toFixed(1);
const routeSlots = computed(() => (p.value.route.length >= 2 ? p.value.route : [null, null]));
function setRouteStop(i: number, s: SavedStation | undefined) {
  const r = [...routeSlots.value];
  r[i] = s ? { id: s.id, name: s.name } : null;
  update({ route: r });
}
function addVia() {
  const r = [...routeSlots.value];
  r.splice(r.length - 1, 0, null);
  update({ route: r });
}
const removeVia = (i: number) => update({ route: routeSlots.value.filter((_, j) => j !== i) });
function setMode(mode: "line" | "route") {
  if (mode === p.value.mode) return;
  update({ mode, overrides: [] });
  pendingEnds.value = true;
}

const track = computed(() => (p.value.mode === "route" ? route.value : lineTrack.value));
const stations = computed(() => (track.value ? stationsOf(track.value) : []));

function setLine(id: string) {
  const entry = index.value?.lines.find((l) => l.id === id);
  // a new line: the overrides belong to the old one; the trains run between its end stations
  update({ line: id, track: entry?.tracks[0] ?? "1", overrides: [] });
  pendingEnds.value = true;
}
watch(stations, (st) => {
  if (!pendingEnds.value || !st.length) return;
  pendingEnds.value = false;
  update({
    trains: p.value.trains.map((tr) => ({
      ...tr,
      from: st[0]!.km,
      to: st.at(-1)!.km,
      stops: undefined,
    })),
  });
});

// ---- speed profile
const speeds = computed(() =>
  track.value ? planSpeeds(track.value, p.value.source, p.value.curve, p.value.overrides) : [],
);
const grades = computed(() =>
  p.value.mode === "route"
    ? (route.value?.grades ?? [])
    : gradeSections(elevation.value?.tracks.find((e) => e.track === track.value?.track)),
);
const top = computed(() => (track.value ? trackTop(track.value) : 0));
function setCurve(k: "top" | "cant" | "deficiency" | "acc" | "smooth", v: string) {
  const n = Number(v.replace(",", "."));
  const c = { ...p.value.curve };
  if (k === "top") c.top = v === "" || n === 0 ? null : n;
  else if (!Number.isFinite(n) || n < 0) return;
  else if (k === "acc") c.deficiency = Math.round(deficiencyFor(n));
  else c[k] = n;
  update({ curve: c });
}
function addOverride() {
  const st = stations.value;
  const a = st[0]?.km ?? track.value?.kmFrom ?? 0;
  const b = st[1]?.km ?? a + 1;
  update({ overrides: [...p.value.overrides, [a, b, 80]] });
}
function setOverride(i: number, k: 0 | 1 | 2, v: string) {
  const n = Number(v.replace(",", "."));
  if (!Number.isFinite(n)) return;
  update({
    overrides: p.value.overrides.map((o, j) =>
      j === i ? (o.map((x, q) => (q === k ? n : x)) as [number, number, number]) : o,
    ),
  });
}

// ---- trains
function addTrain() {
  const st = stations.value;
  const n = p.value.trains.length;
  const tr: PlanTrain = {
    id: Math.random().toString(36).slice(2, 8),
    name: `${t("plan.train")} ${n + 1}`,
    preset: DEFAULT_PRESET,
    veh: presetVehicle(DEFAULT_PRESET),
    from: st[0]?.km ?? 0,
    to: st.at(-1)?.km ?? 1,
    dep: 8 * 60 + n * 10,
    allStops: true,
    dwell: 1,
    supplement: 7,
    color: COLORS[n % COLORS.length]!,
  };
  update({ trains: [...p.value.trains, tr] });
}
function setTrain(id: string, patch: Partial<PlanTrain>) {
  update({ trains: p.value.trains.map((x) => (x.id === id ? { ...x, ...patch } : x)) });
}
function setVeh(tr: PlanTrain, k: keyof PlanTrain["veh"], v: string) {
  const n = Number(v.replace(",", "."));
  if (Number.isFinite(n) && n > 0) setTrain(tr.id, { veh: { ...tr.veh, [k]: n } });
}
function setPreset(tr: PlanTrain, preset: string) {
  // the type's length replaces a length set by hand
  setTrain(tr.id, { preset, veh: presetVehicle(preset), length: undefined });
}
function setNum(tr: PlanTrain, k: "dwell" | "supplement", v: string) {
  const n = Number(v.replace(",", "."));
  if (Number.isFinite(n) && n >= 0) setTrain(tr.id, { [k]: n });
}
function setDep(tr: PlanTrain, v: string) {
  const [h, m] = v.split(":").map(Number);
  if (h !== undefined && m !== undefined && !Number.isNaN(h + m))
    setTrain(tr.id, { dep: h * 60 + m });
}
// ---- stops: per station between the train's ends (checkboxes)
const stopsOpen = ref<string | null>(null);
/** the stations strictly between the train's ends, in its direction of travel */
function midsOf(tr: PlanTrain) {
  const dir = tr.to > tr.from ? 1 : -1;
  const out = stations.value.filter(
    (s) => (s.km - tr.from) * dir > 0.05 && (tr.to - s.km) * dir > 0.05,
  );
  return dir > 0 ? out : out.reverse();
}
function setStops(tr: PlanTrain, all: boolean) {
  setTrain(tr.id, { allStops: all, stops: undefined });
}
function toggleStop(tr: PlanTrain, km: number, on: boolean) {
  const now = midsOf(tr)
    .filter((s) => stopsAt(tr, s.km))
    .map((s) => s.km);
  setTrain(tr.id, { stops: on ? [...now, km] : now.filter((k) => Math.abs(k - km) >= 0.01) });
}
const removeTrain = (id: string) => update({ trains: p.value.trains.filter((x) => x.id !== id) });
function copyTrain(tr: PlanTrain) {
  const n = p.value.trains.length;
  update({
    trains: [
      ...p.value.trains,
      {
        ...tr,
        id: Math.random().toString(36).slice(2, 8),
        name: `${tr.name} ′`,
        dep: tr.dep + 30,
        color: COLORS[n % COLORS.length]!,
      },
    ],
  });
}
const GROUPS = ["emu", "dmu", "loco", "freight"] as const;
const typesOf = (g: (typeof GROUPS)[number]) =>
  Object.entries(VEHICLE_TYPES).filter(([, ty]) => ty.group === g);
const CATEGORIES = Object.keys(VEHICLES);
const clock = (m: number) => hhmm(Math.round(m)).padStart(5, "0");

const runs = computed(() =>
  p.value.trains.flatMap((tr) => {
    const r = runTrain(tr, speeds.value, grades.value, stations.value, p.value.cruise);
    return r ? [r] : [];
  }),
);

// ---- blocks: generated evenly between the stations (or the OSM main signals), blocking times
const SPACINGS = [3000, 2000, 1500, 1000, 700, 400];
const showBoxes = computed({
  get: () => p.value.showBoxes,
  set: (v: boolean) => update({ showBoxes: v }),
});
const single = computed(
  () =>
    p.value.singleTrack ??
    (p.value.mode === "route"
      ? (route.value?.single ?? false)
      : (line.value?.tracks.length ?? 1) < 2),
);
const signalsOf = (dir: 1 | -1) =>
  (track.value?.points ?? [])
    .filter((q) => q.kind === "signal" && q.signal === "main" && q.dir === dir)
    .map((q) => q.km);
function boundsFor(dir: 1 | -1, spacing: number) {
  const t = track.value;
  return t ? planBounds(stations.value, t.kmFrom, t.kmTo, spacing, signalsOf(dir)) : [];
}
const dirOf = (r: PlanRun): 1 | -1 => (r.train.to > r.train.from ? 1 : -1);
function boxesAt(spacing: number) {
  const up = boundsFor(1, spacing);
  const down = boundsFor(-1, spacing);
  return (r: PlanRun) => planBoxes(r, dirOf(r) > 0 ? up : down);
}
const boxes = computed<PlanBox[]>(() => {
  const of = boxesAt(p.value.blockSpacing);
  const all = runs.value.flatMap(of);
  const t = track.value;
  const crossings = [
    ...(t ? [t.kmFrom, t.kmTo] : []),
    ...stations.value.filter((s) => s.station).map((s) => s.km),
  ];
  markPlanConflicts(all, crossings, single.value);
  return all;
});
const conflictIds = computed(() => new Set(boxes.value.filter((b) => b.conflict).map((b) => b.id)));
/** headway per consecutive pair of the same direction, now and with other block lengths */
const headwayRows = computed(() => {
  const now = headways(runs.value, boxesAt(p.value.blockSpacing));
  const alt = SPACINGS.map((sp) => headways(runs.value, boxesAt(sp)));
  return now.map((h) => ({
    ...h,
    alt: alt.map((hs) => hs.find((x) => x.a === h.a && x.b === h.b)?.min),
  }));
});
const trainOf = (id: string) => p.value.trains.find((x) => x.id === id);
const blockTicks = computed(() => [
  ...new Set([...boundsFor(1, p.value.blockSpacing), ...boundsFor(-1, p.value.blockSpacing)]),
]);

// ---- the timetable's trains on the profile (Bildfahrplan sheets through its lines), grey
const SHEETS = corridorFiles;
const SHEET_INDEX = Object.values(corridorIndexFiles);
const ttDate = ref(viennaDate());
const ttSheets = shallowRef<Corridor[]>([]);
const ttLoading = ref(false);
const profileLines = computed(() =>
  p.value.mode === "route" ? (route.value?.legs.map((l) => l.line) ?? []) : [p.value.line],
);
watch(
  () => (p.value.timetable ? profileLines.value.join() : ""),
  async (key) => {
    if (!key) return;
    ttLoading.value = true;
    const index = (await Promise.all(SHEET_INDEX.map((f) => f()))).flatMap(
      (m) => m.default.corridors,
    );
    const ids = sheetsOn(index, key.split(","));
    const loaded = await Promise.all(
      ids.map(async (id) => {
        const f = Object.entries(SHEETS).find(([path]) => path.endsWith(`/corridors/${id}.toml`));
        return f ? decodeCorridor((await f[1]()).default) : undefined;
      }),
    );
    ttSheets.value = loaded.filter((c): c is Corridor => !!c);
    ttLoading.value = false;
  },
  { immediate: true },
);
const ttPaths = computed(() =>
  p.value.timetable ? timetablePaths(ttSheets.value, stations.value, ttDate.value) : [],
);

// ---- speed-cap scenarios: running time and energy of every test train per line top speed
const scenarioRows = computed(() =>
  track.value && p.value.trains.length
    ? scenarios(track.value, p.value, grades.value, stations.value, p.value.caps)
    : [],
);
function setCaps(v: string) {
  const caps = v
    .split(/[\s,;]+/)
    .map(Number)
    .filter((n) => Number.isFinite(n) && n > 0);
  update({ caps: [...new Set(caps)].sort((a, b) => a - b) });
}
const fmtKwh = (e: number) => (e >= 100 ? Math.round(e) : e.toFixed(1));

// ---- charts: km horizontally
const W = 900;
const M = { l: 44, r: 12, t: 10, b: 22 };
const kmLo = computed(() => track.value?.kmFrom ?? 0);
const kmHi = computed(() => track.value?.kmTo ?? 1);
const x = (km: number) =>
  M.l + ((km - kmLo.value) / (kmHi.value - kmLo.value || 1)) * (W - M.l - M.r);
const kmTicks = computed(() => {
  const span = kmHi.value - kmLo.value;
  const step = span > 100 ? 20 : span > 40 ? 10 : span > 15 ? 5 : 1;
  const out: number[] = [];
  for (let k = Math.ceil(kmLo.value / step) * step; k <= kmHi.value; k += step) out.push(k);
  return out;
});
// speed chart
const SH = 220;
const vMax = computed(() =>
  Math.max(
    100,
    Math.ceil(Math.max(top.value, ...speeds.value.flatMap((s) => [s[2] ?? 0, s[3] ?? 0])) / 20) *
      20,
  ),
);
const vy = (v: number) => SH - M.b - (v / vMax.value) * (SH - M.t - M.b);
const step = (secs: [number, number, number | null][]) =>
  secs
    .filter((s) => s[2] !== null)
    .map((s) => `M${x(s[0]).toFixed(1)},${vy(s[2]!).toFixed(1)}H${x(s[1]).toFixed(1)}`)
    .join("");
const osmPath = computed(() =>
  step(
    (track.value?.speeds ?? []).map(([a, b, u]) => [a, b, u] as [number, number, number | null]),
  ),
);
const planUp = computed(() => step(speeds.value.map(([a, b, u]) => [a, b, u])));
const planDown = computed(() =>
  speeds.value.some((s) => s[2] !== s[3]) ? step(speeds.value.map(([a, b, , d]) => [a, b, d])) : "",
);
const speedRuns = computed(() =>
  runs.value.map((r) => ({
    color: r.train.color,
    d: r.speed
      .map(([k, v], i) => `${i ? "L" : "M"}${x(k).toFixed(1)},${vy(v).toFixed(1)}`)
      .join(""),
  })),
);
// time–distance chart
const TH = 460;
const tRange = computed(() => {
  const ts = runs.value.flatMap((r) => r.path.map(([, m]) => m));
  if (showBoxes.value) for (const b of boxes.value) ts.push(b.start, b.end);
  if (!ts.length) return { lo: 480, hi: 540 };
  const lo = Math.floor((Math.min(...ts) - 5) / 10) * 10;
  const hi = Math.ceil((Math.max(...ts) + 5) / 10) * 10;
  return { lo, hi: Math.max(hi, lo + 30) };
});
const ty = (m: number) =>
  M.t + ((m - tRange.value.lo) / (tRange.value.hi - tRange.value.lo)) * (TH - M.t - M.b);
const tTicks = computed(() => {
  const span = tRange.value.hi - tRange.value.lo;
  const stepM = span > 240 ? 60 : span > 90 ? 30 : 10;
  const out: number[] = [];
  for (let m = Math.ceil(tRange.value.lo / stepM) * stepM; m <= tRange.value.hi; m += stepM)
    out.push(m);
  return out;
});
const timePaths = computed(() =>
  runs.value.map((r) => ({
    color: r.train.color,
    name: r.train.name,
    d: r.path.map(([k, m], i) => `${i ? "L" : "M"}${x(k).toFixed(1)},${ty(m).toFixed(1)}`).join(""),
    label: r.path[Math.floor(r.path.length / 2)]!,
  })),
);
/** the timetable's trains within the diagram's hours */
const ttDrawn = computed(() => {
  const { lo, hi } = tRange.value;
  return ttPaths.value
    .filter((tp) => tp.path.some(([, m]) => m >= lo && m <= hi))
    .map((tp) => {
      const inside = tp.path.filter(([, m]) => m >= lo && m <= hi);
      const mid = inside[Math.floor(inside.length / 2)]!;
      return {
        ...tp,
        d: tp.path
          .map(([k, m], i) => `${i ? "L" : "M"}${x(k).toFixed(1)},${ty(m).toFixed(1)}`)
          .join(""),
        label: mid,
      };
    });
});
/** station names placed without overlaps */
const stationLabels = computed(() => {
  const out: { km: number; name: string }[] = [];
  let last = -Infinity;
  for (const s of stations.value) {
    if (x(s.km) - last < 14) continue;
    out.push(s);
    last = x(s.km);
  }
  return out;
});

// ---- export / import
function exportJson() {
  download(
    `${JSON.stringify(project.value, null, 2)}\n`,
    projectFilename(p.value),
    "application/json",
  );
}
const fileInput = ref<HTMLInputElement>();
async function importJson(ev: Event) {
  const input = ev.target as HTMLInputElement;
  const f = input.files?.[0];
  if (!f) return;
  const data = parseProject(await f.text());
  input.value = ""; // the same file can be picked again
  if (!data) {
    alert(t("plan.importError"));
    return;
  }
  const before = routeKey.value;
  project.value = data;
  pendingEnds.value = false;
  if (routeKey.value !== before) uploadedRoute = routeKey.value;
  defaultLine();
}
/** start from scratch: the stored project is removed, everything back to the defaults */
function reset() {
  if (!confirm(t("plan.resetConfirm"))) return;
  project.value = newProject();
  pendingEnds.value = false;
  defaultLine();
}
const SOURCES: SpeedSource[] = ["osm", "curve", "min"];
</script>

<template>
  <section>
    <div class="mb-2 flex flex-wrap items-baseline gap-2">
      <h1 class="m-0 text-xl">{{ $t("plan.title") }}</h1>
      <span class="muted text-sm">{{ $t("plan.subtitle") }}</span>
      <span class="ml-auto flex flex-wrap gap-1 text-xs">
        <input
          type="text"
          class="input w-52 py-0"
          maxlength="80"
          :placeholder="$t('plan.planName')"
          :aria-label="$t('plan.planName')"
          :value="p.name"
          @input="update({ name: ($event.target as HTMLInputElement).value })"
        />
        <button class="btn" @click="exportJson">{{ $t("plan.export") }}</button>
        <button class="btn" @click="fileInput?.click()">{{ $t("plan.import") }}</button>
        <input
          ref="fileInput"
          type="file"
          accept=".json,application/json"
          hidden
          @change="importJson"
        />
        <button class="btn" v-tip="$t('plan.resetTip')" @click="reset">
          {{ $t("plan.reset") }}
        </button>
      </span>
    </div>

    <!-- line and speed profile -->
    <div class="card mb-2 p-2 text-xs">
      <div class="mb-2 flex flex-wrap items-center gap-2">
        <span class="flex gap-1" role="group" :aria-label="$t('plan.modeLabel')">
          <button
            v-for="m in ['route', 'line'] as const"
            :key="m"
            class="btn py-0"
            :class="p.mode === m && 'btn-on'"
            v-tip="$t(`plan.modeTip.${m}`)"
            @click="setMode(m)"
          >
            {{ $t(`plan.modes.${m}`) }}
          </button>
        </span>
        <template v-if="p.mode === 'route'">
          <template v-for="(s, i) in routeSlots" :key="`${i}-${routeSlots.length}`">
            <span v-if="i" class="muted" aria-hidden="true">→</span>
            <span class="flex w-52 items-center gap-1">
              <StationInput
                :model-value="s ?? undefined"
                :placeholder="
                  i === 0
                    ? $t('plan.routeFrom')
                    : i === routeSlots.length - 1
                      ? $t('plan.routeTo')
                      : $t('plan.routeVia')
                "
                @update:model-value="setRouteStop(i, $event)"
              />
              <button
                v-if="i > 0 && i < routeSlots.length - 1"
                class="btn py-0"
                :aria-label="$t('plan.remove')"
                @click="removeVia(i)"
              >
                ✕
              </button>
            </span>
          </template>
          <button class="btn py-0" @click="addVia">+ {{ $t("plan.addVia") }}</button>
        </template>
      </div>
      <div v-if="p.mode === 'route'" class="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        <span v-if="routeState === 'need'" class="muted">{{ $t("plan.routeNeed") }}</span>
        <span v-else-if="routeState === 'loading'" class="muted">{{
          $t("plan.routeLoading")
        }}</span>
        <span v-else-if="routeState === 'none'" class="conflict">{{ $t("plan.routeNone") }}</span>
        <template v-else-if="route">
          <span v-if="routeState === 'partial'" class="conflict">{{
            $t("plan.routePartial")
          }}</span>
          <strong>{{ route.kmTo.toFixed(1) }} km</strong>
          <span v-for="l in route.legs" :key="`${l.line}-${l.s0}`">
            <RouterLink :to="`/vzg/${l.line}?kurve=1`">{{ l.ref ?? l.line }}</RouterLink>
            <span class="muted">
              {{ l.name ? ` ${l.name}` : "" }} · km {{ km1(l.from) }}–{{ km1(l.to) }}</span
            >
          </span>
          <span class="muted">{{ $t("plan.routeNote") }}</span>
        </template>
      </div>
      <div v-else class="mb-2 flex flex-wrap items-center gap-2">
        <strong>{{ $t("plan.line") }}</strong>
        <select
          class="input py-0"
          :value="p.line"
          @change="setLine(($event.target as HTMLSelectElement).value)"
        >
          <option v-for="l in lines" :key="l.id" :value="l.id">
            {{ l.ref ? `${l.ref} · ` : "" }}{{ l.name ?? l.id }}
          </option>
        </select>
        <span v-if="line && line.tracks.length > 1" class="flex gap-1">
          <button
            v-for="tr in line.tracks"
            :key="tr.track"
            class="btn py-0"
            :class="tr.track === track?.track && 'btn-on'"
            @click="update({ track: tr.track })"
          >
            {{ $t("vzg.track") }} {{ tr.track }}
          </button>
        </span>
        <RouterLink v-if="p.line" :to="`/vzg/${p.line}?kurve=1`"
          >{{ $t("plan.openVzg") }} →</RouterLink
        >
      </div>
      <div class="mb-2 flex flex-wrap items-center gap-2">
        <strong>{{ $t("plan.source") }}</strong>
        <span class="flex gap-1">
          <button
            v-for="s in SOURCES"
            :key="s"
            class="btn py-0"
            :class="p.source === s && 'btn-on'"
            v-tip="$t(`plan.sourceTip.${s}`)"
            @click="update({ source: s })"
          >
            {{ $t(`plan.sources.${s}`) }}
          </button>
        </span>
        <template v-if="p.source !== 'osm'">
          <label class="flex items-center gap-1" v-tip="$t('vzg.curveTopTip')">
            {{ $t("vzg.curveTop") }}
            <input
              type="number"
              class="input w-20 py-0"
              min="0"
              step="10"
              :placeholder="String(top || 160)"
              :value="p.curve.top ?? ''"
              @change="setCurve('top', ($event.target as HTMLInputElement).value)"
            />
          </label>
          <label class="flex items-center gap-1" v-tip="$t('vzg.cantTip')">
            u
            <input
              type="number"
              class="input w-20 py-0"
              min="0"
              step="5"
              :value="p.curve.cant"
              @change="setCurve('cant', ($event.target as HTMLInputElement).value)"
            />
            mm
          </label>
          <label class="flex items-center gap-1" v-tip="$t('vzg.lateralAccTip')">
            a<sub>q</sub>
            <input
              type="number"
              class="input w-20 py-0"
              min="0"
              step="0.05"
              :value="lateralAcc(p.curve.deficiency).toFixed(2)"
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
              step="50"
              :value="p.curve.smooth"
              @change="setCurve('smooth', ($event.target as HTMLInputElement).value)"
            />
            m
          </label>
        </template>
      </div>
      <div class="mb-1 flex flex-wrap items-center gap-2">
        <strong>{{ $t("plan.overrides") }}</strong>
        <span class="muted">{{ $t("plan.overridesTip") }}</span>
        <button class="btn py-0" @click="addOverride">+ {{ $t("plan.addOverride") }}</button>
      </div>
      <table v-if="p.overrides.length" class="dense mb-2 w-auto">
        <thead>
          <tr>
            <th>{{ $t("plan.kmFrom") }}</th>
            <th>{{ $t("plan.kmTo") }}</th>
            <th>km/h</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(o, i) in p.overrides" :key="i">
            <td v-for="q in [0, 1, 2] as const" :key="q">
              <input
                type="number"
                class="input w-20 py-0"
                :step="q === 2 ? 5 : 0.1"
                :value="o[q]"
                @change="setOverride(i, q, ($event.target as HTMLInputElement).value)"
              />
            </td>
            <td>
              <button
                class="btn py-0"
                :aria-label="$t('plan.remove')"
                @click="update({ overrides: p.overrides.filter((_, j) => j !== i) })"
              >
                ✕
              </button>
            </td>
          </tr>
        </tbody>
      </table>
      <!-- speed over km -->
      <div class="overflow-x-auto">
        <svg
          :viewBox="`0 0 ${W} ${SH}`"
          :width="W"
          :height="SH"
          class="plan block"
          role="img"
          :aria-label="$t('plan.speedChart')"
        >
          <g v-for="v in Array.from({ length: vMax / 20 + 1 }, (_, i) => i * 20)" :key="`v${v}`">
            <line :x1="M.l" :x2="W - M.r" :y1="vy(v)" :y2="vy(v)" class="grid" />
            <text :x="M.l - 4" :y="vy(v) + 3" text-anchor="end">{{ v }}</text>
          </g>
          <g v-for="k in kmTicks" :key="`k${k}`">
            <text :x="x(k)" :y="SH - 6" text-anchor="middle">{{ k }}</text>
          </g>
          <line
            v-for="s in stations"
            :key="`s${s.km}`"
            :x1="x(s.km)"
            :x2="x(s.km)"
            :y1="M.t"
            :y2="SH - M.b"
            class="station"
          />
          <path :d="osmPath" class="osm" />
          <path :d="planUp" class="planned" />
          <path v-if="planDown" :d="planDown" class="planned down" />
          <path
            v-for="(r, i) in speedRuns"
            :key="`r${i}`"
            :d="r.d"
            fill="none"
            :stroke="r.color"
            stroke-width="1.2"
          />
        </svg>
      </div>
      <p class="muted mt-1">
        <span class="key-osm">━</span> {{ $t("plan.legendOsm") }} · <span class="key-plan">━</span>
        {{ $t("plan.legendPlan") }} · {{ $t("plan.legendTrains") }}
      </p>
    </div>

    <!-- trains -->
    <div class="card mb-2 p-2 text-xs">
      <div class="mb-1 flex flex-wrap items-center gap-2">
        <strong>{{ $t("plan.trains") }}</strong>
        <button class="btn py-0" :disabled="!stations.length" @click="addTrain">
          + {{ $t("plan.addTrain") }}
        </button>
        <label class="ml-auto flex items-center gap-1" v-tip="$t('plan.cruiseTip')">
          {{ $t("plan.cruise") }}
          <input
            type="number"
            class="input w-16 py-0"
            min="0"
            step="5"
            :value="p.cruise"
            @change="
              update({
                cruise: Math.max(0, Number(($event.target as HTMLInputElement).value) || 0),
              })
            "
          />
          s
        </label>
      </div>
      <p v-if="!p.trains.length" class="muted">{{ $t("plan.noTrains") }}</p>
      <div v-else class="overflow-x-auto">
        <table class="dense w-auto">
          <thead>
            <tr>
              <th></th>
              <th>{{ $t("plan.name") }}</th>
              <th v-tip="$t('plan.presetTip')">{{ $t("plan.preset") }}</th>
              <th>v<sub>max</sub></th>
              <th v-tip="$t('plan.a0Tip')">a<sub>0</sub></th>
              <th v-tip="$t('plan.powerTip')">P/m</th>
              <th v-tip="$t('plan.brakeTip')">b</th>
              <th v-tip="$t('plan.massTip')">m</th>
              <th v-tip="$t('plan.lengthTip')">L</th>
              <th>{{ $t("plan.from") }}</th>
              <th>{{ $t("plan.to") }}</th>
              <th>{{ $t("plan.dep") }}</th>
              <th>{{ $t("plan.stops") }}</th>
              <th>{{ $t("plan.dwell") }}</th>
              <th>{{ $t("plan.supplement") }}</th>
              <th>{{ $t("plan.runTime") }}</th>
              <th v-tip="$t('plan.energyTip')">kWh</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <template v-for="tr in p.trains" :key="tr.id">
              <tr>
                <td>
                  <input
                    type="color"
                    class="h-5 w-6 p-0"
                    :value="tr.color"
                    @change="setTrain(tr.id, { color: ($event.target as HTMLInputElement).value })"
                  />
                </td>
                <td>
                  <input
                    class="input w-24 py-0"
                    :value="tr.name"
                    @change="setTrain(tr.id, { name: ($event.target as HTMLInputElement).value })"
                  />
                </td>
                <td>
                  <select
                    class="input py-0"
                    :value="tr.preset"
                    @change="setPreset(tr, ($event.target as HTMLSelectElement).value)"
                  >
                    <optgroup v-for="g in GROUPS" :key="g" :label="$t(`plan.vehicleGroups.${g}`)">
                      <option v-for="[id, ty] in typesOf(g)" :key="id" :value="id">
                        {{ ty.name }}
                      </option>
                    </optgroup>
                    <optgroup :label="$t('plan.vehicleGroups.category')">
                      <option v-for="c in CATEGORIES" :key="c" :value="c">{{ c }}</option>
                    </optgroup>
                  </select>
                </td>
                <td>
                  <input
                    type="number"
                    class="input w-16 py-0"
                    step="10"
                    :value="tr.veh.vmax"
                    @change="setVeh(tr, 'vmax', ($event.target as HTMLInputElement).value)"
                  />
                </td>
                <td>
                  <input
                    type="number"
                    class="input w-16 py-0"
                    step="0.05"
                    :value="tr.veh.a0"
                    @change="setVeh(tr, 'a0', ($event.target as HTMLInputElement).value)"
                  />
                </td>
                <td>
                  <input
                    type="number"
                    class="input w-16 py-0"
                    step="1"
                    :value="tr.veh.power"
                    @change="setVeh(tr, 'power', ($event.target as HTMLInputElement).value)"
                  />
                </td>
                <td>
                  <input
                    type="number"
                    class="input w-16 py-0"
                    step="0.05"
                    :value="tr.veh.brake"
                    @change="setVeh(tr, 'brake', ($event.target as HTMLInputElement).value)"
                  />
                </td>
                <td>
                  <input
                    type="number"
                    class="input w-16 py-0"
                    step="10"
                    :value="massOf(tr)"
                    @change="setVeh(tr, 'mass', ($event.target as HTMLInputElement).value)"
                  />
                </td>
                <td>
                  <input
                    type="number"
                    class="input w-16 py-0"
                    step="10"
                    min="10"
                    :value="lengthOf(tr)"
                    @change="
                      setTrain(tr.id, {
                        length: Number(($event.target as HTMLInputElement).value) || undefined,
                      })
                    "
                  />
                </td>
                <td>
                  <select
                    class="input py-0"
                    :value="tr.from"
                    @change="
                      setTrain(tr.id, { from: Number(($event.target as HTMLSelectElement).value) })
                    "
                  >
                    <option v-for="s in stations" :key="s.km" :value="s.km">{{ s.name }}</option>
                  </select>
                </td>
                <td>
                  <select
                    class="input py-0"
                    :value="tr.to"
                    @change="
                      setTrain(tr.id, { to: Number(($event.target as HTMLSelectElement).value) })
                    "
                  >
                    <option v-for="s in stations" :key="s.km" :value="s.km">{{ s.name }}</option>
                  </select>
                </td>
                <td>
                  <input
                    type="time"
                    class="input py-0"
                    :value="clock(tr.dep)"
                    @change="setDep(tr, ($event.target as HTMLInputElement).value)"
                  />
                </td>
                <td class="text-center">
                  <button
                    class="btn py-0 whitespace-nowrap"
                    :class="stopsOpen === tr.id && 'btn-on'"
                    :aria-expanded="stopsOpen === tr.id"
                    v-tip="$t('plan.stopsTip')"
                    @click="stopsOpen = stopsOpen === tr.id ? null : tr.id"
                  >
                    {{ midsOf(tr).filter((s) => stopsAt(tr, s.km)).length }}/{{ midsOf(tr).length }}
                  </button>
                </td>
                <td>
                  <input
                    type="number"
                    class="input w-14 py-0"
                    min="0"
                    step="0.5"
                    :value="tr.dwell"
                    @change="setNum(tr, 'dwell', ($event.target as HTMLInputElement).value)"
                  />
                </td>
                <td>
                  <input
                    type="number"
                    class="input w-14 py-0"
                    min="0"
                    step="1"
                    :value="tr.supplement"
                    @change="setNum(tr, 'supplement', ($event.target as HTMLInputElement).value)"
                  />
                </td>
                <td class="mono whitespace-nowrap text-right">
                  <span
                    v-if="conflictIds.has(tr.id)"
                    class="conflict"
                    v-tip="$t('plan.conflictTip')"
                    >⚠</span
                  >
                  {{
                    runs.find((r) => r.train.id === tr.id)
                      ? `${Math.round(runs.find((r) => r.train.id === tr.id)!.total)}′`
                      : "–"
                  }}
                </td>
                <td class="mono text-right">
                  {{
                    runs.find((r) => r.train.id === tr.id)
                      ? fmtKwh(runs.find((r) => r.train.id === tr.id)!.energy)
                      : "–"
                  }}
                </td>
                <td class="whitespace-nowrap">
                  <button class="btn py-0" v-tip="$t('plan.copy')" @click="copyTrain(tr)">⧉</button>
                  <button
                    class="btn py-0"
                    :aria-label="$t('plan.remove')"
                    @click="removeTrain(tr.id)"
                  >
                    ✕
                  </button>
                </td>
              </tr>
              <tr v-if="stopsOpen === tr.id">
                <td></td>
                <td colspan="17">
                  <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span class="flex gap-1">
                      <button class="btn py-0" @click="setStops(tr, true)">
                        {{ $t("plan.stopsAll") }}
                      </button>
                      <button class="btn py-0" @click="setStops(tr, false)">
                        {{ $t("plan.stopsNone") }}
                      </button>
                    </span>
                    <span v-if="!midsOf(tr).length" class="muted">{{ $t("plan.stopsEmpty") }}</span>
                    <label
                      v-for="s in midsOf(tr)"
                      :key="s.km"
                      class="flex items-center gap-1 whitespace-nowrap"
                      :class="!s.station && 'muted'"
                    >
                      <input
                        type="checkbox"
                        :checked="stopsAt(tr, s.km)"
                        @change="toggleStop(tr, s.km, ($event.target as HTMLInputElement).checked)"
                      />
                      {{ s.name }}
                    </label>
                  </div>
                </td>
              </tr>
            </template>
          </tbody>
        </table>
      </div>
      <p class="muted mt-1">{{ $t("plan.vehicleNote") }}</p>
    </div>

    <!-- speed-cap scenarios -->
    <div v-if="scenarioRows.length" class="card mb-2 p-2 text-xs">
      <div class="mb-1 flex flex-wrap items-center gap-2">
        <strong>{{ $t("plan.scenarios") }}</strong>
        <label class="flex items-center gap-1" v-tip="$t('plan.capsTip')">
          {{ $t("plan.caps") }}
          <input
            class="input w-40 py-0"
            :value="p.caps.join(', ')"
            @change="setCaps(($event.target as HTMLInputElement).value)"
          />
          km/h
        </label>
      </div>
      <div class="overflow-x-auto">
        <table class="dense w-auto">
          <thead>
            <tr>
              <th>v<sub>max</sub></th>
              <th v-for="tr in p.trains" :key="tr.id" colspan="2" :style="{ color: tr.color }">
                {{ tr.name }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="sc in scenarioRows" :key="sc.cap ?? 'now'">
              <td>{{ sc.cap === null ? $t("plan.asSet") : `${sc.cap} km/h` }}</td>
              <template v-for="tr in p.trains" :key="tr.id">
                <template v-for="r in [sc.runs.find((x) => x.id === tr.id)]" :key="tr.id">
                  <td class="mono text-right">{{ r ? `${r.total.toFixed(1)}′` : "–" }}</td>
                  <td class="mono text-right">{{ r ? `${fmtKwh(r.energy)} kWh` : "" }}</td>
                </template>
              </template>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="muted mt-1">{{ $t("plan.scenariosNote") }}</p>
    </div>

    <!-- time–distance diagram -->
    <div v-if="runs.length" class="card mb-2 p-2 text-xs">
      <div class="flex flex-wrap items-center gap-2">
        <strong>{{ $t("plan.diagram") }}</strong>
        <label class="flex items-center gap-1" v-tip="$t('plan.blocksTip')">
          {{ $t("plan.blocks") }}
          <select
            class="input py-0"
            :value="p.blockSpacing"
            @change="update({ blockSpacing: Number(($event.target as HTMLSelectElement).value) })"
          >
            <option :value="0">{{ $t("plan.osmSignals") }}</option>
            <option v-for="sp in SPACINGS" :key="sp" :value="sp">≤ {{ sp }} m</option>
          </select>
        </label>
        <label class="flex items-center gap-1" v-tip="$t('plan.singleTip')">
          <input
            type="checkbox"
            :checked="single"
            @change="update({ singleTrack: ($event.target as HTMLInputElement).checked })"
          />
          {{ $t("plan.single") }}
        </label>
        <label class="flex items-center gap-1">
          <input v-model="showBoxes" type="checkbox" />
          {{ $t("plan.showBoxes") }}
        </label>
        <label class="flex items-center gap-1" v-tip="$t('plan.timetableTip')">
          <input
            type="checkbox"
            :checked="p.timetable"
            @change="update({ timetable: ($event.target as HTMLInputElement).checked })"
          />
          {{ $t("plan.timetable") }}
        </label>
        <template v-if="p.timetable">
          <input
            v-model="ttDate"
            type="date"
            class="input py-0"
            :aria-label="$t('plan.timetableDay')"
          />
          <span class="muted">{{
            ttLoading ? $t("plan.routeLoading") : $t("plan.timetableCount", { n: ttDrawn.length })
          }}</span>
        </template>
        <span v-if="conflictIds.size" class="conflict">
          ⚠ {{ $t("plan.conflicts", { n: conflictIds.size }) }}
        </span>
      </div>
      <div class="overflow-x-auto">
        <svg
          :viewBox="`0 0 ${W} ${TH + 90}`"
          :width="W"
          :height="TH + 90"
          class="plan block"
          role="img"
          :aria-label="$t('plan.diagram')"
        >
          <defs>
            <clipPath id="plan-clip">
              <rect :x="M.l" :y="M.t" :width="W - M.l - M.r" :height="TH - M.t - M.b" />
            </clipPath>
          </defs>
          <g transform="translate(0 90)">
            <g v-for="m in tTicks" :key="`t${m}`">
              <line :x1="M.l" :x2="W - M.r" :y1="ty(m)" :y2="ty(m)" class="grid" />
              <text :x="M.l - 4" :y="ty(m) + 3" text-anchor="end">{{ clock(m) }}</text>
            </g>
            <line
              v-for="s in stations"
              :key="`ts${s.km}`"
              :x1="x(s.km)"
              :x2="x(s.km)"
              :y1="M.t"
              :y2="TH - M.b"
              class="station"
            />
            <text
              v-for="s in stationLabels"
              :key="`tl${s.km}`"
              :transform="`translate(${x(s.km) + 3} ${M.t - 4}) rotate(-60)`"
            >
              {{ s.name }}
            </text>
            <line
              v-for="k in blockTicks"
              :key="`bt${k}`"
              :x1="x(k)"
              :x2="x(k)"
              :y1="M.t"
              :y2="M.t + 4"
              class="tick"
            />
            <template v-if="showBoxes">
              <rect
                v-for="(b, i) in boxes"
                :key="`b${i}`"
                :x="x(b.from)"
                :width="Math.max(0.5, x(b.to) - x(b.from))"
                :y="ty(b.start)"
                :height="Math.max(0.5, ty(b.end) - ty(b.start))"
                :fill="b.conflict ? 'var(--bad)' : trainOf(b.id)?.color"
                :fill-opacity="b.conflict ? 0.4 : 0.12"
                :stroke="b.conflict ? 'var(--bad)' : trainOf(b.id)?.color"
                stroke-opacity="0.4"
                stroke-width="0.5"
              />
            </template>
            <g v-if="ttDrawn.length" class="tt" clip-path="url(#plan-clip)">
              <g v-for="tp in ttDrawn" :key="tp.name">
                <path :d="tp.d" fill="none">
                  <title>{{ tp.name }}</title>
                </path>
                <text :x="x(tp.label[0]) + 3" :y="ty(tp.label[1]) - 2">{{ tp.name }}</text>
              </g>
            </g>
            <g v-for="(r, i) in timePaths" :key="`p${i}`">
              <path :d="r.d" fill="none" :stroke="r.color" stroke-width="1.8" />
              <text :x="x(r.label[0]) + 4" :y="ty(r.label[1]) - 3" :fill="r.color">
                {{ r.name }}
              </text>
            </g>
          </g>
        </svg>
      </div>
      <template v-if="headwayRows.length">
        <strong>{{ $t("plan.headway") }}</strong>
        <div class="overflow-x-auto">
          <table class="dense w-auto">
            <thead>
              <tr>
                <th>{{ $t("plan.pair") }}</th>
                <th v-tip="$t('plan.gapTip')">{{ $t("plan.gap") }}</th>
                <th v-tip="$t('plan.minHeadwayTip')">{{ $t("plan.minHeadway") }}</th>
                <th v-for="sp in SPACINGS" :key="sp" :class="sp === p.blockSpacing && 'on'">
                  ≤ {{ sp }} m
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="h in headwayRows" :key="`${h.a}-${h.b}`">
                <td>
                  <span :style="{ color: trainOf(h.a)?.color }">{{ trainOf(h.a)?.name }}</span> →
                  <span :style="{ color: trainOf(h.b)?.color }">{{ trainOf(h.b)?.name }}</span>
                </td>
                <td class="mono text-right">{{ h.gap.toFixed(1) }}′</td>
                <td class="mono text-right" :class="h.min > h.gap + 1e-6 && 'conflict'">
                  {{ h.min.toFixed(1) }}′
                </td>
                <td
                  v-for="(m, i) in h.alt"
                  :key="i"
                  class="mono text-right"
                  :class="SPACINGS[i] === p.blockSpacing && 'on'"
                >
                  {{ m === undefined ? "–" : `${m.toFixed(1)}′` }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
      <p class="muted mt-1">{{ $t("plan.blocksNote") }}</p>
    </div>

    <!-- timetables of the test trains -->
    <div v-if="runs.length" class="card mb-2 flex flex-wrap gap-4 p-2 text-xs">
      <div v-for="r in runs" :key="r.train.id">
        <strong :style="{ color: r.train.color }">{{ r.train.name }}</strong>
        <span class="muted"> · {{ Math.round(r.total) }}′</span>
        <table class="dense w-auto">
          <tbody>
            <tr v-for="(s, i) in r.stops" :key="i">
              <td>{{ s.name }}</td>
              <td class="mono text-right">{{ s.arr !== null ? clock(s.arr) : "" }}</td>
              <td class="mono text-right">{{ s.dep !== null ? clock(s.dep) : "" }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
    <p class="muted text-xs">{{ $t("plan.note") }}</p>
  </section>
</template>

<style scoped>
.plan text {
  font-size: 10px;
  fill: var(--muted);
}
.plan .grid {
  stroke: var(--line);
  stroke-width: 0.5;
}
.plan .station {
  stroke: var(--line);
  stroke-dasharray: 2 3;
}
.plan .osm {
  fill: none;
  stroke: var(--muted);
  stroke-width: 3;
  stroke-opacity: 0.45;
}
.plan .planned {
  fill: none;
  stroke: var(--accent);
  stroke-width: 1.6;
}
.plan .planned.down {
  stroke-dasharray: 6 3;
}
.plan .tt path {
  stroke: var(--muted);
  stroke-width: 1;
  stroke-opacity: 0.7;
}
.plan .tt text {
  font-size: 8px;
  fill-opacity: 0.8;
}
.plan .tick {
  stroke: var(--muted);
}
.conflict {
  color: var(--bad);
}
th.on,
td.on {
  font-weight: 600;
}
.key-osm {
  color: var(--muted);
}
.key-plan {
  color: var(--accent);
}
</style>
