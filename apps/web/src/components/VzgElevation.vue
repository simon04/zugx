<script setup lang="ts">
// Elevation profile of one track: terrain along the line (filled), the track's elevation
// (straight over bridges and through tunnels; tunnels dashed) and below it the gradient band
// (‰ per section in the direction of travel, like the gradient band of a printed route book).
// km on the horizontal axis in the direction of travel. Data: data/elevation/<line>.toml
// (scripts/elevation.ts, Mapterhorn terrain tiles), stations and structures from the line file.
import type { VzgLine, VzgPoint, VzgTrack, VzgTrackElevation } from "@zugx/vzg";
import { elevationSummary, gradients, railAt } from "@zugx/vzg/elevation";
import { computed, ref } from "vue";
import { useI18n } from "../i18n/index.ts";
import type { TipContent } from "../lib/tip.ts";

const props = defineProps<{
  line: VzgLine;
  track: VzgTrack;
  elevation: VzgTrackElevation;
  increasing: boolean;
  /** km range of a section (profile, band and summary cut to it); default: the whole track */
  range?: { lo: number; hi: number };
}>();
defineEmits<{ export: [] }>();
const { t, locale } = useI18n();
const svg = ref<SVGSVGElement>();
defineExpose({ svg });

const W = 900;
const L = 52;
const R = 60;
const TOP = 112;
const PH = 200;
const BAND = 24;
const H = TOP + PH + 8 + BAND + 26;
const BOTTOM = TOP + PH;

/** the elevation data, cut to the section */
const e = computed<VzgTrackElevation>(() => {
  const el = props.elevation;
  const r = props.range;
  if (!r) return el;
  const i0 = Math.max(0, Math.ceil((r.lo - el.from) / el.step - 1e-9));
  const i1 = Math.min(el.ground.length - 1, Math.floor((r.hi - el.from) / el.step + 1e-9));
  const lo = Math.max(r.lo, el.rail[0]?.[0] ?? r.lo);
  const hi = Math.min(r.hi, el.rail.at(-1)?.[0] ?? r.hi);
  const rail: [number, number][] = [
    [lo, railAt(el.rail, lo)!],
    ...el.rail.filter((v) => v[0] > lo && v[0] < hi),
    [hi, railAt(el.rail, hi)!],
  ];
  return {
    ...el,
    from: el.from + i0 * el.step,
    ground: i1 >= i0 ? el.ground.slice(i0, i1 + 1) : [],
    rail,
  };
});
const groundPts = computed(() =>
  e.value.ground.map((m, i) => [e.value.from + i * e.value.step, m] as [number, number]),
);
const domain = computed(() => {
  const ks = [...e.value.rail.map((r) => r[0]), e.value.from, groundPts.value.at(-1)?.[0] ?? 0];
  return { lo: Math.min(...ks), hi: Math.max(...ks) };
});
const x = (km: number) => {
  const { lo, hi } = domain.value;
  const f = (km - lo) / (hi - lo || 1);
  return L + (props.increasing ? f : 1 - f) * (W - L - R);
};

/** elevation axis: a round step giving about 4–6 grid lines */
const axis = computed(() => {
  const all = [...e.value.ground, ...e.value.rail.map((r) => r[1])];
  let lo = Math.min(...all);
  let hi = Math.max(...all);
  if (hi - lo < 40) [lo, hi] = [(lo + hi) / 2 - 20, (lo + hi) / 2 + 20];
  const step = [5, 10, 20, 25, 50, 100, 200, 250, 500].find((s) => (hi - lo) / s <= 6) ?? 1000;
  const a = Math.floor(lo / step) * step;
  const b = Math.ceil(hi / step) * step;
  return {
    lo: a,
    hi: b,
    ticks: Array.from({ length: (b - a) / step + 1 }, (_, i) => a + i * step),
  };
});
const y = (m: number) => BOTTOM - ((m - axis.value.lo) / (axis.value.hi - axis.value.lo)) * PH;

