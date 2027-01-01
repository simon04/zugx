<script setup lang="ts">
// Bildfahrplan (time–distance diagram) for a corridor: x = km, y = time (downwards).
import { decodeCorridor } from "@zugx/netz/format";
import { addDays, daysBetween, viennaDate, viennaMinutes, viennaNow } from "../lib/format.ts";
import {
  useBroadcastChannel,
  useDebounceFn,
  useDocumentVisibility,
  useElementSize,
  useIntervalFn,
  useLocalStorage,
  useSessionStorage,
} from "@vueuse/core";
import type { Corridor, CorridorIndex, CorridorIndexEntry, CorridorTrain } from "@zugx/netz";
import {
  computed,
  defineAsyncComponent,
  onMounted,
  ref,
  shallowRef,
  useTemplateRef,
  watch,
} from "vue";
import { useI18n } from "../i18n/index.ts";
import { useRoute, useRouter } from "vue-router";
import CorridorIndexView from "../components/CorridorIndex.vue";
import BfTable from "../components/BfTable.vue";
import BfBook from "../components/BfBook.vue";
import BfNode from "../components/BfNode.vue";
import BfCrossings from "../components/BfCrossings.vue";
import BfReserve from "../components/BfReserve.vue";
import BfPunctuality from "../components/BfPunctuality.vue";
import BfCapacity from "../components/BfCapacity.vue";
import BfPath, { type PathForm } from "../components/BfPath.vue";
import BfPossessions from "../components/BfPossessions.vue";
import BfConflicts from "../components/BfConflicts.vue";
import SectionPicker from "../components/SectionPicker.vue";
import {
  duplicateItems,
  pairItems,
  runningItems,
  SENSITIVITY,
  sortItems,
  type ConflictItem,
  type Sensitivity,
} from "../lib/bf-conflicts.ts";
import {
  BLOCK_DEFAULTS,
  blockBounds,
  blockTable,
  conflictPairs,
  trainBlocks,
  markConflicts,
  mergeCoupled,
  withoutUnknown,
  stationOvertaking,
  type BlockParams,
} from "../lib/bf-capacity.ts";
import { findPath, PATH_DEFAULTS } from "../lib/bf-path.ts";
import {
  appliesOn,
  hits as possessionHitsTrain,
  POSSESSION_CAT,
  possessionBoxes,
  possessionKm,
  type Possession,
} from "../lib/bf-possession.ts";
import { hhmm } from "../lib/bf-table.ts";
import {
  bufferClass,
  crossings,
  isStop,
  RESERVE_DEFAULTS,
  type ReserveParams,
  lossesOf,
  lossTable,
  runningReserve,
  stopsAt,
  trainStretches,
  type Stop,
} from "../lib/bf-plan.ts";
import { assignDirections, nodeBoardStops } from "../lib/bf-node-board.ts";
import { categoryBadgeColor, categoryColor } from "../lib/products.ts";
import { slugToTrain, trainSlug } from "../lib/url.ts";
import { lineFor } from "../lib/lines.ts";
import { liveMode } from "../lib/live.ts";
import { country, countryOfPath, loadPerCountry, trainLink } from "../lib/country.ts";
import { corridorFiles, corridorIndexFiles } from "../lib/corridor-files.ts";
import { useKeys } from "../lib/keys.ts";
import { usePageTitle } from "../lib/title.ts";
import type { TipContent } from "../lib/tip.ts";
import { api } from "../lib/api.ts";
import {
  buildRuns,
  lastReported,
  livePaths,
  newLiveState,
  plannedPieces,
  refreshLive,
  trainKey,
  type LiveRun,
} from "../lib/bf-live.ts";
import { loadStations, stationById } from "../lib/stations.ts";
import { loadTrains, yearFor } from "../lib/trains.ts";
import TripPanelLoading from "../components/TripPanelLoading.vue";
/**
 * a train's run over the chart: its code loads in the background once the page is shown; a tap
 * before that opens an empty panel at once (slow connections: the tap visibly worked)
 */
const loadTripPanel = () => import("../components/TripPanel.vue");
const TripPanel = defineAsyncComponent({
  loader: loadTripPanel,
  loadingComponent: TripPanelLoading,
  delay: 0,
});
onMounted(() => {
  const idle = window.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 2000));
  idle(() => void loadTripPanel().catch(() => {}));
});

type CorridorRef = Pick<CorridorIndexEntry, "id" | "name" | "oebb" | "lines"> &
  Partial<Pick<CorridorIndexEntry, "names">>;

// the sheets of all countries (packages/netz/data/corridors, data/<country>/corridors; ids are
// unique: "101", "si-10"), one index per country
const files = corridorFiles;
const indexFiles = Object.entries(corridorIndexFiles);

const { t, locale } = useI18n();
const route = useRoute();
const router = useRouter();
/** the sheets of all countries, with their country */
const list = shallowRef<(CorridorRef & { country: string })[]>([]);
const indexes = shallowRef<Record<string, CorridorIndex>>({});
/** the index page shows the selected country's sheets (navbar) */
const indexData = computed<CorridorIndex | undefined>(() => indexes.value[country.value]);
/** the open sheet's country */
const sheetCountry = computed(() => list.value.find((c) => c.id === id.value)?.country);
// a sheet of another country (a link): select that country, so the index matches it
watch(sheetCountry, (c) => {
  if (c) country.value = c;
});
const data = shallowRef<Corridor>();
const loading = ref(false);

const id = computed(() => (route.params.corridor ? String(route.params.corridor) : undefined));
const from = computed(() =>
  Number(route.query.from ?? Math.max(0, Math.floor(viennaMinutes() / 60) - 1)),
);
const span = computed(() => Number(route.query.h ?? 4));
// shallow: a deep ref would wrap the train in a proxy, and `hover === r.t` would never match
const hover = shallowRef<CorridorTrain>();

// ---- two windows (e.g. two monitors): ?part=chart | table shows only that part; the windows
// share the sheet, date, time window, section and the hovered train (BroadcastChannel) ----
// ---- planning panels (?plan=knoten …, PLAN.md "Bildfahrplan as a planning tool") ----
const PLANS = [
  "knoten",
  "kreuzung",
  "reserve",
  "puenktlichkeit",
  "kapazitaet",
  "konflikte",
  "trasse",
  "sperre",
] as const;
type Plan = (typeof PLANS)[number];
const plan = computed<Plan | undefined>(() =>
  (PLANS as readonly string[]).includes(String(route.query.plan))
    ? (route.query.plan as Plan)
    : undefined,
);
const setPlan = (p: Plan) => setQuery({ plan: plan.value === p ? undefined : p });
/** trains of the day shown in the planning panels (category filter applies) */
const planTrains = computed(() =>
  [...trainsOnDate.value, ...hafasOnlyTrains.value].filter((t) => !hidden.value.has(t.cat)),
);
/** node station (?knoten=<id>), default: the major station of the section with most stops */
const nodeIdx = computed(() => {
  const q = stationIdx(route.query.knoten);
  if (q >= 0 && inRange(q)) return q;
  // intermediate major stations first: at the sheet's ends only one direction is on the sheet
  const inner = shownStations.value.slice(1, -1);
  const majors = inner.some((st) => st.major) ? inner.filter((st) => st.major) : inner;
  let best = majors[0]?.i ?? range.value.lo;
  let n = -1;
  for (const st of majors) {
    const c = stopsAt(planTrains.value, st.i).length;
    if (c > n) [best, n] = [st.i, c];
  }
  return best;
});
const setNode = (i: number) => setQuery({ knoten: data.value?.stations[i]?.id });
/** crossings next to single track within the shown section and window */
const crossingList = computed(() => {
  const c = data.value;
  if (plan.value !== "kreuzung" || !c?.tracks) return [];
  return crossings(
    planTrains.value,
    c.stations.map((st) => st.km),
    c.tracks,
    t0.value,
    t1.value,
    c.blocks?.places,
  ).filter((x) => inRange(x.i) && (x.i2 === undefined || inRange(x.i2)));
});
// capacity: blocking times per block section (Sperrzeitentreppe), see lib/bf-capacity.ts
const blockParams = useLocalStorage<BlockParams>("zugx:bf-blocks", BLOCK_DEFAULTS, {
  mergeDefaults: true,
});
const blockBoxes = computed(() => {
  const c = data.value;
  if ((plan.value !== "kapazitaet" && plan.value !== "konflikte") || !c) return [];
  const km = c.stations.map((st) => st.km);
  const [lo, hi] = [Math.min(kmLo.value, kmHi.value), Math.max(kmLo.value, kmHi.value)];
  const bounds = {
    1: blockBounds(c.blocks, km, lo, hi, 1),
    [-1]: blockBounds(c.blocks, km, lo, hi, -1),
  } as Record<1 | -1, number[]>;
  // trains in the window (with some lead time: blocking starts before the train is there)
  const boxes = mergeCoupled(
    withoutUnknown(
      planTrains.value
        .flatMap((tr) =>
          trainBlocks(tr, km, bounds[tr.dir], c.blocks?.alt ?? [], lo, hi, blockParams.value),
        )
        .filter((b) => b.end > t0.value - 5 && b.start < t1.value + 5),
      c.blocks,
      km,
    ),
  );
  markConflicts(
    boxes,
    c.tracks ?? [],
    [...km, ...(c.blocks?.places ?? [])],
    blockParams.value.tolerance,
    stationOvertaking(c.blocks, km),
  );
  return boxes;
});
const blockRows = computed(() => blockTable(blockBoxes.value, t0.value, t1.value));
// conflict list: block conflicts, duplicate numbers, running times, see lib/bf-conflicts.ts
const sensitivity = useLocalStorage<Sensitivity>("zugx:bf-sensitivity", "medium");
const conflictItems = computed<ConflictItem[]>(() => {
  const c = data.value;
  if (plan.value !== "konflikte" || !c) return [];
  const km = c.stations.map((st) => st.km);
  const sv = SENSITIVITY[sensitivity.value] ?? SENSITIVITY.medium;
  const pairs = conflictPairs(
    blockBoxes.value,
    c.tracks ?? [],
    [...km, ...(c.blocks?.places ?? [])],
    sv.overlap,
    stationOvertaking(c.blocks, km),
  );
  const items = [...pairItems(pairs), ...duplicateItems(planTrains.value, km)];
  if (c.minRun)
    for (const t of planTrains.value)
      items.push(
        ...runningItems(
          t,
          trainStretches(t, c.minRun, km, range.value.lo, range.value.hi, reserveParams.value),
          km,
          sv,
        ),
      );
  return sortItems(items.filter((x) => x.time >= t0.value - 5 && x.time <= t1.value));
});
/** markers in the chart: a triangle at the place and time of each item */
const conflictMarks = computed(() =>
  plan.value === "konflikte"
    ? conflictItems.value.map((it) => ({ it, cx: x((it.from + it.to) / 2), cy: y(it.time) }))
    : [],
);
/** share of the shown section with signal data (rest: stations as block boundaries) */
const signalCoverage = computed(() => {
  const c = data.value;
  const [lo, hi] = [Math.min(kmLo.value, kmHi.value), Math.max(kmLo.value, kmHi.value)];
  const known = (c?.blocks?.known ?? []).reduce(
    (s, [a, b]) => s + Math.max(0, Math.min(b, hi) - Math.max(a, lo)),
    0,
  );
  return hi > lo ? known / (hi - lo) : 0;
});

