<script setup lang="ts">
// Box "Pünktlichkeit" on the train page: how late this train number usually is at its last point
// in Austria (ÖBB-Infrastruktur open data, see lib/punctuality.ts). Hidden without statistics.
import { computed, shallowRef, watch } from "vue";
import PunctualityCurve from "./PunctualityCurve.vue";
import { useI18n } from "../i18n/index.ts";
import { fmtSignedDelay } from "../lib/delay.ts";
import { punctualityOf, type Punctuality } from "../lib/punctuality.ts";

const props = defineProps<{ nr: string; name: string; day: string }>();
const { locale } = useI18n();

const stats = shallowRef<Punctuality>();
watch(
  () => [props.nr, props.day] as const,
  async ([nr, day]) => {
    const p = await punctualityOf(nr, day).catch(() => undefined);
    // another train was opened meanwhile
    if (nr === props.nr && day === props.day) stats.value = p;
  },
  { immediate: true },
);

const cls = computed(() => {
  const s = stats.value?.onTime ?? 0;
  return s >= 85 ? "text-[var(--good)]" : s >= 65 ? "text-[var(--warn)]" : "text-[var(--bad)]";
});
const date = (iso: string) =>
  Temporal.PlainDate.from(iso).toLocaleString(locale.value, { dateStyle: "medium" });
</script>

<template>
  <section v-if="stats" class="text-xs" :aria-label="$t('trip.punctuality.title')">
    <h2 class="muted m-0 mb-1 text-xs uppercase">{{ $t("trip.punctuality.title") }}</h2>
    <p class="m-0 text-sm">
      <strong :class="cls"
        ><abbr v-tip="$t('trip.punctuality.onTimeTip')">{{
          $t("trip.punctuality.onTime", { share: stats.onTime })
        }}</abbr></strong
      >
      · {{ $t("trip.punctuality.typical", { delay: fmtSignedDelay(stats.median) }) }} ·
      {{ $t("trip.punctuality.p90", { delay: fmtSignedDelay(stats.p90) }) }}
      <template v-if="stats.cancelled">
        ·
        {{
          $t("trip.punctuality.cancelled", {
            n: stats.cancelled,
            total: stats.runs + stats.cancelled,
          })
        }}</template
      >
    </p>
    <PunctualityCurve :name="name" :curve="stats.curve" :all="stats.allCurve" class="my-2" />
    <p class="muted m-0 mt-1">
      {{
        $t("trip.punctuality.basis", {
          runs: stats.runs,
          from: date(stats.from),
          to: date(stats.to),
          year: stats.year,
        })
      }}
      · {{ $t("common.dataSource") }}:
      <a href="http://infrastruktur.oebb.at/de/" target="_blank" rel="noopener"
        >ÖBB-Infrastruktur AG</a
      >
    </p>
  </section>
</template>