const groundPath = computed(() => {
  const p = groundPts.value;
  if (!p.length) return "";
  const line = p.map(([k, m]) => `${x(k).toFixed(1)},${y(m).toFixed(1)}`).join("L");
  return `M${x(p[0]![0]).toFixed(1)},${BOTTOM}L${line}L${x(p.at(-1)![0]).toFixed(1)},${BOTTOM}Z`;
});
const railPath = (a: number, b: number) => {
  const r = e.value.rail;
  const pts: [number, number][] = [[a, railAt(r, a)!]];
  for (const v of r) if (v[0] > a && v[0] < b) pts.push(v);
  pts.push([b, railAt(r, b)!]);
  return `M${pts.map(([k, m]) => `${x(k).toFixed(1)},${y(m).toFixed(1)}`).join("L")}`;
};
const rail = computed(() => railPath(domain.value.lo, domain.value.hi));
/** a structure's track, cut to the shown km range (none outside it) */
const structPath = (a: number, b: number) => {
  const { lo, hi } = domain.value;
  return b < lo || a > hi ? "" : railPath(Math.max(a, lo), Math.min(b, hi));
};
const tunnels = computed(() =>
  (props.track.structures ?? [])
    .filter((s) => s.kind === "tunnel")
    .map((s) => ({ s, d: structPath(s.kmFrom, s.kmTo) }))
    .filter((x) => x.d),
);
const bridges = computed(() =>
  (props.track.structures ?? [])
    .filter((s) => s.kind === "bridge" && s.length >= 20)
    .map((s) => ({ s, d: structPath(s.kmFrom, s.kmTo) }))
    .filter((x) => x.d),
);

// ---- stations: dot on the track, dotted line up to the name (rotated), no overlaps
const stations = computed(() => {
  const seen = new Set<string>();
  const ps = props.track.points
    .filter(
      (p): p is VzgPoint & { label: string } =>
        !!p.label &&
        (p.kind === "station" || p.kind === "halt") &&
        p.km >= domain.value.lo - 0.05 &&
        p.km <= domain.value.hi + 0.05,
    )
    .filter((p) => !seen.has(p.label) && !!seen.add(p.label));
  const ordered = [
    ...ps.filter((p) => p.kind === "station"),
    ...ps.filter((p) => p.kind !== "station"),
  ];
  const taken: number[] = [];
  return ordered
    .map((p) => {
      const px = x(p.km);
      const label = !taken.some((t) => Math.abs(t - px) < 11);
      if (label) taken.push(px);
      return { p, px, py: y(railAt(e.value.rail, p.km)!), label };
    })
    .sort((a, b) => a.px - b.px);
});

// ---- gradient band: ‰ in the direction of travel
const sections = computed(() =>
  gradients(e.value.rail).map(([a, b, g]) => ({ a, b, g: props.increasing ? g : -g })),
);
const fmtG = (g: number) => {
  const r = Math.round(g);
  return r === 0 ? "0" : r > 0 ? `+${r}` : `−${-r}`;
};
const km = (v: number, d = 1) =>
  v.toLocaleString(locale.value, { minimumFractionDigits: d, maximumFractionDigits: d });
function sectionTip(s: { a: number; b: number; g: number }): TipContent {
  const [from, to] = props.increasing ? [s.a, s.b] : [s.b, s.a];
  const r = e.value.rail;
  return {
    title:
      `${fmtG(s.g)} ‰ ${Math.round(s.g) > 0 ? t("vzg.eleUp") : Math.round(s.g) < 0 ? t("vzg.eleDown") : ""}`.trim(),
    lines: [
      t("vzg.tipTravel"),
      t("vzg.tipSection", { from: km(from, 3), to: km(to, 3), len: km(s.b - s.a, 2) }),
      `${Math.round(railAt(r, from)!)} → ${Math.round(railAt(r, to)!)} m`,
    ],
  };
}
const kmTicks = computed(() => {
  const { lo, hi } = domain.value;
  const span = hi - lo;
  const step = [1, 2, 5, 10, 20, 25, 50].find((s) => span / s <= 14) ?? 100;
  const out: number[] = [];
  for (let k = Math.ceil(lo / step) * step; k <= hi + 1e-9; k += step) out.push(k);
  return out;
});

