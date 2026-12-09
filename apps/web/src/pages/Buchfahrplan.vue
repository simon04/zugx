<script setup lang="ts">
// Buchfahrplan (driver's timetable) of one train on one VzG line, e.g. /buchfahrplan/RJ-113:
// the line's km, permitted speeds, bridges and tunnels, stations and main signals, with the
// train's times — at its stops from HAFAS (realtime forecast with Live on), at the stations it
// passes from a running-time model (lib/buchfahrplan.ts). A red line marks where the train is
// now; the page scrolls along with it. ?line= (VzG line, default 222-01 Tauernbahn), ?at=HH:MM
// (simulated clock, ?x= time-lapse factor) for trying it out when the train isn't running.
import type { Stopover, Trip } from "@zugx/hafas";
import type { VzgLine, VzgPoint, VzgStructure } from "@zugx/vzg";
import { useEventListener, useIntervalFn } from "@vueuse/core";
import { computed, nextTick, onMounted, ref, shallowRef, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useI18n } from "../i18n/index.ts";
import { api } from "../lib/api.ts";
import { runProfile, runTimes, type RunStop } from "../lib/buchfahrplan.ts";
import { delayColor, fmtSignedDelay } from "../lib/delay.ts";
import { findTrains } from "../lib/find-train.ts";
import { fromLocalInput, hhmm, ms, viennaDate } from "../lib/format.ts";
import { liveMode } from "../lib/live.ts";
import { useAutoRefresh } from "../lib/refresh.ts";
import type { TipContent } from "../lib/tip.ts";
import { usePageTitle } from "../lib/title.ts";
import { slugToTrain, trainSlug } from "../lib/url.ts";
import { vzgLine } from "../lib/vzg-data.ts";

const route = useRoute();
const router = useRouter();
const { t, locale } = useI18n();

const name = computed(() => slugToTrain(String(route.params.train)));
const lineId = computed(() => (typeof route.query.line === "string" ? route.query.line : "222-01"));

// ---- clock: real, or simulated from ?at=HH:MM (today or ?d=) running ?x= times as fast
const simStart = computed(() => {
  if (typeof route.query.at !== "string") return undefined;
  const day = typeof route.query.d === "string" ? route.query.d : viennaDate();
  const z = fromLocalInput(`${day}T${route.query.at}`);
  return z ? { at: z.epochMilliseconds, real: Date.now() } : undefined;
});
const lapse = computed(() => Math.max(1, Number(route.query.x) || 1));
const clock = () =>
  simStart.value
    ? simStart.value.at + (Date.now() - simStart.value.real) * lapse.value
    : Date.now();
const now = ref(clock());
useIntervalFn(() => (now.value = clock()), 1000);
watch(simStart, () => (now.value = clock()));

// ---- data: the line, the train
const line = shallowRef<VzgLine>();
const trip = shallowRef<Trip>();
const error = ref<string>();
const loading = ref(false);

async function loadTrip(background = false) {
  loading.value = true;
  try {
    const when = Temporal.Instant.fromEpochMilliseconds(now.value);
    const found = await findTrains(name.value, when, "at");
    if (!found.length) {
      error.value = t("bfp.notFound", { train: name.value });
      return;
    }
    trip.value = await api(background).trip(found[0]!.journeyId, true);
    error.value = undefined;
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e);
  } finally {
    loading.value = false;
  }
}
onMounted(async () => {
  line.value = await vzgLine<VzgLine>(lineId.value);
  if (!line.value) error.value = t("vzg.noData");
});
watch([name, simStart], () => loadTrip(), { immediate: true });
watch(lineId, async (id) => (line.value = await vzgLine<VzgLine>(id)));
useAutoRefresh(() => {
  if (trip.value && liveMode.value) void loadTrip(true);
}, 30_000);

usePageTitle(() => [t("bfp.title"), name.value]);

// ---- the train's stops on the line: by UIC number (= HAFAS id), else within 400 m
const allStations = computed(() => (line.value ? stationsOf(line.value) : []));
const stationsOf = (l: VzgLine) =>
  l.tracks.flatMap((tr) =>
    tr.points.filter((p) => (p.kind === "station" || p.kind === "halt") && p.km >= tr.kmFrom - 1),
  );
