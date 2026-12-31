<script setup lang="ts">
// Track occupancy of a station on a day (/station/<id>/tracks?d=): one row per platform, every
// train as a bar from its arrival to its departure, from the departure plans
// (packages/trains/data/departures, departures:build: platform, dwell, trains ending here).
// Trains on one platform at the same time are marked. See docs/planning-features.md.
import { computed, nextTick, ref, shallowRef, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useI18n } from "../i18n/index.ts";
import { addDays, daysBetween, viennaDate, viennaMinutes } from "../lib/format.ts";
import { useKeys } from "../lib/keys.ts";
import { usePageTitle } from "../lib/title.ts";
import { loadStations, stationById } from "../lib/stations.ts";
import { countryOfPath, countryOfStation, trainLink } from "../lib/country.ts";
import { departurePlans } from "../lib/departure-files.ts";
import { categoryColor } from "../lib/products.ts";
import type { TipContent } from "../lib/tip.ts";

type Dep = [number, string, string, string, string[], number, string, number?];
type Arr = [number, string, string, string, number, string];
interface Departures {
  id: string;
  name: string;
  begin: string;
  end: string;
  source: string;
  days: string[];
  deps: Dep[];
  arrs?: Arr[];
  names: Record<string, string>;
}

const { t, locale } = useI18n();
const route = useRoute();
const router = useRouter();
const id = computed(() => String(route.params.id));
const data = shallowRef<Departures>();
const missing = shallowRef(false);
/** the country whose data the plan comes from */
const dataCountry = shallowRef<string>();
watch(
  id,
  async (sid) => {
    const own = countryOfStation(sid);
    const all = await departurePlans<Departures>(sid);
    if (sid !== id.value) return;
    const file = all.find(([p]) => own && countryOfPath(p) === own) ?? all[0];
    dataCountry.value = file && countryOfPath(file[0]);
    missing.value = !file;
    data.value = file ? (await file[1]()).default : undefined;
  },
  { immediate: true },
);

// ---- date (?d=, ←/→) ----
const today = viennaDate();
const date = computed(() => {
  const q = typeof route.query.d === "string" ? route.query.d : "";
  if (/^\d{4}-\d\d-\d\d$/.test(q)) return q;
  const d = data.value;
  return d && (today < d.begin || today > d.end) ? d.begin : today;
});
const setDate = (d: string | undefined) =>
  void router.replace({ query: { ...route.query, d: d === today ? undefined : d } });
useKeys({
  ArrowLeft: () => setDate(addDays(date.value, -1)),
  ArrowRight: () => setDate(addDays(date.value, 1)),
});
const weekday = computed(() =>
  Temporal.PlainDate.from(date.value).toLocaleString(locale.value, { weekday: "short" }),
);

const stationsReady = shallowRef(false);
void loadStations().then(() => (stationsReady.value = true));
const name = (sid: string) => {
  void stationsReady.value;
  const n =
    stationById(sid)?.name ??
    data.value?.names[sid] ??
    (sid === data.value?.id ? data.value.name : sid);
  return n.replace(/\s+(Bahnhof|Bahnhst|Bhf)$/, "");
};

