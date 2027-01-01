<script setup lang="ts">
// Timetable statistics (/stats?d=&by=&scope=&region=AT-7): train-km, train-hours, trains and operating days
// per category, operator or line, scheduled stops per station, for one day or the timetable
// year, of the country or only what runs in one federal state, from
// packages/netz/data[/<country>]/{stats,region-stats}-<year>.toml (netz:build). Sortable, with a
// total row and CSV download. See docs/planning-features.md.
import { computed, ref, shallowRef, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import type { StatsFile, StatsRegions, StatsStation } from "@zugx/netz/stats";
import { useI18n } from "../i18n/index.ts";
import { addDays, daysBetween, viennaDate } from "../lib/format.ts";
import { country, ofCountry, usableFiles } from "../lib/country.ts";
import { lineFor } from "../lib/lines.ts";
import { loadTrains } from "../lib/trains.ts";
import { download } from "../lib/svg-export.ts";
import { usePageTitle } from "../lib/title.ts";

const files = usableFiles(
  import.meta.glob<{ default: StatsFile }>("../../../../packages/netz/data/**/stats-*.toml"),
);
/** the parts of the trains per federal state, loaded when one is chosen */
const regionFiles = usableFiles(
  import.meta.glob<{ default: StatsRegions }>(
    "../../../../packages/netz/data/**/region-stats-*.toml",
  ),
);
/** the train rows of a station (delta-encoded, as stationRows of @zugx/netz/stats) */
function stationRows(s: StatsStation): number[] {
  const out: number[] = [];
  let x = 0;
  for (let k = 2; k < s.length; k++) out.push((x += s[k] as number));
  return out;
}
const { t, locale } = useI18n();
const route = useRoute();
const router = useRouter();

const BY = ["cat", "op", "line", "station"] as const;
type By = (typeof BY)[number];
const by = computed<By>(() => (BY.includes(route.query.by as By) ? (route.query.by as By) : "cat"));
const scope = computed<"day" | "year">(() => (route.query.scope === "year" ? "year" : "day"));

function setQuery(patch: Record<string, string | undefined>) {
  const next: Record<string, string> = {};
  for (const [k, v] of Object.entries({ ...route.query, ...patch }))
    if (typeof v === "string") next[k] = v;
  void router.replace({ query: next });
}

// ---- data: the file whose period contains the date, else the newest ----
const mine = computed(() =>
  Object.entries(ofCountry(files, country.value))
    .map(([p, load]) => ({ year: Number(/stats-(\d{4})/.exec(p)?.[1]), load }))
    .sort((a, b) => b.year - a.year),
);
const data = shallowRef<StatsFile & { year: number; country: string }>();
const loading = ref(false);
const qDate = computed(() =>
  typeof route.query.d === "string" && /^\d{4}-\d\d-\d\d$/.test(route.query.d)
    ? route.query.d
    : viennaDate(),
);
watch(
  [mine, qDate],
  async ([list, d]) => {
    const c = country.value;
    const y = Number(d.slice(0, 4));
    const pick = list.find((f) => f.year === (d.slice(5) >= "12-13" ? y + 1 : y)) ?? list[0];
    if (!pick) {
      data.value = undefined;
      return;
    }
    if (data.value?.year === pick.year && data.value.country === c) return;
    loading.value = true;
    try {
      const file = (await pick.load()).default;
      if (c === country.value) data.value = { ...file, year: pick.year, country: c };
    } finally {
      loading.value = false;
    }
  },
  { immediate: true },
);
const date = computed(() => {
  const d = data.value;
  if (!d) return qDate.value;
  return qDate.value < d.begin ? d.begin : qDate.value > d.end ? d.end : qDate.value;
});
usePageTitle(() => [
  t("stats.title"),
  t(`stats.by.${by.value}`),
  scope.value === "day" ? date.value : data.value && `${t("stats.year")} ${data.value.year}`,
]);
const weekday = computed(() =>
  Temporal.PlainDate.from(date.value).toLocaleString(locale.value, { weekday: "long" }),
);
const setDate = (d?: string) => setQuery({ d });

// ---- federal state (?region=AT-7): only the kilometres, minutes and stops in it ----
const regions = computed(() =>
  (data.value?.regions ?? [])
    .map(([code, name], i) => ({ code, name, i }))
    .sort((a, b) => a.name.localeCompare(b.name)),
);
const region = computed(() => regions.value.find((r) => r.code === route.query.region));
const split = shallowRef<{ of: StatsFile; file: StatsRegions }>();
watch(
  [data, region],
  async ([d, r]) => {
    if (!d || !r || split.value?.of === d) return;
    const load = Object.entries(ofCountry(regionFiles, d.country)).find(([p]) =>
      p.endsWith(`/region-stats-${d.year}.toml`),
    )?.[1];
    const file = (await load?.())?.default;
    if (file && data.value === d) split.value = { of: d, file };
  },
  { immediate: true },
);
/** the chosen state's file is still loading: no zeros meanwhile */
const splitting = computed(() => !!region.value && split.value?.of !== data.value);
/** per train row its 0.1 km and minutes in the chosen state (the whole country: all of them) */
const parts = computed<([km10: number, min: number] | undefined)[]>(() => {
  const d = data.value;
  if (!d) return [];
  const r = region.value;
  if (!r) return d.trains.map((x) => [x[2], x[3]]);
  if (split.value?.of !== d) return []; // loading
  return split.value.file.trains.map((s, k) => {
    const x = d.trains[k]!;
    if (typeof s === "number") return s === r.i ? [x[2], x[3]] : undefined;
    for (let j = 0; j < s.length; j += 3) if (s[j] === r.i) return [s[j + 1]!, s[j + 2]!];
    return undefined;
  });
});

// operator per train from the full train index of the year
const ops = shallowRef<Map<string, string>>(new Map());
watch(
  data,
  async (d) => {
    if (!d) return;
    const idx = await loadTrains(d.year, true, d.country);
    ops.value = new Map(idx?.trains.map((x) => [`${x.cat} ${x.nr}`, x.op]) ?? []);
  },
  { immediate: true },
);

// ---- calendars: running on the date, number of days, the days themselves ----
const cals = computed(() => {
  const d = data.value;
  if (!d) return [];
  const i = daysBetween(d.begin, date.value);
  return d.calendars.map((b64) => {
    const bits = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    let n = 0;
    for (const b of bits) for (let k = b; k; k &= k - 1) n++;
    return { bits, n, on: i >= 0 && (((bits[i >> 3] ?? 0) >> (7 - (i & 7))) & 1) === 1 };
  });
});

interface Row {
  key: string;
  trains: number;
  runs: number;
  km: number;
  hours: number;
  /** operating days (year) */
  days: number;
  /** stops (station view) */
  stops: number;
}

const rows = computed<Row[]>(() => {
  const d = data.value;
  const cs = cals.value;
  if (!d || !cs.length) return [];
  const year = scope.value === "year";
  const out = new Map<string, Row & { names: Set<string>; bits?: Uint8Array }>();
  const get = (key: string) => {
    let r = out.get(key);
    if (!r)
      out.set(
        key,
        (r = { key, trains: 0, runs: 0, km: 0, hours: 0, days: 0, stops: 0, names: new Set() }),
      );
    return r;
  };
  // union of the running days of a group (operating days)
  const unite = (r: { bits?: Uint8Array }, bits: Uint8Array) => {
    if (!r.bits) r.bits = new Uint8Array(bits.length);
    for (let k = 0; k < bits.length; k++) r.bits[k]! |= bits[k]!;
  };
  if (by.value === "station") {
    const at = region.value && split.value?.of === d ? split.value.file.stations : undefined;
    for (const [k, s] of d.stations.entries()) {
      if (region.value && at?.[k] !== region.value.i) continue;
      for (const i of stationRows(s)) {
        const c = cs[d.trains[i]![4]]!;
        if (year ? c.n === 0 : !c.on) continue;
        const r = get(`${s[1]}\u0000${s[0]}`);
        r.stops += year ? c.n : 1;
        if (year) unite(r, c.bits);
      }
    }
  } else {
    for (const [k, [cat, nr, , , ci]] of d.trains.entries()) {
      const part = parts.value[k];
      if (!part) continue;
      const c = cs[ci]!;
      const runs = year ? c.n : c.on ? 1 : 0;
      if (!runs) continue;
      const key =
        by.value === "cat"
          ? cat
          : by.value === "op"
            ? (ops.value.get(`${cat} ${nr}`) ?? t("stats.unknown"))
            : (lineFor(cat, nr, country.value) ?? `${cat} ${nr}`);
      const r = get(key);
      r.names.add(`${cat} ${nr}`);
      r.runs += runs;
      r.km += (part[0] / 10) * runs;
      r.hours += (part[1] / 60) * runs;
      if (year) unite(r, c.bits);
    }
  }
  return [...out.values()].map(({ names, bits, ...r }) => {
    let days = 0;
    if (bits) for (const b of bits) for (let k = b; k; k &= k - 1) days++;
    return { ...r, key: r.key.split("\u0000")[0]!, trains: names.size, days };
  });
});

// ---- sorting ----
type Col = "key" | "trains" | "runs" | "km" | "hours" | "speed" | "days" | "stops";
const sortCol = ref<Col>("km");
const sortDesc = ref(true);
watch(
  by,
  (b) => {
    sortCol.value = b === "station" ? "stops" : "km";
    sortDesc.value = true;
  },
  { immediate: true },
);
const speed = (r: Row) => (r.hours ? r.km / r.hours : 0);
const value = (r: Row, c: Col) => (c === "speed" ? speed(r) : r[c]);
const sorted = computed(() => {
  // one collator per sort, not per comparison (thousands of rows)
  const text = new Intl.Collator(locale.value, { numeric: true }).compare;
  return [...rows.value].sort((a, b) => {
    const x = value(a, sortCol.value);
    const y = value(b, sortCol.value);
    const o = typeof x === "string" ? text(x, String(y)) : x - (y as number);
    return sortDesc.value ? -o : o;
  });
});
function sortBy(c: Col) {
  if (sortCol.value === c) sortDesc.value = !sortDesc.value;
  else {
    sortCol.value = c;
    sortDesc.value = c !== "key";
  }
}

const total = computed<Row>(() => {
  const r = rows.value;
  const sum = (f: (x: Row) => number) => r.reduce((a, x) => a + f(x), 0);
  // operating days of the total: the days of any calendar in use
  let days = 0;
  if (scope.value === "year" && data.value) {
    const used = new Set(data.value.trains.filter((_, k) => parts.value[k]).map((x) => x[4]));
    const all = new Uint8Array(cals.value[0]?.bits.length ?? 0);
    for (const ci of used) {
      const b = cals.value[ci]!.bits;
      for (let k = 0; k < b.length; k++) all[k]! |= b[k]!;
    }
    for (const b of all) for (let k = b; k; k &= k - 1) days++;
  }
  return {
    key: t("stats.total"),
    trains: by.value === "station" ? 0 : sumTrains.value,
    runs: sum((x) => x.runs),
    km: sum((x) => x.km),
    hours: sum((x) => x.hours),
    days,
    stops: sum((x) => x.stops),
  };
});
// distinct trains overall (a train may belong to two lines over the year)
const sumTrains = computed(() => {
  const d = data.value;
  if (!d) return 0;
  const year = scope.value === "year";
  const s = new Set<string>();
  for (const [k, [cat, nr, , , ci]] of d.trains.entries()) {
    const c = cals.value[ci]!;
    if (!parts.value[k]) continue;
    if (year ? c.n : c.on) s.add(`${cat} ${nr}`);
  }
  return s.size;
});

const cols = computed<Col[]>(() => {
  if (by.value === "station")
    return scope.value === "year" ? ["key", "stops", "days"] : ["key", "stops"];
  return scope.value === "year"
    ? ["key", "trains", "runs", "km", "hours", "speed", "days"]
    : ["key", "trains", "km", "hours", "speed"];
});
const nf = computed(() => new Intl.NumberFormat(locale.value, { maximumFractionDigits: 0 }));
const cell = (r: Row, c: Col) => {
  if (c === "key") return r.key;
  if (c === "trains" && by.value === "station") return "";
  return nf.value.format(value(r, c) as number);
};
const head = (c: Col) => (c === "key" ? t(`stats.by.${by.value}`) : t(`stats.col.${c}`));

function csv() {
  const esc = (s: string) => (/[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const raw = (r: Row, c: Col) => {
    const v = value(r, c);
    return typeof v === "string"
      ? v
      : c === "km" || c === "hours" || c === "speed"
        ? v.toFixed(1)
        : String(v);
  };
  const lines = [
    cols.value.map((c) => esc(head(c))).join(","),
    ...sorted.value.map((r) => cols.value.map((c) => esc(raw(r, c))).join(",")),
    cols.value.map((c) => esc(raw(total.value, c))).join(","),
  ];
  const when = scope.value === "year" ? String(data.value?.year ?? "") : date.value;
  download(
    `${lines.join("\n")}\n`,
    `zugx-stats-${region.value?.code ?? country.value}-${by.value}-${when}.csv`,
    "text/csv",
  );
}

const LIMIT = 300;
const showAll = ref(false);
watch([by, scope], () => (showAll.value = false));
const shown = computed(() => (showAll.value ? sorted.value : sorted.value.slice(0, LIMIT)));
</script>

<template>
  <section>
    <div class="mb-2 flex flex-wrap items-baseline gap-2">
      <h1 class="m-0 text-xl">{{ $t("stats.title") }}</h1>
      <span v-if="data" class="muted text-sm">{{ $t("stats.subtitle", { year: data.year }) }}</span>
    </div>
    <div class="mb-3 flex flex-wrap items-center gap-1 text-xs">
      <span class="inline-flex gap-1" role="group" :aria-label="$t('stats.scope')">
        <button
          class="btn"
          :class="{ 'btn-on': scope === 'day' }"
          @click="setQuery({ scope: undefined })"
        >
          {{ $t("stats.day") }}
        </button>
        <button
          class="btn"
          :class="{ 'btn-on': scope === 'year' }"
          @click="setQuery({ scope: 'year' })"
        >
          {{ $t("stats.year") }}
        </button>
      </span>
      <template v-if="scope === 'day'">
        <button class="btn ml-2" :aria-label="$t('bf.prevDay')" @click="setDate(addDays(date, -1))">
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
      </template>
      <span class="ml-2 inline-flex gap-1" role="group" :aria-label="$t('stats.groupBy')">
        <button
          v-for="b in BY"
          :key="b"
          class="btn"
          :class="{ 'btn-on': b === by }"
          @click="setQuery({ by: b === 'cat' ? undefined : b })"
        >
          {{ $t(`stats.by.${b}`) }}
        </button>
      </span>
      <select
        v-if="regions.length"
        class="btn ml-2"
        :class="region && 'btn-on'"
        :aria-label="$t('radar.region')"
        :value="region?.code ?? ''"
        @change="setQuery({ region: ($event.target as HTMLSelectElement).value || undefined })"
      >
        <option value="">{{ $t("radar.allRegions") }}</option>
        <option v-for="r in regions" :key="r.code" :value="r.code">{{ r.name }}</option>
      </select>
      <button class="btn ml-auto" :disabled="!rows.length" @click="csv">CSV</button>
    </div>

    <p v-if="!mine.length" class="muted">{{ $t("stats.none") }}</p>
    <p v-else-if="(loading && !data) || splitting" class="muted">…</p>
    <template v-else-if="data">
      <div class="overflow-x-auto">
        <table class="dense">
          <thead>
            <tr>
              <th
                v-for="c in cols"
                :key="c"
                :class="{ num: c !== 'key' }"
                :aria-sort="sortCol === c ? (sortDesc ? 'descending' : 'ascending') : undefined"
              >
                <button class="sort" @click="sortBy(c)">
                  {{ head(c) }}
                  <span v-if="sortCol === c" aria-hidden="true">{{ sortDesc ? "▾" : "▴" }}</span>
                </button>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in shown" :key="r.key">
              <td v-for="c in cols" :key="c" :class="{ num: c !== 'key' }">{{ cell(r, c) }}</td>
            </tr>
          </tbody>
          <tfoot>
            <tr>
              <th v-for="c in cols" :key="c" :class="{ num: c !== 'key' }">
                {{ cell(total, c) }}
              </th>
            </tr>
          </tfoot>
        </table>
      </div>
      <button
        v-if="!showAll && sorted.length > LIMIT"
        class="btn mt-2 text-xs"
        @click="showAll = true"
      >
        {{ $t("stats.showAll", { n: sorted.length }) }}
      </button>
      <p class="muted mt-2 text-xs">{{ $t("stats.note") }}</p>
      <p v-if="region" class="muted text-xs">{{ $t("stats.regionNote") }}</p>
      <p v-if="data.source" class="muted text-xs">{{ data.source }}</p>
    </template>
  </section>
</template>

<style scoped>
.num {
  text-align: right;
  font-variant-numeric: tabular-nums;
}
th .sort {
  font: inherit;
  font-weight: 600;
  background: none;
  border: 0;
  padding: 0;
  color: inherit;
  cursor: pointer;
}
tfoot th {
  border-top: 1px solid var(--border, currentColor);
}
</style>
