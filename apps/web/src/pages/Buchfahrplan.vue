<script setup lang="ts">
// Buchfahrplan (driver's timetable) of a train over its whole route in the VzG data, e.g.
// /buchfahrplan/RJ-113: one continuous strip through all the lines it runs on (routed from its
// stops, lib/buchfahrplan-route.ts), with each line's km, permitted speeds, bridges and tunnels,
// stations and main signals, and the train's times — at its stops from HAFAS (realtime forecast
// with Live on), at the stations it passes from a running-time model (lib/buchfahrplan.ts). A red
// line marks where the train is now; the page scrolls along with it. ?at=HH:MM (simulated clock,
// ?x= time-lapse factor) for trying it out when the train isn't running; ?d=YYYY-MM-DD another
// day's run (the train page passes its date).
import type { Trip } from "@zugx/hafas";
import type { VzgElevation, VzgLine, VzgStructure } from "@zugx/vzg";
import { vehicleFor } from "@zugx/vzg/dynamics";
import { reserveClass } from "../lib/bf-plan.ts";
import type { Routing } from "@zugx/vzg/routing";
import { useEventListener, useGeolocation, useIntervalFn, useWakeLock } from "@vueuse/core";
import { computed, nextTick, ref, shallowRef, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useI18n } from "../i18n/index.ts";
import { api } from "../lib/api.ts";
import { runProfile, runTimes, type RunStop } from "../lib/buchfahrplan.ts";
import { kmLine, project } from "../lib/buchfahrplan-gps.ts";
import { routeStops } from "../lib/buchfahrplan-route.ts";
import { buildSheet, legAt, type Sheet, type SheetRow } from "../lib/buchfahrplan-sheet.ts";
import { delayColor, fmtSignedDelay } from "../lib/delay.ts";
import { findTrains } from "../lib/find-train.ts";
import { fromLocalInput, hhmm, ms, viennaDate } from "../lib/format.ts";
import { liveMode } from "../lib/live.ts";
import { useAutoRefresh } from "../lib/refresh.ts";
import type { TipContent } from "../lib/tip.ts";
import { usePageTitle } from "../lib/title.ts";
import { trainLink } from "../lib/country.ts";
import { slugToTrain } from "../lib/url.ts";
import { vzgElevation, vzgFile, vzgLine } from "../lib/vzg-data.ts";

const route = useRoute();
const router = useRouter();
const { t, locale } = useI18n();

const name = computed(() => slugToTrain(String(route.params.train)));

// ---- clock: real, or simulated from ?at=HH:MM (today or ?d=) running ?x= times as fast
const simStart = computed(() => {
  if (typeof route.query.at !== "string") return undefined;
  const day = typeof route.query.d === "string" ? route.query.d : viennaDate();
  const z = fromLocalInput(`${day}T${route.query.at}`);
  return z ? { at: z.epochMilliseconds, real: Date.now() } : undefined;
});
const lapse = computed(() => Math.max(1, Number(route.query.x) || 1));
const clock = () =>
  simStart.value
    ? simStart.value.at + (Date.now() - simStart.value.real) * lapse.value
    : Date.now();
const now = ref(clock());
useIntervalFn(() => (now.value = clock()), 1000);
watch(simStart, () => (now.value = clock()));

// ---- data: the train, the routing data, the lines it runs on
const trip = shallowRef<Trip>();
const sheet = shallowRef<Sheet>();
const error = ref<string>();
const loading = ref(false);
let routing: Promise<Routing | undefined> | undefined;

async function loadTrip(background = false) {
  loading.value = true;
  try {
    // the run of ?d= (from the train page), else today's
    const day = typeof route.query.d === "string" ? route.query.d : undefined;
    const when =
      (day && !simStart.value && fromLocalInput(`${day}T12:00`)) ||
      Temporal.Instant.fromEpochMilliseconds(now.value);
    const found = await findTrains(name.value, when, "at");
    if (!found.length) {
      error.value = t("bfp.notFound", { train: name.value });
      return;
    }
    trip.value = await api(background).trip(found[0]!.journeyId, true);
    error.value = undefined;
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e);
  } finally {
    loading.value = false;
  }
}
watch([name, simStart, () => route.query.d], () => loadTrip(), { immediate: true });
useAutoRefresh(() => {
  if (trip.value && liveMode.value) void loadTrip(true);
}, 30_000);

