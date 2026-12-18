// Journey search on the timetable (Live off): range RAPTOR (crates/route as WebAssembly, a port
// of minotor; lib/route-wasm.ts) on the routing data built by `vp run route:build` (public/route:
// stops.bin, <day>.bin, stations.json) — locally in the browser, no HAFAS request. Results are turned into the app's `Journey` type, so the journeys page
// renders them like live results (without delays). Prototype: rail only, the next few days.
import type { Journey, Leg, Location, StopEvent } from "@zugx/hafas";
import { productOf } from "@zugx/hafas";
import { VIENNA } from "./format.ts";
import type { RouteStop, Router } from "./route-wasm.ts";
import { stationById } from "./stations.ts";

const BASE = `${import.meta.env.BASE_URL}route/`;

export interface Base {
  router: Router;
  /** HAFAS station id → GTFS parent station id */
  gtfsOf: Record<string, string>;
  /** GTFS parent station id → HAFAS station id */
  hafasOf: Map<string, string>;
}
let base: Promise<Base> | undefined;
/** a day's timetable handle in the router */
const days = new Map<string, Promise<number | undefined>>();

async function bytes(url: string): Promise<Uint8Array | undefined> {
  const r = await fetch(url);
  if (!r.ok) return undefined;
  return new Uint8Array(await r.arrayBuffer());
}

export function loadBase(): Promise<Base> {
  base ??= (async () => {
    const [{ createRouter }, stopsBin, gtfsOf] = await Promise.all([
      import("./route-wasm.ts"),
      bytes(`${BASE}stops.bin`),
      fetch(`${BASE}stations.json`).then((r) => (r.ok ? r.json() : {})) as Promise<
        Record<string, string>
      >,
    ]);
    if (!stopsBin) throw new Error("no timetable routing data (run `vp run route:build`)");
    return {
      router: await createRouter(stopsBin),
      gtfsOf,
      hafasOf: new Map(Object.entries(gtfsOf).map(([h, g]) => [g, h])),
    };
  })();
  return base;
}

export function loadDay(router: Router, day: string): Promise<number | undefined> {
  let p = days.get(day);
  if (!p) {
    p = bytes(`${BASE}${day}.bin`).then((b) => (b ? router.loadDay(b) : undefined));
    days.set(day, p);
  }
  return p;
}

export interface TimetableResult {
  journeys: Journey[];
  /** no routing data for that day (only the next few days are built) */
  noData?: boolean;
}

/**
 * Journeys from `from` to `to` (HAFAS station ids) departing in [when, when + window] (default:
 * the rest of the day) —
 * all Pareto-optimal ones (no other leaves later and arrives earlier); with `arrival`, those
 * arriving by `when` (searched in the window before it).
 */
export async function timetableJourneys(
  from: string,
  to: string,
  when: Temporal.ZonedDateTime,
  o: { arrival?: boolean; window?: number; transferTime?: number } = {},
): Promise<TimetableResult> {
  const b = await loadBase();
  const t = when.withTimeZone(VIENNA);
  const day = t.toPlainDate().toString();
  const r = b.router;
  const tt = await loadDay(r, day);
  if (!tt) return { journeys: [], noData: true };
  const stopOf = (h: string) => {
    const g = b.gtfsOf[h];
    return g ? r.bySource.get(g) : undefined;
  };
  const o1 = stopOf(from);
  const d1 = stopOf(to);
  if (!o1 || !d1) return { journeys: [] };
  const minutes = t.hour * 60 + t.minute;
  // default: the rest of the service day (trips after midnight run until ~03:00) — all
  // Pareto-optimal connections, a few hundred milliseconds
  const window = o.window ?? (o.arrival ? minutes : Math.max(60, 27 * 60 - minutes));
  const [start, end] = o.arrival
    ? [Math.max(0, minutes - window), minutes]
    : [minutes, minutes + window];
  const result = r.rangeRoute(tt, o1.id, d1.id, start, end, {
    maxTransfers: 4,
    // minotor's default
    minTransferTime: o.transferTime || 2,
  });
  const midnight = t.startOfDay();
  const iso = (min: number) =>
    midnight.add({ minutes: min }).toString({ timeZoneName: "never", smallestUnit: "second" });
  const location = (s: RouteStop): Location => {
    const parent = s.parent !== undefined ? r.stops[s.parent] : undefined;
    const st = parent ?? s;
    const hafas = st.sourceStopId ? b.hafasOf.get(st.sourceStopId) : undefined;
    return {
      id: hafas ?? st.sourceStopId ?? String(st.id),
      name: (hafas && stationById(hafas)?.name) || st.name,
      type: "station",
      ...(st.lat !== undefined ? { lat: st.lat, lon: st.lon } : {}),
    };
  };
  const ev = (min: number, s: RouteStop): StopEvent => ({
    planned: iso(min),
    ...(s.platform ? { platform: s.platform, plannedPlatform: s.platform } : {}),
  });
  const journeys: Journey[] = [];
  for (const route of result) {
    const legs: Leg[] = [];
    let prevArr = -Infinity;
    for (const [fromId, toId, name, departureTime, arrivalTime] of route.legs) {
      const from = r.stops[fromId]!;
      const to = r.stops[toId]!;
      // "RJX 162"; a bare number ("481", some trains of the Slovenian feed) has no category
      const [cat = "", ...rest] = /^\d+$/.test(name) ? ["", name] : name.split(" ");
      // the same train continuing (border stations: each country's feed has its part, sometimes
      // under another category, D 311 → MV 311): one leg
      const prev = legs.at(-1);
      if (
        prev?.kind === "journey" &&
        prev.line?.number === rest.join(" ") &&
        departureTime - prevArr <= 15
      ) {
        prev.destination = location(to);
        prev.arr = ev(arrivalTime, to);
        prevArr = arrivalTime;
        continue;
      }
      prevArr = arrivalTime;
      legs.push({
        kind: "journey",
        origin: location(from),
        destination: location(to),
        dep: ev(departureTime, from),
        arr: ev(arrivalTime, to),
        line: {
          name,
          category: cat,
          number: rest.join(" "),
          cls: 0,
          product: productOf(undefined, cat),
        },
        remarks: [],
      });
    }
    const first = legs[0];
    const last = legs.at(-1);
    if (!first || !last) continue;
    const { dep, arr } = route;
    if (o.arrival && arr > minutes) continue;
    journeys.push({
      legs,
      dep: first.dep,
      arr: last.arr,
      duration: arr - dep,
      transfers: legs.length - 1,
    });
  }
  journeys.sort((a, c) => a.dep.planned.localeCompare(c.dep.planned));
  return { journeys };
}
