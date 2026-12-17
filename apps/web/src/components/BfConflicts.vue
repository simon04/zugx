<script setup lang="ts">
// Planning panel "Konflikte" (docs/planning-ideas.md, conflict list): what the planning models
// find wrong in the time window, red and yellow, with a sensitivity level (lib/bf-conflicts.ts).
// Hovering a train highlights it in the chart.
import type { CorridorStation, CorridorTrain } from "@zugx/netz";
import { computed } from "vue";
import LineBadge from "./LineBadge.vue";
import type { ConflictItem, Sensitivity } from "../lib/bf-conflicts.ts";
import { hhmm } from "../lib/bf-table.ts";

const props = defineProps<{
  stations: CorridorStation[];
  items: ConflictItem[];
  /** trains in the window */
  total: number;
  hover?: CorridorTrain;
}>();
const sensitivity = defineModel<Sensitivity>("sensitivity", { required: true });
const emit = defineEmits<{ hover: [t: CorridorTrain | undefined] }>();

const LEVELS: Sensitivity[] = ["high", "medium", "low"];
const MAX = 300;
const summary = computed(() => ({
  red: props.items.filter((x) => x.sev === "red").length,
  yellow: props.items.filter((x) => x.sev === "yellow").length,
  n: new Set(props.items.flatMap((x) => x.trains)).size,
  m: props.total,
}));
/** the stations at (or just inside) the ends of a km range */
function where(x: ConflictItem) {
  const st = props.stations;
  if (x.i !== undefined && x.j !== undefined)
    return `${st[x.i]?.name ?? ""} – ${st[x.j]?.name ?? ""}`;
  const a = st.findLast((s) => s.km <= x.from + 0.6) ?? st[0];
  const b = st.find((s) => s.km >= x.to - 0.6) ?? st.at(-1);
  return a === b ? (a?.name ?? "") : `${a?.name ?? ""} – ${b?.name ?? ""}`;
}
const fmt = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 1 });
</script>

<template>
  <section class="card bf-plan mt-2 p-2 text-xs">
    <div class="mb-2 flex flex-wrap items-center gap-2">
      <strong>{{ $t("bf.conflicts.title") }}:</strong>
      <span>
        <span class="sev red">▲</span> {{ summary.red }} · <span class="sev yellow">▲</span>
        {{ summary.yellow }} ·
        {{ $t("bf.conflicts.trains", { n: summary.n, m: summary.m }) }}
      </span>
      <span class="ml-auto flex items-center gap-1" v-tip="$t('bf.conflicts.sensitivityTip')">
        {{ $t("bf.conflicts.sensitivity") }}
        <button
          v-for="l in LEVELS"
          :key="l"
          class="btn py-0"
          :class="sensitivity === l && 'btn-on'"
          :aria-pressed="sensitivity === l"
          @click="sensitivity = l"
        >
          {{ $t(`bf.conflicts.level.${l}`) }}
        </button>
      </span>
    </div>
    <p v-if="!items.length" class="muted m-0">{{ $t("bf.conflicts.none") }}</p>
    <div v-else class="overflow-x-auto">
      <table class="plan-table">
        <thead>
          <tr>
            <th></th>
            <th class="num">{{ $t("bf.plan.time") }}</th>
            <th>{{ $t("bf.conflicts.what") }}</th>
            <th>{{ $t("bf.plan.where") }}</th>
            <th>{{ $t("bf.conflicts.trainsCol") }}</th>
            <th class="num">{{ $t("bf.conflicts.amount") }}</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="(x, k) in items.slice(0, MAX)"
            :key="k"
            :class="hover && x.trains.includes(hover) && 'hovered'"
          >
            <td><span class="sev" :class="x.sev">▲</span></td>
            <td class="num mono">{{ hhmm(Math.round(x.time)) }}</td>
            <td v-tip="$t(`bf.conflicts.tip.${x.kind}`)">
              {{ $t(`bf.conflicts.kind.${x.kind}`) }}
            </td>
            <td>{{ where(x) }}</td>
            <td class="whitespace-nowrap">
              <span
                v-for="(t, q) in x.trains"
                :key="q"
                class="mr-1 inline-block"
                @mouseenter="emit('hover', t)"
                @mouseleave="emit('hover', undefined)"
              >
                <LineBadge :cat="t.cat" :nr="t.nr" small />
              </span>
            </td>
            <td class="num mono">
              <template v-if="x.kind === 'block' || x.kind === 'opposite'">
                {{ fmt(x.amount) }}′
                <span v-if="x.blocks! > 1" class="muted">
                  · {{ $t("bf.conflicts.blocks", { n: x.blocks }) }}</span
                >
              </template>
              <template v-else-if="x.kind === 'duplicate'">× {{ x.amount }}</template>
              <template v-else-if="x.kind === 'faster'">−{{ fmt(x.amount) }}′</template>
              <template v-else>{{ fmt(x.amount) }} %</template>
            </td>
          </tr>
        </tbody>
      </table>
      <p v-if="items.length > MAX" class="muted">
        {{ $t("bf.conflicts.more", { n: items.length - MAX }) }}
      </p>
    </div>
    <p class="muted mt-1">{{ $t("bf.conflicts.note") }}</p>
  </section>
</template>

<style scoped>
.plan-table {
  border-collapse: collapse;
}
.plan-table th,
.plan-table td {
  padding: 0.125rem 0.5rem;
  text-align: left;
  white-space: nowrap;
}
.plan-table th {
  font-weight: 600;
  border-bottom: 1px solid var(--line);
}
.plan-table .num {
  text-align: right;
}
.plan-table tbody tr:nth-child(even) {
  background: var(--bg);
}
.plan-table tbody tr.hovered {
  background: color-mix(in srgb, var(--accent) 15%, transparent);
}
.sev.red {
  color: var(--bad);
}
.sev.yellow {
  color: var(--warn);
}
</style>
