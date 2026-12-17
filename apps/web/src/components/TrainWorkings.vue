<script setup lang="ts">
// Box "Umlauf": the train this one's vehicle comes from and continues as on the day (timetable
// data: block_id, else matched at the terminus; see lib/workings.ts).
import { ref, watch } from "vue";
import { trainSlug } from "../lib/url.ts";
import { trainWorkings, type WorkingLink } from "../lib/workings.ts";

const props = defineProps<{ name: string; date: string }>();
const links = ref<WorkingLink[]>([]);
watch(
  () => [props.name, props.date],
  async ([name, date]) => {
    links.value = name && date ? await trainWorkings(name, date).catch(() => []) : [];
  },
  { immediate: true },
);
const hhmm = (m: number) =>
  `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
</script>

<template>
  <section v-if="links.length" class="text-xs" :aria-label="$t('trip.workings')">
    <h2 class="muted m-0 mb-1 text-xs uppercase">{{ $t("trip.workings") }}</h2>
    <ul class="m-0 list-none p-0">
      <li v-for="l in links" :key="`${l.kind}${l.train}`" class="py-0.5">
        <span class="muted">{{ $t(l.kind === -1 ? "trip.comesFrom" : "trip.continuesAs") }}</span>
        {{ " " }}
        <RouterLink
          :to="{ path: `/train/${trainSlug(l.train)}`, query: { d: date } }"
          class="mono"
          >{{ l.train }}</RouterLink
        >
        <span class="muted">
          · {{ l.station }}
          {{ l.kind === -1 ? hhmm(l.arr) : hhmm(l.dep) }}
          ({{ l.dep - l.arr }}′)</span
        >
        <span v-if="l.inferred" class="muted" v-tip="$t('trip.workingInferredTip')"> *</span>
      </li>
    </ul>
  </section>
</template>