const summary = computed(() => elevationSummary(e.value.rail));
const steepest = computed(() => {
  const s = summary.value.steepest;
  return s ? { a: s[0], b: s[1], g: props.increasing ? s[2] : -s[2] } : undefined;
});
const bandFill = (g: number) => Math.min(0.55, Math.abs(g) / 50);
</script>

<template>
  <section class="my-3">
    <div class="flex items-center gap-2">
      <h2 class="m-0 mb-1 text-base">{{ $t("vzg.eleProfile") }}</h2>
      <button class="btn text-xs" v-tip="$t('vzg.exportTip')" @click="$emit('export')">
        ⤓ SVG
      </button>
    </div>
    <p class="muted m-0 mb-1 text-xs">
      {{ $t("vzg.eleTop", { m: Math.round(summary.top[1]), km: km(summary.top[0]) }) }} ·
      {{ $t("vzg.eleBottom", { m: Math.round(summary.bottom[1]), km: km(summary.bottom[0]) }) }}
      <template v-if="steepest">
        ·
        {{
          $t("vzg.eleSteepest", { g: fmtG(steepest.g), from: km(steepest.a), to: km(steepest.b) })
        }}
      </template>
      · {{ $t("vzg.eleNote") }}
    </p>
    <div class="overflow-x-auto">
      <svg
        ref="svg"
        :viewBox="`0 0 ${W} ${H}`"
        :width="W"
        :height="H"
        class="ele block font-[inherit]"
        role="img"
        :aria-label="`${$t('vzg.eleProfile')} ${line.ref ?? line.name ?? line.id}`"
      >
        <!-- elevation grid and axis -->
        <g font-size="10" class="mono">
          <template v-for="m in axis.ticks" :key="m">
            <line :x1="L" :x2="W - R" :y1="y(m)" :y2="y(m)" class="grid" />
            <text :x="L - 4" :y="y(m) + 3.5" text-anchor="end" class="axis">{{ m }}</text>
          </template>
          <text :x="4" :y="TOP - 6" class="axis">{{ $t("vzg.eleUnit") }}</text>
        </g>
        <!-- terrain -->
        <path :d="groundPath" class="ground" />
        <!-- stations -->
        <g font-size="10">
          <g v-for="s in stations" :key="`${s.p.km}${s.p.label}`">
            <line
              v-if="s.label"
              :x1="s.px"
              :x2="s.px"
              :y1="TOP - 4"
              :y2="s.py"
              class="station-line"
            />
            <text
              v-if="s.label"
              :transform="`translate(${s.px + 3},${TOP - 6}) rotate(-50)`"
              :class="s.p.kind === 'station' ? 'name' : 'halt-name'"
            >
              {{ s.p.label.length > 22 ? `${s.p.label.slice(0, 21)}…` : s.p.label }}
            </text>
          </g>
        </g>
        <!-- track: tunnels dashed, bridges thick -->
        <path :d="rail" class="rail" />
        <g
          v-for="b in bridges"
          :key="`b${b.s.kmFrom}`"
          v-tip="{
            title: b.s.name ?? $t('vzg.bandBridge'),
            lines: [`${b.s.length} m`, `km ${km(b.s.kmFrom, 3)} – ${km(b.s.kmTo, 3)}`],
          }"
          class="hit"
        >
          <path :d="b.d" class="bridge" />
        </g>
        <g
          v-for="tn in tunnels"
          :key="`t${tn.s.kmFrom}`"
          v-tip="{
            title: tn.s.name ?? $t('vzg.bandTunnel'),
            lines: [`${tn.s.length} m`, `km ${km(tn.s.kmFrom, 3)} – ${km(tn.s.kmTo, 3)}`],
          }"
          class="hit"
        >
          <path :d="tn.d" class="tunnel-gap" />
          <path :d="tn.d" class="tunnel" />
        </g>
        <g>
          <template v-for="s in stations" :key="`d${s.p.km}${s.p.label}`">
            <rect
              v-if="s.p.kind === 'station'"
              :x="s.px - 3"
              :y="s.py - 3"
              width="6"
              height="6"
              class="station"
            />
            <circle v-else :cx="s.px" :cy="s.py" r="2.5" class="halt" />
          </template>
        </g>
        <!-- hover targets per gradient section over the plot -->
        <rect
          v-for="(s, i) in sections"
          :key="`h${i}`"
          v-tip="sectionTip(s)"
          data-tip-at="pointer"
          :x="Math.min(x(s.a), x(s.b))"
          :y="TOP"
          :width="Math.max(1, Math.abs(x(s.b) - x(s.a)))"
          :height="PH"
          fill="transparent"
          class="hit"
        />
        <line :x1="L" :x2="W - R" :y1="BOTTOM" :y2="BOTTOM" class="rule" />
        <!-- gradient band -->
        <g font-size="9" class="mono">
          <text :x="L - 4" :y="BOTTOM + 8 + BAND / 2 + 3" text-anchor="end" class="axis">‰</text>
          <g v-for="(s, i) in sections" :key="`g${i}`" v-tip="sectionTip(s)" class="hit">
            <rect
              :x="Math.min(x(s.a), x(s.b))"
              :y="BOTTOM + 8"
              :width="Math.max(0.5, Math.abs(x(s.b) - x(s.a)))"
              :height="BAND"
              class="cell"
              :fill-opacity="bandFill(s.g)"
            />
            <text
              v-if="Math.abs(x(s.b) - x(s.a)) >= 24"
              :x="(x(s.a) + x(s.b)) / 2"
              :y="BOTTOM + 8 + BAND / 2 + 3"
              text-anchor="middle"
            >
              {{ fmtG(s.g) }}
            </text>
          </g>
        </g>
        <!-- km axis -->
        <g font-size="10" class="mono">
          <template v-for="k in kmTicks" :key="k">
            <line
              :x1="x(k)"
              :x2="x(k)"
              :y1="BOTTOM + 8 + BAND"
              :y2="BOTTOM + 8 + BAND + 4"
              class="rule"
            />
            <text :x="x(k)" :y="H - 6" text-anchor="middle" class="axis">{{ km(k, 0) }}</text>
          </template>
        </g>
      </svg>
    </div>
  </section>