const pointOf = (s: Stopover) => stopPoint(allStations.value, s);
function stopPoint(points: VzgPoint[], s: Stopover): VzgPoint | undefined {
  const byId = points.find((p) => p.uic === s.stop.id);
  if (byId) return byId;
  if (s.stop.lat === undefined || s.stop.lon === undefined) return undefined;
  let best: { p: VzgPoint; d: number } | undefined;
  for (const p of points) {
    if (!p.pos) continue;
    const dy = (p.pos[0] - s.stop.lat) * 111.2;
    const dx = (p.pos[1] - s.stop.lon) * 111.2 * Math.cos((s.stop.lat * Math.PI) / 180);
    const d = Math.hypot(dx, dy);
    if (d < 0.4 && (!best || d < best.d)) best = { p, d };
  }
  return best?.p;
}
const onLine = computed(() =>
  (trip.value?.stopovers ?? []).flatMap((s) => {
    const p = pointOf(s);
    return p && !s.cancelled ? [{ s, label: p.label!, km: p.km }] : [];
  }),
);
const increasing = computed(() => {
  const o = onLine.value;
  return o.length < 2 || o.at(-1)!.km >= o[0]!.km;
});
/** the track in the direction of travel (Regelgleis: 1 towards increasing km, 2 towards decreasing) */
const track = computed(() => {
  const ts = line.value?.tracks ?? [];
  return ts.find((x) => x.track === (increasing.value ? "1" : "2")) ?? ts[0];
});
/** the train's stops on this track, km on it (by name: the km differ slightly between tracks) */
const stops = computed(() => {
  const tr = track.value;
  if (!tr) return [];
  return onLine.value.map((o) => {
    const p = tr.points.find(
      (q) => (q.kind === "station" || q.kind === "halt") && q.label === o.label,
    );
    return { ...o, km: p?.km ?? o.km };
  });
});
const domain = computed(() => {
  const st = stops.value;
  if (st.length < 2) return undefined;
  return { from: st[0]!.km, to: st.at(-1)!.km };
});

// ---- where the train comes from and goes on: the line at a junction (the line's connections,
// from the train's first/last stop here outwards) that has the train's previous/next stop
type Neighbour = { id: string; text: string; station: string };
const neighbours = shallowRef<{ prev?: Neighbour; next?: Neighbour }>({});
async function neighbour(dir: 1 | -1): Promise<Neighbour | undefined> {
  const l = line.value;
  const all = trip.value?.stopovers ?? [];
  const on = onLine.value;
  if (!l || on.length < 2) return undefined;
  const edge = dir > 0 ? on.at(-1)! : on[0]!;
  const other = all[all.indexOf(edge.s) + dir];
  if (!other) return undefined;
  // km direction away from the train's run on this line
  const out = dir > 0 === increasing.value ? 1 : -1;
  const junctions = (l.connections ?? [])
    .filter((c) => out * (c.km - edge.km) >= -0.5)
    .sort((a, b) => out * (a.km - b.km));
  for (const c of junctions)
    for (const o of c.lines) {
      const ol = o.id === l.id ? undefined : await vzgLine<VzgLine>(o.id);
      if (ol && stopPoint(stationsOf(ol), other))
        return { id: o.id, text: [o.ref, o.name].filter(Boolean).join(" "), station: c.station };
    }
  return undefined;
}
watch(
  () => [line.value?.id, onLine.value.map((o) => o.s.stop.id).join()],
  async () => {
    const [prev, next] = await Promise.all([neighbour(-1), neighbour(1)]);
    neighbours.value = { ...(prev ? { prev } : {}), ...(next ? { next } : {}) };
  },
);
const lineLink = (id: string) => ({ path: route.path, query: { ...route.query, line: id } });

