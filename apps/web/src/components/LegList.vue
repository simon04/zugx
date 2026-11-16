<script setup lang="ts">
// Vertical leg list for one journey: legs, transfers, collapsible stopovers.
import type { Journey, Leg } from "@zugx/hafas";
import { computed, ref } from "vue";
import { fmtDuration, ms } from "../lib/format.ts";
import { neededChange, useChangeTimes } from "../lib/station-infra.ts";
import EventTime from "./EventTime.vue";
import LineBadge from "./LineBadge.vue";
import { countryOfStation, trainLink } from "../lib/country.ts";
import Platform from "./Platform.vue";
import Remarks from "./Remarks.vue";

const props = defineProps<{ journey: Journey }>();
const emit = defineEmits<{ missed: [leg: Leg, index: number] }>();
const openStops = ref(new Set<number>());

function toggle(i: number) {
  const s = new Set(openStops.value);
  if (s.has(i)) s.delete(i);
  else s.add(i);
  openStops.value = s;
}

useChangeTimes();

/** HAFAS also gives a change within a station as a "walk" from the station to itself */
const isChangeWalk = (i: number) => {
  const [a, l, b] = [props.journey.legs[i - 1], props.journey.legs[i], props.journey.legs[i + 1]];
  return (
    !!l &&
    l.kind !== "journey" &&
    l.origin.id === l.destination.id &&
    a?.kind === "journey" &&
    b?.kind === "journey"
  );
};

/**
 * the change before leg i from the train before it: minutes, and how many it needs, between the two
 * platforms or for the walk to another station
 */
const changes = computed(() =>
  props.journey.legs.map((cur, i, legs) => {
    const before = legs.slice(0, i);
    const prev = before.findLast((l) => l.kind === "journey");
    if (cur.kind !== "journey" || !prev) return undefined;
    const min = Math.round(
      (ms(cur.dep.actual ?? cur.dep.planned) - ms(prev.arr.actual ?? prev.arr.planned)) / 60_000,
    );
    const walk = before
      .slice(before.lastIndexOf(prev) + 1)
      .reduce((n, l) => n + (l.duration ?? 0), 0);
    const needed =
      prev.destination.id === cur.origin.id
        ? neededChange(prev, cur)
        : walk || neededChange(prev, cur);
    return { min, needed, tight: min < needed, broken: min < 0 };
  }),
);
</script>

<template>
  <ol class="m-0 list-none p-0">
    <li v-for="(l, i) in journey.legs" :key="i" class="relative">
      <div v-if="changes[i]" class="muted my-1 pl-24 text-xs">
        <span
          :class="
            changes[i]!.broken ? 'text-[var(--bad)]' : changes[i]!.tight ? 'text-[var(--warn)]' : ''
          "
        >
          ⇄ {{ $t("journeys.transfer", { min: changes[i]!.min }) }}
          <span v-if="changes[i]!.tight" v-tip="$t('journeys.tightTip')">
            · {{ $t("journeys.tight", { min: changes[i]!.needed }) }}</span
          >
        </span>
        <button class="btn ml-2 py-0 text-[0.6875rem]" @click="emit('missed', l, i)">
          {{ $t("journeys.missed") }}
        </button>
      </div>
      <!-- a change within the station is shown with the next train -->
      <template v-if="isChangeWalk(i)" />
      <div v-else-if="l.kind !== 'journey'" class="muted my-1 pl-24 text-xs">
        🚶 {{ $t("journeys.walk", { min: l.duration ?? 0 }) }} · {{ l.origin.name }}
        <template v-if="l.destination.id !== l.origin.id"> → {{ l.destination.name }}</template>
      </div>
      <div
        v-else
        class="grid grid-cols-[5.5rem_1fr_auto] gap-x-2 border-l-4 py-1 pl-2"
        :style="{ borderColor: 'var(--line)' }"
      >
        <EventTime :ev="l.dep" show-actual />
        <RouterLink :to="`/station/${l.origin.id}`" class="font-medium text-[var(--fg)]">{{
          l.origin.name
        }}</RouterLink>
        <span class="text-right text-xs"><Platform :ev="l.dep" /></span>

        <span />
        <div class="py-1">
          <RouterLink
            v-if="l.journeyId"
            :to="`/train/${encodeURIComponent(l.journeyId)}`"
            class="no-underline"
          >
            <LineBadge :line="l.line" />
          </RouterLink>
          <!-- timetable search (Live off): no HAFAS journey id, the train page by name and day -->
          <RouterLink
            v-else-if="l.line"
            :to="
              trainLink(l.line.name, l.dep.planned.slice(0, 10), countryOfStation(l.origin.id), [
                l.origin.id,
                l.destination.id,
              ])
            "
            class="no-underline"
          >
            <LineBadge :line="l.line" />
          </RouterLink>
          <span v-if="l.direction" class="ml-2 text-sm">→ {{ l.direction }}</span>
          <span class="muted ml-2 text-xs">{{
            fmtDuration(Math.round((ms(l.arr.planned) - ms(l.dep.planned)) / 60000))
          }}</span>
          <span v-if="l.line?.operator" class="muted ml-2 text-xs hide-sm">{{
            l.line.operator
          }}</span>
          <button
            v-if="(l.stopovers?.length ?? 0) > 2"
            class="btn ml-2 py-0 text-[0.6875rem]"
            @click="toggle(i)"
          >
            {{ $t("journeys.stops", { n: (l.stopovers?.length ?? 2) - 2 }) }}
            {{ openStops.has(i) ? "▴" : "▾" }}
          </button>
          <ol v-if="openStops.has(i)" class="m-0 mt-1 list-none p-0 text-xs">
            <li
              v-for="(s, k) in l.stopovers?.slice(1, -1)"
              :key="k"
              class="flex gap-2"
              :class="s.cancelled && 'line-through muted'"
            >
              <EventTime :ev="s.dep ?? s.arr" class="w-14" />
              <RouterLink :to="`/station/${s.stop.id}`" class="text-[var(--fg)]">{{
                s.stop.name
              }}</RouterLink>
              <span class="ml-auto"><Platform :ev="s.dep ?? s.arr" /></span>
            </li>
          </ol>
          <Remarks :remarks="l.remarks" compact />
        </div>
        <span />

        <EventTime :ev="l.arr" show-actual />
        <RouterLink :to="`/station/${l.destination.id}`" class="font-medium text-[var(--fg)]">{{
          l.destination.name
        }}</RouterLink>
        <span class="text-right text-xs"><Platform :ev="l.arr" /></span>
      </div>
    </li>
  </ol>
</template>
