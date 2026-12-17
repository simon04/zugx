<script setup lang="ts">
// Planning panel "Sperre" (docs/planning-ideas.md, possessions): closed sections as hatched boxes
// in the chart, the trains each one hits; a full closure also blocks the path search. Kept in this
// browser per sheet (lib/bf-possession.ts).
import type { CorridorStation, CorridorTrain } from "@zugx/netz";
import { hhmm } from "../lib/bf-table.ts";
import type { Possession } from "../lib/bf-possession.ts";

const props = defineProps<{
  stations: CorridorStation[];
  /** station indexes of the shown section, display order */
  choices: number[];
  /** the trains each possession hits on the shown day (by possession id) */
  hits: Map<string, CorridorTrain[]>;
  /** the shown day, YYYY-MM-DD */
  date: string;
  /** window start, minutes (default time of a new possession) */
  t0: number;
}>();
const list = defineModel<Possession[]>("list", { required: true });
const clock = (m: number) => hhmm(Math.round(m)).padStart(5, "0");
const minutes = (v: string) => {
  const [h, m] = v.split(":").map(Number);
  return h === undefined || m === undefined || Number.isNaN(h + m) ? undefined : h * 60 + m;
};
const set = (id: string, patch: Partial<Possession>) =>
  (list.value = list.value.map((p) => (p.id === id ? { ...p, ...patch } : p)));
const remove = (id: string) => (list.value = list.value.filter((p) => p.id !== id));
function add() {
  const ch = props.choices;
  const a = ch[Math.floor((ch.length - 1) / 3)];
  const b = ch[Math.ceil(((ch.length - 1) * 2) / 3)];
  if (a === undefined || b === undefined || a === b) return;
  const start = Math.ceil(props.t0 / 60) * 60 + 60;
  list.value = [
    ...list.value,
    {
      id: Math.random().toString(36).slice(2, 8),
      from: props.stations[a]!.id,
      to: props.stations[b]!.id,
      start,
      end: start + 180,
      tracks: "all",
      date: props.date,
      label: "",
    },
  ];
}
const name = (id: string) => props.stations.find((s) => s.id === id)?.name ?? id;
</script>

<template>
  <section class="card bf-plan mt-2 p-2 text-xs">
    <div class="mb-2 flex flex-wrap items-center gap-2">
      <strong>{{ $t("bf.possession.title") }}</strong>
      <button class="btn py-0" :disabled="choices.length < 2" @click="add">
        + {{ $t("bf.possession.add") }}
      </button>
    </div>
    <p v-if="!list.length" class="muted">{{ $t("bf.possession.none") }}</p>
    <table v-else class="dense w-auto">
      <thead>
        <tr>
          <th>{{ $t("bf.possession.label") }}</th>
          <th>{{ $t("bf.path.from") }}</th>
          <th>{{ $t("bf.path.to") }}</th>
          <th>{{ $t("bf.possession.start") }}</th>
          <th>{{ $t("bf.possession.end") }}</th>
          <th v-tip="$t('bf.possession.tracksTip')">{{ $t("bf.possession.tracks") }}</th>
          <th>{{ $t("bf.possession.day") }}</th>
          <th>{{ $t("bf.possession.hit") }}</th>
          <th></th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="p in list" :key="p.id">
          <td>
            <input
              class="input w-32 py-0"
              :value="p.label"
              :placeholder="$t('bf.possession.labelHint')"
              @change="set(p.id, { label: ($event.target as HTMLInputElement).value })"
            />
          </td>
          <td v-for="k in ['from', 'to'] as const" :key="k">
            <select
              class="input py-0"
              :value="p[k]"
              @change="set(p.id, { [k]: ($event.target as HTMLSelectElement).value })"
            >
              <option v-if="!choices.some((i) => stations[i]?.id === p[k])" :value="p[k]">
                {{ name(p[k]) }}
              </option>
              <option v-for="i in choices" :key="i" :value="stations[i]!.id">
                {{ stations[i]!.name }}
              </option>
            </select>
          </td>
          <td v-for="k in ['start', 'end'] as const" :key="k">
            <input
              type="time"
              class="input py-0"
              :value="clock(p[k])"
              @change="
                minutes(($event.target as HTMLInputElement).value) !== undefined &&
                set(p.id, { [k]: minutes(($event.target as HTMLInputElement).value)! })
              "
            />
          </td>
          <td>
            <select
              class="input py-0"
              :value="p.tracks"
              @change="
                set(p.id, {
                  tracks: ($event.target as HTMLSelectElement).value as Possession['tracks'],
                })
              "
            >
              <option value="all">{{ $t("bf.possession.all") }}</option>
              <option value="one">{{ $t("bf.possession.one") }}</option>
            </select>
          </td>
          <td>
            <select
              class="input py-0"
              :value="p.date === null ? '' : p.date === date ? date : p.date"
              @change="set(p.id, { date: ($event.target as HTMLSelectElement).value || null })"
            >
              <option :value="date">{{ date }}</option>
              <option v-if="p.date && p.date !== date" :value="p.date">{{ p.date }}</option>
              <option value="">{{ $t("bf.possession.daily") }}</option>
            </select>
          </td>
          <td>
            <template v-if="hits.has(p.id)">
              <span :class="hits.get(p.id)!.length > 0 && p.tracks === 'all' && 'bad'">
                {{ hits.get(p.id)!.length }}
              </span>
              <span class="muted">
                {{
                  hits
                    .get(p.id)!
                    .slice(0, 12)
                    .map((t) => `${t.cat} ${t.nr}`.trim())
                    .join(", ")
                }}{{ hits.get(p.id)!.length > 12 ? " …" : "" }}
              </span>
            </template>
            <span v-else class="muted">{{ $t("bf.possession.otherDay") }}</span>
          </td>
          <td>
            <button class="btn py-0" :aria-label="$t('plan.remove')" @click="remove(p.id)">
              ✕
            </button>
          </td>
        </tr>
      </tbody>
    </table>
    <p class="muted mt-1">{{ $t("bf.possession.note") }}</p>
  </section>
</template>