/** the stops it calls at (not cancelled), by index in the stop list */
const calls = computed(() =>
  (trip.value?.stopovers ?? []).flatMap((s, i) => (s.cancelled ? [] : [{ s, i }])),
);
// the route over the lines: only when the stops change (not on every realtime refresh)
const stopKey = computed(() => calls.value.map((c) => c.s.stop.id).join());
watch(stopKey, async () => {
  const cs = calls.value;
  if (!cs.length) return;
  routing ??= vzgFile<Routing>("routing", "at");
  const r = await routing;
  if (!r) return;
  const chains = routeStops(
    r.lines,
    cs.map(({ s }) => ({
      id: s.stop.id,
      ...(s.stop.lat !== undefined ? { lat: s.stop.lat, lon: s.stop.lon! } : {}),
      ...(s.arr ? { arr: Date.parse(s.arr.planned) } : {}),
      ...(s.dep ? { dep: Date.parse(s.dep.planned) } : {}),
    })),
  );
  // chain stop indices → the train's stop list
  for (const c of chains) for (const st of c.stops) st.i = cs[st.i]!.i;
  const ids = [...new Set(chains.flatMap((c) => c.legs.map((l) => l.line)))];
  const lines = new Map<string, VzgLine>();
  const elevations = new Map<string, VzgElevation>();
  await Promise.all(
    ids.map(async (id) => {
      const [l, e] = await Promise.all([
        vzgLine<VzgLine>(id),
        vzgElevation<VzgElevation>(id).catch(() => undefined),
      ]);
      if (l) lines.set(id, l);
      if (e) elevations.set(id, e);
    }),
  );
  sheet.value = buildSheet(
    chains,
    lines,
    (trip.value?.stopovers ?? []).map((s) => s.stop.name),
    elevations,
  );
});

usePageTitle(() => [t("bfp.title"), name.value]);

// ---- times: plan and (Live) forecast, per chain: running-time model stretched to the stops
// the category's typical vehicle (@zugx/vzg/dynamics): top speed, tractive effort, braking
const vehicle = computed(() => vehicleFor(trip.value?.line.category ?? ""));
const profiles = computed(() => {
  const sh = sheet.value;
  if (!sh) return [];
  return sh.chains.map((c) =>
    c.stops.length > 1
      ? runProfile(
          sh.speeds,
          c.s0,
          c.s1,
          c.stops.map((x) => x.s),
          vehicle.value,
          sh.grades,
        )
      : undefined,
  );
});
function runStops(stops: { i: number; s: number }[], actual: boolean): RunStop[] {
  const sts = trip.value?.stopovers ?? [];
  return stops.map(({ i, s }, k) => {
    const st = sts[i]!;
    const arr = k > 0 ? ms(actual ? (st.arr?.actual ?? st.arr?.planned) : st.arr?.planned) : NaN;
    const dep =
      k < stops.length - 1
        ? ms(actual ? (st.dep?.actual ?? st.dep?.planned) : st.dep?.planned)
        : NaN;
    return {
      km: s,
      ...(Number.isFinite(arr) ? { arr } : {}),
      ...(Number.isFinite(dep) ? { dep } : {}),
    };
  });
}
function timesOf(actual: boolean) {
  const sh = sheet.value;
  if (!sh || !trip.value) return [];
  return sh.chains.flatMap((c, k) => {
    const p = profiles.value[k];
    return p ? [{ c, r: runTimes(p, runStops(c.stops, actual)) }] : [];
  });
}
const planned = computed(() => timesOf(false));
const forecast = computed(() => (liveMode.value ? timesOf(true) : []));
const timeAt = (ts: typeof planned.value, s: number) => {
  const c = ts.find((x) => s >= x.c.s0 - 1e-6 && s <= x.c.s1 + 1e-6);
  return c?.r.timeAt(s);
};
/** the train now by the model: on the forecast (Live) or the plan */
const modelPosition = computed(() => {
  for (const x of liveMode.value ? forecast.value : planned.value) {
    const p = x.r.at(now.value);
    if (p) return { ...p, s: p.km };
  }
  return undefined;
});

