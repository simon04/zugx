<script setup lang="ts">
// A Knotenuhr (lib/node-clock.ts): the ring is one hour, a train an arc from its arrival (○) to its
// departure (●), its line beside the minute it leaves (or ends) at. `mini`: only ticks, arrivals
// inside and departures outside the ring.
import { computed } from "vue";
import { lanes, minuteOf, type ClockTrain } from "../lib/node-clock.ts";
import { categoryColor } from "../lib/products.ts";

const props = defineProps<{ trains: ClockTrain[]; mini?: boolean; label?: string; now?: number }>();
/** index of the train pointed at (here or in the list beside) */
const active = defineModel<number>("active");
const emit = defineEmits<{ open: [index: number] }>();

const C = 340;
const R = 200;
const angle = (m: number) => (m / 60) * 2 * Math.PI - Math.PI / 2;
const at = (m: number, r: number, c = C) =>
  [c + r * Math.cos(angle(m)), c + r * Math.sin(angle(m))] as [number, number];
const pt = (m: number, r: number) =>
  at(m, r)
    .map((x) => x.toFixed(1))
    .join(" ");

const max = computed(() => Math.max(1, ...props.trains.map((t) => t.n)));
const arcs = computed(() => {
  if (props.mini) return [];
  const lane = lanes(props.trains);
  const step = Math.min(11, (R - 60) / (Math.max(0, ...lane) + 1));
  return props.trains.map((t, i) => {
    const r = R - 9 - lane[i]! * step;
    const len = t.arr !== null && t.dep !== null ? Math.min(59, t.dep - t.arr) : 0;
    const from = minuteOf(t) - len;
    return {
      color: categoryColor(t.cat, t.nr),
      opacity: 0.3 + 0.7 * (t.n / max.value),
      dot: Math.max(1.5, Math.min(4, step * 0.38)),
      path: len ? `M${pt(from, r)}A${r} ${r} 0 ${len > 30 ? 1 : 0} 1 ${pt(from + len, r)}` : "",
      arr: t.arr === null ? undefined : at(from, r),
      dep: t.dep === null ? undefined : at(t.dep, r),
    };
  });
});

/** the lines beside each minute, along the radius: at most three, then "+2" */
const labels = computed(() => {
  if (props.mini) return [];
  const byMin = Map.groupBy(props.trains, (t) => ((minuteOf(t) % 60) + 60) % 60);
  return [...byMin].map(([m, ts]) => {
    const lines = [...new Map(ts.map((t) => [t.line, t])).values()].sort((a, b) => b.n - a.n);
    const left = m > 30;
    const shown = lines.slice(0, 3).map((t) => ({
      text: t.dep === null ? `(${t.line})` : t.line,
      color: categoryColor(t.cat, t.nr),
    }));
    if (lines.length > 3) shown.push({ text: `+${lines.length - 3}`, color: "var(--muted)" });
    const [x, y] = at(m, R + 24);
    return {
      m,
      parts: left ? shown.reverse() : shown,
      anchor: left ? "end" : "start",
      transform: `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${m * 6 - (left ? 270 : 90)})`,
    };
  });
});

/** small clock: ticks stacked per minute */
const ticks = computed(() => {
  if (!props.mini) return [];
  const n = new Map<string, number>();
  const tick = (t: ClockTrain, m: number, dir: 1 | -1) => {
    const k = `${((m % 60) + 60) % 60}|${dir}`;
    const i = n.get(k) ?? 0;
    n.set(k, i + 1);
    const [a, b] = [at(m, 24 + dir * (2 + i * 3), 34), at(m, 24 + dir * (4.2 + i * 3), 34)];
    return { x1: a[0], y1: a[1], x2: b[0], y2: b[1], color: categoryColor(t.cat, t.nr) };
  };
  return props.trains.flatMap((t) => [
    ...(t.arr === null ? [] : [tick(t, t.arr, -1)]),
    ...(t.dep === null ? [] : [tick(t, t.dep, 1)]),
  ]);
});
</script>

