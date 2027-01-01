<script setup lang="ts">
// Knotenuhr of a station on a day (/station/<id>/clock?d=&h=): the day's regular pattern on a clock
// face, or one hour (?h=8), chosen from the small clocks; the trains listed beside it. From the
// departure plans (lib/departure-plan.ts), see docs/station-board.md.
import { computed, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import LineBadge from "../components/LineBadge.vue";
import NodeClock from "../components/NodeClock.vue";
import { useI18n } from "../i18n/index.ts";
import { trainLink } from "../lib/country.ts";
import { useDeparturePlan } from "../lib/departure-plan.ts";
import { addDays, viennaMinutes } from "../lib/format.ts";
import { lineFor } from "../lib/lines.ts";
import {
  clockTrains,
  clockVerdict,
  hourOf,
  REGULAR,
  regularTrains,
  type ClockTrain,
} from "../lib/node-clock.ts";
import { categoryBadgeColor } from "../lib/products.ts";
import { usePageTitle } from "../lib/title.ts";

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const { id, data, missing, dataCountry, name, ...day } = useDeparturePlan();
const { today, date, setDate, weekday, dayQuery, runs } = day;

const all = computed(() =>
  data.value
    ? clockTrains(data.value, runs.value, (cat, nr) => lineFor(cat, nr, dataCountry.value))
    : [],
);
const hours = computed(() => [...Map.groupBy(all.value, hourOf)].sort((a, b) => a[0] - b[0]));
/** the chosen hour (?h=), none: the regular pattern */
const hour = computed(() => {
  const h = typeof route.query.h === "string" && /^\d+$/.test(route.query.h) ? +route.query.h : -1;
  return h >= 0 ? h : undefined;
});
const setHour = (h?: number) =>
  void router.replace({ query: { ...route.query, h: h === undefined ? undefined : String(h) } });
const shown = computed<ClockTrain[]>(() =>
  hour.value === undefined
    ? regularTrains(all.value)
    : (hours.value.find(([h]) => h === hour.value)?.[1] ?? []),
);
const active = ref<number>();
watch(shown, () => (active.value = undefined));

const verdict = computed(() => clockVerdict(all.value));
const nodeText = computed(() => {
  const v = verdict.value;
  // random minutes give a third or so: a node only if at least half of the lines meet
  if (v.minute === undefined || v.meeting < v.lines / 2) return undefined;
  const kind =
    v.minute === 0
      ? t("bf.plan.vollknoten")
      : v.minute === 30
        ? t("bf.plan.halbknoten")
        : t("bf.plan.viertelknoten");
  return t("bf.plan.nodeAt", { kind, minute: mm(v.minute), n: v.meeting, of: v.lines });
});

const p2 = (n: number) => String(n).padStart(2, "0");
const mm = (m: number) => `:${p2(((m % 60) + 60) % 60)}`;
const time = (m: number | null) =>
  m === null
    ? ""
    : hour.value === undefined
      ? mm(m)
      : `${p2(((Math.floor(m / 60) % 24) + 24) % 24)}${mm(m)}`;
/** hours after midnight of the same service day: "01⁺¹" */
const hourLabel = (h: number) => (h < 24 ? p2(h) : `${p2(h % 24)}⁺¹`);
const now = computed(() =>
  date.value === today && Math.floor(viennaMinutes() / 60) === hour.value
    ? viennaMinutes() % 60
    : undefined,
);
const link = (x: ClockTrain) =>
  trainLink(`${x.cat} ${x.nr}`, date.value, dataCountry.value, data.value && [data.value.id]);
function open(i: number) {
  if (hour.value !== undefined) void router.push(link(shown.value[i]!));
}

usePageTitle(() => [t("clock.title"), data.value ? name(data.value.id) : undefined]);
</script>

<template>
  <section>
    <div class="mb-2 flex flex-wrap items-center gap-2">
      <h1 class="m-0 text-xl">
        {{ $t("clock.title") }}
        <template v-if="data">· {{ name(data.id) }}</template>
      </h1>
      <RouterLink :to="{ path: `/station/${id}/plan`, query: dayQuery }" class="text-sm"
        >{{ $t("poster.title") }} →</RouterLink
      >
      <RouterLink
        :to="{ path: `/station/${id}/tracks`, query: dayQuery }"
        class="text-sm"
        v-tip="$t('tracks.linkTip')"
        >{{ $t("tracks.link") }} →</RouterLink
      >
    </div>
    <div class="mb-3 flex flex-wrap items-center gap-1 text-xs">
      <button class="btn" :aria-label="$t('bf.prevDay')" @click="setDate(addDays(date, -1))">
        ←
      </button>
      <input
        type="date"
        class="input text-xs"
        :value="date"
        :min="data?.begin"
        :max="data?.end"
        :aria-label="$t('trains.runsOn')"
        @change="setDate(($event.target as HTMLInputElement).value || undefined)"
      />
      <span class="mono muted">{{ weekday }}</span>
      <button class="btn" :aria-label="$t('bf.nextDay')" @click="setDate(addDays(date, 1))">
        →
      </button>
      <span v-if="nodeText" class="ml-2"
        ><strong>{{ $t("bf.plan.taktknoten") }}:</strong> {{ nodeText }}</span
      >
    </div>

    <p v-if="missing" class="muted">{{ $t("poster.noData") }}</p>
    <p v-else-if="data && !all.length" class="muted">{{ $t("poster.none") }}</p>
    <template v-else-if="data">
      <div class="hours mb-3" role="group" :aria-label="$t('clock.title')">
        <button
          class="btn takt"
          :class="hour === undefined && 'btn-on'"
          :aria-pressed="hour === undefined"
          v-tip="$t('clock.taktTip', { n: REGULAR })"
          @click="setHour()"
        >
          {{ $t("clock.takt") }}
        </button>
        <button
          v-for="[h, ts] in hours"
          :key="h"
          class="btn p-0"
          :class="hour === h && 'btn-on'"
          :aria-pressed="hour === h"
          :aria-label="`${hourLabel(h)}:00`"
          @click="setHour(h)"
        >
          <NodeClock mini :trains="ts" :label="hourLabel(h)" />
        </button>
      </div>

      <p v-if="!shown.length" class="muted">
        {{ hour === undefined ? $t("clock.noTakt", { n: REGULAR }) : $t("poster.none") }}
      </p>
      <div v-else class="grid items-start gap-3 lg:grid-cols-[minmax(0,46rem)_minmax(0,1fr)]">
        <div class="card p-1">
          <NodeClock
            v-model:active="active"
            :trains="shown"
            :label="hour === undefined ? $t('clock.takt') : `${p2(hour % 24)}:00`"
            :now="now"
            @open="open"
          />
        </div>
        <div class="card overflow-x-auto p-2">
          <table class="list w-full text-xs">
            <thead>
              <tr class="muted">
                <th>{{ $t("tracks.arr") }}</th>
                <th>{{ $t("tracks.dep") }}</th>
                <th>{{ $t("bf.plan.line") }}</th>
                <th>{{ $t("bf.tableTo") }}</th>
                <th class="num">
                  {{ hour === undefined ? $t("bf.plan.trains") : $t("poster.platform") }}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="(x, i) in shown"
                :key="i"
                :class="active === i && 'on'"
                @pointerenter="active = i"
                @pointerleave="active = undefined"
              >
                <td class="mono">{{ time(x.arr) }}</td>
                <td class="mono">
                  <strong>{{ time(x.dep) }}</strong>
                </td>
                <td>
                  <RouterLink v-if="hour !== undefined" :to="link(x)" class="no-underline"
                    ><LineBadge :cat="x.cat" :nr="x.nr" :country="dataCountry" small
                  /></RouterLink>
                  <span
                    v-else
                    class="mono rounded px-1.5 font-semibold text-white"
                    :style="{ background: categoryBadgeColor(x.cat, x.nr) }"
                    >{{ x.line }}</span
                  >
                </td>
                <td>
                  <span v-if="x.dep === null" class="muted">{{
                    $t("tracks.endsHere", { from: name(x.other) })
                  }}</span>
                  <template v-else>{{ name(x.other) }}</template>
                </td>
                <td class="num mono">{{ hour === undefined ? `${x.n}×` : x.platform }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
      <p class="muted mt-3 text-xs">
        {{ $t("clock.note") }}
        {{ $t("poster.source", { begin: data.begin, end: data.end, source: data.source }) }}
      </p>
    </template>
  </section>
</template>

<style scoped>
.hours {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(4.25rem, 1fr));
  gap: 0.25rem;
}
.takt {
  white-space: normal;
}
.list {
  border-collapse: collapse;
}
.list th {
  text-align: left;
  font-weight: 400;
}
.list th,
.list td {
  padding: 0.125rem 0.375rem;
  border-bottom: 1px solid var(--line);
}
.list .num {
  text-align: right;
}
.list .on {
  background: color-mix(in srgb, currentColor 10%, transparent);
}
</style>
