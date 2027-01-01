<script setup lang="ts">
import { useClipboard } from "@vueuse/core";
import type { Journey, JourneysResult, Leg } from "@zugx/hafas";
import { computed, nextTick, onMounted, ref, shallowRef, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import CalendarButton from "../components/CalendarButton.vue";
import EventTime from "../components/EventTime.vue";
import LegList from "../components/LegList.vue";
import LineBadge from "../components/LineBadge.vue";
import Platform from "../components/Platform.vue";
import Status from "../components/Status.vue";
import { t as translate } from "../i18n/index.ts";
import { api } from "../lib/api.ts";
import { fmtDuration, fromLocalInput, instant, toLocalInput } from "../lib/format.ts";
import { useKeys } from "../lib/keys.ts";
import { ALL_CLS, PRODUCT_GROUPS } from "../lib/products.ts";
import { loadStations, stationById } from "../lib/stations.ts";
import { addRecentJourney, state } from "../lib/store.ts";
import { liveMode } from "../lib/live.ts";
import { timetableJourneys } from "../lib/timetable-routing.ts";
import { b64url } from "../lib/url.ts";
import TimelineStrips from "../viz/TimelineStrips.vue";
import { usePageTitle } from "../lib/title.ts";

const route = useRoute();
const router = useRouter();

const from = computed(() => String(route.params.from));
const to = computed(() => String(route.params.to));
const via = computed(() => (typeof route.query.via === "string" ? route.query.via : undefined));
const t = computed(() => (typeof route.query.t === "string" ? route.query.t : ""));
const arrival = computed(() => route.query.arr !== undefined);
const products = computed(() =>
  typeof route.query.p === "string" ? Number(route.query.p) : ALL_CLS,
);
const transferTime = computed(() =>
  typeof route.query.chg === "string" ? Number(route.query.chg) : undefined,
);

const journeys = shallowRef<Journey[]>([]);
const earlierRef = ref<string>();
const laterRef = ref<string>();
const loading = ref(false);
/** paging in progress: placeholder rows where the new connections will appear */
const paging = ref<"earlier" | "later">();
/** stable row key (index keys would re-render instead of inserting rows) */
const journeyKey = (j: Journey) =>
  j.legs.map((l) => `${l.journeyId ?? ""}${l.dep.planned}`).join("|");
const error = ref<string>();
const sel = ref(Number(route.hash.slice(1)) || 0);
const expanded = ref<number | undefined>(route.hash ? Number(route.hash.slice(1)) : undefined);
const compare = ref(new Set<number>());
const names = ref({ from: "", to: "", via: "" });
usePageTitle(() => [
  names.value.from && names.value.to
    ? `${names.value.from} → ${names.value.to}`
    : translate("journeys.title"),
  names.value.via && `${translate("search.via")} ${names.value.via}`,
]);
const { copy: copyText, copied } = useClipboard({ copiedDuring: 2000 });

const opts = () => ({
  when: (t.value && fromLocalInput(t.value)) || Temporal.Now.instant(),
  arrival: arrival.value,
  via: via.value,
  products: products.value,
  transferTime: transferTime.value,
  results: 6,
});

/**
 * Live off: journeys from the timetable, routed in the browser (lib/timetable-routing.ts) — by
 * default everything for the rest of the day; "earlier" adds the three hours before, "later" the
 * next day (refs "tt:<ISO start>|<window minutes>")
 */
const ttNoData = ref(false);
async function timetableSearch(
  when: Temporal.ZonedDateTime,
  window?: number,
): Promise<JourneysResult> {
  const r = await timetableJourneys(from.value, to.value, when, {
    arrival: arrival.value,
    transferTime: transferTime.value,
    ...(window ? { window } : {}),
  });
  ttNoData.value = !!r.noData;
  const ref = (z: Temporal.ZonedDateTime, w: number) => `tt:${z.toString()}|${w}`;
  const dayStart = when.startOfDay();
  const earlier = when.subtract({ hours: 3 });
  return {
    journeys: r.journeys,
    ...(when.hour > 0
      ? {
          earlierRef: ref(
            Temporal.ZonedDateTime.compare(earlier, dayStart) < 0 ? dayStart : earlier,
            Math.min(180, when.hour * 60 + when.minute),
          ),
        }
      : {}),
    laterRef: ref(dayStart.add({ days: 1 }), 27 * 60),
  };
}
const whenZ = () => {
  const w = opts().when;
  return w instanceof Temporal.Instant ? w.toZonedDateTimeISO("Europe/Vienna") : w;
};

async function search() {
  loading.value = true;
  error.value = undefined;
  try {
    const r: JourneysResult = liveMode.value
      ? await api().journeys(from.value, to.value, opts())
      : await timetableSearch(whenZ());
    journeys.value = r.journeys;
    earlierRef.value = r.earlierRef;
    laterRef.value = r.laterRef;
    compare.value = new Set();
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e);
  } finally {
    loading.value = false;
  }
}

