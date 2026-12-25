<script setup lang="ts">
// Cumulative distribution of a train's delays: x = minutes, y = share of the runs less than that
// late; all trains together in grey for comparison. The limit of "late" (5:30) is marked. Pointer or
// arrow keys read the values off; as a table for screen readers.
import { useElementSize } from "@vueuse/core";
import { computed, ref } from "vue";
import { LATE_MIN, type CurvePoint } from "../lib/punctuality.ts";

const props = defineProps<{ name: string; curve: CurvePoint[]; all: CurvePoint[] }>();

const box = ref<HTMLElement>();
const { width } = useElementSize(box);
const H = 150;
const M = { l: 38, r: 12, t: 14, b: 18 };
const w = computed(() => Math.max(200, width.value));

/** the axis ends where 19 of 20 runs of the train are in */
const max = computed(() => {
  const end = props.curve.find(([m, s]) => m >= 15 && s >= 95)?.[0];
  return end ?? props.curve.at(-1)![0];
});
const points = computed(() => props.curve.filter(([m]) => m <= max.value));
const x = (m: number) => M.l + (m / max.value) * (w.value - M.l - M.r);
const y = (s: number) => H - M.b - (s / 100) * (H - M.t - M.b);
const path = (c: CurvePoint[]) =>
  c
    .filter(([m]) => m <= max.value)
    .map(([m, s], i) => `${i ? "L" : "M"}${x(m).toFixed(1)},${y(s).toFixed(1)}`)
    .join("");
const ticks = computed(() => {
  const step = [5, 10, 20, 30].find((s) => (max.value / s) * 34 < w.value - M.l - M.r) ?? 60;
  return Array.from({ length: Math.floor(max.value / step) + 1 }, (_, i) => i * step);
});

const at = ref<number>();
const cur = computed(() => (at.value === undefined ? undefined : points.value[at.value]));
const allShare = computed(() => props.all.find(([m]) => m === cur.value?.[0])?.[1]);
function move(e: PointerEvent) {
  const px = e.clientX - (e.currentTarget as Element).getBoundingClientRect().left;
  let best = 0;
  points.value.forEach(([m], i) => {
    if (Math.abs(x(m) - px) < Math.abs(x(points.value[best]![0]) - px)) best = i;
  });
  at.value = best;
}
const limit = computed(() => points.value.findIndex(([m]) => m === LATE_MIN));
function step(d: number) {
  const i = (at.value ?? limit.value - d) + d;
  at.value = Math.min(points.value.length - 1, Math.max(0, i));
}
const minutes = (m: number) => (m === LATE_MIN ? "5:30" : `${m}′`);
</script>

<template>
  <figure class="m-0 max-w-2xl">
    <figcaption class="flex flex-wrap items-baseline gap-x-3">
      <span>{{ $t("trip.punctuality.curve") }}</span>
      <span class="whitespace-nowrap"><span class="key" aria-hidden="true" /> {{ name }}</span>
      <span class="muted whitespace-nowrap"
        ><span class="key all" aria-hidden="true" /> {{ $t("trip.punctuality.all") }}</span
      >
    </figcaption>
    <div ref="box" class="relative mt-1">
      <svg
        :width="w"
        :height="H"
        class="block"
        role="img"
        tabindex="0"
        :aria-label="`${$t('trip.punctuality.curve')} ${name}`"
        @pointermove="move"
        @pointerdown="move"
        @pointerleave="at = undefined"
        @blur="at = undefined"
        @keydown.left.stop.prevent="step(-1)"
        @keydown.right.stop.prevent="step(1)"
      >
        <g v-for="s in [0, 25, 50, 75, 100]" :key="s">
          <line :x1="M.l" :x2="w - M.r" :y1="y(s)" :y2="y(s)" class="grid" />
          <text :x="M.l - 5" :y="y(s) + 3" text-anchor="end">{{ s }} %</text>
        </g>
        <text v-for="t in ticks" :key="t" :x="x(t)" :y="H - 4" text-anchor="middle">{{ t }}′</text>
        <line :x1="x(LATE_MIN)" :x2="x(LATE_MIN)" :y1="M.t" :y2="H - M.b" class="limit" />
        <text :x="x(LATE_MIN)" :y="M.t - 4" text-anchor="middle">5:30</text>
        <path :d="path(all)" class="curve all" />
        <path :d="path(curve)" class="curve" />
        <template v-if="cur">
          <line :x1="x(cur[0])" :x2="x(cur[0])" :y1="M.t" :y2="H - M.b" class="cross" />
          <circle
            v-if="allShare !== undefined"
            :cx="x(cur[0])"
            :cy="y(allShare)"
            r="4"
            class="all"
          />
          <circle :cx="x(cur[0])" :cy="y(cur[1])" r="4" />
        </template>
        <circle v-else-if="limit >= 0" :cx="x(LATE_MIN)" :cy="y(points[limit]![1])" r="4" />
      </svg>
      <div
        v-if="cur"
        class="readout card"
        :style="
          x(cur[0]) > w / 2 ? { right: `${w - x(cur[0]) + 10}px` } : { left: `${x(cur[0]) + 10}px` }
        "
        aria-live="polite"
      >
        <div class="muted">&lt; {{ minutes(cur[0]) }}</div>
        <div>
          <span class="key" aria-hidden="true" /> <strong>{{ cur[1] }} %</strong> {{ name }}
        </div>
        <div v-if="allShare !== undefined">
          <span class="key all" aria-hidden="true" /> <strong>{{ allShare }} %</strong>
          {{ $t("trip.punctuality.all") }}
        </div>
      </div>
    </div>
    <p class="muted m-0 text-right">
      <abbr v-tip="$t('trip.punctuality.lateTip')">{{ $t("trip.punctuality.delay") }}</abbr> (min)
    </p>
    <table class="sr-only">
      <caption>
        {{ $t("trip.punctuality.curve") }}
      </caption>
      <thead>
        <tr>
          <th scope="col">{{ $t("trip.punctuality.delay") }}</th>
          <th scope="col">{{ name }}</th>
          <th scope="col">{{ $t("trip.punctuality.all") }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="([m, s], i) in curve" :key="m">
          <th scope="row">&lt; {{ minutes(m) }}</th>
          <td>{{ s }} %</td>
          <td>{{ all[i]?.[1] }} %</td>
        </tr>
      </tbody>
    </table>
  </figure>
</template>

<style scoped>
svg {
  touch-action: pan-y;
}
svg:focus-visible {
  outline-offset: -2px;
}
text {
  fill: var(--muted);
  font-size: 11px;
}
.grid {
  stroke: var(--line);
}
.limit,
.cross {
  stroke: var(--muted);
}
.limit {
  stroke-dasharray: 3 3;
}
.curve {
  fill: none;
  stroke: var(--link);
  stroke-width: 2;
  stroke-linejoin: round;
}
.curve.all {
  stroke: var(--muted);
  stroke-width: 1.5;
}
circle {
  fill: var(--link);
  stroke: var(--bg);
  stroke-width: 2;
}
circle.all {
  fill: var(--muted);
}
.key {
  display: inline-block;
  width: 1rem;
  border-top: 2px solid var(--link);
  vertical-align: middle;
}
.key.all {
  border-color: var(--muted);
}
.readout {
  position: absolute;
  bottom: 1.6rem;
  padding: 0.25rem 0.5rem;
  pointer-events: none;
  white-space: nowrap;
}
</style>