// ---- times: plan, and (Live) the forecast; along the line from the running-time model
const VMAX: Record<string, number> = { rjx: 230, rj: 230, ice: 230, nj: 200, ec: 200, ic: 200 };
const vmax = computed(() => VMAX[trip.value?.line.category.toLowerCase() ?? ""] ?? 160);
const profile = computed(() => {
  const d = domain.value;
  const tr = track.value;
  if (!d || !tr) return undefined;
  return runProfile(
    tr.speeds,
    d.from,
    d.to,
    stops.value.map((s) => s.km),
    vmax.value,
  );
});
function runStops(actual: boolean): RunStop[] {
  return stops.value.map(({ s, km }, i, all) => {
    const arr = i > 0 ? ms(actual ? (s.arr?.actual ?? s.arr?.planned) : s.arr?.planned) : NaN;
    const dep =
      i < all.length - 1 ? ms(actual ? (s.dep?.actual ?? s.dep?.planned) : s.dep?.planned) : NaN;
    return {
      km,
      ...(Number.isFinite(arr) ? { arr } : {}),
      ...(Number.isFinite(dep) ? { dep } : {}),
    };
  });
}
const planned = computed(() =>
  profile.value ? runTimes(profile.value, runStops(false)) : undefined,
);
const forecast = computed(() =>
  profile.value && liveMode.value ? runTimes(profile.value, runStops(true)) : undefined,
);
/** the train now: on the forecast (Live) or the plan */
const position = computed(() => (forecast.value ?? planned.value)?.at(now.value));
const status = computed(() => {
  const st = stops.value;
  if (!st.length || position.value) return undefined;
  const r = runStops(liveMode.value);
  return now.value < (r[0]?.dep ?? 0) ? "before" : "after";
});

// ---- layout
const W = 760;
const TOP = 40;
const BOTTOM = 30;
const COL = {
  km: 44,
  v0: 58,
  v1: 158,
  vnum: 186,
  st: 196,
  sym: 214,
  name: 226,
  arr: 560,
  dep: 624,
  fc: 700,
};
const ZOOMS = [40, 100];
const z = computed(() => (Number(route.query.z) === 100 ? 100 : 40));
const lo = computed(() => Math.min(domain.value?.from ?? 0, domain.value?.to ?? 0));
const hi = computed(() => Math.max(domain.value?.from ?? 0, domain.value?.to ?? 0));
const H = computed(() => TOP + BOTTOM + (hi.value - lo.value) * z.value);
const y = (km: number) => TOP + (increasing.value ? km - lo.value : hi.value - km) * z.value;

const kmText = (km: number, d = 1) =>
  (Math.round(km * 10 ** d) === 0 ? 0 : km).toLocaleString(locale.value, {
    minimumFractionDigits: d,
    maximumFractionDigits: d,
  });
const kmTicks = computed(() => {
  const out: number[] = [];
  for (let k = Math.ceil(lo.value); k <= hi.value; k++) out.push(k);
  return out;
});

// speeds in the direction of travel, clipped to the train's run
/** speed axis up to the line's top speed on the run (not the train's) */
const vScale = computed(() => {
  const top = Math.max(0, ...sections.value.map((s) => s.v ?? 0));
  return Math.max(100, Math.ceil(Math.min(top, vmax.value) / 20) * 20);
});
const vx = (v: number) => COL.v0 + (Math.min(v, vScale.value) / vScale.value) * (COL.v1 - COL.v0);
const sections = computed(() =>
  (track.value?.speeds ?? [])
    .filter((s) => s[1] >= lo.value && s[0] <= hi.value)
    .map(([a, b, up, down]) => ({
      a: Math.max(a, lo.value),
      b: Math.min(b, hi.value),
      v: increasing.value ? up : down,
    })),
);
const speedPath = computed(() => {
  let d = "";
  let lastB = Number.NaN;
  for (const s of sections.value) {
    if (s.v === null) {
      lastB = Number.NaN;
      continue;
    }
    d += `${Math.abs(lastB - s.a) < 1e-6 ? "L" : "M"}${vx(s.v)},${y(s.a)}L${vx(s.v)},${y(s.b)}`;
    lastB = s.b;
  }
  return d;
});
/** new permitted speed where it changes (direction of travel), the Buchfahrplan's column 2 */
const changes = computed(() => {
  const secs = increasing.value ? sections.value : [...sections.value].reverse();
  const out: { km: number; v: number }[] = [];
  let prev: number | null | undefined;
  for (const s of secs) {
    if (s.v !== prev && s.v !== null) out.push({ km: increasing.value ? s.a : s.b, v: s.v });
    prev = s.v;
  }
  // close together (a short slow stretch): the later one, what the driver must keep to
  return out.filter((c, i) => !out[i + 1] || Math.abs(y(out[i + 1]!.km) - y(c.km)) >= 11);
});