// ---- GPS (button, for riding along): the phone's fixes projected onto the route; while fresh
// they place the train instead of the model, extrapolated with the measured speed between fixes.
// The position stays in the browser (no request carries it).
const gpsAvailable = typeof navigator !== "undefined" && "geolocation" in navigator;
const gpsOn = ref(false);
const gpsError = ref<string>();
type Fix = { s: number; t: number; acc: number; v?: number };
const fix = shallowRef<Fix>();
/** the last fix that was too far from the route (m), for the note */
const offRoute = ref<number>();
const kmLines = computed(() =>
  (sheet.value?.legs ?? []).map((l) => kmLine(l.track.geo ?? l.line.tracks[0]?.geo)),
);
function onFix(p: { coords: Omit<GeolocationCoordinates, "toJSON">; timestamp: number }) {
  const sh = sheet.value;
  if (!sh) return;
  const { latitude, longitude, accuracy, speed } = p.coords;
  gpsError.value = undefined;
  // the nearest leg; between parallel lines the one nearer the last fix (or the model)
  const near = fix.value?.s ?? modelPosition.value?.km;
  let best: { s: number; dist: number; score: number } | undefined;
  sh.legs.forEach((leg, i) => {
    const kl = kmLines.value[i];
    if (!kl) return;
    const r = project(kl, latitude, longitude);
    const lo = Math.min(leg.from, leg.to);
    const hi = Math.max(leg.from, leg.to);
    if (r.km < lo - 0.3 || r.km > hi + 0.3) return;
    const s = leg.s0 + leg.dir * (Math.min(hi, Math.max(lo, r.km)) - leg.from);
    const score = r.dist + (near !== undefined ? Math.abs(s - near) * 20 : 0);
    if (!best || score < best.score) best = { s, dist: r.dist, score };
  });
  if (!best || best.dist > Math.max(150, accuracy * 1.5)) {
    offRoute.value = best ? Math.round(best.dist) : undefined;
    return;
  }
  offRoute.value = undefined;
  const prev = fix.value;
  const dt = prev ? (p.timestamp - prev.t) / 1000 : 0;
  // m/s: the receiver's own (Doppler) speed, else from the last fix
  const v =
    speed !== null && speed >= 0
      ? speed
      : prev && dt > 0 && dt < 30
        ? Math.max(0, ((best.s - prev.s) * 1000) / dt)
        : undefined;
  // a jump between two fixes is no speed: no more than the train can run
  const vOk = v !== undefined && v <= (vehicle.value.vmax / 3.6) * 1.2 ? v : undefined;
  fix.value = {
    s: best.s,
    t: p.timestamp,
    acc: accuracy,
    ...(vOk !== undefined ? { v: vOk } : {}),
  };
}
// a timeout or lost signal is reported, but the watch goes on (the next fix clears it)
const geo = useGeolocation({
  enableHighAccuracy: true,
  maximumAge: 2000,
  timeout: 30_000,
  immediate: false,
});
watch(geo.locatedAt, (at) => {
  if (gpsOn.value && at !== null) onFix({ coords: geo.coords.value, timestamp: at });
});
watch(geo.error, (e) => {
  if (gpsOn.value && e)
    gpsError.value = t(e.code === e.PERMISSION_DENIED ? "bfp.gpsDenied" : "bfp.gpsUnavailable");
});
const wake = useWakeLock();
watch(gpsOn, (on) => {
  geo.pause();
  fix.value = undefined;
  gpsError.value = undefined;
  if (!on) {
    wake.release().catch(() => {});
    return;
  }
  // the screen stays on while riding along
  if (wake.isSupported.value) wake.request("screen").catch(() => {});
  geo.resume();
});
/** the train by GPS: the last fix (≤ 60 s old), moved on at its speed (≤ 20 s) */
const gpsPosition = computed(() => {
  const f = fix.value;
  const sh = sheet.value;
  if (!gpsOn.value || !f || !sh || simStart.value) return undefined;
  const age = (now.value - f.t) / 1000;
  if (age > 60) return undefined;
  const v = f.v ?? 0;
  const s = Math.min(sh.length, f.s + (v * Math.max(0, Math.min(age, 20))) / 1000);
  // speed unknown until the receiver reports one or there are two fixes
  const kmh = f.v === undefined ? NaN : v * 3.6;
  return { km: s, s, v: kmh, stopped: f.v !== undefined && v < 0.5, acc: f.acc };
});
const gpsNote = computed(() => {
  if (!gpsOn.value) return undefined;
  if (gpsError.value) return gpsError.value;
  if (simStart.value) return t("bfp.gpsSim");
  if (offRoute.value !== undefined) return t("bfp.gpsOff", { m: offRoute.value });
  if (!gpsPosition.value) return t("bfp.gpsWaiting");
  return undefined;
});
/** the train now: by GPS while there are fresh fixes, else by the model */
const position = computed(() => {
  const g = gpsPosition.value;
  if (g) return g;
  const m = modelPosition.value;
  return m && { ...m, acc: undefined };
});

const status = computed(() => {
  const sh = sheet.value;
  if (!sh?.chains.length || position.value) return undefined;
  const all = sh.chains.flatMap((c) => runStops(c.stops, liveMode.value));
  if (now.value < (all[0]?.dep ?? 0)) return "before";
  if (now.value > (all.at(-1)?.arr ?? Infinity)) return "after";
  return "outside";
});

