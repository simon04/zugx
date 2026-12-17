<script setup lang="ts">
// Planning panel "Trasse" (docs/planning-features.md, path search): an extra train between two
// stations of the sheet at the next departure without conflicts (lib/bf-path.ts), drawn dashed
// in the chart. A sketch, not a path order.
import type { CorridorStation } from "@zugx/netz";
import { computed } from "vue";
import { hhmm } from "../lib/bf-table.ts";
import type { PathResult } from "../lib/bf-path.ts";

export interface PathForm {
  from: number;
  to: number;
  cat: string;
  /** "HH:MM" */
  dep: string;
  allStops: boolean;
  supplement: number;
}

const props = defineProps<{
  stations: CorridorStation[];
  /** station indexes of the shown section, display order */
  choices: number[];
  cats: string[];
  result: PathResult | undefined;
  /** the search ran (a result or none) */
  searched: boolean;
  maxShift: number;
}>();
const form = defineModel<PathForm>("form", { required: true });
const set = <K extends keyof PathForm>(k: K, v: PathForm[K]) =>
  (form.value = { ...form.value, [k]: v });
const clock = (m: number) => hhmm(Math.round(m));
const name = (i: number) => props.stations[i]?.name ?? "";

/** stops of the path: start, stops, end (passes left out) */
const stops = computed(() => {
  const r = props.result;
  if (!r) return [];
  const waits = new Map(r.waits);
  return r.train.pts
    .filter(([i, a, d], k, all) => k === 0 || k === all.length - 1 || a !== d || waits.has(i))
    .map(([i, a, d]) => ({ i, a, d, wait: waits.get(i) }));
});
</script>

<template>
  <section class="card bf-plan mt-2 p-2 text-xs">
    <div class="mb-2 flex flex-wrap items-center gap-2">
      <strong>{{ $t("bf.path.title") }}</strong>
      <label class="flex items-center gap-1">
        {{ $t("bf.path.from") }}
        <select
          class="input py-0"
          :value="form.from"
          @change="set('from', Number(($event.target as HTMLSelectElement).value))"
        >
          <option v-for="i in choices" :key="i" :value="i">{{ name(i) }}</option>
        </select>
      </label>
      <label class="flex items-center gap-1">
        {{ $t("bf.path.to") }}
        <select
          class="input py-0"
          :value="form.to"
          @change="set('to', Number(($event.target as HTMLSelectElement).value))"
        >
          <option v-for="i in choices" :key="i" :value="i">{{ name(i) }}</option>
        </select>
      </label>
      <label class="flex items-center gap-1">
        {{ $t("bf.path.cat") }}
        <select
          class="input py-0"
          :value="form.cat"
          @change="set('cat', ($event.target as HTMLSelectElement).value)"
        >
          <option v-for="c in cats" :key="c" :value="c">{{ c }}</option>
        </select>
      </label>
      <label class="flex items-center gap-1">
        {{ $t("bf.path.earliest") }}
        <input
          type="time"
          class="input py-0"
          :value="form.dep"
          @change="set('dep', ($event.target as HTMLInputElement).value || form.dep)"
        />
      </label>
      <label class="flex items-center gap-1">
        <input
          type="checkbox"
          :checked="form.allStops"
          @change="set('allStops', ($event.target as HTMLInputElement).checked)"
        />
        {{ $t("bf.path.allStops") }}
      </label>
      <label class="flex items-center gap-1" v-tip="$t('bf.path.supplementTip')">
        {{ $t("bf.path.supplement") }}
        <input
          type="number"
          class="input w-14 py-0"
          min="0"
          max="50"
          step="1"
          :value="form.supplement"
          @change="
            set('supplement', Math.max(0, Number(($event.target as HTMLInputElement).value) || 0))
          "
        />
        %
      </label>
    </div>
    <p v-if="form.from === form.to" class="muted">{{ $t("bf.path.pick") }}</p>
    <template v-else-if="result">
      <p class="mb-1">
        {{
          $t("bf.path.found", {
            dep: clock(result.train.pts[0]![2]!),
            arr: clock(result.train.pts.at(-1)![1]!),
            min: Math.round(result.runTime),
          })
        }}
        <span v-if="result.shift" class="muted">
          · {{ $t("bf.path.shift", { n: result.shift }) }}</span
        >
        <span v-if="result.waits.length" class="muted">
          ·
          {{
            $t("bf.path.crossings", {
              list: result.waits.map(([i, w]) => `${name(i)} ${w}′`).join(", "),
            })
          }}</span
        >
      </p>
      <table class="dense w-auto">
        <tbody>
          <tr v-for="s in stops" :key="s.i">
            <td>{{ name(s.i) }}</td>
            <td class="mono text-right">{{ s.a !== null ? clock(s.a) : "" }}</td>
            <td class="mono text-right">{{ s.d !== null ? clock(s.d) : "" }}</td>
            <td class="muted">{{ s.wait ? $t("bf.path.waitFor", { n: s.wait }) : "" }}</td>
          </tr>
        </tbody>
      </table>
    </template>
    <p v-else-if="searched" class="bad">{{ $t("bf.path.none", { h: maxShift / 60 }) }}</p>
    <p class="muted mt-1">{{ $t("bf.path.note") }}</p>
  </section>
</template>