const structures = computed(() =>
  (track.value?.structures ?? []).filter((s) => s.kmTo >= lo.value && s.kmFrom <= hi.value),
);
const structTip = (s: VzgStructure): TipContent => ({
  title: s.name ?? t(s.kind === "bridge" ? "vzg.bandBridge" : "vzg.bandTunnel"),
  lines: [`${s.length} m`, `km ${kmText(s.kmFrom, 3)} – ${kmText(s.kmTo, 3)}`],
});

/** rows: stations and halts (stop or pass), main signals for the direction of travel */
type Row = {
  km: number;
  label: string;
  kind: "station" | "halt" | "signal";
  stop?: Stopover;
};
const rows = computed<Row[]>(() => {
  const tr = track.value;
  if (!tr) return [];
  const stopAt = new Map(stops.value.map((s) => [s.label, s.s]));
  const out: Row[] = [];
  const seen = new Set<string>();
  for (const p of tr.points) {
    if (p.km < lo.value - 0.05 || p.km > hi.value + 0.05 || !p.label) continue;
    if (p.kind === "station" || p.kind === "halt") {
      if (seen.has(p.label)) continue;
      seen.add(p.label);
      const s = stopAt.get(p.label);
      out.push({ km: p.km, label: p.label, kind: p.kind, ...(s ? { stop: s } : {}) });
    } else if (
      p.kind === "signal" &&
      /(^|,)main/.test(p.signal ?? "") &&
      (p.dir === undefined || p.dir === (increasing.value ? 1 : -1))
    )
      out.push({ km: p.km, label: p.label, kind: "signal" });
  }
  return out;
});
/** signals only where they don't crowd the stations */
const shown = computed(() => {
  const taken: number[] = [];
  const keep = new Set<Row>();
  for (const r of [
    ...rows.value.filter((r) => r.kind !== "signal"),
    ...rows.value.filter((r) => r.kind === "signal"),
  ]) {
    const yy = y(r.km);
    if (r.kind === "signal" && taken.some((v) => Math.abs(v - yy) < 12)) continue;
    taken.push(yy);
    keep.add(r);
  }
  return rows.value.filter((r) => keep.has(r));
});

/** "14:23" at a stop; passing times with tenths of a minute ("14:31.4"), as in the Buchfahrplan */
const clockText = (t: number) =>
  Temporal.Instant.fromEpochMilliseconds(t)
    .toZonedDateTimeISO("Europe/Vienna")
    .toPlainTime()
    .toString()
    .slice(0, 5);
function passText(t: number) {
  const z = Temporal.Instant.fromEpochMilliseconds(Math.round(t / 6000) * 6000).toZonedDateTimeISO(
    "Europe/Vienna",
  );
  return `${String(z.hour).padStart(2, "0")}:${String(z.minute).padStart(2, "0")}.${Math.floor(z.second / 6)}`;
}
const delayMin = (planned?: string, actual?: string) =>
  planned && actual ? Math.round((ms(actual) - ms(planned)) / 60_000) : undefined;

const nowText = computed(() => {
  const p = position.value;
  if (!p) return "";
  return `${clockText(now.value)}:${String(new Date(now.value).getSeconds()).padStart(2, "0")} · km ${kmText(p.km)} · ${p.stopped ? t("bfp.stopped") : `${Math.round(p.v)} km/h`}`;
});