// ---- layout
const W = 760;
const TOP = 40;
const BOTTOM = 30;
const COL = {
  km: 44,
  v0: 58,
  v1: 158,
  vnum: 186,
  st: 196,
  sym: 214,
  name: 226,
  arr: 560,
  dep: 624,
  fc: 700,
};
const ZOOMS = [25, 40, 100];
const z = computed(() => (ZOOMS.includes(Number(route.query.z)) ? Number(route.query.z) : 40));
const H = computed(() => TOP + BOTTOM + (sheet.value?.length ?? 0) * z.value);
const y = (s: number) => TOP + s * z.value;

const kmText = (km: number, d = 1) =>
  (Math.round(km * 10 ** d) === 0 ? 0 : km).toLocaleString(locale.value, {
    minimumFractionDigits: d,
    maximumFractionDigits: d,
  });
/** whole km labelled where there is room */
const ticks = computed(() => {
  const every = z.value >= 40 ? 1 : 2;
  return (sheet.value?.ticks ?? []).map((k) => ({ ...k, label: k.km % every === 0 }));
});

// permitted speed in the direction of travel
const sections = computed(() => (sheet.value?.speeds ?? []).map(([a, b, v]) => ({ a, b, v })));
/** speed axis up to the top speed on the route (not the train's) */
const vScale = computed(() => {
  const top = Math.max(0, ...sections.value.map((s) => s.v ?? 0));
  return Math.max(100, Math.ceil(Math.min(top, vehicle.value.vmax) / 20) * 20);
});
const vx = (v: number) => COL.v0 + (Math.min(v, vScale.value) / vScale.value) * (COL.v1 - COL.v0);
const speedPath = computed(() => {
  let d = "";
  let lastB = Number.NaN;
  for (const s of sections.value) {
    if (s.v === null) {
      lastB = Number.NaN;
      continue;
    }
    d += `${Math.abs(lastB - s.a) < 1e-6 ? "L" : "M"}${vx(s.v)},${y(s.a)}L${vx(s.v)},${y(s.b)}`;
    lastB = s.b;
  }
  return d;
});
/** the calculated speed (running-time model): the speed–distance diagram in the speed column */
const modelPath = computed(() =>
  profiles.value
    .map((p) =>
      p
        ? p.km
            .filter((_, i) => i % 2 === 0 || i === p.km.length - 1)
            .map((s, k) => {
              const i = Math.min(p.km.length - 1, k * 2);
              return `${k ? "L" : "M"}${vx(p.v[i]!).toFixed(1)},${y(s).toFixed(1)}`;
            })
            .join("")
        : "",
    )
    .join(""),
);
/**
 * technical (calculated) against scheduled running time per stop-to-stop section: the minimum
 * by the model and the planned time, the reserve in % of the minimum
 */
const runningTimes = computed(() => {
  const sh = sheet.value;
  const sts = trip.value?.stopovers ?? [];
  if (!sh) return [];
  return sh.chains.flatMap((c, k) => {
    const p = profiles.value[k];
    if (!p) return [];
    const idx = (s: number) => Math.round(Math.abs(s - c.s0) / 0.05);
    return c.stops.slice(1).flatMap((b, q) => {
      const a = c.stops[q]!;
      const tech = (p.t[Math.min(p.t.length - 1, idx(b.s))]! - p.t[idx(a.s)]!) / 60;
      const dep = ms(sts[a.i]?.dep?.planned);
      const arr = ms(sts[b.i]?.arr?.planned);
      const plan = Number.isFinite(dep) && Number.isFinite(arr) ? (arr - dep) / 60_000 : NaN;
      if (!(tech > 0) || !Number.isFinite(plan)) return [];
      return [
        {
          from: sts[a.i]!.stop.name,
          to: sts[b.i]!.stop.name,
          km: Math.abs(b.s - a.s),
          tech,
          plan,
          cls: reserveClass(plan, tech),
        },
      ];
    });
  });
});
const showTimes = ref(false);
/** new permitted speed where it changes, the Buchfahrplan's column 2 */
const changes = computed(() => {
  const out: { s: number; v: number }[] = [];
  let prev: number | null | undefined;
  for (const x of sections.value) {
    if (x.v !== prev && x.v !== null) out.push({ s: x.a, v: x.v });
    prev = x.v;
  }
  // close together (a short slow stretch): the later one, what the driver must keep to
  return out.filter((c, i) => !out[i + 1] || Math.abs(y(out[i + 1]!.s) - y(c.s)) >= 11);
});

const structTip = (s: VzgStructure): TipContent => ({
  title: s.name ?? t(s.kind === "bridge" ? "vzg.bandBridge" : "vzg.bandTunnel"),
  lines: [`${s.length} m`, `km ${kmText(s.kmFrom, 3)} – ${kmText(s.kmTo, 3)}`],
});