async function page(dir: "earlier" | "later") {
  const ref_ = dir === "earlier" ? earlierRef.value : laterRef.value;
  if (!ref_ || loading.value) return;
  loading.value = true;
  paging.value = dir;
  try {
    const [start = "", win] = ref_.slice(3).split("|");
    const r = ref_.startsWith("tt:")
      ? await timetableSearch(Temporal.ZonedDateTime.from(start), Number(win))
      : await api().journeys(from.value, to.value, { ...opts(), ref: ref_ });
    const have = new Set(journeys.value.map(journeyKey));
    const fresh = r.journeys.filter((j) => !have.has(journeyKey(j)));
    if (dir === "earlier") {
      journeys.value = [...fresh, ...journeys.value];
      earlierRef.value = r.earlierRef;
      sel.value += fresh.length;
      if (expanded.value !== undefined) expanded.value += fresh.length;
    } else {
      journeys.value = [...journeys.value, ...fresh];
      laterRef.value = r.laterRef;
    }
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e);
  } finally {
    loading.value = false;
    paging.value = undefined;
  }
}

async function resolveNames() {
  await loadStations();
  const n = (id?: string) => (id ? (stationById(id)?.name ?? "") : "");
  names.value = { from: n(from.value), to: n(to.value), via: n(via.value) };
  const j = journeys.value[0];
  if (j) {
    names.value.from ||= j.legs[0]?.origin.name ?? from.value;
    names.value.to ||= j.legs.at(-1)?.destination.name ?? to.value;
  }
  if (names.value.from && names.value.to) {
    addRecentJourney(
      { id: from.value, name: names.value.from },
      { id: to.value, name: names.value.to },
    );
  }
}

watch(
  [from, to, via, t, arrival, products, transferTime, liveMode],
  () => void search().then(resolveNames),
);
// a permalink with #n opens connection n: once loaded, bring its details into view (content is async,
// so neither the URL fragment nor scroll-initial-target can do it)
const details = ref<HTMLElement>();
onMounted(async () => {
  await search();
  void resolveNames();
  if (route.hash && expanded.value !== undefined) {
    await nextTick();
    details.value?.scrollIntoView({ block: "start" });
  }
});

function setQuery(q: Record<string, string | undefined>) {
  const next = { ...route.query, ...q };
  for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k];
  void router.replace({ query: next });
}

function toggleProduct(cls: number) {
  const p = products.value ^ cls;
  setQuery({ p: p === ALL_CLS ? undefined : String(p || ALL_CLS) });
}

function select(i: number) {
  sel.value = i;
  expanded.value = expanded.value === i ? undefined : i;
  void router.replace({ query: route.query, hash: expanded.value === undefined ? "" : `#${i}` });
}

function toggleCompare(i: number) {
  const s = new Set(compare.value);
  if (s.has(i)) s.delete(i);
  else s.add(i);
  compare.value = s;
}

const permalink = (j: Journey) => (j.recon ? `/trip/${b64url(j.recon)}` : undefined);

async function share(j: Journey) {
  const p = permalink(j);
  if (!p) return;
  await copyText(location.origin + p);
}

function missed(leg: Leg) {
  // re-plan from the transfer station after the planned departure of the connection
  const q: Record<string, string> = {
    t: toLocalInput(instant(leg.dep.planned).add({ minutes: 1 })),
  };
  void router.push({ path: `/j/${leg.origin.id}/${to.value}`, query: q });
}

const products_ = (j: Journey) => j.legs.filter((l) => l.kind === "journey" && l.line);
const comparing = computed(
  () =>
    [...compare.value]
      .sort((a, b) => a - b)
      .map((i) => journeys.value[i])
      .filter(Boolean) as Journey[],
);

useKeys({
  j: () => (sel.value = Math.min(journeys.value.length - 1, sel.value + 1)),
  k: () => (sel.value = Math.max(0, sel.value - 1)),
  Enter: () => select(sel.value),
  h: () => void page("earlier"),
  l: () => void page("later"),
  x: () => toggleCompare(sel.value),
  v: () => (state.view = state.view === "timeline" ? "table" : "timeline"),
  s: () => void router.push(`/j/${to.value}/${from.value}${t.value ? `?t=${t.value}` : ""}`),
});
</script>