// ---- follow the train: keep the red line a quarter down the window; scrolling by hand stops it
const chart = ref<SVGSVGElement>();
const follow = ref(true);
function scrollToTrain() {
  const p = position.value;
  const el = chart.value;
  if (!el) return;
  const target = p ? y(p.km) : status.value === "after" ? H.value : 0;
  const top = el.getBoundingClientRect().top + scrollY + target - innerHeight / 4;
  scrollTo({ top: Math.max(0, top), behavior: "smooth" });
}
watch(
  [() => position.value?.km, chart],
  async () => {
    if (!follow.value) return;
    await nextTick();
    scrollToTrain();
  },
  { flush: "post" },
);
for (const ev of ["wheel", "touchmove"] as const)
  useEventListener(window, ev, () => (follow.value = false), { passive: true });
useEventListener(window, "keydown", (e: KeyboardEvent) => {
  if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(e.key))
    follow.value = false;
});
function resume() {
  follow.value = true;
  scrollToTrain();
}

function setQuery(patch: Record<string, string | undefined>) {
  const q: Record<string, string> = {};
  for (const [k, v] of Object.entries({ ...route.query, ...patch }))
    if (typeof v === "string") q[k] = v;
  void router.replace({ query: q });
}
</script>

<template>
  <section>
    <div class="flex flex-wrap items-center gap-2">
      <h1 class="m-0 text-xl">{{ $t("bfp.title") }}</h1>
      <RouterLink :to="`/train/${trainSlug(name)}`" class="text-lg font-semibold">{{
        name
      }}</RouterLink>
      <span v-if="trip" class="muted text-sm">→ {{ trip.direction }}</span>
      <span class="flex flex-wrap items-center gap-1 text-xs">
        <button class="btn" :class="follow && 'btn-on'" :aria-pressed="follow" @click="resume">
          ⤓ {{ $t("bfp.follow") }}
        </button>
        <span class="muted ml-2">{{ $t("vzg.zoom") }}</span>
        <button
          v-for="v in ZOOMS"
          :key="v"
          class="btn"
          :class="z === v && 'btn-on'"
          :aria-pressed="z === v"
          @click="setQuery({ z: v === 40 ? undefined : String(v) })"
        >
          {{ v }} px/km
        </button>
      </span>
    </div>
    <p class="muted my-1 text-xs">
      <template v-if="line">
        <RouterLink :to="`/vzg/${line.id}`"
          ><span class="mono">{{ line.ref }}</span> {{ line.name }}</RouterLink
        >
        · {{ $t("vzg.track") }} {{ track?.track }} ·
      </template>
      {{ liveMode ? $t("bfp.live") : $t("bfp.plan") }}
      <template v-if="simStart">
        ·
        <span class="text-[var(--warn)]">{{
          $t("bfp.simulated", { at: String(route.query.at), x: lapse })
        }}</span>
      </template>
      · {{ $t("bfp.legend") }}
    </p>
    <p v-if="error" class="text-[var(--bad)]">{{ error }}</p>
    <p v-else-if="loading && !trip" class="muted">{{ $t("common.loading") }}</p>
    <p v-else-if="trip && line && !domain" class="muted">
      {{ $t("bfp.notOnLine", { train: name, line: line.name ?? line.id }) }}
    </p>
    <p v-if="status && domain" class="muted text-sm">
      {{ status === "before" ? $t("bfp.before") : $t("bfp.after") }}
    </p>

    <p v-if="neighbours.prev" class="my-1 text-sm">
      ↑ {{ $t("bfp.comesFrom") }}
      <RouterLink :to="lineLink(neighbours.prev.id)">{{ neighbours.prev.text }}</RouterLink>
      ({{ neighbours.prev.station }})
    </p>
    <div v-if="domain && track" class="overflow-x-auto">
      <svg
        ref="chart"
        :viewBox="`0 0 ${W} ${H}`"
        :width="W"
        :height="H"
        class="bfp block font-[inherit]"
        role="img"
        :aria-label="`${$t('bfp.title')} ${name}`"
      >
        <g class="hdr" font-size="10">
          <text :x="COL.km" y="14" text-anchor="end">km</text>
          <text :x="(COL.v0 + COL.v1) / 2" y="14" text-anchor="middle">km/h</text>
          <text :x="COL.name" y="14">{{ $t("vzg.stations") }}</text>
          <text :x="COL.arr" y="14" text-anchor="end">{{ $t("bfp.arr") }}</text>
          <text :x="COL.dep" y="14" text-anchor="end">{{ $t("bfp.dep") }}</text>
          <text v-if="liveMode" :x="COL.fc" y="14" text-anchor="end">{{ $t("bfp.forecast") }}</text>
          <text
            v-for="v in [0, vScale / 2, vScale]"
            :key="v"
            :x="vx(v)"
            y="30"
            text-anchor="middle"
            class="mono"
          >
            {{ v }}
          </text>
        </g>
        <line :x1="0" :x2="W" :y1="TOP - 6" :y2="TOP - 6" class="rule" />
        <!-- km axis -->
        <g font-size="10" class="mono">
          <template v-for="k in kmTicks" :key="k">
            <line :x1="COL.km + 4" :x2="COL.km + 10" :y1="y(k)" :y2="y(k)" class="tick" />
            <text :x="COL.km" :y="y(k) + 3.5" text-anchor="end">{{ k }}</text>
          </template>
        </g>
        <!-- permitted speed: diagram and the new speed where it changes -->
        <line :x1="COL.v0" :x2="COL.v0" :y1="TOP - 6" :y2="H - BOTTOM" class="grid" />
        <path :d="speedPath" class="speed" />
        <g font-size="10" class="mono">
          <text
            v-for="c in changes"
            :key="`c${c.km}`"
            :x="COL.vnum"
            :y="y(c.km) + 3.5"
            text-anchor="end"
            class="vnum"
          >
            {{ c.v }}
          </text>
        </g>
        <!-- bridges and tunnels -->
        <g
          v-for="(s, i) in structures"
          :key="`s${i}`"
          v-tip="structTip(s)"
          class="hit"
          :class="s.kind"
        >
          <rect
            :x="COL.st - 3"
            :y="Math.min(y(s.kmFrom), y(s.kmTo)) - 2"
            width="12"
            :height="Math.abs(y(s.kmTo) - y(s.kmFrom)) + 4"
            fill="transparent"
          />
          <rect
            v-if="s.kind === 'tunnel'"
            :x="COL.st"
            :y="Math.min(y(s.kmFrom), y(s.kmTo))"
            width="6"
            :height="Math.max(1.5, Math.abs(y(s.kmTo) - y(s.kmFrom)))"
          />
          <path
            v-else
            :d="`M${COL.st},${Math.min(y(s.kmFrom), y(s.kmTo))}v${Math.max(1.5, Math.abs(y(s.kmTo) - y(s.kmFrom)))}M${COL.st + 6},${Math.min(y(s.kmFrom), y(s.kmTo))}v${Math.max(1.5, Math.abs(y(s.kmTo) - y(s.kmFrom)))}`"
          />
        </g>
        <!-- stations, halts, main signals; times -->
        <g font-size="11">
          <g v-for="r in shown" :key="`${r.kind}${r.km}${r.label}`">
            <line
              v-if="r.kind !== 'signal'"
              :x1="COL.sym"
              :x2="W"
              :y1="y(r.km)"
              :y2="y(r.km)"
              class="row-line"
              :class="r.stop && 'row-stop'"
            />
            <rect
              v-if="r.kind === 'station'"
              :x="COL.sym - 4"
              :y="y(r.km) - 4"
              width="8"
              height="8"
              class="station"
            />
            <circle
              v-else-if="r.kind === 'halt'"
              :cx="COL.sym"
              :cy="y(r.km)"
              r="3.5"
              class="halt"
            />
            <path v-else :d="`M${COL.sym - 6},${y(r.km)}h6`" class="signal" />
            <text
              :x="COL.name"
              :y="y(r.km) - 2"
              :class="r.kind === 'signal' ? 'sig mono' : r.stop ? 'name stop' : 'name'"
            >
              {{ r.label }}
            </text>
            <!-- stop: arrival, departure, forecast; passing: modelled time (plan) -->
            <template v-if="r.stop">
              <text :x="COL.arr" :y="y(r.km) - 2" text-anchor="end" class="mono">
                {{ hhmm(r.stop.arr?.planned) }}
              </text>
              <text :x="COL.dep" :y="y(r.km) - 2" text-anchor="end" class="mono strong">
                {{ hhmm(r.stop.dep?.planned) }}
              </text>
              <text
                v-if="liveMode && (r.stop.dep?.actual ?? r.stop.arr?.actual)"
                :x="COL.fc"
                :y="y(r.km) - 2"
                text-anchor="end"
                class="mono"
                :fill="
                  delayColor(
                    delayMin(
                      r.stop.dep?.planned ?? r.stop.arr?.planned,
                      r.stop.dep?.actual ?? r.stop.arr?.actual,
                    ),
                  )
                "
              >
                {{ hhmm(r.stop.dep?.actual ?? r.stop.arr?.actual) }}
                {{
                  fmtSignedDelay(
                    delayMin(
                      r.stop.dep?.planned ?? r.stop.arr?.planned,
                      r.stop.dep?.actual ?? r.stop.arr?.actual,
                    ) ?? 0,
                  )
                }}
              </text>
            </template>
            <template v-else-if="r.kind !== 'signal' && planned?.timeAt(r.km) !== undefined">
              <text :x="COL.dep" :y="y(r.km) - 2" text-anchor="end" class="mono pass">
                {{ passText(planned.timeAt(r.km)!) }}
              </text>
              <text
                v-if="forecast?.timeAt(r.km) !== undefined"
                :x="COL.fc"
                :y="y(r.km) - 2"
                text-anchor="end"
                class="mono pass"
              >
                {{ passText(forecast.timeAt(r.km)!) }}
              </text>
            </template>
          </g>
        </g>
        <!-- where the train is now: the run behind it greyed, a red line -->
        <template v-if="position">
          <rect
            :x="0"
            :y="increasing ? TOP - 6 : y(position.km)"
            :width="W"
            :height="increasing ? y(position.km) - TOP + 6 : H - BOTTOM - y(position.km)"
            class="past"
          />
          <line :x1="0" :x2="W" :y1="y(position.km)" :y2="y(position.km)" class="now" />
          <text
            :x="W - 4"
            :y="y(position.km) + 13"
            text-anchor="end"
            font-size="11"
            class="now-text mono"
          >
            {{ nowText }}
          </text>
        </template>
      </svg>
    </div>
    <p v-if="neighbours.next" class="my-2 text-sm">
      ↓ {{ $t("bfp.goesOn") }}
      <RouterLink :to="lineLink(neighbours.next.id)">{{ neighbours.next.text }}</RouterLink>
      ({{ neighbours.next.station }})
    </p>
  </section>