/** assumptions of the reserve model, adjustable in the panel, kept in this browser */
const reserveParams = useLocalStorage<ReserveParams>("zugx:bf-reserve", RESERVE_DEFAULTS, {
  mergeDefaults: true,
});
/** running-time reserve per stretch between stops (whole day, shown section) */
const reserveRows = computed(() => {
  const c = data.value;
  if (plan.value !== "reserve" || !c?.minRun) return [];
  return runningReserve(
    planTrains.value,
    c.minRun,
    c.stations.map((st) => st.km),
    range.value.lo,
    range.value.hi,
    reserveParams.value,
  );
});
const delayOf = (tr: CorridorTrain) =>
  liveOn.value ? liveRuns.value.get(trainKey(tr.cat, tr.nr))?.delay : undefined;
/** single-track stretches shaded in the chart (crossings panel) */
const singleBands = computed(() =>
  plan.value === "kreuzung" ? trackRuns.value.filter((r) => r.n === 1) : [],
);

/** timetable tables: Kursbuch layout by default, ?transpose=1 a row per train */
const transposed = computed(() => route.query.transpose === "1");
const part = computed(() =>
  route.query.part === "chart" || route.query.part === "table" ? route.query.part : undefined,
);
type SyncMsg =
  | { kind: "hover"; key: string | null }
  | { kind: "view"; id: string; query: Record<string, string> };
const ownQuery = () =>
  Object.fromEntries(
    Object.entries(route.query).filter(
      (e): e is [string, string] => e[0] !== "part" && typeof e[1] === "string",
    ),
  );
const viewSig = (c: string, q: Record<string, string>) =>
  JSON.stringify([c, Object.entries(q).sort(([a], [b]) => a.localeCompare(b))]);
// what came from the other window is not sent back (no ping-pong while the mouse moves on)
let lastHover: string | null = null;
let lastView = "";
const channel = useBroadcastChannel<SyncMsg, SyncMsg>({ name: "zugx:bf" });
// every message (sync: two in the same tick, e.g. view and hover, are not merged into the last)
watch(
  channel.data,
  (m) => {
    if (!m) return;
    if (m.kind === "hover") {
      lastHover = m.key;
      hover.value = m.key ? trainByKey.value.get(m.key) : undefined;
    } else if (m.kind === "view") {
      if (viewSig(m.id, m.query) === viewSig(id.value ?? "", ownQuery())) return;
      lastView = viewSig(m.id, m.query);
      void router.replace({
        path: `/bf/${m.id}`,
        query: { ...m.query, ...(part.value ? { part: part.value } : {}) },
      });
    }
  },
  { flush: "sync" },
);
watch(hover, (h) => {
  const key = h ? trainKey(h.cat, h.nr) : null;
  if (key !== lastHover) channel.post({ kind: "hover", key });
  lastHover = null;
});
watch(
  () => [id.value, route.query] as const,
  ([c]) => {
    if (!c) return;
    const q = ownQuery();
    if (viewSig(c, q) !== lastView) channel.post({ kind: "view", id: c, query: q });
    lastView = "";
  },
);
/** opens one part in a new window, this window keeps the other one */
function openPart(p: "chart" | "table") {
  const href = router.resolve({ query: { ...route.query, part: p } }).href;
  window.open(href, "_blank", "popup,width=1280,height=900");
  setQuery({ part: p === "chart" ? "table" : "chart" });
}

// railway lines (VzG) of the current sheet, from the index
const sheetLines = computed(() => list.value.find((c) => c.id === id.value)?.lines ?? []);

