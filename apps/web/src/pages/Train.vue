<script setup lang="ts">
// Train run ("Zuglauf"): by journey id, or friendly /train/RJX-260?d=2026-11-13&land=at.
import { useAutoRefresh } from "../lib/refresh.ts";
import type { Stopover, Trip, TripMatch } from "@zugx/hafas";
import { computed, defineAsyncComponent, onMounted, ref, shallowRef, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import LineBadge from "../components/LineBadge.vue";
import Remarks from "../components/Remarks.vue";
import TrainParts from "../components/TrainParts.vue";
import TrainWorkings from "../components/TrainWorkings.vue";
import TrainPunctuality from "../components/TrainPunctuality.vue";
import TripStops from "../components/TripStops.vue";
import Status from "../components/Status.vue";
import { api } from "../lib/api.ts";
import { country, countryOfStation, linkCountry, linkStations, trainLink } from "../lib/country.ts";
import { t as translate } from "../i18n/index.ts";
import { findTrains } from "../lib/find-train.ts";
import { addDays, fromLocalInput, hhmm, ms, viennaDate } from "../lib/format.ts";
import { timetableTrip } from "../lib/train-runs.ts";
import { delayColor, fmtSignedDelay } from "../lib/delay.ts";
import { lineColor } from "../lib/products.ts";
import { isJourneyId, slugToTrain, trainSlug } from "../lib/url.ts";
import DelaySparkline from "../viz/DelaySparkline.vue";
import type { MapLine, MapPoint } from "../viz/MapView.vue";
import { usePageTitle } from "../lib/title.ts";
// MapLibre (~300 KB gzip) only when the map is shown: the page renders without waiting for it
const MapView = defineAsyncComponent(() => import("../viz/MapView.vue"));

const route = useRoute();
const router = useRouter();
const id = computed(() => String(route.params.id));
const date = computed(() => (typeof route.query.d === "string" ? route.query.d : ""));

const trip = shallowRef<Trip>();
/** the country whose train is meant: the link's; of a journey id: where it starts or ends */
const land = computed(() => {
  const ends = [trip.value?.stopovers[0], trip.value?.stopovers.at(-1)];
  return (
    linkCountry(route.query) ??
    ends.map((s) => s && countryOfStation(s.stop.id)).find((c) => c) ??
    country.value
  );
});
usePageTitle(() => [
  trip.value
    ? `${trip.value.line.name} → ${trip.value.direction}`
    : isJourneyId(id.value)
      ? translate("trip.title")
      : slugToTrain(id.value),
  date.value.slice(0, 10),
]);
const matches = shallowRef<TripMatch[]>([]);
const loading = ref(false);
const error = ref<string>();
/** the trip comes from the timetable (HAFAS doesn't know the train): no realtime data */
const fromTimetable = ref(false);
const now = ref(Date.now());

async function load(background = false) {
  loading.value = true;
  error.value = undefined;
  try {
    let jid = id.value;
    if (!isJourneyId(jid)) {
      const name = slugToTrain(jid);
      const when = (date.value && fromLocalInput(date.value)) || Temporal.Now.instant();
      const at = linkStations(route.query);
      matches.value = await findTrains(name, when, linkCountry(route.query), at);
      if (!matches.value.length) {
        // not in HAFAS, or only others of that number: the train from the timetable, without realtime data
        const day = date.value || viennaDate();
        trip.value = await timetableTrip(name, day, linkCountry(route.query), at);
        fromTimetable.value = !!trip.value;
        if (!trip.value) error.value = "notFound";
        return;
      }
      if (matches.value.length !== 1) {
        trip.value = undefined;
        return;
      }
      jid = matches.value[0]!.journeyId;
    }
    fromTimetable.value = false;
    trip.value = await api(background).trip(jid, true);
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e);
  } finally {
    loading.value = false;
  }
}

watch([id, date, () => linkCountry(route.query), () => route.query.at], () => load());
onMounted(() => load());
useAutoRefresh(() => {
  now.value = Date.now();
  if (trip.value && !fromTimetable.value) void load(true);
}, 30_000);

const t = (s: Stopover) => ms(s.dep?.actual ?? s.dep?.planned ?? s.arr?.actual ?? s.arr?.planned);
const tArr = (s: Stopover) =>
  ms(s.arr?.actual ?? s.arr?.planned ?? s.dep?.actual ?? s.dep?.planned);

/** index of the last stop the train has departed from (−1 = not started) */
const position = computed(() => {
  const st = trip.value?.stopovers ?? [];
  let last = -1;
  st.forEach((s, i) => {
    if (t(s) <= now.value) last = i;
  });
  return last;
});

const lines = computed<MapLine[]>(() => {
  const tr = trip.value;
  if (!tr) return [];
  const coords =
    tr.polyline ??
    tr.stopovers
      .filter((s) => s.stop.lat)
      .map((s) => [s.stop.lat!, s.stop.lon!] as [number, number]);
  return [{ coords, color: lineColor(tr.line) }];
});
/** delay at a stop: departure, else arrival (undefined = no realtime data) */
const delayOf = (s: Stopover) => (s.cancelled ? undefined : (s.dep?.delay ?? s.arr?.delay));