<template>
  <section>
    <div class="flex flex-wrap items-baseline gap-2">
      <h1 class="m-0 text-xl">
        <RouterLink :to="`/station/${from}`" class="text-[var(--fg)]">{{
          names.from || from
        }}</RouterLink>
        <span class="muted"> → </span>
        <RouterLink :to="`/station/${to}`" class="text-[var(--fg)]">{{
          names.to || to
        }}</RouterLink>
      </h1>
      <span v-if="via" class="muted text-sm">{{ $t("search.via") }} {{ names.via || via }}</span>
      <RouterLink
        :to="`/j/${to}/${from}`"
        class="btn text-xs"
        v-tip="$t('search.swap') + ' (s)'"
        :aria-label="$t('search.swap') + ' (s)'"
        >⇄</RouterLink
      >
      <div class="ml-auto flex gap-1">
        <button
          class="btn"
          :class="state.view === 'timeline' && 'btn-on'"
          @click="state.view = 'timeline'"
        >
          {{ $t("journeys.timeline") }}
        </button>
        <button
          class="btn"
          :class="state.view === 'table' && 'btn-on'"
          @click="state.view = 'table'"
        >
          {{ $t("journeys.table") }} <span class="kbd">v</span>
        </button>
      </div>
    </div>

    <div class="my-2 flex flex-wrap items-center gap-1 text-xs">
      <span class="chips flex flex-wrap gap-1">
        <button
          v-for="g in PRODUCT_GROUPS"
          :key="g.id"
          class="btn chip py-0.5 text-xs"
          :class="products & g.cls ? 'btn-on' : 'muted line-through'"
          @click="toggleProduct(g.cls)"
        >
          {{ $t(`products.${g.id}`) }}
        </button>
      </span>
      <span class="ml-auto flex flex-wrap items-center gap-1">
        <label class="flex items-center gap-1">
          <input
            type="checkbox"
            :checked="arrival"
            @change="setQuery({ arr: arrival ? undefined : '1' })"
          />
          {{ $t("search.arrival") }}
        </label>
        <input
          type="datetime-local"
          class="input text-xs"
          :aria-label="$t('board.time')"
          :value="t || toLocalInput()"
          @change="setQuery({ t: ($event.target as HTMLInputElement).value || undefined })"
        />
        <select
          class="input text-xs"
          :value="transferTime ?? ''"
          v-tip="$t('journeys.transfers')"
          @change="setQuery({ chg: ($event.target as HTMLSelectElement).value || undefined })"
        >
          <option value="">⇄ auto</option>
          <option v-for="m in [5, 10, 15, 20, 30]" :key="m" :value="m">⇄ ≥{{ m }}′</option>
        </select>
      </span>
    </div>

    <Status :loading="loading && !journeys.length" :error="error" @retry="search" />
    <p v-if="!liveMode" class="muted my-1 text-xs" role="note">
      <span class="live-dot" aria-hidden="true">●</span> {{ $t("journeys.timetableNote") }}
      <template v-if="ttNoData"> {{ $t("journeys.timetableNoData") }}</template>
    </p>

    <div v-if="journeys.length" class="card p-2" :aria-busy="!!paging">
      <button
        class="btn mb-2 w-full justify-center text-xs"
        :disabled="loading || !earlierRef"
        @click="page('earlier')"
      >
        <span v-if="paging === 'earlier'" class="inline-block animate-spin" aria-hidden="true"
          >⟳</span
        >
        <template v-else>▲</template> {{ $t("journeys.earlier") }} <span class="kbd">h</span>
      </button>
      <div v-if="paging === 'earlier'" class="skeleton-rows" aria-hidden="true">
        <div v-for="n in 3" :key="n" class="skeleton" />
      </div>

      <div v-if="state.view === 'timeline'" class="grid grid-cols-[auto_1fr] gap-x-2">
        <TransitionGroup tag="div" name="row-in" class="pt-[22px]">
          <div
            v-for="(j, i) in journeys"
            :key="journeyKey(j)"
            class="flex h-[34px] cursor-pointer items-center gap-2 pr-1 text-sm"
            :class="i === sel && 'bg-[var(--bg3)]'"
            @click="select(i)"
          >
            <input
              type="checkbox"
              :checked="compare.has(i)"
              v-tip="$t('journeys.compare') + ' (x)'"
              :aria-label="$t('journeys.compare')"
              @click.stop="toggleCompare(i)"
            />
            <EventTime :ev="j.dep" />
            <span class="muted">–</span>
            <EventTime :ev="j.arr" />
            <span class="muted mono text-xs">{{ j.transfers }}×</span>
          </div>
        </TransitionGroup>
        <TimelineStrips :journeys="journeys" :selected="sel" @select="select" />
      </div>

      <table v-else class="dense">
        <caption class="sr-only">
          {{ $t("journeys.title") }}
        </caption>
        <thead>
          <tr>
            <th />
            <th>{{ $t("journeys.dep") }}</th>
            <th>{{ $t("journeys.arr") }}</th>
            <th>{{ $t("journeys.duration") }}</th>
            <th>{{ $t("journeys.transfers") }}</th>
            <th>{{ $t("journeys.products") }}</th>
            <th class="text-right">{{ $t("board.platform") }}</th>
          </tr>
        </thead>
        <TransitionGroup tag="tbody" name="row-in">
          <tr
            v-for="(j, i) in journeys"
            :key="journeyKey(j)"
            class="cursor-pointer"
            :class="i === sel && 'sel'"
            @click="select(i)"
          >
            <td>
              <input
                type="checkbox"
                :checked="compare.has(i)"
                :aria-label="$t('journeys.compare')"
                @click.stop="toggleCompare(i)"
              />
            </td>
            <td><EventTime :ev="j.dep" show-actual /></td>
            <td><EventTime :ev="j.arr" show-actual /></td>
            <td class="mono">{{ fmtDuration(j.duration) }}</td>
            <td class="mono">{{ j.transfers }}</td>
            <td>
              <div class="flex flex-wrap gap-1">
                <LineBadge v-for="(l, k) in products_(j)" :key="k" :line="l.line" small />
              </div>
            </td>
            <td class="text-right">
              <Platform :ev="j.legs.find((l) => l.kind === 'journey')?.dep" />
            </td>
          </tr>
        </TransitionGroup>
      </table>

      <div v-if="paging === 'later'" class="skeleton-rows" aria-hidden="true">
        <div v-for="n in 3" :key="n" class="skeleton" />
      </div>
      <button
        class="btn mt-2 w-full justify-center text-xs"
        :disabled="loading || !laterRef"
        @click="page('later')"
      >
        <span v-if="paging === 'later'" class="inline-block animate-spin" aria-hidden="true"
          >⟳</span
        >
        <template v-else>▼</template> {{ $t("journeys.later") }} <span class="kbd">l</span>
      </button>
    </div>
    <p v-else-if="!loading && !error" class="muted">{{ $t("journeys.empty") }}</p>

    <article
      v-if="expanded !== undefined && journeys[expanded]"
      ref="details"
      class="card mt-3 scroll-mt-2 p-3"
    >
      <div class="mb-2 flex items-center gap-2 text-sm">
        <b>{{ $t("journeys.details") }}</b>
        <span class="mono muted"
          >{{ fmtDuration(journeys[expanded]!.duration) }} ·
          {{ journeys[expanded]!.transfers }}×</span
        >
        <RouterLink
          v-if="permalink(journeys[expanded]!)"
          :to="permalink(journeys[expanded]!)!"
          class="btn ml-auto text-xs"
        >
          🗺 {{ $t("trip.map") }}
        </RouterLink>
        <button class="btn text-xs" @click="share(journeys[expanded]!)">
          🔗 {{ $t("journeys.share") }}
        </button>
        <span role="status" class="muted text-xs">{{ copied ? $t("journeys.copied") : "" }}</span>
        <CalendarButton :journey="journeys[expanded]!" />
      </div>
      <LegList :journey="journeys[expanded]!" @missed="missed" />
    </article>

    <section v-if="comparing.length > 1" class="mt-3">
      <h2 class="text-base">{{ $t("journeys.compare") }} ({{ comparing.length }})</h2>
      <div
        class="grid gap-3"
        :style="{ gridTemplateColumns: `repeat(${comparing.length}, minmax(260px, 1fr))` }"
      >
        <div v-for="(j, i) in comparing" :key="i" class="card overflow-auto p-2 text-sm">
          <div class="mono mb-1">
            <EventTime :ev="j.dep" /> – <EventTime :ev="j.arr" /> · {{ fmtDuration(j.duration) }} ·
            {{ j.transfers }}×
          </div>
          <LegList :journey="j" @missed="missed" />
        </div>
      </div>
    </section>
  </section>
</template>