/** signals only where they don't crowd the stations */
const shown = computed(() => {
  const rows = sheet.value?.rows ?? [];
  const taken: number[] = [];
  const keep = new Set<SheetRow>();
  for (const r of [
    ...rows.filter((r) => r.kind !== "signal"),
    ...rows.filter((r) => r.kind === "signal"),
  ]) {
    const yy = y(r.s);
    if (r.kind === "signal" && taken.some((v) => Math.abs(v - yy) < 12)) continue;
    taken.push(yy);
    keep.add(r);
  }
  return rows.filter((r) => keep.has(r));
});
const stopOf = (r: SheetRow) => (r.stop === undefined ? undefined : trip.value?.stopovers[r.stop]);

/** "14:23" at a stop; passing times with tenths of a minute ("14:31.4"), as in the Buchfahrplan */
const zoned = (t: number) =>
  Temporal.Instant.fromEpochMilliseconds(t).toZonedDateTimeISO("Europe/Vienna");
const two = (n: number) => String(n).padStart(2, "0");
function passText(t: number) {
  const x = zoned(Math.round(t / 6000) * 6000);
  return `${two(x.hour)}:${two(x.minute)}.${Math.floor(x.second / 6)}`;
}
const delayMin = (planned?: string, actual?: string) =>
  planned && actual ? Math.round((ms(actual) - ms(planned)) / 60_000) : undefined;

const nowText = computed(() => {
  const p = position.value;
  const sh = sheet.value;
  if (!p || !sh) return "";
  const x = zoned(now.value);
  const at = legAt(sh, p.s);
  const where = at ? `${at.leg.line.ref ?? ""} km ${kmText(at.km)}`.trim() : "";
  const base = `${two(x.hour)}:${two(x.minute)}:${two(x.second)} · ${where} · ${p.stopped ? t("bfp.stopped") : Number.isFinite(p.v) ? `${Math.round(p.v)} km/h` : "– km/h"}`;
  if (p.acc === undefined) return base;
  // by GPS: how late against the plan at this point
  const plan = timeAt(planned.value, p.s);
  const d = plan === undefined ? undefined : (now.value - plan) / 60_000;
  const late =
    d === undefined
      ? ""
      : ` · ${t("bfp.gpsVsPlan", { d: `${d < 0 ? "−" : "+"}${Math.abs(d).toFixed(1)}′` })}`;
  return `${base} · GPS ±${Math.round(p.acc)} m${late}`;
});
const lineText = (l: VzgLine) => {
  const n = l.ref && l.name?.startsWith(l.ref) ? l.name.slice(l.ref.length).trim() : l.name;
  return [l.ref, n].filter(Boolean).join(" ");
};

// ---- follow the train: keep the red line a quarter down the window; scrolling by hand stops it
const chart = ref<SVGSVGElement>();
const follow = ref(true);
function scrollToTrain() {
  const p = position.value;
  const el = chart.value;
  if (!el) return;
  const target = p ? y(p.s) : status.value === "after" ? H.value : 0;
  const top = el.getBoundingClientRect().top + scrollY + target - innerHeight / 4;
  scrollTo({ top: Math.max(0, top), behavior: "smooth" });
}
watch(
  [() => position.value?.s, chart],
  async () => {
    if (!follow.value) return;
    await nextTick();
    scrollToTrain();
  },
  { flush: "post" },
);
for (const ev of ["wheel", "touchmove"] as const)
  useEventListener(window, ev, () => (follow.value = false), { passive: true });
useEventListener(window, "keydown", (e: KeyboardEvent) => {
  if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(e.key))
    follow.value = false;
});
function resume() {
  follow.value = true;
  scrollToTrain();
}

function setQuery(patch: Record<string, string | undefined>) {
  const q: Record<string, string> = {};
  for (const [k, v] of Object.entries({ ...route.query, ...patch }))
    if (typeof v === "string") q[k] = v;
  void router.replace({ query: q });
}
function openLine(to: string, e: MouseEvent) {
  if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
  e.preventDefault();
  void router.push(to);
}
const vzgHref = (l: { line: VzgLine; track: { track: string }; from: number; dir: number }) =>
  `/vzg/${l.line.id}?km=${Math.round(l.from * 10) / 10}${l.track.track !== l.line.tracks[0]?.track ? `&t=${l.track.track}` : ""}${(l.track.track === "2") === l.dir > 0 ? "&rev=1" : ""}`;
</script>