/** station name → its departure board (plain clicks in the SPA; Ctrl/⌘/middle click: new tab) */
function openStation(hafasId: string | undefined, e: MouseEvent) {
  if (!hafasId || e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
  e.preventDefault();
  void router.push(`/station/${hafasId}`);
}
const now = shallowRef(viennaNow());
useIntervalFn(() => (now.value = viennaNow()), 30_000);

onMounted(async () => {
  if (indexFiles.length) {
    // each country on its own: a broken index leaves out only that country's sheets
    const loaded = (await loadPerCountry(indexFiles)).map(([c, m]) => [c, m.default] as const);
    indexes.value = Object.fromEntries(loaded);
    list.value = loaded.flatMap(([c, ix]) => ix.corridors.map((e) => ({ ...e, country: c })));
    // old corridor ids (e.g. /bf/brenner) now live under their ÖBB number
    const alias = id.value
      ? loaded.map(([, ix]) => ix.aliases?.[id.value!]).find(Boolean)
      : undefined;
    if (alias) void router.replace({ path: `/bf/${alias}`, query: route.query });
  } else {
    list.value = Object.keys(files)
      .map((p) => /corridors\/([^/]+)\.toml$/.exec(p)?.[1])
      .filter((x): x is string => !!x && x !== "index")
      .map((x) => ({ id: x, name: x, country: country.value }));
  }
});

// date and time window (?d, ?from, ?h) survive switching sheets, e.g. back to the index and into
// another sheet: remembered for the browser tab (sessionStorage)
const VIEW_KEYS = ["d", "from", "h"] as const;
const savedView = useSessionStorage<Record<string, string>>("zugx:bf-view", {});
watch(
  [id, () => route.query],
  ([c, q], old) => {
    if (!c) return;
    const has = VIEW_KEYS.some((k) => typeof q[k] === "string");
    // only when another sheet opens (not when e.g. "Today" removes ?d on this one)
    if (!has && c !== old?.[0] && Object.keys(savedView.value).length) {
      void router.replace({ query: { ...savedView.value, ...q } });
      return;
    }
    const v: Record<string, string> = {};
    for (const k of VIEW_KEYS) if (typeof q[k] === "string") v[k] = q[k];
    savedView.value = v;
  },
  { immediate: true },
);

watch(
  id,
  async (c) => {
    if (!c) return;
    const loader = Object.entries(files).find(([p]) => p.endsWith(`/${c}.toml`))?.[1];
    if (!loader) return;
    loading.value = true;
    data.value = decodeCorridor((await loader()).default);
    loading.value = false;
  },
  { immediate: true },
);

function setQuery(patch: Record<string, string | number | undefined>) {
  const q: Record<string, string> = {};
  for (const [k, v] of Object.entries({ ...route.query, ...patch }))
    if (v !== undefined) q[k] = String(v);
  void router.replace({ query: q });
}

// layout
// width follows the page (full document width, 1 SVG unit = 1 px, text stays 10 px); at least 800
const chartBox = useTemplateRef<HTMLElement>("chartBox");
const { width: boxWidth } = useElementSize(chartBox);
// Maßstab (time axis): 1× = 630 px plot height, 2×/4× stretch the time axis (page scrolls), ?y=
const SCALES = [1, 2, 4] as const;
const scale = computed(() => {
  const v = Number(route.query.y);
  return (SCALES as readonly number[]).includes(v) ? v : 1;
});
const setScale = (v: number) => setQuery({ y: v === 1 ? undefined : v });
const W = computed(() => Math.max(800, Math.round(boxWidth.value) || 1100));
const M = { top: 110, right: 20, bottom: 20, left: 46 };
const H = computed(() => M.top + M.bottom + (760 - M.top - M.bottom) * scale.value);
// ---- section: first/last station (?a=, ?b= station ids) and direction (?rev=1) ----
const stationIdx = (sid: unknown) =>
  typeof sid === "string" ? (data.value?.stations.findIndex((st) => st.id === sid) ?? -1) : -1;
const range = computed(() => {
  const n = data.value?.stations.length ?? 0;
  let lo = stationIdx(route.query.a);
  let hi = stationIdx(route.query.b);
  if (lo < 0) lo = 0;
  if (hi < 0) hi = Math.max(0, n - 1);
  if (lo > hi) [lo, hi] = [hi, lo];
  return { lo, hi };
});
const reversed = computed(() => route.query.rev === "1");
/** stations of the shown section, in display order (left → right) */
const shownStations = computed(() => {
  const all = data.value?.stations ?? [];
  const part = all
    .slice(range.value.lo, range.value.hi + 1)
    .map((st, k) => ({ ...st, i: range.value.lo + k }));
  return reversed.value ? part.reverse() : part;
});
/**
 * other sheets per station name (Kursbuch station column): those that branch off there — they
 * contain the station but not both of its neighbours on this sheet (parallel sheets such as the
 * whole-line "westbahn" corridor are left out where they run along)
 */
const branchSheets = computed(() => {
  const st = data.value?.stations ?? [];
  const out: Record<string, { id: string; name: string }[]> = {};
  st.forEach((s, k) => {
    const nb = [st[k - 1]?.name, st[k + 1]?.name].filter((n): n is string => !!n);
    const other = list.value.filter(
      (c) =>
        c.id !== id.value && c.names?.includes(s.name) && !nb.every((n) => c.names?.includes(n)),
    );
    if (other.length) out[s.name] = other.map((c) => ({ id: c.id, name: c.name }));
  });
  return out;
});
/** single/double track runs within the shown section, in chart x */
const trackRuns = computed(() => {
  const lo = Math.min(kmLo.value, kmHi.value);
  const hi = Math.max(kmLo.value, kmHi.value);
  const st = data.value?.stations ?? [];
  // the stretch named by the stations at (or just inside) its ends
  const before = (km: number) => st.findLast((s) => s.km <= km + 0.6)?.name ?? "";
  const after = (km: number) => st.find((s) => s.km >= km - 0.6)?.name ?? "";
  return (data.value?.tracks ?? []).flatMap(([a, b, n]) => {
    const [ca, cb] = [Math.max(a, lo), Math.min(b, hi)];
    if (cb <= ca) return [];
    const [x1, x2] = [x(ca), x(cb)].sort((p, q) => p - q) as [number, number];
    const [from, to] = reversed.value ? [after(cb), before(ca)] : [before(ca), after(cb)];
    return [{ x1, x2, n, from, to }];
  });
});
const kmLo = computed(() => data.value?.stations[range.value.lo]?.km ?? 0);
const kmHi = computed(() => data.value?.stations[range.value.hi]?.km ?? 1);
const x = (km: number) => {
  const span = Math.max(1, kmHi.value - kmLo.value);
  const rel = reversed.value ? kmHi.value - km : km - kmLo.value;
  return M.left + (rel / span) * (W.value - M.left - M.right);
};
const inRange = (i: number) => i >= range.value.lo && i <= range.value.hi;
/** first/last station as shown (left/right): direction follows from their order on the corridor */
function setSection(firstId: string, lastId: string) {
  const ia = stationIdx(firstId);
  const ib = stationIdx(lastId);
  if (ia < 0 || ib < 0 || ia === ib) return;
  const [lo, hi] = ia < ib ? [ia, ib] : [ib, ia];
  const st = data.value?.stations ?? [];
  setQuery({
    a: lo > 0 ? st[lo]?.id : undefined,
    b: hi < st.length - 1 ? st[hi]?.id : undefined,
    rev: ia > ib ? "1" : undefined,
  });
}
/** all corridor stations in display direction (for the from/to pickers) */
const orderedStations = computed(() => {
  const all = data.value?.stations ?? [];
  return reversed.value ? [...all].reverse() : all;
});
const swap = () => setQuery({ rev: reversed.value ? undefined : "1" });
// ---- one direction only (?dir=1 / -1: towards the sheet's last / first station) ----
const onlyDir = computed(() =>
  route.query.dir === "1" ? 1 : route.query.dir === "-1" ? -1 : undefined,
);
const showsDir = (d: 1 | -1) => !onlyDir.value || onlyDir.value === d;
const setDir = (d: 1 | -1) => setQuery({ dir: onlyDir.value === d ? undefined : String(d) });
/** the direction buttons as shown: left → right first */
const dirButtons = computed(() => {
  const st = shownStations.value;
  if (st.length < 2) return [];
  const right: 1 | -1 = reversed.value ? -1 : 1;
  return [
    { dir: right, arrow: "→", to: st.at(-1)!.name },
    { dir: -right as 1 | -1, arrow: "←", to: st[0]!.name },
  ];
});
const resetSection = () => setQuery({ a: undefined, b: undefined, rev: undefined });
// window start in minutes; follows ?from= (hours, may be fractional), moved live by the wheel
const startMin = ref(from.value * 60);
watch(from, (f) => (startMin.value = f * 60));
const t0 = computed(() => startMin.value);
const t1 = computed(() => t0.value + span.value * 60);
const y = (min: number) =>
  M.top + ((min - t0.value) / (t1.value - t0.value)) * (H.value - M.top - M.bottom);

/**
 * Time grid: solid hour lines, dashed half-hour and (where at least 6 px apart) 10-minute lines;
 * labels at every hour, at 10/30 minutes only where there is room.
 */
const hourTicks = computed(() => {
  const out: { y: number; label: string; kind: "hour" | "half" | "ten"; labelled: boolean }[] = [];
  const px10 = y(t0.value + 10) - y(t0.value);
  const step = px10 >= 6 ? 10 : 30;
  for (let m = Math.ceil(t0.value / step) * step; m <= t1.value; m += step) {
    const kind = m % 60 === 0 ? "hour" : m % 30 === 0 ? "half" : "ten";
    out.push({
      y: y(m),
      label: `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`,
      kind,
      labelled: kind === "hour" || (kind === "half" ? px10 * 3 >= 14 : px10 >= 14),
    });
  }
  return out;
});

interface Drawn {
  t: CorridorTrain;
  d: string;
  /** its stops: per stop a line over the standing time, round caps make it a dot */
  stops: string;
  color: string;
  label?: { x: number; y: number };
  /** realtime run of this train (live overlay) */
  live?: LiveRun;
}

// ---- date: any day of the timetable period (trains carry running-day bitsets) ----
const today = viennaDate();
const date = computed(() => {
  const q = typeof route.query.d === "string" ? route.query.d : "";
  const c = data.value;
  if (/^\d{4}-\d\d-\d\d$/.test(q)) return q;
  if (c?.begin && today >= c.begin && today <= c.end) return today;
  return c?.day ?? today;
});
const dayIdx = computed(() => (data.value?.begin ? daysBetween(data.value.begin, date.value) : -1));
const bitsCache = new WeakMap<CorridorTrain, Uint8Array>();
function runsOnDate(t: CorridorTrain): boolean {
  if (!t.days) return true;
  let b = bitsCache.get(t);
  if (!b) bitsCache.set(t, (b = Uint8Array.from(atob(t.days), (ch) => ch.charCodeAt(0))));
  const i = dayIdx.value;
  return i >= 0 && ((b[i >> 3] ?? 0) >> (7 - (i & 7))) % 2 === 1;
}
const trainsOnDate = computed(() => (data.value?.trains ?? []).filter(runsOnDate));
function shiftDay(delta: number) {
  setQuery({ d: addDays(date.value, delta) });
}
/** window start from the time input (HH:MM) */
function setStartTime(v: string) {
  const m = /^(\d\d):(\d\d)/.exec(v);
  if (m) setQuery({ from: Math.round((Number(m[1]) + Number(m[2]) / 60) * 100) / 100 });
}
/** window start ± hours (whole hours: from 7.5, one earlier is 7, one later 8) */
function shiftHour(delta: number) {
  const f = from.value;
  const next = delta < 0 ? Math.ceil(f) + delta : Math.floor(f) + delta;
  const max = Math.max(0, 28 - span.value); // trains after midnight run up to ~28:00
  setQuery({ from: Math.min(max, Math.max(0, next)) });
}
// zapping: ←/→ day, ↑/↓ two hours, h/l one hour, Shift+↑/↓ a whole window, n = now
useKeys({
  ArrowLeft: () => id.value && shiftDay(-1),
  ArrowRight: () => id.value && shiftDay(1),
  ArrowUp: (e) => id.value && shiftHour(e.shiftKey ? -span.value : -2),
  ArrowDown: (e) => id.value && shiftHour(e.shiftKey ? span.value : 2),
  h: () => id.value && shiftHour(-1),
  l: () => id.value && shiftHour(1),
  "+": () =>
    id.value &&
    setScale(SCALES[Math.min(SCALES.length - 1, SCALES.indexOf(scale.value as 1) + 1)]!),
  "-": () => id.value && setScale(SCALES[Math.max(0, SCALES.indexOf(scale.value as 1) - 1)]!),
  n: () =>
    id.value && setQuery({ d: undefined, from: Math.max(0, Math.floor(viennaMinutes() / 60) - 1) }),
});
const isToday = computed(() => date.value === today);
const weekday = computed(() =>
  Temporal.PlainDate.from(date.value).toLocaleString(locale.value, { weekday: "short" }),
);

// ---- live overlay (?live=1, today only): realtime paths from HAFAS, see lib/bf-live.ts ----
// the table-only window (second monitor) draws no live paths and fetches none
/** realtime overlay: the global Live switch, unless the link says otherwise (?live=1 / ?live=0) */
const liveWanted = computed(() =>
  route.query.live === "1" ? true : route.query.live === "0" ? false : liveMode.value,
);
const liveOn = computed(() => liveWanted.value && isToday.value && part.value !== "table");
const liveRuns = shallowRef(new Map<string, LiveRun>());
const liveBusy = ref(false);
const liveError = ref(false);
let liveState = newLiveState();
let liveRound = 0;
const visibility = useDocumentVisibility();
/** bounding box of the shown section's stations (+ ~3 km), for the radar request */
async function sectionBbox() {
  await loadStations();
  const pts = shownStations.value
    .map((s) => (s.hafasId ? stationById(s.hafasId) : undefined))
    .filter((s) => s !== undefined);
  if (!pts.length) return undefined;
  const lats = pts.map((p) => p.lat);
  const lons = pts.map((p) => p.lon);
  return {
    north: Math.max(...lats) + 0.03,
    south: Math.min(...lats) - 0.03,
    west: Math.min(...lons) - 0.04,
    east: Math.max(...lons) + 0.04,
  };
}
/** train key → routes (stops, HAFAS ids) from the sheet country's train index, for the live runs */
const indexCache = new Map<string, Promise<Map<string, string[][]> | undefined>>();
function trainRoutes(c: string, day: string) {
  const year = yearFor(day, c);
  if (year === undefined) return Promise.resolve(undefined);
  const k = `${c}:${year}`;
  let p = indexCache.get(k);
  if (!p) {
    p = loadTrains(year, true, c).then((ix) => {
      if (!ix) return undefined;
      const m = new Map<string, string[][]>();
      for (const t of ix.trains) {
        const key = trainKey(t.cat, t.nr);
        m.set(key, [...(m.get(key) ?? []), [t.from[0], ...t.stops, t.to[0]]]);
      }
      return m;
    });
    indexCache.set(k, p);
  }
  return p;
}
async function updateLive() {
  const c = data.value;
  if (!liveOn.value || !c || liveBusy.value || visibility.value === "hidden") return;
  const round = ++liveRound;
  const st = liveState;
  const nowMin = viennaMinutes(viennaNow());
  let routes: Map<string, string[][]> | undefined;
  const publish = () => {
    if (round === liveRound && st === liveState)
      liveRuns.value = buildRuns(st, trainsOnDate.value, c.stations, nowMin, routes);
  };
  liveBusy.value = true;
  try {
    routes = await trainRoutes(sheetCountry.value ?? country.value, date.value).catch(
      () => undefined,
    );
    await refreshLive({
      client: api(true),
      st,
      day: date.value,
      nowMin,
      t0: t0.value,
      t1: t1.value,
      stations: c.stations,
      lo: range.value.lo,
      hi: range.value.hi,
      bbox: await sectionBbox(),
      trains: trainsOnDate.value,
      onProgress: publish,
    });
    publish();
    liveError.value = false;
  } catch {
    liveError.value = true;
  } finally {
    liveBusy.value = false;
  }
}
// new corridor or day: start over; window/section changes: fetch only what is new
watch([id, date], () => {
  liveState = newLiveState();
  liveRuns.value = new Map();
});
const updateLiveSoon = useDebounceFn(updateLive, 500);
watch([liveOn, data, t0, t1, range], () => void updateLiveSoon(), { immediate: true });
watch(visibility, (v) => v === "visible" && void updateLiveSoon());
useIntervalFn(() => void updateLive(), 60_000);
// punctuality: delay gained per stretch/stop from the live runs, collected in this browser
// (sheet → day → train → [from, to, gain]), the last 7 days
type LossStore = Record<string, Record<string, Record<string, [number, number, number][]>>>;
const lossStore = useLocalStorage<LossStore>("zugx:bf-punct", {});
watch(liveRuns, (runs) => {
  const c = id.value;
  if (!c || !liveOn.value || !runs.size) return;
  const nowMin = viennaMinutes(viennaNow());
  const day = { ...lossStore.value[c]?.[date.value] };
  let changed = false;
  for (const r of runs.values()) {
    const l = lossesOf(r.pts, nowMin).map((x) => [x.i, x.j, x.gain] as [number, number, number]);
    if (l.length && l.length >= (day[r.key]?.length ?? 0)) {
      day[r.key] = l;
      changed = true;
    }
  }
  if (!changed) return;
  const keep = addDays(today, -7);
  const sheet = Object.fromEntries(
    Object.entries({ ...lossStore.value[c], [date.value]: day }).filter(([d]) => d >= keep),
  );
  lossStore.value = { ...lossStore.value, [c]: sheet };
});
const punctuality = computed(() => {
  const sheet = (id.value && lossStore.value[id.value]) || {};
  const samples = Object.values(sheet).flatMap((day) =>
    Object.values(day).map((l) =>
      l.map(([i, j, gain]) => ({ i, j, gain })).filter((x) => inRange(x.i) && inRange(x.j)),
    ),
  );
  return {
    rows: lossTable(samples),
    days: Object.keys(sheet).length,
    runs: samples.length,
  };
});
/** the Echtzeit button is the global Live switch (the link keeps the state for sharing) */
function toggleLive() {
  liveMode.value = !liveWanted.value;
  setQuery({ live: liveMode.value ? "1" : undefined });
}
/** trains known from HAFAS only (WESTbahn & co.), drawn with their planned times */
const hafasOnlyTrains = computed(() =>
  liveOn.value
    ? [...liveRuns.value.values()]
        .filter((r) => r.hafasOnly)
        .flatMap((r) => plannedPieces(r, data.value?.bypass))
    : [],
);
const drawnByKey = computed(
  () => new Map(drawn.value.map((r) => [trainKey(r.t.cat, r.t.nr), r.t] as const)),
);
const hoverDrawn = computed(() =>
  hover.value ? drawn.value.find((r) => r.t === hover.value) : undefined,
);
/** tooltip of a train: number, route, and with Live its delay and last report */
function trainTip(tr: CorridorTrain): TipContent {
  const live = liveOn.value ? liveRuns.value.get(trainKey(tr.cat, tr.nr)) : undefined;
  const rep = live ? lastReported(live, viennaMinutes(now.value)) : undefined;
  return {
    badge: {
      text: lineFor(tr.cat, tr.nr) ? `${lineFor(tr.cat, tr.nr)} · ${tr.nr}` : `${tr.cat} ${tr.nr}`,
      color: categoryBadgeColor(tr.cat, tr.nr),
    },
    lines: [
      [tr.origin, tr.headsign].filter(Boolean).join(" → "),
      live &&
        `${t("bf.live")}: ${
          live.delay === undefined
            ? t("bf.liveNoRt")
            : live.delay
              ? `+${live.delay}′`
              : t("bf.liveOnTime")
        }`,
      rep?.last &&
        t("bf.liveAt", {
          n: rep.stations,
          station: data.value?.stations[rep.last.i]?.name ?? "",
          time: hhmmOf(rep.last.rt),
        }),
      live?.hafasOnly && t("bf.hafasOnly"),
    ],
  };
}
const liveDrawn = computed(() => {
  const c = data.value;
  if (!c || !liveOn.value) return [];
  const nowMin = viennaMinutes(now.value);
  const xi = (i: number) => (inRange(i) && c.stations[i] ? x(c.stations[i].km) : undefined);
  return [...liveRuns.value.values()]
    .filter((r) => !hidden.value.has(r.cat) && showsDir(r.pts.at(-1)!.i >= r.pts[0]!.i ? 1 : -1))
    .map((r) => ({
      r,
      color: categoryColor(r.cat, r.nr),
      ...livePaths(r, xi, y, nowMin, c.bypass),
    }))
    .filter((p) => p.past || p.future);
});

/** stops as dots on the trains' lines (button, remembered) */
const showStops = useLocalStorage("zugx:bf-stops", false);
const drawn = computed<Drawn[]>(() => {
  const c = data.value;
  if (!c) return [];
  const out: Drawn[] = [];
  for (const t of [...trainsOnDate.value, ...hafasOnlyTrains.value]) {
    const coords: [number, number][] = [];
    let stops = "";
    for (const [i, a, d] of t.pts) {
      const st = c.stations[i];
      if (!st || !inRange(i)) continue;
      if (showStops.value && isStop(a, d))
        stops += `M${x(st.km).toFixed(1)},${y((a ?? d)!).toFixed(1)}V${y((d ?? a)!).toFixed(1)}`;
      if (a !== null) coords.push([x(st.km), y(a)]);
      if (d !== null && d !== a) coords.push([x(st.km), y(d)]);
      else if (d !== null && a === null) coords.push([x(st.km), y(d)]);
    }
    const times = t.pts
      .filter(([i]) => inRange(i))
      .flatMap(([, a, d]) => [a, d])
      .filter((v): v is number => v !== null);
    if (!times.length || Math.max(...times) < t0.value || Math.min(...times) > t1.value) continue;
    if (coords.length < 2) continue;
    const path = coords
      .map(([px, py], k) => `${k ? "L" : "M"}${px.toFixed(1)},${py.toFixed(1)}`)
      .join("");
    const mid = coords[Math.floor(coords.length / 2)];
    const live = liveOn.value ? liveRuns.value.get(trainKey(t.cat, t.nr)) : undefined;
    out.push({
      t,
      d: path,
      stops,
      color: categoryColor(t.cat, t.nr),
      label: mid ? { x: mid[0], y: mid[1] } : undefined,
      ...(live ? { live } : {}),
    });
  }
  return out;
});

/**
 * turnarounds (vehicle workings) on the date: a hook at the station where a train ends and its
 * vehicle starts the next one, beyond the end of the arriving train's line; dashed where matched
 * at the terminus rather than known from the feed
 */
const turnHooks = computed(() => {
  const c = data.value;
  if (!c?.turns) return [];
  const i = dayIdx.value;
  const out: { d: string; color: string; inferred: boolean; tip: TipContent }[] = [];
  for (const [ia, ib, days, inferred] of c.turns) {
    const b = Uint8Array.from(atob(days), (ch) => ch.charCodeAt(0));
    if (i < 0 || ((b[i >> 3] ?? 0) >> (7 - (i & 7))) % 2 !== 1) continue;
    const ta = c.trains[ia];
    const tb = c.trains[ib];
    if (!ta || !tb || hidden.value.has(ta.cat) || hidden.value.has(tb.cat)) continue;
    const [si, arr] = ta.pts.at(-1)!;
    const dep = tb.pts[0]![2];
    const st = c.stations[si];
    if (!st || !inRange(si) || arr === null || dep === null) continue;
    if (dep < t0.value || arr > t1.value) continue;
    const px = x(st.km);
    // outward, beyond the end of the arriving train's line; inward at the plot's edge
    let dx = 5 * ta.dir * (reversed.value ? -1 : 1);
    if (px + dx < M.left || px + dx > W.value - M.right) dx = -dx;
    out.push({
      d: `M${px.toFixed(1)},${y(arr).toFixed(1)}h${dx}V${y(dep).toFixed(1)}h${-dx}`,
      color: categoryColor(ta.cat, ta.nr),
      inferred: inferred === 1,
      tip: {
        badge: { text: t("bf.turn"), color: categoryBadgeColor(ta.cat, ta.nr) },
        lines: [
          `${ta.cat} ${ta.nr} → ${tb.cat} ${tb.nr}`,
          `${st.name}: ${hhmmOf(arr)} – ${hhmmOf(dep)} (${Math.round(dep - arr)}′)`,
          inferred === 1 ? t("bf.turnInferred") : t("bf.turnBlock"),
        ],
      },
    });
  }
  return out;
});

const nowY = computed(() => {
  if (!isToday.value) return undefined;
  const n = viennaMinutes(now.value);
  return n >= t0.value && n <= t1.value ? y(n) : undefined;
});

/** time under the mouse (minutes; undefined outside the plot): read-off line on the time axis */
const cursorMin = ref<number>();
function onPointerMove(e: PointerEvent) {
  if (e.pointerType === "touch") return;
  const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
  const vy = ((e.clientY - r.top) / r.height) * H.value;
  const h = H.value - M.top - M.bottom;
  cursorMin.value =
    vy < M.top || vy > M.top + h
      ? undefined
      : t0.value + ((vy - M.top) / h) * (t1.value - t0.value);
}
const cursorY = computed(() => (cursorMin.value === undefined ? undefined : y(cursorMin.value)));

const hhmmOf = (min: number) =>
  `${String(Math.floor(min / 60) % 24).padStart(2, "0")}:${String(Math.round(min % 60)).padStart(2, "0")}`;

/**
 * Mouse wheel / trackpad over the diagram scrolls the time axis (10 % of the window per notch);
 * Ctrl/⌘ + wheel (incl. trackpad pinch) zooms between 1 and 24 hours.
 */
const syncFrom = useDebounceFn(
  () => setQuery({ from: Math.round((startMin.value / 60) * 100) / 100 }),
  300,
);
/** opt-in (button, remembered): otherwise the wheel scrolls the page as everywhere else */
const wheelTime = useLocalStorage("zugx:bf-wheel", false);
function onWheel(e: WheelEvent) {
  if (!wheelTime.value || e.shiftKey) return; // shift: horizontal scrolling of a wide diagram
  e.preventDefault();
  const delta = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY; // lines → px
  if (e.ctrlKey || e.metaKey) {
    const h = Math.min(24, Math.max(1, span.value * Math.exp(delta / 300)));
    setQuery({ h: Math.round(h * 4) / 4 });
    return;
  }
  const maxStart = Math.max(0, 28 * 60 - span.value * 60); // trains after midnight run up to ~28:00
  startMin.value = Math.min(maxStart, Math.max(0, startMin.value + (delta / 100) * span.value * 6));
  void syncFrom();
}

/** a train's run in a side panel over the chart (?train=RJX-162; "back" closes it) */
const panelTrain = computed(() =>
  typeof route.query.train === "string" ? slugToTrain(route.query.train) : undefined,
);
/** the sheet's stations a train calls at: they tell trains of the same number apart */
const callsOf = (t: CorridorTrain) => t.pts.flatMap(([i]) => data.value?.stations[i]?.id ?? []);
const panelAt = computed(() => {
  const t = trainsOnDate.value.find((x) => `${x.cat} ${x.nr}` === panelTrain.value);
  return t && callsOf(t);
});
/** the station pointed at in the panel's stop list: its row in the timetable is highlighted */
const panelStation = ref<string>();
// the panel may close or change under the pointer
watch(panelTrain, () => (panelStation.value = undefined));
function openTrain(t: CorridorTrain, e?: MouseEvent) {
  const name = `${t.cat} ${t.nr}`;
  // Ctrl/⌘/Shift click: the full train page in a new tab
  if (e && (e.ctrlKey || e.metaKey || e.shiftKey)) {
    window.open(
      router.resolve(trainLink(name, date.value, sheetCountry.value, callsOf(t))).href,
      "_blank",
    );
    return;
  }
  void router.push({ query: { ...route.query, train: trainSlug(name) } });
}
const closeTrain = () => {
  const { train: _, ...q } = route.query;
  void router.replace({ query: q });
};

const trainByKey = computed(
  () =>
    new Map(
      [...trainsOnDate.value, ...hafasOnlyTrains.value].map((t) => [trainKey(t.cat, t.nr), t]),
    ),
);
const cats = computed(() => [
  ...new Set([...trainsOnDate.value, ...hafasOnlyTrains.value].map((t) => t.cat)),
]);
// possessions: closed sections per sheet (kept in this browser), see lib/bf-possession.ts
const possessionStore = useLocalStorage<Record<string, Possession[]>>("zugx:bf-possessions", {});
const possessions = computed({
  get: () => possessionStore.value[data.value?.id ?? ""] ?? [],
  set: (list: Possession[]) => {
    const id = data.value?.id;
    if (!id) return;
    const next = { ...possessionStore.value, [id]: list };
    if (!list.length) delete next[id];
    possessionStore.value = next;
  },
});
/** the possessions of the shown day with their km range */
const activePossessions = computed(() =>
  possessions.value.flatMap((p) => {
    const r = appliesOn(p, date.value) ? possessionKm(p, data.value?.stations ?? []) : undefined;
    return r ? [{ p, lo: r[0], hi: r[1] }] : [];
  }),
);
const possessionHits = computed(() => {
  const km = (data.value?.stations ?? []).map((st) => st.km);
  return new Map(
    activePossessions.value.map(({ p, lo, hi }) => [
      p.id,
      planTrains.value.filter((t) => possessionHitsTrain(t, km, lo, hi, p.start, p.end)),
    ]),
  );
});
const possessionDrawn = computed(() =>
  activePossessions.value.map(({ p, lo, hi }) => {
    const [x1, x2] = [
      x(Math.max(lo, Math.min(kmLo.value, kmHi.value))),
      x(Math.min(hi, Math.max(kmLo.value, kmHi.value))),
    ].sort((a, b) => a - b) as [number, number];
    return {
      p,
      x: x1,
      w: Math.max(0, x2 - x1),
      y: y(p.start),
      h: Math.max(1, y(p.end) - y(p.start)),
    };
  }),
);

// path search: an extra train at the next departure without conflicts, see lib/bf-path.ts
const pathForm = ref<PathForm>({
  from: -1,
  to: -1,
  cat: "",
  dep: "",
  allStops: false,
  supplement: PATH_DEFAULTS.supplement,
});
/** categories to choose from: the sheet's (with running times first), else common ones */
const pathCats = computed(() => {
  const own = Object.keys(data.value?.minRun ?? {});
  return [...new Set([...own, ...cats.value, "R", "REX", "IC", "RJ"])];
});
// defaults: the shown section in display order, the sheet's first category, the window start
watch(
  [plan, () => data.value?.id, () => shownStations.value],
  () => {
    if (plan.value !== "trasse") return;
    const ids = shownStations.value.map((st) => st.i);
    const f = { ...pathForm.value };
    if (!ids.includes(f.from) || !ids.includes(f.to)) {
      f.from = ids[0] ?? -1;
      f.to = ids.at(-1) ?? -1;
    }
    if (!pathCats.value.includes(f.cat)) f.cat = pathCats.value[0] ?? "R";
    if (!f.dep) f.dep = hhmm(Math.round(t0.value)).padStart(5, "0");
    pathForm.value = f;
  },
  { immediate: true },
);
const pathResult = computed(() => {
  const c = data.value;
  const f = pathForm.value;
  if (plan.value !== "trasse" || !c || f.from < 0 || f.to < 0 || f.from === f.to) return undefined;
  const [h, m] = f.dep.split(":").map(Number);
  if (h === undefined || m === undefined || Number.isNaN(h) || Number.isNaN(m)) return undefined;
  const km = c.stations.map((st) => st.km);
  const [lo, hi] = [Math.min(kmLo.value, kmHi.value), Math.max(kmLo.value, kmHi.value)];
  const bounds = {
    1: blockBounds(c.blocks, km, lo, hi, 1),
    [-1]: blockBounds(c.blocks, km, lo, hi, -1),
  } as Record<1 | -1, number[]>;
  const boxes = [
    ...mergeCoupled(
      planTrains.value.flatMap((tr) =>
        trainBlocks(tr, km, bounds[tr.dir], c.blocks?.alt ?? [], lo, hi, blockParams.value),
      ),
    ),
    // a full closure blocks every block it reaches into, both directions
    ...activePossessions.value
      .filter(({ p }) => p.tracks === "all")
      .flatMap(({ p, lo: a, hi: b }) => possessionBoxes(p, a, b, bounds)),
  ];
  const overtake = stationOvertaking(c.blocks, km);
  return findPath(
    {
      corridor: c,
      boxes,
      bounds,
      crossingKm: [...km, ...(c.blocks?.places ?? [])],
      overtake: (a, b) =>
        a.t.cat !== POSSESSION_CAT && b.t.cat !== POSSESSION_CAT && overtake(a, b),
      params: blockParams.value,
    },
    {
      ...PATH_DEFAULTS,
      from: f.from,
      to: f.to,
      cat: f.cat,
      dep: h * 60 + m,
      allStops: f.allStops,
      supplement: f.supplement,
    },
  );
});
/** the path in the chart */
const pathDrawn = computed(() => {
  const c = data.value;
  const r = pathResult.value;
  if (!c || !r) return undefined;
  const pts: string[] = [];
  for (const [i, a, d] of r.train.pts) {
    const st = c.stations[i];
    if (!st) continue;
    for (const v of a !== null && d !== null && d !== a ? [a, d] : [a ?? d]) {
      if (v !== null)
        pts.push(`${pts.length ? "L" : "M"}${x(st.km).toFixed(1)},${y(v).toFixed(1)}`);
    }
  }
  return { d: pts.join(""), boxes: r.boxes };
});

const hidden = ref(new Set<string>());
function toggleCat(c: string) {
  const s = new Set(hidden.value);
  if (s.has(c)) s.delete(c);
  else s.add(c);
  hidden.value = s;
}

// "Bildfahrplan · 400 Innsbruck – Ötztal – Landeck-Zams – Bludenz (Innsbruck Hbf – Landeck-Zams) · zugx"
usePageTitle(() => {
  const sheet = list.value.find((c) => c.id === id.value);
  const st = shownStations.value;
  const all = data.value?.stations ?? [];
  // a section (or the other direction) only when it differs from the whole sheet
  const partial = st.length > 1 && (st[0]!.id !== all[0]?.id || st.at(-1)!.id !== all.at(-1)?.id);
  return [
    t("nav.bildfahrplan"),
    sheet && [sheet.oebb, sheet.name].filter(Boolean).join(" "),
    partial && st.length > 1 && `${st[0]!.name} – ${st.at(-1)!.name}`,
    sheet && plan.value && t(`bf.plan.tab.${plan.value}`),
    sheet && panelTrain.value,
  ];
});

// other lines at the node: the station's HAFAS boards for the time window ("alle Linien")
const nodeAll = useLocalStorage("zugx:bf-node-all", true);
const nodeHafas = computed(() => data.value?.stations[nodeIdx.value]?.hafasId);
const nodeExtra = shallowRef<Stop[]>([]);
const nodeLoading = ref(false);
const nodeError = ref(false);
let nodeRound = 0;
const loadNodeBoards = useDebounceFn(async () => {
  const round = ++nodeRound;
  const hid = nodeHafas.value;
  if (plan.value !== "knoten" || !nodeAll.value || !hid) {
    nodeExtra.value = [];
    return;
  }
  nodeLoading.value = true;
  try {
    const stops = await nodeBoardStops(
      api(true),
      hid,
      date.value,
      t0.value,
      t1.value,
      planTrains.value,
    );
    const dirs = assignDirections(stops, data.value!.stations, nodeIdx.value, planTrains.value);
    if (round === nodeRound) [nodeExtra.value, nodeError.value] = [dirs, false];
  } catch {
    if (round === nodeRound) [nodeExtra.value, nodeError.value] = [[], true];
  } finally {
    if (round === nodeRound) nodeLoading.value = false;
  }
}, 400);
watch([plan, nodeHafas, date, t0, t1, nodeAll], () => void loadNodeBoards(), {
  immediate: true,
});
</script>

<template>
  <CorridorIndexView v-if="!id && indexData" :index="indexData" />
  <section v-else-if="id">
    <div class="flex flex-wrap items-center gap-2">
      <h1 class="m-0 text-xl">
        <RouterLink to="/bf" class="text-[var(--fg)]">{{ $t("bf.title") }}</RouterLink>
      </h1>
      <select
        class="input text-sm"
        :value="id"
        :aria-label="$t('bf.corridor')"
        @change="
          router.push({
            path: `/bf/${($event.target as HTMLSelectElement).value}`,
            query: route.query,
          })
        "
      >
        <option
          v-for="c in list.filter((x) => x.country === (sheetCountry ?? country))"
          :key="c.id"
          :value="c.id"
        >
          {{ c.oebb ? `${c.oebb} · ` : "" }}{{ c.name }}
        </option>
      </select>
      <!-- this sheet alone, without the book's cover and contents -->
      <RouterLink
        v-if="data"
        :to="{
          path: '/kursbuch',
          query: { bilder: id, teil: 'bilder', d: date, land: sheetCountry ?? country },
        }"
        class="no-print text-sm"
        v-tip="$t('bf.kursbuchTip')"
        >⎙ {{ $t("kursbuch.title") }} (PDF)</RouterLink
      >
    </div>
    <div v-if="data" class="mt-2 flex flex-wrap items-center gap-1 text-xs">
      <SectionPicker
        :stations="orderedStations"
        :first="shownStations[0]?.id"
        :last="shownStations.at(-1)?.id"
        :modified="!!(route.query.a || route.query.b || route.query.rev)"
        @section="setSection"
        @swap="swap"
        @reset="resetSection"
      />
      <span class="muted"
        >{{ Math.round(Math.abs(kmHi - kmLo)) }} km · {{ shownStations.length }}
        {{ $t("bf.stations") }}</span
      >
      <!-- railway lines (VzG/Streckennummern) through this sheet's stations, from the build -->
      <span v-if="sheetLines.length" class="muted text-xs">
        · {{ $t("bf.lines") }}:
        <template v-for="(l, i) in sheetLines" :key="l.id"
          ><template v-if="i"> · </template
          ><RouterLink :to="`/vzg/${l.id}`" v-tip="$t('bf.vzgTip')"
            ><span v-if="l.ref" class="mono">{{ l.ref }}</span>{{ l.ref && l.name ? " " : ""
            }}{{ l.name }}</RouterLink
          ></template
        >
      </span>
    </div>
    <!-- date and time window in one row; widths stay fixed while zapping (no jumping controls) -->
    <div v-if="data" class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
      <span class="flex items-center gap-1">
        <button
          class="btn"
          v-tip="`${$t('bf.prevDay')} (←)`"
          :aria-label="$t('bf.prevDay')"
          @click="shiftDay(-1)"
        >
          ←
        </button>
        <input
          type="date"
          class="input text-xs"
          :value="date"
          :min="data.begin"
          :max="data.end"
          :aria-label="$t('trains.runsOn')"
          @change="setQuery({ d: ($event.target as HTMLInputElement).value || undefined })"
        />
        <span class="mono muted inline-block min-w-[3ch]">{{ weekday }}</span>
        <button
          class="btn"
          v-tip="`${$t('bf.nextDay')} (→)`"
          :aria-label="$t('bf.nextDay')"
          @click="shiftDay(1)"
        >
          →
        </button>
        <button
          class="btn"
          :class="isToday && 'invisible'"
          :aria-hidden="isToday"
          :tabindex="isToday ? -1 : undefined"
          @click="setQuery({ d: undefined })"
        >
          {{ $t("trains.today") }}
        </button>
      </span>
      <span class="flex flex-wrap items-center gap-1">
        <button
          class="btn"
          v-tip="`${$t('bf.hourEarlier')} (↑)`"
          :aria-label="$t('bf.hourEarlier')"
          @click="shiftHour(-2)"
        >
          ↑
        </button>
        <input
          type="time"
          class="input mono text-xs"
          :value="hhmmOf(startMin)"
          :aria-label="$t('bf.startTime')"
          @change="setStartTime(($event.target as HTMLInputElement).value)"
        />
        <button
          class="btn"
          v-tip="`${$t('bf.hourLater')} (↓)`"
          :aria-label="$t('bf.hourLater')"
          @click="shiftHour(2)"
        >
          ↓
        </button>
        <button
          v-for="h in [1, 2, 4, 8, 24]"
          :key="h"
          class="btn"
          :class="span === h && 'btn-on'"
          @click="setQuery({ h, from: h === 24 ? 0 : from })"
        >
          {{ h }}h
        </button>
        <button
          class="btn"
          :class="wheelTime && 'btn-on'"
          :aria-pressed="wheelTime"
          :aria-label="$t('bf.wheel')"
          v-tip="$t('bf.wheelHint')"
          @click="wheelTime = !wheelTime"
        >
          🖱 {{ $t("bf.wheel") }}
        </button>
      </span>
      <span class="flex items-center gap-1" role="group" :aria-label="$t('bf.scale')">
        <span class="muted">{{ $t("bf.scale") }}</span>
        <button
          v-for="v in SCALES"
          :key="v"
          class="btn"
          :class="scale === v && 'btn-on'"
          :aria-pressed="scale === v"
          v-tip="`${$t('bf.scaleTip')} (+/−)`"
          @click="setScale(v)"
        >
          {{ v }}×
        </button>
      </span>
      <span class="muted tabular-nums">{{ $t("bf.trainsOnDay", { n: trainsOnDate.length }) }}</span>
      <span v-if="data.begin && (date < data.begin || date > data.end)" class="text-[var(--warn)]">
        {{ $t("bf.outside", { begin: data.begin, end: data.end }) }}
      </span>
    </div>
    <div class="my-2 flex flex-wrap gap-1 text-xs">
      <button
        class="btn"
        :class="liveOn && 'btn-on'"
        :aria-pressed="liveOn"
        :disabled="!isToday"
        v-tip="isToday ? $t('bf.liveTip') : $t('bf.liveOnlyToday')"
        @click="toggleLive"
      >
        <span class="live-dot" :class="liveOn && 'on'" aria-hidden="true">●</span>
        {{ $t("bf.live") }}
      </button>
      <span v-if="liveOn" class="muted self-center" role="status">
        <template v-if="liveError">{{ $t("bf.liveError") }}</template>
        <template v-else-if="liveBusy && !liveRuns.size">…</template>
        <template v-else>{{ $t("bf.liveCount", { n: liveDrawn.length }) }}</template>
      </span>
      <button
        v-for="b in dirButtons"
        :key="b.dir"
        class="btn"
        :class="onlyDir === b.dir && 'btn-on'"
        :aria-pressed="onlyDir === b.dir"
        v-tip="$t('bf.dirTip', { to: b.to })"
        @click="setDir(b.dir)"
      >
        {{ b.arrow }} {{ b.to }}
      </button>
      <button
        class="btn"
        :class="showStops && 'btn-on'"
        :aria-pressed="showStops"
        v-tip="$t('bf.stopsTip')"
        @click="showStops = !showStops"
      >
        <span aria-hidden="true">•</span> {{ $t("bf.stops") }}
      </button>
      <span class="chips flex flex-wrap gap-1">
        <button
          v-for="c in cats"
          :key="c"
          class="btn chip py-0.5 text-xs"
          :class="hidden.has(c) && 'muted line-through'"
          :style="{ borderColor: categoryColor(c) }"
          @click="toggleCat(c)"
        >
          {{ c }}
        </button>
      </span>
    </div>

    <p v-if="!list.length && !loading" class="muted">{{ $t("bf.noData") }}</p>
    <div v-if="data" class="no-print mt-1 flex justify-end gap-1 text-xs">
      <button v-if="part" class="btn" @click="setQuery({ part: undefined })">
        {{ $t("bf.showBoth") }}
      </button>
      <button v-else class="btn" v-tip="$t('bf.newWindowTip')" @click="openPart('chart')">
        ⧉ {{ $t("bf.chartNewWindow") }}
      </button>
    </div>
    <div v-if="data && part !== 'table'" ref="chartBox" class="card overflow-x-auto p-1">
      <svg
        :viewBox="`0 0 ${W} ${H}`"
        class="block"
        :style="{ width: `${W}px` }"
        role="img"
        :aria-label="data.name"
        @wheel="onWheel"
        @pointermove="onPointerMove"
        @pointerleave="cursorMin = undefined"
      >
        <!-- stations -->
        <g v-for="s in shownStations" :key="s.id">
          <line
            :x1="x(s.km)"
            :x2="x(s.km)"
            :y1="M.top - 4"
            :y2="H - M.bottom"
            :stroke="
              plan === 'knoten' && s.i === nodeIdx
                ? 'var(--accent)'
                : s.major
                  ? 'var(--muted)'
                  : 'var(--line)'
            "
            :stroke-width="plan === 'knoten' && s.i === nodeIdx ? 2 : s.major ? 1 : 0.6"
          />
          <!-- station name → live departure board -->
          <a
            :href="s.hafasId ? `/station/${s.hafasId}` : undefined"
            class="bf-station"
            @click="
              plan === 'knoten'
                ? ($event.preventDefault(), setNode(s.i))
                : openStation(s.hafasId, $event)
            "
            v-tip="
              plan === 'knoten'
                ? { title: s.name, lines: [$t('bf.plan.pickNode')] }
                : s.hafasId
                  ? { title: s.name, lines: [`${$t('search.board')} →`] }
                  : s.name
            "
          >
            <text
              :transform="`translate(${x(s.km) + 3} ${M.top - 8}) rotate(-60)`"
              font-size="10"
              :fill="s.major ? 'var(--fg)' : 'var(--muted)'"
              :font-weight="s.major ? 600 : 400"
            >
              {{ s.name }}
            </text>
          </a>
        </g>
        <!-- single / double track along the top edge: one line or two parallel lines -->
        <g class="bf-tracks">
          <g
            v-for="(tk, k) in trackRuns"
            :key="k"
            v-tip="{
              title: tk.n === 2 ? $t('vzg.double') : $t('vzg.single'),
              lines: [`${tk.from} – ${tk.to}`],
            }"
            data-tip-at="pointer"
          >
            <rect :x="tk.x1" :y="M.top - 8" :width="tk.x2 - tk.x1" height="8" fill="transparent" />
            <line :x1="tk.x1" :x2="tk.x2" :y1="M.top - 5" :y2="M.top - 5" />
            <line v-if="tk.n === 2" :x1="tk.x1" :x2="tk.x2" :y1="M.top - 2" :y2="M.top - 2" />
          </g>
        </g>
        <!-- time -->
        <g class="mono" font-size="10">
          <g v-for="tk in hourTicks" :key="tk.label">
            <line
              :x1="M.left"
              :x2="W - M.right"
              :y1="tk.y"
              :y2="tk.y"
              :class="`bf-grid bf-grid-${tk.kind}`"
            />
            <text
              v-if="tk.labelled"
              :x="M.left - 4"
              :y="tk.y + 3"
              text-anchor="end"
              :fill="tk.kind === 'hour' ? 'var(--fg)' : 'var(--muted)'"
            >
              {{ tk.label }}
            </text>
          </g>
        </g>
        <line
          v-if="nowY"
          :x1="M.left"
          :x2="W - M.right"
          :y1="nowY"
          :y2="nowY"
          stroke="var(--accent)"
          stroke-dasharray="4 3"
        />
        <!-- trains -->
        <clipPath id="plot">
          <rect
            :x="M.left"
            :y="M.top"
            :width="W - M.left - M.right"
            :height="H - M.top - M.bottom"
          />
        </clipPath>
        <g clip-path="url(#plot)">
          <g
            v-for="(r, i) in drawn.filter((r) => !hidden.has(r.t.cat) && showsDir(r.t.dir))"
            :key="i"
            class="cursor-pointer"
            v-tip="trainTip(r.t)"
            data-tip-at="pointer"
            @mouseenter="hover = r.t"
            @mouseleave="hover = undefined"
            @click="openTrain(r.t, $event)"
          >
            <path :d="r.d" fill="none" stroke="transparent" stroke-width="8" />
            <path
              :d="r.d"
              fill="none"
              :stroke="r.color"
              :stroke-width="
                hover === r.t ? 3 : r.live || ['S', 'R', 'REX', 'CJX'].includes(r.t.cat) ? 1 : 1.6
              "
              :opacity="hover && hover !== r.t ? 0.35 : r.live && hover !== r.t ? 0.25 : 1"
              :stroke-dasharray="r.live?.hafasOnly ? '1 2' : undefined"
            />
            <path
              v-if="r.stops"
              :d="r.stops"
              fill="none"
              :stroke="r.color"
              stroke-width="5"
              stroke-linecap="round"
              :opacity="hover && hover !== r.t ? 0.35 : r.live && hover !== r.t ? 0.25 : 1"
            />
            <text
              v-if="r.label && span <= 8"
              :x="r.label.x + 3"
              :y="r.label.y - 2"
              font-size="8"
              :fill="r.color"
              class="mono"
            >
              {{ r.t.cat }} {{ r.t.nr }}
            </text>
          </g>
          <!-- turnarounds: the vehicle of a train ending here works the next one -->
          <path
            v-for="(h, k) in turnHooks"
            :key="`turn${k}`"
            :d="h.d"
            fill="none"
            :stroke="h.color"
            stroke-width="1.2"
            :stroke-dasharray="h.inferred ? '2 1.5' : undefined"
            v-tip="h.tip"
            data-tip-at="pointer"
          />
          <!-- conflict list: a triangle where and when, red / yellow -->
          <g v-if="conflictMarks.length">
            <path
              v-for="(m, k) in conflictMarks"
              :key="`cm${k}`"
              :d="`M${m.cx.toFixed(1)},${(m.cy - 6).toFixed(1)}l5,9h-10z`"
              :fill="m.it.sev === 'red' ? 'var(--bad)' : 'var(--warn)'"
              stroke="var(--bg)"
              stroke-width="1"
              v-tip="
                `${$t(`bf.conflicts.kind.${m.it.kind}`)}: ${m.it.trains.map((t) => `${t.cat} ${t.nr}`).join(' / ')}`
              "
              @mouseenter="hover = m.it.trains[0]"
              @mouseleave="hover = undefined"
            />
          </g>
          <!-- possessions: closed sections, hatched -->
          <g v-if="possessionDrawn.length" class="pointer-events-none">
            <defs>
              <pattern
                id="bf-hatch"
                width="6"
                height="6"
                patternUnits="userSpaceOnUse"
                patternTransform="rotate(45)"
              >
                <line x1="0" y1="0" x2="0" y2="6" stroke="var(--bad)" stroke-width="1.2" />
              </pattern>
            </defs>
            <g v-for="d in possessionDrawn" :key="d.p.id">
              <rect
                :x="d.x"
                :y="d.y"
                :width="d.w"
                :height="d.h"
                fill="url(#bf-hatch)"
                :fill-opacity="d.p.tracks === 'all' ? 0.45 : 0.2"
                stroke="var(--bad)"
                stroke-width="1"
                :stroke-dasharray="d.p.tracks === 'all' ? undefined : '4 3'"
              />
              <text :x="d.x + 4" :y="d.y + 12" class="bf-possession-label">
                {{
                  d.p.label ||
                  $t(d.p.tracks === "all" ? "bf.possession.closed" : "bf.possession.oneTrack")
                }}
              </text>
            </g>
          </g>
          <!-- path search: the extra train dashed, with its blocking times -->
          <g v-if="pathDrawn" class="pointer-events-none">
            <rect
              v-for="(b, k) in pathDrawn.boxes"
              :key="`pb${k}`"
              :x="Math.min(x(b.from), x(b.to))"
              :y="y(b.start)"
              :width="Math.max(1, Math.abs(x(b.to) - x(b.from)))"
              :height="Math.max(1, y(b.end) - y(b.start))"
              fill="var(--fg)"
              fill-opacity="0.08"
              stroke="var(--fg)"
              stroke-opacity="0.4"
              stroke-width="0.5"
            />
            <path
              :d="pathDrawn.d"
              fill="none"
              stroke="var(--fg)"
              stroke-width="2"
              stroke-dasharray="6 3"
            />
          </g>
          <!-- capacity panel: blocking times as boxes (Sperrzeitentreppe), conflicts red -->
          <g
            v-if="plan === 'kapazitaet' && blockBoxes.length"
            class="bf-blocks pointer-events-none"
          >
            <rect
              v-for="(b, k) in blockBoxes"
              :key="`bb${k}`"
              :x="Math.min(x(b.from), x(b.to))"
              :y="y(b.start)"
              :width="Math.max(1, Math.abs(x(b.to) - x(b.from)))"
              :height="Math.max(1, y(b.end) - y(b.start))"
              :fill="b.conflict ? 'var(--bad)' : categoryColor(b.t.cat, b.t.nr)"
              :fill-opacity="b.conflict ? 0.45 : hover && hover === b.t ? 0.45 : 0.16"
              :stroke="b.conflict ? 'var(--bad)' : categoryColor(b.t.cat, b.t.nr)"
              :stroke-opacity="b.conflict ? 0.9 : b.res ? 0.8 : 0.35"
              :stroke-width="b.res ? 0.8 : 0.5"
              :stroke-dasharray="b.res ? '3 2' : undefined"
            />
          </g>
          <!-- crossings panel: single track shaded, crossings as dots (buffer colour), conflicts ✕ -->
          <rect
            v-for="(b, k) in singleBands"
            :key="`sb${k}`"
            :x="b.x1"
            :y="M.top"
            :width="b.x2 - b.x1"
            :height="H - M.top - M.bottom"
            class="bf-single pointer-events-none"
          />
          <g v-for="(c, k) in crossingList" :key="`x${k}`" class="pointer-events-none">
            <text
              v-if="c.conflict"
              :x="x(c.km)"
              :y="y(c.time) + 4"
              text-anchor="middle"
              font-size="13"
              font-weight="700"
              fill="var(--bad)"
            >
              ✕
            </text>
            <circle
              v-else
              :cx="x(c.km)"
              :cy="y(c.time)"
              r="4"
              :class="`bf-cross ${bufferClass(Math.min(c.bufUp ?? 99, c.bufDown ?? 99))}`"
            />
          </g>
          <!-- hovered train once more on top, so crossing trains don't cover it -->
          <path
            v-if="hoverDrawn"
            :d="hoverDrawn.d"
            fill="none"
            :stroke="hoverDrawn.color"
            stroke-width="3"
            stroke-linejoin="round"
            :stroke-dasharray="hoverDrawn.live?.hafasOnly ? '1 2' : undefined"
            class="pointer-events-none"
          />
          <path
            v-if="hoverDrawn?.stops"
            :d="hoverDrawn.stops"
            fill="none"
            :stroke="hoverDrawn.color"
            stroke-width="7"
            stroke-linecap="round"
            class="pointer-events-none"
          />
          <!-- live overlay: actual path (solid) and forecast (dashed), delay at "now"; hovering or
               clicking it acts on the train like its planned line -->
          <g
            v-for="p in liveDrawn"
            :key="`live-${p.r.key}`"
            class="cursor-pointer"
            @mouseenter="hover = drawnByKey.get(p.r.key)"
            @mouseleave="hover = undefined"
            @click="drawnByKey.get(p.r.key) && openTrain(drawnByKey.get(p.r.key)!, $event)"
          >
            <path :d="p.past + p.future" fill="none" stroke="transparent" stroke-width="8" />
            <path
              class="pointer-events-none"
              :d="p.past"
              fill="none"
              :stroke="p.color"
              stroke-width="2.6"
              stroke-linejoin="round"
              :opacity="hover && hover !== drawnByKey.get(p.r.key) ? 0.35 : 1"
            />
            <path
              class="pointer-events-none"
              :d="p.future"
              fill="none"
              :stroke="p.color"
              stroke-width="2"
              stroke-dasharray="5 3"
              :opacity="hover && hover !== drawnByKey.get(p.r.key) ? 0.35 : 0.9"
            />
            <circle
              v-for="([cx, cy], k) in p.dots"
              class="pointer-events-none"
              :key="k"
              :cx="cx"
              :cy="cy"
              r="3"
              :fill="p.color"
              stroke="var(--bg2)"
              stroke-width="1"
              :opacity="hover && hover !== drawnByKey.get(p.r.key) ? 0.35 : 1"
            />
            <text
              v-if="p.end && p.r.delay"
              :x="p.end[0] + 3"
              :y="p.end[1] + 3"
              font-size="9"
              font-weight="700"
              class="mono"
              :fill="p.r.delay >= 5 ? 'var(--bad)' : 'var(--warn)'"
            >
              +{{ p.r.delay }}
            </text>
          </g>
        </g>
        <!-- read-off line: the time under the mouse on the time axis -->
        <g v-if="cursorY !== undefined" class="bf-cursor" pointer-events="none">
          <line
            :x1="M.left"
            :x2="W - M.right"
            :y1="cursorY"
            :y2="cursorY"
            stroke="var(--fg)"
            stroke-opacity="0.5"
            stroke-dasharray="2 2"
          />
          <rect :x="2" :y="cursorY - 8" :width="M.left - 4" height="16" rx="3" fill="var(--fg)" />
          <text
            :x="M.left - 4"
            :y="cursorY + 4"
            text-anchor="end"
            class="mono"
            fill="var(--bg)"
            font-weight="600"
          >
            {{ hhmmOf(Math.round(cursorMin!)) }}
          </text>
        </g>
      </svg>
    </div>
    <!-- live legend: what is reported, what is interpolated, what is only planned -->
    <p v-if="liveOn" class="muted my-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
      <span class="inline-flex items-center gap-1">
        <svg width="26" height="8" aria-hidden="true">
          <line x1="1" x2="25" y1="4" y2="4" stroke="var(--fg)" stroke-width="2.6" />
          <circle cx="13" cy="4" r="3" fill="var(--fg)" stroke="var(--bg)" stroke-width="1" />
        </svg>
        {{ $t("bf.legendReported") }}
      </span>
      <span class="inline-flex items-center gap-1">
        <svg width="26" height="8" aria-hidden="true">
          <line x1="1" x2="25" y1="4" y2="4" stroke="var(--fg)" stroke-width="2.6" />
        </svg>
        {{ $t("bf.legendActual") }}
      </span>
      <span class="inline-flex items-center gap-1">
        <svg width="26" height="8" aria-hidden="true">
          <line
            x1="1"
            x2="25"
            y1="4"
            y2="4"
            stroke="var(--fg)"
            stroke-width="2"
            stroke-dasharray="5 3"
          />
        </svg>
        {{ $t("bf.legendForecast") }}
      </span>
      <span class="inline-flex items-center gap-1">
        <svg width="26" height="8" aria-hidden="true">
          <line x1="1" x2="25" y1="4" y2="4" stroke="var(--fg)" stroke-width="1" opacity="0.35" />
        </svg>
        {{ $t("bf.legendPlanned") }}
      </span>
      <span class="inline-flex items-center gap-1">
        <svg width="26" height="8" aria-hidden="true">
          <line
            x1="1"
            x2="25"
            y1="4"
            y2="4"
            stroke="var(--fg)"
            stroke-width="1"
            stroke-dasharray="1 2"
            opacity="0.6"
          />
        </svg>
        {{ $t("bf.legendHafasOnly") }}
      </span>
    </p>
    <!-- planning: analyses of the shown timetable -->
    <div
      v-if="data && part !== 'table'"
      class="no-print mt-2 flex flex-wrap items-center gap-1 text-xs"
    >
      <span class="muted">{{ $t("bf.plan.title") }}:</span>
      <button
        v-for="p in PLANS"
        :key="p"
        class="btn"
        :class="plan === p && 'btn-on'"
        :aria-pressed="plan === p"
        @click="setPlan(p)"
      >
        {{ $t(`bf.plan.tab.${p}`) }}
      </button>
    </div>
    <BfCapacity
      v-if="data && plan === 'kapazitaet' && part !== 'table'"
      v-model:params="blockParams"
      :stations="data.stations"
      :rows="blockRows"
      :dir="reversed ? -1 : 1"
      :coverage="signalCoverage"
    />
    <BfPath
      v-if="data && plan === 'trasse' && part !== 'table'"
      v-model:form="pathForm"
      :stations="data.stations"
      :choices="shownStations.map((st) => st.i)"
      :cats="pathCats"
      :result="pathResult"
      :searched="pathForm.from !== pathForm.to"
      :max-shift="PATH_DEFAULTS.maxShift"
    />
    <BfConflicts
      v-if="data && plan === 'konflikte' && part !== 'table'"
      v-model:sensitivity="sensitivity"
      :stations="data.stations"
      :items="conflictItems"
      :total="new Set(drawn.map((r) => r.t)).size"
      :hover="hover"
      @hover="hover = $event"
    />
    <BfPossessions
      v-if="data && plan === 'sperre' && part !== 'table'"
      v-model:list="possessions"
      :stations="data.stations"
      :choices="shownStations.map((st) => st.i)"
      :hits="possessionHits"
      :date="date"
      :t0="t0"
    />
    <BfPunctuality
      v-if="data && plan === 'puenktlichkeit' && part !== 'table'"
      :stations="data.stations"
      :rows="punctuality.rows"
      :days="punctuality.days"
      :runs="punctuality.runs"
      :live-on="liveOn"
      :is-today="isToday"
      @live="toggleLive"
    />
    <BfReserve
      v-if="data && plan === 'reserve' && part !== 'table'"
      :stations="data.stations"
      v-model:params="reserveParams"
      :rows="reserveRows"
      :dir="reversed ? -1 : 1"
    />
    <BfCrossings
      v-if="data && plan === 'kreuzung' && part !== 'table'"
      :stations="data.stations"
      :list="crossingList"
      :delay-of="delayOf"
      :hover="hover"
      @hover="hover = $event"
    />
    <BfNode
      v-if="data && plan === 'knoten' && part !== 'table'"
      :stations="data.stations"
      :node="nodeIdx"
      :choices="shownStations.map((st) => st.i)"
      :trains="planTrains"
      :t0="t0"
      :t1="t1"
      :hover="hover"
      :extra="nodeExtra"
      :all="nodeAll && !!nodeHafas"
      :can-all="!!nodeHafas"
      :loading="nodeLoading"
      :error="nodeError"
      @all="nodeAll = $event"
      @node="setNode"
      @hover="hover = $event"
    />
    <div v-if="data && part !== 'chart'" class="no-print mt-2 flex justify-end gap-1 text-xs">
      <button
        class="btn"
        :class="transposed && 'btn-on'"
        :aria-pressed="transposed"
        v-tip="$t('bf.transposeTip')"
        @click="setQuery({ transpose: transposed ? undefined : '1' })"
      >
        ⤡ {{ $t("bf.transpose") }}
      </button>
      <button v-if="!part" class="btn" v-tip="$t('bf.newWindowTip')" @click="openPart('table')">
        ⧉ {{ $t("bf.tableNewWindow") }}
      </button>
    </div>
    <!-- both directions: Kursbuch layout (a column per train), transposed: a row per train -->
    <template v-if="data && part !== 'chart'">
      <component
        :is="transposed ? BfTable : BfBook"
        v-for="dir in ([reversed ? -1 : 1, reversed ? 1 : -1] as const).filter(showsDir)"
        :key="dir"
        :stations="dir === (reversed ? -1 : 1) ? shownStations : [...shownStations].reverse()"
        :trains="[...trainsOnDate, ...hafasOnlyTrains].filter((t) => !hidden.has(t.cat))"
        :dir="dir"
        :t0="t0"
        :t1="t1"
        :date="date"
        :hover="hover"
        :follow="part === 'table'"
        :sheets="transposed ? undefined : branchSheets"
        :hover-station="transposed ? undefined : panelStation"
        :live="liveOn && !transposed ? liveRuns : undefined"
        @hover="hover = $event"
      />
    </template>
    <TripPanel
      v-if="panelTrain"
      :name="panelTrain"
      :date="date"
      :country="sheetCountry ?? country"
      :at="panelAt"
      @close="closeTrain"
      @hover-stop="panelStation = $event"
    />
  </section>
