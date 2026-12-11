<script setup lang="ts">
// Station page: access, facilities, platforms, change time and park and ride of an Austrian
// station (ÖBB-Infrastruktur open data, lib/station-infra.ts). Hidden where there is no data.
import type { ChangeTimes, StationFacilities } from "@zugx/stations";
import { useLocalStorage } from "@vueuse/core";
import { computed, shallowRef, watch } from "vue";
import { facilitiesOf, loadChangeTimes } from "../lib/station-infra.ts";

const props = defineProps<{ id: string }>();
const f = shallowRef<StationFacilities>();
const change = shallowRef<ChangeTimes>();
watch(
  () => props.id,
  async (id) => {
    const [a, t] = await Promise.all([facilitiesOf(id), loadChangeTimes()]).catch(
      () => [undefined, {}] as [undefined, Record<string, ChangeTimes>],
    );
    if (id !== props.id) return; // another station was opened meanwhile
    f.value = a;
    change.value = t[id];
  },
  { immediate: true },
);

// open by default except on phones, where it would push the departures down; remembered
const open = useLocalStorage("zugx:station-infra", matchMedia("(min-width: 640px)").matches, {
  serializer: { read: (v) => v === "1", write: (v) => (v ? "1" : "0") },
});

const COLOR = { yes: "var(--good)", partial: "var(--warn)", no: "var(--bad)" } as const;

/** change times, shortest to longest: "3–7" */
const range = computed(() => {
  if (!change.value) return "";
  const [usual, ...pairs] = change.value;
  const all = [usual, ...(pairs as string[]).map((p) => Number(p.split(":")[1]))];
  const [min, max] = [Math.min(...all), Math.max(...all)];
  return min === max ? `${min}` : `${min}–${max}`;
});
</script>

<template>
  <details
    v-if="f"
    class="my-2 text-xs"
    :open="open"
    @toggle="open = ($event.target as HTMLDetailsElement).open"
  >
    <summary class="muted cursor-pointer py-1 select-none">{{ $t("board.infra.title") }}</summary>
    <ul class="card m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-2">
      <li v-if="f.wheelchair">
        <span aria-hidden="true">♿ </span>
        <span :style="{ color: COLOR[f.wheelchair] }" v-tip="$t('board.infra.accessTip')">{{
          $t(`board.infra.wheelchair.${f.wheelchair}`)
        }}</span>
      </li>
      <li v-if="f.mobility">
        <span :style="{ color: COLOR[f.mobility] }" v-tip="$t('board.infra.accessTip')">{{
          $t(`board.infra.mobility.${f.mobility}`)
        }}</span>
      </li>
      <li v-if="f.has">
        {{ f.has.map((x) => $t(`board.infra.has.${x}`)).join(" · ") }}
      </li>
      <li v-if="f.platforms">
        <span class="muted">{{ $t("board.infra.platforms") }}</span> {{ f.platforms.join(", ") }}
      </li>
      <li v-if="range" v-tip="$t('board.infra.changeTip')">
        <span class="muted">{{ $t("board.infra.change") }}</span> {{ range }} min
      </li>
      <li v-if="f.parking">
        <span class="muted">{{ $t("board.infra.parking") }}</span> {{ f.parking }}
        <template v-if="f.parkingDisabled">
          · {{ $t("board.infra.parkingDisabled", { n: f.parkingDisabled }) }}</template
        >
        <template v-if="f.parkingCharging">
          · {{ $t("board.infra.parkingCharging", { n: f.parkingCharging }) }}</template
        >
      </li>
      <li class="muted">
        {{ $t("common.dataSource") }}:
        <a href="http://infrastruktur.oebb.at/de/" target="_blank" rel="noopener"
          >ÖBB-Infrastruktur AG</a
        >
        <template v-if="f.code">
          · {{ $t("board.infra.code") }} <span class="mono">{{ f.code }}</span></template
        >
      </li>
    </ul>
  </details>
</template>