<template>
  <section>
    <div class="flex flex-wrap items-center gap-2">
      <h1 class="m-0 text-xl">{{ $t("bfp.title") }}</h1>
      <RouterLink :to="trainLink(name, undefined, 'at')" class="text-lg font-semibold">{{
        name
      }}</RouterLink>
      <span v-if="trip" class="muted text-sm">→ {{ trip.direction }}</span>
      <span class="flex flex-wrap items-center gap-1 text-xs">
        <button class="btn" :class="follow && 'btn-on'" :aria-pressed="follow" @click="resume">
          ⤓ {{ $t("bfp.follow") }}
        </button>
        <button
          v-if="gpsAvailable"
          class="btn"
          :class="gpsOn && 'btn-on'"
          :aria-pressed="gpsOn"
          v-tip="$t('bfp.gpsTip')"
          @click="gpsOn = !gpsOn"
        >
          ⌖ GPS
        </button>
        <span class="muted ml-2">{{ $t("vzg.zoom") }}</span>
        <button
          v-for="v in ZOOMS"
          :key="v"
          class="btn"
          :class="z === v && 'btn-on'"
          :aria-pressed="z === v"
          @click="setQuery({ z: v === 40 ? undefined : String(v) })"
        >
          {{ v }} px/km
        </button>
      </span>
    </div>
    <p class="muted my-1 text-xs">
      <template v-if="sheet?.legs.length">
        <template v-for="(l, i) in sheet.legs" :key="i"
          >{{ i ? " → " : ""
          }}<RouterLink :to="vzgHref(l)"
            ><span class="mono">{{ l.line.ref ?? l.line.id }}</span></RouterLink
          ></template
        >
        ·
      </template>
      {{ liveMode ? $t("bfp.live") : $t("bfp.plan") }}
      <template v-if="simStart">
        ·
        <span class="text-[var(--warn)]">{{
          $t("bfp.simulated", { at: String(route.query.at), x: lapse })
        }}</span>
      </template>
      · {{ $t("bfp.legend") }}
    </p>
    <p v-if="error" class="text-[var(--bad)]">{{ error }}</p>
    <p v-else-if="(loading && !trip) || (trip && !sheet)" class="muted">
      {{ $t("common.loading") }}
    </p>
    <p v-else-if="sheet && !sheet.legs.length" class="muted">
      {{ $t("bfp.noRoute", { train: name }) }}
    </p>
    <p v-if="gpsNote" class="text-sm text-[var(--warn)]">{{ gpsNote }}</p>
    <p v-if="status && sheet?.legs.length" class="muted text-sm">
      {{ $t(`bfp.${status}`) }}
    </p>

    <div v-if="sheet?.legs.length" class="overflow-x-auto">
      <svg
        ref="chart"
        :viewBox="`0 0 ${W} ${H}`"
        :width="W"
        :height="H"
        class="bfp block font-[inherit]"
        role="img"
        :aria-label="`${$t('bfp.title')} ${name}`"
      >
        <g class="hdr" font-size="10">
          <text :x="COL.km" y="14" text-anchor="end">km</text>
          <text :x="(COL.v0 + COL.v1) / 2" y="14" text-anchor="middle">km/h</text>
          <text :x="COL.name" y="14">{{ $t("vzg.stations") }}</text>
          <text :x="COL.arr" y="14" text-anchor="end">{{ $t("bfp.arr") }}</text>
          <text :x="COL.dep" y="14" text-anchor="end">{{ $t("bfp.dep") }}</text>
          <text v-if="liveMode" :x="COL.fc" y="14" text-anchor="end">
            {{ $t("bfp.forecast") }}
          </text>
          <text
            v-for="v in [0, vScale / 2, vScale]"
            :key="v"
            :x="vx(v)"
            y="30"
            text-anchor="middle"
            class="mono"
          >
            {{ v }}
          </text>
        </g>
        <line :x1="0" :x2="W" :y1="TOP - 6" :y2="TOP - 6" class="rule" />
        <!-- the lines: a band where each begins, linking to its VzG chart -->
        <g font-size="10">
          <a
            v-for="(l, i) in sheet.legs"
            :key="`l${i}`"
            :href="vzgHref(l)"
            class="leg"
            @click="openLine(vzgHref(l), $event)"
          >
            <line :x1="0" :x2="W" :y1="y(l.s0)" :y2="y(l.s0)" class="leg-line" />
            <text :x="W - 4" :y="y(l.s0) + 11" text-anchor="end">
              {{ lineText(l.line) }} · {{ $t("vzg.track") }} {{ l.track.track }}
            </text>
          </a>
        </g>
        <!-- km axis (each line's own km) -->
        <g font-size="10" class="mono">
          <template v-for="k in ticks" :key="`k${k.s}`">
            <line :x1="COL.km + 4" :x2="COL.km + 10" :y1="y(k.s)" :y2="y(k.s)" class="tick" />
            <text v-if="k.label" :x="COL.km" :y="y(k.s) + 3.5" text-anchor="end">{{ k.km }}</text>
          </template>
        </g>
        <!-- permitted speed: diagram and the new speed where it changes -->
        <line :x1="COL.v0" :x2="COL.v0" :y1="TOP - 6" :y2="H - BOTTOM" class="grid" />
        <path :d="speedPath" class="speed" />
        <path :d="modelPath" class="model" />
        <g font-size="10" class="mono">
          <text
            v-for="c in changes"
            :key="`c${c.s}`"
            :x="COL.vnum"
            :y="y(c.s) + 3.5"
            text-anchor="end"
            class="vnum"
          >
            {{ c.v }}
          </text>
        </g>
        <!-- bridges and tunnels -->
        <g
          v-for="(s, i) in sheet.structures"
          :key="`s${i}`"
          v-tip="structTip(s)"
          class="hit"
          :class="s.kind"
        >
          <rect
            :x="COL.st - 3"
            :y="y(s.a) - 2"
            width="12"
            :height="y(s.b) - y(s.a) + 4"
            fill="transparent"
          />
          <rect
            v-if="s.kind === 'tunnel'"
            :x="COL.st"
            :y="y(s.a)"
            width="6"
            :height="Math.max(1.5, y(s.b) - y(s.a))"
          />
          <path
            v-else
            :d="`M${COL.st},${y(s.a)}v${Math.max(1.5, y(s.b) - y(s.a))}M${COL.st + 6},${y(s.a)}v${Math.max(1.5, y(s.b) - y(s.a))}`"
          />
        </g>
        <!-- stations, halts, main signals; times -->
        <g font-size="11">
          <g v-for="r in shown" :key="`${r.kind}${r.s}${r.label}`">
            <line
              v-if="r.kind !== 'signal'"
              :x1="COL.sym"
              :x2="W"
              :y1="y(r.s)"
              :y2="y(r.s)"
              class="row-line"
              :class="r.stop !== undefined && 'row-stop'"
            />
            <rect
              v-if="r.kind === 'station'"
              :x="COL.sym - 4"
              :y="y(r.s) - 4"
              width="8"
              height="8"
              class="station"
            />
            <circle v-else-if="r.kind === 'halt'" :cx="COL.sym" :cy="y(r.s)" r="3.5" class="halt" />
            <path v-else :d="`M${COL.sym - 6},${y(r.s)}h6`" class="signal" />
            <text
              :x="COL.name"
              :y="y(r.s) - 2"
              :class="
                r.kind === 'signal' ? 'sig mono' : r.stop !== undefined ? 'name stop' : 'name'
              "
            >
              {{ r.label }}
            </text>
            <!-- stop: arrival, departure, forecast; passing: modelled time -->
            <template v-if="stopOf(r)">
              <text :x="COL.arr" :y="y(r.s) - 2" text-anchor="end" class="mono">
                {{ hhmm(stopOf(r)!.arr?.planned) }}
              </text>
              <text :x="COL.dep" :y="y(r.s) - 2" text-anchor="end" class="mono strong">
                {{ hhmm(stopOf(r)!.dep?.planned) }}
              </text>
              <text
                v-if="liveMode && (stopOf(r)!.dep?.actual ?? stopOf(r)!.arr?.actual)"
                :x="COL.fc"
                :y="y(r.s) - 2"
                text-anchor="end"
                class="mono"
                :fill="
                  delayColor(
                    delayMin(
                      stopOf(r)!.dep?.planned ?? stopOf(r)!.arr?.planned,
                      stopOf(r)!.dep?.actual ?? stopOf(r)!.arr?.actual,
                    ),
                  )
                "
              >
                {{ hhmm(stopOf(r)!.dep?.actual ?? stopOf(r)!.arr?.actual) }}
                {{
                  fmtSignedDelay(
                    delayMin(
                      stopOf(r)!.dep?.planned ?? stopOf(r)!.arr?.planned,
                      stopOf(r)!.dep?.actual ?? stopOf(r)!.arr?.actual,
                    ) ?? 0,
                  )
                }}
              </text>
            </template>
            <template v-else-if="r.kind !== 'signal' && timeAt(planned, r.s) !== undefined">
              <text :x="COL.dep" :y="y(r.s) - 2" text-anchor="end" class="mono pass">
                {{ passText(timeAt(planned, r.s)!) }}
              </text>
              <text
                v-if="timeAt(forecast, r.s) !== undefined"
                :x="COL.fc"
                :y="y(r.s) - 2"
                text-anchor="end"
                class="mono pass"
              >
                {{ passText(timeAt(forecast, r.s)!) }}
              </text>
            </template>
          </g>
        </g>
        <!-- where the route leaves the data (abroad): a break -->
        <g font-size="10">
          <template v-for="(c, i) in sheet.chains.slice(1)" :key="`g${i}`">
            <rect
              :x="0"
              :y="y(sheet.chains[i]!.s1)"
              :width="W"
              :height="y(c.s0) - y(sheet.chains[i]!.s1)"
              class="gap"
            />
            <text
              :x="W / 2"
              :y="(y(sheet.chains[i]!.s1) + y(c.s0)) / 2 + 3.5"
              text-anchor="middle"
              class="muted-text"
            >
              {{ $t("bfp.gap") }}
            </text>
          </template>
        </g>
        <!-- where the train is now: the run behind it greyed, a red line -->
        <template v-if="position">
          <rect :x="0" :y="TOP - 6" :width="W" :height="y(position.s) - TOP + 6" class="past" />
          <line :x1="0" :x2="W" :y1="y(position.s)" :y2="y(position.s)" class="now" />
          <text
            :x="W - 4"
            :y="y(position.s) + 13"
            text-anchor="end"
            font-size="11"
            class="now-text mono"
          >
            {{ nowText }}
          </text>
        </template>
      </svg>
    </div>
    <details
      v-if="runningTimes.length"
      class="card mt-3 p-2 text-xs"
      :open="showTimes"
      @toggle="showTimes = ($event.target as HTMLDetailsElement).open"
    >
      <summary class="cursor-pointer">{{ $t("bfp.runningTimes") }}</summary>
      <p class="muted my-1">
        {{
          $t("bfp.runningTimesNote", {
            v: vehicle.vmax,
            a: vehicle.a0,
            p: vehicle.power,
            b: vehicle.brake,
          })
        }}
      </p>
      <table class="dense">
        <thead>
          <tr>
            <th class="text-left">{{ $t("bfp.section") }}</th>
            <th>km</th>
            <th>{{ $t("bfp.technical") }}</th>
            <th>{{ $t("bfp.scheduled") }}</th>
            <th>{{ $t("bf.plan.reserveCol") }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(r, k) in runningTimes" :key="k">
            <td>{{ r.from }} – {{ r.to }}</td>
            <td class="mono text-right">{{ kmText(r.km) }}</td>
            <td class="mono text-right">{{ r.tech.toFixed(1) }}′</td>
            <td class="mono text-right">{{ Math.round(r.plan) }}′</td>
            <td class="mono text-right" :class="`res-${r.cls}`">
              {{ Math.round(((r.plan - r.tech) / r.tech) * 100) }} %
            </td>
          </tr>
        </tbody>
      </table>
    </details>
  </section>
</template>

<style scoped>
.bfp text {
  fill: var(--fg);
}
.bfp .hdr text {
  fill: var(--muted);
}
.bfp .rule,
.bfp .tick {
  stroke: var(--muted);
}
.bfp .grid {
  stroke: var(--line);
}
.bfp .speed {
  fill: none;
  stroke: var(--fg);
  stroke-width: 1.5;
}
/* calculated speed (running-time model) */
.bfp .model {
  fill: none;
  stroke: #3b82f6;
  stroke-width: 1;
  opacity: 0.8;
}
.res-neg {
  color: var(--bad);
}
.res-mid {
  color: var(--warn);
}
.res-slack {
  color: var(--muted);
}
.bfp .vnum {
  font-weight: 700;
}
.bfp .row-line {
  stroke: var(--line);
  stroke-dasharray: 2 3;
}
.bfp .row-stop {
  stroke: var(--muted);
  stroke-dasharray: none;
}
.bfp .station {
  fill: var(--fg);
}
.bfp .halt {
  fill: var(--bg);
  stroke: var(--fg);
  stroke-width: 1.5;
}
.bfp .signal {
  stroke: var(--bad);
  stroke-width: 2;
}
.bfp .name {
  font-weight: 400;
}
.bfp .stop {
  font-weight: 700;
}
.bfp .strong {
  font-weight: 700;
}
.bfp .sig {
  fill: var(--muted);
  font-size: 9px;
}
.bfp .pass {
  fill: var(--muted);
  font-style: italic;
}
.bfp .tunnel rect:not([fill]) {
  fill: var(--muted);
}
.bfp .bridge path {
  stroke: var(--fg);
  stroke-width: 1.2;
}
.bfp .hit {
  cursor: help;
}
.bfp .past {
  fill: var(--bg);
  fill-opacity: 0.55;
}
.bfp .leg-line {
  stroke: var(--link);
  stroke-width: 1;
}
.bfp .leg text {
  fill: var(--link);
}
.bfp .leg:hover text {
  text-decoration: underline;
}
.bfp .gap {
  fill: var(--line);
  fill-opacity: 0.4;
}
.bfp .muted-text {
  fill: var(--muted);
}
.bfp .now {
  stroke: var(--bad);
  stroke-width: 2;
}
.bfp .now-text {
  fill: var(--bad);
  font-weight: 700;
}
</style>