const points = computed<MapPoint[]>(() =>
  (trip.value?.stopovers ?? [])
    .filter((s) => s.stop.lat)
    .map((s, i) => ({
      lat: s.stop.lat!,
      lon: s.stop.lon!,
      label: `${s.stop.name} ${hhmm(s.arr?.planned ?? s.dep?.planned)}${delayOf(s) === undefined ? "" : ` · ${fmtSignedDelay(delayOf(s)!)}`}`,
      id: s.stop.id,
      // delay colours as on the radar; passed stops slightly smaller via no "big"
      color: delayColor(delayOf(s)),
      stroke: "#fff", // stands out on the (category-coloured) route line
      big: i > position.value,
    })),
);

/**
 * "RJX 162" or, for S-Bahn lines, category + train number ("S 22734"); the link's name if it has
 * the category: HAFAS's own is another one for some (IC 427 for EN 427, NRE 4814 for RE 4814)
 */
const trainName = computed(() => {
  const l = trip.value?.line;
  if (!l) return "";
  const linked = isJourneyId(id.value) ? "" : slugToTrain(id.value);
  if (linked.includes(" ")) return linked;
  return l.trainNumber ? `${l.category.toUpperCase()} ${l.trainNumber}` : l.name;
});

/** the Buchfahrplan and the punctuality cover the Austrian lines: two stops in Austria (IBNR 81…) */
const inAustria = computed(
  () => (trip.value?.stopovers ?? []).filter((s) => s.stop.id.startsWith("81")).length >= 2,
);

const tripDate = computed(() => {
  // the link's day: HAFAS counts a train from abroad from its first station, maybe the day before
  if (date.value && !isJourneyId(id.value)) return date.value.slice(0, 10);
  const d = trip.value?.date;
  return d ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}` : "";
});

function goDay(delta: number) {
  if (!trip.value) return;
  void router.push(
    trainLink(
      trainName.value,
      addDays(tripDate.value, delta),
      land.value,
      linkStations(route.query),
    ),
  );
}
</script>

<template>
  <section>
    <Status
      :loading="loading && !trip && !matches.length"
      :error="error && error !== 'notFound' ? error : undefined"
      @retry="load"
    />
    <p v-if="error === 'notFound'" class="muted">
      {{ $t("trip.notFound") }} ({{ slugToTrain(id) }})
    </p>

    <ul v-if="!trip && matches.length > 1" class="m-0 list-none p-0">
      <li v-for="m in matches" :key="m.journeyId" class="my-1">
        <RouterLink
          :to="`/train/${encodeURIComponent(m.journeyId)}`"
          class="flex items-center gap-2 text-[var(--fg)]"
        >
          <LineBadge :line="m.line" />
          <span
            >{{ m.origin?.name }} {{ hhmm(m.dep?.planned) }} → {{ m.destination?.name }}
            {{ hhmm(m.arr?.planned) }}</span
          >
        </RouterLink>
      </li>
    </ul>

    <template v-if="trip">
      <p v-if="fromTimetable" class="muted m-0 mb-1 text-xs">{{ $t("trip.fromTimetable") }}</p>
      <div class="flex flex-wrap items-center gap-2">
        <LineBadge :line="trip.line" />
        <span v-if="trainName !== trip.line.name" class="text-sm">{{ trainName }}</span>
        <h1 class="m-0 text-xl">→ {{ trip.direction }}</h1>
        <span class="muted text-sm"
          >{{ trip.line.categoryLong
          }}<template v-if="trip.line.operator"> · {{ trip.line.operator }}</template></span
        >
        <span class="ml-auto flex items-center gap-1 text-sm">
          <button
            class="btn"
            :aria-label="$t('bf.prevDay')"
            v-tip="$t('bf.prevDay')"
            @click="goDay(-1)"
          >
            ‹
          </button>
          <span class="mono">{{ tripDate }}</span>
          <button
            class="btn"
            :aria-label="$t('bf.nextDay')"
            v-tip="$t('bf.nextDay')"
            @click="goDay(1)"
          >
            ›
          </button>
          <RouterLink :to="`/trains?q=${encodeURIComponent(trainName)}`" class="btn">{{
            $t("nav.trains")
          }}</RouterLink>
          <RouterLink
            v-if="inAustria && !fromTimetable"
            :to="{
              path: `/buchfahrplan/${trainSlug(trainName)}`,
              query: tripDate ? { d: tripDate } : {},
            }"
            class="btn"
            v-tip="$t('bfp.trainTip')"
            >{{ $t("bfp.title") }}</RouterLink
          >
        </span>
      </div>
      <p v-if="trip.runningDays" class="muted my-1 text-xs">
        {{ $t("trip.runningDays") }}: {{ trip.runningDays }}
      </p>
      <Remarks :remarks="trip.remarks" class="my-2" />
      <TrainParts :trip="trip" class="card my-2 p-2" />
      <TrainWorkings :name="trainName" :date="tripDate" :country="land" class="card my-2 p-2" />
      <TrainPunctuality
        v-if="inAustria && tripDate"
        :nr="trip.line.trainNumber ?? trip.line.number"
        :name="trainName"
        :day="tripDate"
        class="card my-2 p-2"
      />

      <div class="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div class="card p-3">
          <h2 class="muted m-0 mb-1 text-xs uppercase">{{ $t("trip.delayProfile") }}</h2>
          <DelaySparkline v-if="!fromTimetable" :stops="trip.stopovers" />
          <TripStops :trip="trip" :now="now" class="mt-2" />
        </div>
        <MapView
          :lines="lines"
          :points="points"
          height="560px"
          @click-point="(sid) => router.push(`/station/${sid}`)"
        />
      </div>
    </template>
  </section>
</template>