</template>

<style scoped>
.ele text {
  fill: var(--fg);
}
.ele .axis {
  fill: var(--muted);
}
.ele .grid {
  stroke: var(--line);
  stroke-width: 1;
}
.ele .rule {
  stroke: var(--muted);
  stroke-width: 1;
}
.ele .ground {
  fill: var(--muted);
  fill-opacity: 0.18;
  stroke: var(--muted);
  stroke-opacity: 0.5;
  stroke-width: 0.75;
}
.ele .rail {
  fill: none;
  stroke: var(--accent);
  stroke-width: 2;
  stroke-linejoin: round;
}
.ele .bridge {
  fill: none;
  stroke: var(--fg);
  stroke-width: 4;
}
.ele .tunnel-gap {
  fill: none;
  stroke: var(--bg);
  stroke-width: 3;
}
.ele .tunnel {
  fill: none;
  stroke: var(--accent);
  stroke-width: 2;
  stroke-dasharray: 4 3;
}
.ele .station-line {
  stroke: var(--line);
  stroke-dasharray: 2 3;
}
.ele .station {
  fill: var(--fg);
}
.ele .halt {
  fill: var(--bg);
  stroke: var(--fg);
  stroke-width: 1.5;
}
.ele .name {
  font-weight: 600;
}
.ele .halt-name {
  fill: var(--muted);
}
.ele .cell {
  fill: var(--accent);
  stroke: var(--bg);
  stroke-width: 0.5;
}
.ele .hit {
  cursor: help;
}
</style>