</template>

<style scoped>
.bf-possession-label {
  font-size: 10px;
  font-weight: 600;
  fill: var(--bad);
  paint-order: stroke;
  stroke: var(--bg);
  stroke-width: 3px;
}
/* time grid: hours clearly visible, 30/10 minutes thinner and dashed */
.bf-grid-hour {
  stroke: var(--muted);
  stroke-width: 1;
  opacity: 0.55;
}
.bf-grid-half {
  stroke: var(--muted);
  stroke-width: 0.6;
  stroke-dasharray: 4 3;
  opacity: 0.45;
}
.bf-grid-ten {
  stroke: var(--muted);
  stroke-width: 0.5;
  stroke-dasharray: 1.5 3;
  opacity: 0.4;
}
.bf-single {
  fill: var(--muted);
  opacity: 0.07;
}
.bf-cross {
  stroke: var(--bg2);
  stroke-width: 1;
}
.bf-cross.good {
  fill: var(--good);
}
.bf-cross.mid {
  fill: var(--warn);
}
.bf-cross.bad {
  fill: var(--bad);
}
.bf-tracks line {
  stroke: var(--muted);
  stroke-width: 1.2;
}
.bf-station[href] {
  cursor: pointer;
}
.bf-station[href]:hover text {
  fill: var(--link);
  text-decoration: underline;
}
</style>