// ---- the day's occupations ----
/** an occupation: a train on a platform from `from` to `to` (minutes of the service day) */
interface Occ {
  platform: string;
  from: number;
  to: number;
  cat: string;
  nr: string;
  /** destination (departing) or origin (ending here) */
  other: string;
  kind: "through" | "start" | "end";
  /** the end of the bar is estimated (start: boarding before the departure, end: after arrival) */
  estimated: boolean;
  conflict?: boolean;
}
/** assumed standing time where the plan has none: before a train's first departure, after its end */
const START_MIN = 5;
const END_MIN = 5;
const occs = computed<Occ[]>(() => {
  const d = data.value;
  if (!d) return [];
  const i = daysBetween(d.begin, date.value);
  if (i < 0) return [];
  const bits = d.days.map((b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
  const runs = (di: number) => ((bits[di]?.[i >> 3] ?? 0) >> (7 - (i & 7))) % 2 === 1;
  const out: Occ[] = [];
  for (const [min, cat, nr, dest, , di, platform, dwell] of d.deps) {
    if (!runs(di)) continue;
    // no dwell: the train starts here; a stop of less than a minute is drawn as one minute
    const start = dwell === undefined;
    out.push({
      platform: platform || "",
      from: min - (start ? START_MIN : Math.max(dwell, 0.5)),
      to: min + (!start && dwell === 0 ? 0.5 : 0),
      cat,
      nr,
      other: dest,
      kind: start ? "start" : "through",
      estimated: start,
    });
  }
  for (const [min, cat, nr, origin, di, platform] of d.arrs ?? []) {
    if (!runs(di)) continue;
    out.push({
      platform: platform || "",
      from: min,
      to: min + END_MIN,
      cat,
      nr,
      other: origin,
      kind: "end",
      estimated: true,
    });
  }
  // trains at one platform at the same time: the measured parts (arrival to departure) overlap;
  // the same times are trains coupled together (one train set with two numbers), no conflict
  const byPlatform = Map.groupBy(
    out.filter((o) => o.platform && o.kind === "through"),
    (o) => o.platform,
  );
  for (const list of byPlatform.values()) {
    list.sort((a, b) => a.from - b.from);
    for (let k = 0; k < list.length; k++)
      for (let j = k + 1; j < list.length && list[j]!.from < list[k]!.to; j++) {
        const a = list[k]!;
        const b = list[j]!;
        if (a.from === b.from && a.to === b.to) continue;
        a.conflict = b.conflict = true;
      }
  }
  return out;
});
/** platforms in natural order ("1", "2", "10", "1A"), unknown last */
const platforms = computed(() => {
  const natural = new Intl.Collator(undefined, { numeric: true }).compare;
  return [...new Set(occs.value.map((o) => o.platform))].sort((a, b) =>
    !a ? 1 : !b ? -1 : natural(a, b),
  );
});
const conflicts = computed(() => occs.value.filter((o) => o.conflict).length);

// ---- drawing ----
const ZOOMS = [1, 2, 4, 8];
const zoom = ref(2);
const ROW = 22;
const LEFT = 6;
const TOP = 22;
const hours = computed(() => {
  const max = Math.max(24, ...occs.value.map((o) => Math.ceil(o.to / 60)));
  return Array.from({ length: max + 1 }, (_, h) => h);
});
const W = computed(() => LEFT + hours.value.at(-1)! * 60 * zoom.value + 10);
const H = computed(() => TOP + platforms.value.length * ROW + 4);
const xOf = (min: number) => LEFT + min * zoom.value;
const rowOf = (p: string) => platforms.value.indexOf(p);
const hh = (m: number) =>
  `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(Math.round(m % 60)).padStart(2, "0")}`;
function tip(o: Occ): TipContent {
  const label =
    o.kind === "end"
      ? t("tracks.endsHere", { from: name(o.other) })
      : t(o.kind === "start" ? "tracks.startsHere" : "tracks.through", { to: name(o.other) });
  return {
    badge: { text: `${o.cat} ${o.nr}`, color: categoryColor(o.cat, o.nr) },
    lines: [
      label,
      o.kind === "end"
        ? `${t("tracks.arr")} ${hh(o.from)}`
        : o.kind === "start"
          ? `${t("tracks.dep")} ${hh(o.to)}`
          : `${hh(o.from)} – ${hh(Math.round(o.to))}`,
      o.platform ? `${t("poster.platform")} ${o.platform}` : t("tracks.noPlatform"),
      o.conflict ? t("tracks.conflictTip") : undefined,
    ],
  };
}
const nowX = computed(() => (date.value === today ? xOf(viennaMinutes()) : undefined));
const scroller = ref<HTMLElement>();
watch([data, date], async () => {
  await nextTick();
  const m = date.value === today ? viennaMinutes() - 60 : 6 * 60;
  scroller.value?.scrollTo({ left: Math.max(0, xOf(m) - LEFT) });
});
const open = (o: Occ) =>
  void router.push(trainLink(`${o.cat} ${o.nr}`, date.value, dataCountry.value));

usePageTitle(() => [t("tracks.title"), data.value ? name(data.value.id) : undefined]);
</script>

<template>
  <section>
    <div class="mb-2 flex flex-wrap items-center gap-2">
      <h1 class="m-0 text-xl">
        {{ $t("tracks.title") }}
        <template v-if="data">· {{ name(data.id) }}</template>
      </h1>
      <RouterLink
        :to="{ path: `/station/${id}/plan`, query: route.query.d ? { d: route.query.d } : {} }"
        class="text-sm"
        >{{ $t("poster.title") }} →</RouterLink
      >
    </div>
    <div class="mb-3 flex flex-wrap items-center gap-1 text-xs">
      <button class="btn" :aria-label="$t('bf.prevDay')" @click="setDate(addDays(date, -1))">
        ←
      </button>
      <input
        type="date"
        class="input"
        :value="date"
        :min="data?.begin"
        :max="data?.end"
        @change="setDate(($event.target as HTMLInputElement).value || undefined)"
      />
      <span class="muted">{{ weekday }}</span>
      <button class="btn" :aria-label="$t('bf.nextDay')" @click="setDate(addDays(date, 1))">
        →
      </button>
      <span class="ml-2 inline-flex gap-1" role="group" :aria-label="$t('tracks.zoom')">
        <button
          v-for="z in ZOOMS"
          :key="z"
          class="btn"
          :class="{ active: z === zoom }"
          @click="zoom = z"
        >
          {{ z }}×
        </button>
      </span>
      <span v-if="occs.length" class="muted ml-2">
        {{ $t("tracks.summary", { trains: occs.length, platforms: platforms.length }) }}
        <template v-if="conflicts">
          · <span class="bad">{{ $t("tracks.conflicts", { n: conflicts }) }}</span></template
        >
      </span>
    </div>
    <p v-if="missing" class="muted">{{ $t("poster.noData") }}</p>
    <p v-else-if="data && !occs.length" class="muted">{{ $t("poster.none") }}</p>
    <p v-else-if="data && platforms.length === 1 && !platforms[0]" class="muted">
      {{ $t("tracks.noPlatforms") }}
    </p>
    <div v-if="occs.length" class="card flex p-0">
      <!-- platform names: fixed, the chart scrolls beside them -->
      <div
        class="shrink-0 border-r border-current/15 text-[11px]"
        :style="{ paddingTop: `${TOP}px` }"
      >
        <div
          v-for="(p, r) in platforms"
          :key="p"
          class="mono px-2 text-right"
          :style="{ height: `${ROW}px`, lineHeight: `${ROW}px` }"
          :class="{ 'bg-current/4': r % 2 === 0 }"
        >
          {{ p || "–" }}
        </div>
      </div>
      <div ref="scroller" class="min-w-0 flex-1 overflow-x-auto">
        <svg :width="W" :height="H" class="block" role="img" :aria-label="$t('tracks.title')">
          <g class="muted" font-size="10">
            <template v-for="h in hours" :key="h">
              <line
                :x1="xOf(h * 60)"
                :x2="xOf(h * 60)"
                :y1="TOP - 4"
                :y2="H"
                stroke="currentColor"
                stroke-opacity="0.25"
              />
              <text :x="xOf(h * 60) + 2" :y="TOP - 8" fill="currentColor">
                {{ String(h % 24).padStart(2, "0") }}
              </text>
            </template>
          </g>
          <g v-for="(p, r) in platforms" :key="p">
            <rect
              v-if="r % 2 === 0"
              :x="0"
              :y="TOP + r * ROW"
              :width="W"
              :height="ROW"
              fill="currentColor"
              fill-opacity="0.04"
            />
          </g>
          <g>
            <rect
              v-for="(o, k) in occs"
              :key="k"
              :x="xOf(o.from)"
              :y="TOP + rowOf(o.platform) * ROW + 3"
              :width="Math.max(2, (o.to - o.from) * zoom)"
              :height="ROW - 6"
              rx="2"
              :fill="categoryColor(o.cat, o.nr)"
              :fill-opacity="o.estimated ? 0.35 : 0.85"
              :stroke="o.conflict ? 'var(--bad)' : 'none'"
              stroke-width="1.5"
              class="cursor-pointer"
              v-tip="tip(o)"
              data-tip-at="pointer"
              @click="open(o)"
            />
            <template v-for="(o, k) in occs" :key="`l${k}`">
              <text
                v-if="(o.to - o.from) * zoom >= o.nr.length * 6 + 4"
                :x="xOf(o.from) + 2"
                :y="TOP + rowOf(o.platform) * ROW + 15"
                font-size="9"
                class="mono pointer-events-none"
                fill="#fff"
              >
                {{ o.nr }}
              </text>
            </template>
          </g>
          <line
            v-if="nowX !== undefined"
            :x1="nowX"
            :x2="nowX"
            :y1="TOP - 4"
            :y2="H"
            stroke="var(--bad)"
            stroke-width="1"
          />
        </svg>
      </div>
    </div>
    <p v-if="data" class="muted mt-2 text-xs">
      {{ $t("tracks.note") }}
      {{ $t("poster.source", { begin: data.begin, end: data.end, source: data.source }) }}
    </p>
  </section>
</template>
