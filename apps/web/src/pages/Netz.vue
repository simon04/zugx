<script setup lang="ts">
// Read-only Netzgrafik: nodes (Knoten) + line sections with departure/arrival minutes at both ends.
import { country, usableFiles } from "../lib/country.ts";
import type { NetzModel, NetzNode, RegionIndex, Trainrun, TrainrunSection } from "@zugx/netz";
import { computed, onMounted, ref, shallowRef, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { t } from "../i18n/index.ts";
import { NGE_APP, ngeLink } from "../lib/nge.ts";
import { categoryColor } from "../lib/products.ts";
import { usePageTitle } from "../lib/title.ts";
import regionIndex from "../../../../packages/netz/data/regions/index.toml";

// one model per day type: netz.toml (Mon–Fri), netz-saturday.toml, netz-sunday.toml; Austria's in
// data/, each federal state's in data/regions/<code>/, another country's in data/<country>/
const files = usableFiles(
  import.meta.glob<{ default: NetzModel }>([
    "../../../../packages/netz/data/netz*.toml",
    "../../../../packages/netz/data/regions/*/netz*.toml",
    "../../../../packages/netz/data/*/netz*.toml",
  ]),
);
const ngeUrls = import.meta.glob<string>(
  [
    "../../../../packages/netz/data/nge*.json",
    "../../../../packages/netz/data/regions/*/nge*.json",
    "../../../../packages/netz/data/*/nge*.json",
  ],
  { query: "?url", import: "default", eager: true },
);
const DAY_TYPES = [
  { id: "weekday", suffix: "" },
  { id: "saturday", suffix: "-saturday" },
  { id: "sunday", suffix: "-sunday" },
] as const;
type DayType = (typeof DAY_TYPES)[number]["id"];
const pathFor = (prefix: "netz" | "nge", t: DayType, keys: string[], region = "") => {
  const suffix = DAY_TYPES.find((d) => d.id === t)!.suffix;
  const dir = region
    ? `/data/regions/${region.toLowerCase()}/`
    : country.value === "at"
      ? "/data/"
      : `/data/${country.value}/`;
  // models are TOML, the Netzgrafik-Editor exports stay JSON (the editor's import format)
  return keys.find((k) =>
    k.endsWith(`${dir}${prefix}${suffix}.${prefix === "nge" ? "json" : "toml"}`),
  );
};

const netz = shallowRef<NetzModel>();
const loading = ref(true);
const selLine = ref<string>();
const selNode = ref<string>();
const hiddenCats = ref(new Set<string>());
const maxTakt = ref(0);

const route = useRoute();
const router = useRouter();
const dayType = computed<DayType>(() =>
  route.query.day === "saturday" || route.query.day === "sunday" ? route.query.day : "weekday",
);
// a federal state ("AT-7" Tirol, ?region=AT-7) or all of Austria; the states with a model
const regions = (regionIndex as unknown as RegionIndex).regions;
const region = computed(() => {
  const r = String(route.query.region ?? "").toUpperCase();
  return country.value === "at" && regions.some((x) => x.code === r) ? r : "";
});
const setRegion = (r: string) =>
  void router.replace({ query: { ...route.query, region: r || undefined } });
usePageTitle(() => [
  t("netz.title"),
  regions.find((r) => r.code === region.value)?.name,
  dayType.value !== "weekday" && t(`netz.${dayType.value}`),
]);
const availableTypes = computed(() =>
  DAY_TYPES.filter((d) => pathFor("netz", d.id, Object.keys(files), region.value)),
);

const ngeUrl = computed(() => {
  const p = pathFor("nge", dayType.value, Object.keys(ngeUrls), region.value);
  return p ? ngeUrls[p] : undefined;
});

// open the editor with the current day type's network: the window opens synchronously (popup
// blockers), the address follows once the JSON is loaded and compressed
async function openNge(e: MouseEvent) {
  const url = ngeUrl.value;
  if (!url) return;
  e.preventDefault();
  const w = window.open("", "_blank");
  try {
    const href = await ngeLink(await (await fetch(url)).text());
    if (w) {
      w.opener = null;
      w.location.href = href;
    } else location.href = href;
  } catch {
    if (w) w.location.href = NGE_APP;
  }
}

async function load() {
  loading.value = true;
  const p = pathFor("netz", dayType.value, Object.keys(files), region.value);
  const loader = p ? files[p] : undefined;
  const data = loader ? (await loader()).default : undefined;
  // another selection since: its data may have come first
  if (p !== pathFor("netz", dayType.value, Object.keys(files), region.value)) return;
  netz.value = data;
  selLine.value = undefined;
  loading.value = false;
}
onMounted(load);
watch([dayType, region, country], load);
const setDayType = (t: DayType) =>
  void router.replace({ query: { ...route.query, day: t === "weekday" ? undefined : t } });

// schematic x/y (km) from the build, fitted to the viewBox
const W = 1200;
const H = 620;
const PAD = 60;
const pos = computed(() => {
  const ns = netz.value?.nodes ?? [];
  const xs = ns.map((n) => n.x);
  const ys = ns.map((n) => n.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const k = Math.min((W - 2 * PAD) / (x1 - x0 || 1), (H - 2 * PAD) / (y1 - y0 || 1));
  const ox = (W - (x1 - x0) * k) / 2;
  const oy = (H - (y1 - y0) * k) / 2;
  return new Map(ns.map((n) => [n.id, { x: ox + (n.x - x0) * k, y: oy + (n.y - y0) * k }]));
});

const lineById = computed(() => new Map((netz.value?.trainruns ?? []).map((l) => [l.id, l])));
const visible = (l?: Trainrun) =>
  !!l &&
  !hiddenCats.value.has(l.category) &&
  (!maxTakt.value || (l.frequency !== null && l.frequency <= maxTakt.value));

interface Seg {
  el: TrainrunSection;
  line: Trainrun;
  a: string;
  b: string;
  offset: number;
  n: number;
}

const segs = computed<Seg[]>(() => {
  const out: Seg[] = [];
  for (const e of netz.value?.edges ?? []) {
    const ls = e.sections.filter((el) => visible(lineById.value.get(el.trainrun)));
    ls.forEach((el, i) =>
      out.push({
        el,
        line: lineById.value.get(el.trainrun)!,
        a: e.source,
        b: e.target,
        offset: i,
        n: ls.length,
      }),
    );
  }
  return out;
});

function geom(s: Seg) {
  const p = pos.value.get(s.a)!;
  const q = pos.value.get(s.b)!;
  const dx = q.x - p.x;
  const dy = q.y - p.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const o = (s.offset - (s.n - 1) / 2) * 6;
  const ax = p.x + nx * o;
  const ay = p.y + ny * o;
  const f = Math.min(0.3, 26 / len);
  const at = (t: number) => ({ x: ax + dx * t, y: ay + dy * t });
  return {
    ax,
    ay,
    bx: q.x + nx * o,
    by: q.y + ny * o,
    nearA: at(f),
    nearB: at(1 - f),
    mid: at(0.5),
    len,
  };
}

const mm = (m: number | null) => (m === null ? "" : String(Math.round(m) % 60).padStart(2, "0"));
const cats = computed(() => [...new Set(netz.value?.trainruns.map((l) => l.category) ?? [])]);
function toggleCat(c: string) {
  const s = new Set(hiddenCats.value);
  if (s.has(c)) s.delete(c);
  else s.add(c);
  hiddenCats.value = s;
}
const node = computed<NetzNode | undefined>(() =>
  netz.value?.nodes.find((n) => n.id === selNode.value),
);
const nodeLines = computed(() =>
  (netz.value?.trainruns ?? []).filter(
    (l) =>
      visible(l) &&
      [...l.fwd.stops, ...(l.back?.stops ?? [])].some((s) => s.node === selNode.value),
  ),
);
const line = computed(() => (selLine.value ? lineById.value.get(selLine.value) : undefined));
const nodeName = (id: string) => netz.value?.nodes.find((n) => n.id === id)?.name ?? id;
const knotColor = (n: NetzNode) =>
  n.nodeTimes.type === "full"
    ? "var(--accent)"
    : n.nodeTimes.type === "half"
      ? "var(--warn)"
      : n.nodeTimes.type
        ? "var(--link)"
        : "var(--bg2)";
const knotLabel = (n: NetzNode) =>
  n.nodeTimes.minutes.map((m) => `:${String(m).padStart(2, "0")}`).join(" ");
const lineWidth = (l: Trainrun) =>
  l.frequency && l.frequency <= 30 ? 3 : l.frequency === 60 ? 2 : 1.3;
</script>

<template>
  <section>
    <p v-if="!availableTypes.length" class="muted text-sm">{{ $t("netz.onlyAt") }}</p>
    <div class="flex flex-wrap items-baseline gap-2">
      <h1 class="m-0 text-xl">{{ $t("netz.title") }}</h1>
      <span class="muted text-sm">{{ $t("netz.subtitle") }}</span>
      <span class="chips flex gap-1" role="group" :aria-label="$t('netz.dayType')">
        <button
          v-for="d in availableTypes"
          :key="d.id"
          class="btn chip py-0.5 text-xs"
          :class="dayType === d.id && 'btn-on'"
          @click="setDayType(d.id)"
        >
          {{ $t(`netz.${d.id}`) }}
        </button>
      </span>
      <select
        v-if="country === 'at'"
        :value="region"
        class="btn chip py-0.5 text-xs"
        :class="region && 'btn-on'"
        :aria-label="$t('netz.region')"
        @change="setRegion(($event.target as HTMLSelectElement).value)"
      >
        <option value="">{{ $t("netz.allAustria") }}</option>
        <option v-for="r in regions" :key="r.code" :value="r.code">{{ r.name }}</option>
      </select>
      <a
        v-if="ngeUrl"
        :href="ngeUrl"
        :download="`zugx-netzgrafik-${region ? `${region.toLowerCase()}-` : ''}${dayType}-nge.json`"
        class="btn ml-auto text-xs"
        >⤓ {{ $t("netz.export") }}</a
      >
      <a
        :href="NGE_APP"
        class="btn text-xs"
        :class="!ngeUrl && 'ml-auto'"
        target="_blank"
        rel="noopener"
        @click="openNge"
        v-tip="$t('netz.openNgeHint')"
        >{{ $t("netz.openNge") }} ↗</a
      >
    </div>
    <p v-if="!loading && !netz" class="muted">{{ $t("netz.noData") }}</p>
    <template v-if="netz">
      <div class="my-2 flex flex-wrap items-center gap-1 text-xs">
        <span class="chips flex flex-wrap gap-1">
          <button
            v-for="c in cats"
            :key="c"
            class="btn chip py-0.5 text-xs"
            :class="hiddenCats.has(c) && 'muted line-through'"
            :style="{ borderColor: categoryColor(c) }"
            @click="toggleCat(c)"
          >
            {{ c }}
          </button>
        </span>
        <label class="ml-2 flex items-center gap-1">
          {{ $t("netz.takt") }} ≤
          <select v-model.number="maxTakt" class="input text-xs">
            <option :value="0">*</option>
            <option :value="30">30′</option>
            <option :value="60">60′</option>
            <option :value="120">120′</option>
          </select>
        </label>
        <span class="muted ml-auto">{{ netz.day }} · {{ netz.source }}</span>
      </div>
      <div class="grid gap-3 2xl:grid-cols-[1fr_300px]">
        <div class="card overflow-x-auto p-1">
          <svg
            :viewBox="`0 0 ${W} ${H}`"
            class="block w-full min-w-[640px]"
            role="img"
            :aria-label="$t('netz.title')"
          >
            <g
              v-for="(s, i) in segs"
              :key="i"
              class="cursor-pointer"
              :opacity="
                selLine
                  ? selLine === s.line.id
                    ? 1
                    : 0.12
                  : selNode && !nodeLines.includes(s.line)
                    ? 0.25
                    : 1
              "
              @click="selLine = selLine === s.line.id ? undefined : s.line.id"
              v-tip="`${s.line.category} ${s.line.name} (${s.line.frequency ?? '–'}′)`"
            >
              <line
                :x1="geom(s).ax"
                :y1="geom(s).ay"
                :x2="geom(s).bx"
                :y2="geom(s).by"
                :stroke="categoryColor(s.line.category)"
                :stroke-width="lineWidth(s.line)"
                :stroke-dasharray="!s.line.frequency || s.line.frequency > 60 ? '5 3' : undefined"
              />
              <template
                v-if="geom(s).len > 60 && (selLine === s.line.id || segs.length < 140 || s.n === 1)"
              >
                <text
                  :x="geom(s).nearA.x"
                  :y="geom(s).nearA.y - 2"
                  font-size="8"
                  text-anchor="middle"
                  class="mono"
                  fill="var(--fg)"
                >
                  {{ mm(s.el.sourceDeparture)
                  }}<tspan fill="var(--muted)">{{
                    s.el.sourceArrival !== null ? "/" + mm(s.el.sourceArrival) : ""
                  }}</tspan>
                </text>
                <text
                  :x="geom(s).nearB.x"
                  :y="geom(s).nearB.y - 2"
                  font-size="8"
                  text-anchor="middle"
                  class="mono"
                  fill="var(--fg)"
                >
                  <tspan fill="var(--muted)">{{ mm(s.el.targetArrival) }}</tspan
                  >{{ s.el.targetDeparture !== null ? "/" + mm(s.el.targetDeparture) : "" }}
                </text>
                <text
                  v-if="s.el.travelTime !== null && geom(s).len > 110"
                  :x="geom(s).mid.x"
                  :y="geom(s).mid.y + 9"
                  font-size="8"
                  text-anchor="middle"
                  class="mono"
                  fill="var(--muted)"
                >
                  {{ s.el.travelTime }}′
                </text>
              </template>
            </g>
            <g
              v-for="n in netz.nodes"
              :key="n.id"
              class="cursor-pointer"
              @click="
                selNode = selNode === n.id ? undefined : n.id;
                selLine = undefined;
              "
              v-tip="`${n.name}${n.nodeTimes.minutes.length ? ' · ' + knotLabel(n) : ''}`"
            >
              <rect
                :x="pos.get(n.id)!.x - 9"
                :y="pos.get(n.id)!.y - 9"
                width="18"
                height="18"
                rx="4"
                :fill="knotColor(n)"
                :stroke="selNode === n.id ? 'var(--accent)' : 'var(--fg)'"
                :stroke-width="selNode === n.id ? 2.5 : 1.2"
              />
              <text
                :x="pos.get(n.id)!.x"
                :y="pos.get(n.id)!.y + 3"
                font-size="7"
                text-anchor="middle"
                class="mono"
                :fill="n.nodeTimes.type ? '#fff' : 'var(--fg)'"
                font-weight="700"
              >
                {{ n.code }}
              </text>
              <text
                :x="pos.get(n.id)!.x"
                :y="pos.get(n.id)!.y - 13"
                font-size="10"
                text-anchor="middle"
                fill="var(--fg)"
              >
                {{ n.name }}
              </text>
            </g>
          </svg>
          <p class="muted m-1 flex flex-wrap gap-3 text-xs">
            <span><b class="text-[var(--accent)]">■</b> :00 {{ $t("netz.fullNode") }}</span>
            <span><b class="text-[var(--warn)]">■</b> :30 {{ $t("netz.halfNode") }}</span>
            <span><b class="text-[var(--link)]">■</b> :15/:45</span>
            <span>━ 30′ · ── 60′ · ╌ 120′/–</span>
            <span class="mono">dep/arr</span>
          </p>
        </div>
        <aside class="card p-2 text-sm">
          <template v-if="line">
            <div class="muted text-xs">{{ $t("netz.trainrun") }}</div>
            <b :style="{ color: categoryColor(line.category) }">{{ line.category }}</b>
            {{ line.name }}
            <div class="muted text-xs">
              {{ $t("netz.takt") }}
              {{ line.frequency ? line.frequency + "′" : $t("netz.occasional") }}
              <template v-if="line.symmetry !== null">
                · {{ $t("netz.symmetry") }} {{ line.symmetry > 0 ? "+" : ""
                }}{{ line.symmetry }}′</template
              >
            </div>
            <h3 class="muted m-0 mt-2 text-xs font-normal uppercase">
              {{ $t("netz.perlenkette") }}
            </h3>
            <div v-for="d in [line.fwd, line.back].filter(Boolean)" :key="d!.to" class="mt-2">
              <div class="text-xs">
                → {{ d!.to }} · {{ d!.trips }}× · {{ d!.first }}–{{ d!.last }}
                <div class="muted">{{ d!.numbers }}</div>
              </div>
              <ol
                class="m-0 mt-1 list-none p-0 mono text-xs"
                :aria-label="`${$t('netz.perlenkette')} → ${d!.to}`"
              >
                <li
                  v-for="(s, i) in d!.stops"
                  :key="i"
                  class="flex gap-2"
                  :class="s.nonStop && 'muted italic'"
                >
                  <span class="w-6 text-right muted">{{ mm(s.arr) }}</span>
                  <span class="w-6 text-right">{{ mm(s.dep) }}</span>
                  <span class="font-sans">{{ nodeName(s.node) }}</span>
                </li>
              </ol>
            </div>
          </template>
          <template v-else-if="node">
            <b>{{ node.name }}</b>
            <span class="muted ml-1 text-xs" v-tip="$t('netz.operationalPoint')"
              >{{ $t("netz.operationalPoint") }} {{ node.code }}</span
            >
            <RouterLink v-if="node.hafasId" :to="`/station/${node.hafasId}`" class="ml-2 text-xs"
              >{{ $t("search.board") }} →</RouterLink
            >
            <div class="text-xs">
              {{ $t("netz.knoten") }}: {{ knotLabel(node) || "–" }} ({{
                Math.round(node.nodeTimes.share * 100)
              }}
              %)
            </div>
            <svg viewBox="0 0 120 30" class="mt-1 block w-full" aria-hidden="true">
              <rect
                v-for="(c, m) in node.nodeTimes.arr"
                :key="'a' + m"
                :x="m * 2"
                :y="15 - c * 4"
                width="1.6"
                :height="c * 4"
                fill="var(--muted)"
              />
              <rect
                v-for="(c, m) in node.nodeTimes.dep"
                :key="'d' + m"
                :x="m * 2"
                y="15"
                width="1.6"
                :height="c * 4"
                fill="var(--accent)"
              />
              <line x1="0" x2="120" y1="15" y2="15" stroke="var(--line)" stroke-width="0.3" />
            </svg>
            <ul class="m-0 mt-2 list-none p-0 text-xs">
              <li v-for="l in nodeLines" :key="l.id" class="cursor-pointer" @click="selLine = l.id">
                <b :style="{ color: categoryColor(l.category) }">{{ l.category }}</b> {{ l.name }}
                <span class="muted">{{ l.frequency ? l.frequency + "′" : "" }}</span>
              </li>
            </ul>
          </template>
          <p v-else class="muted text-xs">
            {{ $t("netz.summary", { nodes: netz.nodes.length, trainruns: netz.trainruns.length }) }}
          </p>
        </aside>
      </div>
    </template>
  </section>
</template>