</template>

<style scoped>
.bfp text {
  fill: var(--fg);
}
.bfp .hdr text {
  fill: var(--muted);
}
.bfp .rule,
.bfp .tick {
  stroke: var(--muted);
}
.bfp .grid {
  stroke: var(--line);
}
.bfp .speed {
  fill: none;
  stroke: var(--fg);
  stroke-width: 1.5;
}
.bfp .vnum {
  font-weight: 700;
}
.bfp .row-line {
  stroke: var(--line);
  stroke-dasharray: 2 3;
}
.bfp .row-stop {
  stroke: var(--muted);
  stroke-dasharray: none;
}
.bfp .station {
  fill: var(--fg);
}
.bfp .halt {
  fill: var(--bg);
  stroke: var(--fg);
  stroke-width: 1.5;
}
.bfp .signal {
  stroke: var(--bad);
  stroke-width: 2;
}
.bfp .name {
  font-weight: 400;
}
.bfp .stop {
  font-weight: 700;
}
.bfp .strong {
  font-weight: 700;
}
.bfp .sig {
  fill: var(--muted);
  font-size: 9px;
}
.bfp .pass {
  fill: var(--muted);
  font-style: italic;
}
.bfp .tunnel rect:not([fill]) {
  fill: var(--muted);
}
.bfp .bridge path {
  stroke: var(--fg);
  stroke-width: 1.2;
}
.bfp .hit {
  cursor: help;
}
.bfp .past {
  fill: var(--bg);
  fill-opacity: 0.55;
}
.bfp .now {
  stroke: var(--bad);
  stroke-width: 2;
}
.bfp .now-text {
  fill: var(--bad);
  font-weight: 700;
}
</style>