<template>
  <svg v-if="mini" viewBox="0 0 68 68" class="block w-full" aria-hidden="true">
    <circle cx="34" cy="34" r="24" fill="none" stroke="currentColor" stroke-opacity="0.3" />
    <line
      v-for="(k, i) in ticks"
      :key="i"
      :x1="k.x1"
      :y1="k.y1"
      :x2="k.x2"
      :y2="k.y2"
      :stroke="k.color"
      stroke-width="1.8"
    />
    <text x="34" y="38" text-anchor="middle" font-size="12" font-weight="600" fill="currentColor">
      {{ label }}
    </text>
  </svg>
  <svg
    v-else
    viewBox="-40 -40 760 760"
    class="node-clock block w-full"
    role="img"
    :aria-label="label"
  >
    <circle :cx="C" :cy="C" :r="R" fill="none" stroke="currentColor" stroke-opacity="0.4" />
    <g stroke="currentColor">
      <line
        v-for="m in 60"
        :key="m"
        :x1="at(m, R)[0]"
        :y1="at(m, R)[1]"
        :x2="at(m, R + (m % 5 ? 3 : 7))[0]"
        :y2="at(m, R + (m % 5 ? 3 : 7))[1]"
        :stroke-opacity="m % 5 ? 0.3 : 0.7"
      />
      <!-- the quarters a node is at -->
      <line
        v-for="m in [0, 15, 30, 45]"
        :key="`q${m}`"
        :x1="at(m, 40)[0]"
        :y1="at(m, 40)[1]"
        :x2="at(m, R)[0]"
        :y2="at(m, R)[1]"
        stroke-opacity="0.15"
      />
    </g>
    <g class="mono" font-size="9" fill="var(--muted)" text-anchor="middle">
      <text v-for="m in 12" :key="m" :x="at(m * 5, R + 15)[0]" :y="at(m * 5, R + 15)[1] + 3">
        {{ String((m * 5) % 60).padStart(2, "0") }}
      </text>
    </g>
    <line
      v-if="now !== undefined"
      :x1="at(now, 40)[0]"
      :y1="at(now, 40)[1]"
      :x2="at(now, R)[0]"
      :y2="at(now, R)[1]"
      stroke="var(--bad)"
    />
    <text
      :x="C"
      :y="C + 6"
      text-anchor="middle"
      font-size="18"
      font-weight="600"
      fill="currentColor"
    >
      {{ label }}
    </text>
    <g
      v-for="(a, i) in arcs"
      :key="i"
      class="train"
      :opacity="active === undefined ? a.opacity : active === i ? 1 : 0.15"
      @pointerenter="active = i"
      @pointerleave="active = undefined"
      @click="emit('open', i)"
    >
      <path v-if="a.path" :d="a.path" fill="none" stroke="transparent" stroke-width="10" />
      <path v-if="a.path" :d="a.path" fill="none" :stroke="a.color" :stroke-width="a.dot" />
      <circle
        v-if="a.arr"
        :cx="a.arr[0]"
        :cy="a.arr[1]"
        :r="a.dot"
        fill="var(--bg)"
        :stroke="a.color"
        stroke-width="1.5"
      />
      <circle v-if="a.dep" :cx="a.dep[0]" :cy="a.dep[1]" :r="a.dot + 0.6" :fill="a.color" />
    </g>
    <text
      v-for="l in labels"
      :key="l.m"
      :transform="l.transform"
      :text-anchor="l.anchor"
      class="lines"
      dominant-baseline="central"
      font-weight="600"
    >
      <template v-for="(p, k) in l.parts" :key="k"
        ><tspan v-if="k" fill="var(--muted)">{{ " · " }}</tspan
        ><tspan :fill="p.color">{{ p.text }}</tspan></template
      >
    </text>
  </svg>
</template>

<style scoped>
.train {
  cursor: pointer;
}
.lines {
  font-size: 10.5px;
}
/* the drawing is scaled down to a phone's width */
@media (max-width: 640px) {
  .lines {
    font-size: 15px;
  }
}
</style>
