// Bildfahrplan live overlay ("Aramis für Arme"): realtime train paths from ÖBB HAFAS (Scotty) on
// top of the planned GTFS paths. Only for today. No per-train requests:
// - past: one departure and one arrival board per major station of the shown section (+ the
//   section ends), once per window — every train there with its realtime;
// - now: one radar request (JourneyGeoPos) over the section per round — realtime of the stops
//   around every running train, also at minor stations;
// - the path: the GTFS path (incl. passing points) with realtime where known, planned + the last
//   known delay in between;
// - trains not in the GTFS (WESTbahn, renumbered trains): from boards and radar, if they run along
//   the corridor (≥ 3 of its stations or ≥ 10 km); drawn through the stations seen.
import type { HafasClient, Line, StopEvent } from "@zugx/hafas";
import { RAIL_PRODUCTS, VIENNA } from "@zugx/hafas";
import type { CorridorStation, CorridorTrain } from "@zugx/netz";
import { daysBetween, minutesOfDay } from "./format.ts";

/** a station event of a live run: minutes since midnight of the shown day */
export interface LivePt {
  /** index into the corridor's stations */
  i: number;
  arr?: { plan: number; rt?: number };
  dep?: { plan: number; rt?: number };
  cancelled?: boolean;
}

export interface LiveRun {
  /** "RJX 162" — same key as the GTFS train */
  key: string;
  cat: string;
  nr: string;
  origin: string;
  headsign: string;
  pts: LivePt[];
  /** not in the GTFS (known from HAFAS only, e.g. WESTbahn) */
  hafasOnly: boolean;
  /** run over (in the corridor) */
  final: boolean;
  /** latest known delay in minutes (last event with realtime) */
  delay?: number;
}

export const trainKey = (cat: string, nr: string) => `${cat.toUpperCase()} ${nr}`;
/** HAFAS writes some categories in lower case ("s" for S-Bahn); the GTFS has "S" */
export const normCat = (cat: string) => (/^[a-z]+$/.test(cat) ? cat.toUpperCase() : cat);
/** HAFAS line → train key: S-Bahn lines carry the train number separately ("S 2" = 22734) */
export const lineKey = (l: Line) => trainKey(l.category, l.trainNumber ?? l.number);

/** minutes since midnight of `day` (may be negative or exceed 1440) */
export const minutesOn = (day: string, iso: string) =>
  minutesOfDay(iso) + 1440 * daysBetween(day, iso.slice(0, 10));

/** live run as a corridor train (planned times) so HAFAS-only trains draw like the others */
export function plannedTrain(r: LiveRun): CorridorTrain {
  const pts = r.pts.map(
    (p) => [p.i, p.arr?.plan ?? null, p.dep?.plan ?? null] as CorridorTrain["pts"][number],
  );
  const a = r.pts[0]!.i;
  const b = r.pts.at(-1)!.i;
  return {
    cat: r.cat,
    nr: r.nr,
    dir: b >= a ? 1 : -1,
    origin: r.origin,
    headsign: r.headsign,
    pts,
    days: "",
  };
}

/**
 * a train known only from realtime is not drawn across a stretch where the timetable's trains
 * take a parallel line (Corridor.bypass): seen at i and j with such a stretch in between
 */
export function crossesBypass(i: number, j: number, bypass?: [number, number][]): boolean {
  const [lo, hi] = i < j ? [i, j] : [j, i];
  return hi - lo > 1 && !!bypass?.some(([a, b]) => lo <= a && b <= hi);
}

/** a live run as corridor trains (planned times), in pieces split at bypassed stretches */
export function plannedPieces(r: LiveRun, bypass?: [number, number][]): CorridorTrain[] {
  const pieces: LivePt[][] = [[]];
  for (const p of r.pts) {
    const last = pieces.at(-1)!.at(-1);
    if (last && crossesBypass(last.i, p.i, bypass)) pieces.push([]);
    pieces.at(-1)!.push(p);
  }
  return pieces.filter((p) => p.length >= 2).map((pts) => plannedTrain({ ...r, pts }));
}

/**
 * the times of a run's events (arrival, departure per station in running order: `[arr0, dep0,
 * arr1, dep1, …]`): realtime where known; in between from the reported events before and after —
 * a growing delay as a wait at the station before the later report, a shrinking one interpolated
 * (e.g. only the departure reported at a station: its arrival with about that delay); after the
 * last report its delay, before the first planned; never earlier than the event before
 */
export function eventTimes(
  evs: ({ plan: number; rt?: number } | undefined)[],
): (number | undefined)[] {
  const known = evs.flatMap((e, k) => (e?.rt !== undefined ? [k] : []));
  let prev = Number.NEGATIVE_INFINITY;
  return evs.map((e, k) => {
    if (!e) return undefined;
    let t: number;
    if (e.rt !== undefined) t = e.rt;
    else {
      const a = known.filter((q) => q < k).at(-1);
      const b = known.find((q) => q > k);
      const da = a !== undefined ? evs[a]!.rt! - evs[a]!.plan : undefined;
      const db = b !== undefined ? evs[b]!.rt! - evs[b]!.plan : undefined;
      if (da === undefined) t = e.plan;
      else if (db === undefined) t = e.plan + da;
      else {
        // a growing delay is a wait at a station (crossing, connection, closed line ahead), not
        // a slow run: the delay before up to the station before the report, the new one from
        // its departure — no "overtaking" on the open line. A shrinking one (recovery margins)
        // and a growth between neighbouring stations: spread over the stretch
        const cut = 2 * Math.floor(b! / 2) - 1;
        if (db > da && cut > a!) t = e.plan + (k < cut ? da : db);
        else {
          const [pa, pb] = [evs[a!]!.plan, evs[b!]!.plan];
          const f = pb > pa ? Math.min(1, Math.max(0, (e.plan - pa) / (pb - pa))) : 1;
          t = e.plan + da + f * (db - da);
        }
      }
    }
    prev = Math.max(prev, t);
    return prev;
  });
}

/**
 * Path pieces of a live run in screen coordinates, split at "now": solid up to now (actual),
 * dashed after (forecast). Realtime where known, in between interpolated (eventTimes); a train
 * known only from realtime is broken at stretches where the timetable's trains take a parallel line.
 */
export function livePaths(
  r: LiveRun,
  x: (i: number) => number | undefined,
  y: (min: number) => number,
  nowMin: number,
  bypass?: [number, number][],
): { past: string; future: string; end?: [number, number]; dots: [number, number][] } {
  const times = eventTimes(r.pts.flatMap((p) => [p.arr, p.dep]));
  // time points per station in running order: arrival then departure; null = a break
  const tm: ([number, number] | null)[] = [];
  const dots: [number, number][] = [];
  let lastI: number | undefined;
  r.pts.forEach((p, k) => {
    const px = x(p.i);
    const a = times[2 * k];
    const d = times[2 * k + 1];
    if (px === undefined) return;
    if (r.hafasOnly && lastI !== undefined && crossesBypass(lastI, p.i, bypass)) tm.push(null);
    lastI = p.i;
    // times reported by HAFAS (not interpolated): marked with a dot
    if (p.arr?.rt !== undefined) dots.push([px, y(p.arr.rt)]);
    if (p.dep?.rt !== undefined && p.dep.rt !== p.arr?.rt) dots.push([px, y(p.dep.rt)]);
    if (a !== undefined) tm.push([px, a]);
    if (d !== undefined && d !== a) tm.push([px, d]);
  });
  const pts = tm;
  const past: [number, number][][] = [[]];
  const future: [number, number][][] = [[]];
  for (let k = 0; k < pts.length; k++) {
    const cur = pts[k];
    if (!cur) {
      past.push([]);
      future.push([]);
      continue;
    }
    const [px, m] = cur;
    if (m <= nowMin) past.at(-1)!.push([px, y(m)]);
    else {
      const prev = pts[k - 1];
      if (prev && prev[1] <= nowMin && past.at(-1)!.length) {
        // crossing "now": split the segment
        const f = (nowMin - prev[1]) / (m - prev[1] || 1);
        const cx = prev[0] + f * (px - prev[0]);
        past.at(-1)!.push([cx, y(nowMin)]);
        future.at(-1)!.push([cx, y(nowMin)]);
      }
      future.at(-1)!.push([px, y(m)]);
    }
  }
  const d = (rs: [number, number][][]) =>
    rs
      .filter((s) => s.length > 1)
      .map((s) => s.map(([a, b], k) => `${k ? "L" : "M"}${a.toFixed(1)},${b.toFixed(1)}`).join(""))
      .join("");
  const lastPast = past.flat().at(-1);
  return { past: d(past), future: d(future), dots, ...(lastPast ? { end: lastPast } : {}) };
}

/** run `fn` over `items` with at most `n` in flight */
export async function pool<T>(items: T[], n: number, fn: (t: T) => Promise<void>) {
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) await fn(items[i++]!).catch(() => {});
    }),
  );
}

export type LiveClient = Pick<HafasClient, "board" | "radar">;

type Ev = { plan: number; rt?: number };
interface StationRt {
  arr?: Ev;
  dep?: Ev;
  cancelled?: boolean;
}

/** state kept between rounds (per day and corridor) */
export interface LiveState {
  /** train key → station index → realtime */
  rt: Map<string, Map<number, StationRt>>;
  /** trains seen in HAFAS that are not in the GTFS */
  extra: Map<string, { cat: string; nr: string; headsign: string }>;
  /** window the boards were fetched for ("lo-hi@t0-t1") */
  boardsFor?: string;
}
export const newLiveState = (): LiveState => ({ rt: new Map(), extra: new Map() });

/**
 * A train not in the GTFS belongs on the corridor if it stops at ≥ 3 of its stations or covers
 * ≥ 10 km of it (not just e.g. Wien Hbf – Meidling, which every Südbahn S-Bahn passes).
 */
export function alongCorridor(is: number[], stations: CorridorStation[]): boolean {
  const u = [...new Set(is)];
  if (u.length >= 3) return true;
  const kms = u.map((i) => stations[i]!.km);
  return u.length === 2 && Math.abs(kms[0]! - kms[1]!) >= 10;
}

/**
 * shortest and longest planned running time of the timetable's trains between two corridor
 * stations (either direction), undefined if no train runs between them
 */
export function runRange(
  trains: CorridorTrain[],
  a: number,
  b: number,
): { min: number; max: number } | undefined {
  let r: { min: number; max: number } | undefined;
  for (const t of trains) {
    const pa = t.pts.find(([i]) => i === a);
    const pb = t.pts.find(([i]) => i === b);
    if (!pa || !pb) continue;
    // departure at the earlier station, arrival at the later one
    const [p, q] = (pa[2] ?? pa[1] ?? 0) <= (pb[2] ?? pb[1] ?? 0) ? [pa, pb] : [pb, pa];
    const from = p[2] ?? p[1];
    const to = q[1] ?? q[2];
    if (from === null || to === null) continue;
    const d = to - from;
    r = r ? { min: Math.min(r.min, d), max: Math.max(r.max, d) } : { min: d, max: d };
  }
  return r;
}

/**
 * a train not in the GTFS, seen at corridor stations: cut where its time between two of them
 * doesn't fit the timetable's trains there — far slower (it runs another way in between, e.g. IR
 * Graz – Klagenfurt via Bruck an der Mur instead of the Koralmbahn) or far faster (a shorter way,
 * e.g. RJX Wörgl – Salzburg via Rosenheim instead of the Giselabahn); the longest plausible piece
 */
export function plausiblePiece(pts: LivePt[], trains: CorridorTrain[]): LivePt[] {
  const time = (p: LivePt) => p.dep?.plan ?? p.arr?.plan ?? 0;
  const arrive = (p: LivePt) => p.arr?.plan ?? p.dep?.plan ?? 0;
  let best: LivePt[] = [];
  let cur: LivePt[] = [];
  for (const p of pts) {
    const prev = cur.at(-1);
    if (prev) {
      const r = runRange(trains, prev.i, p.i);
      const dt = arrive(p) - time(prev);
      if (r && (dt > r.max * 1.5 + 10 || dt < r.min * 0.8 - 5)) {
        if (cur.length > best.length) best = cur;
        cur = [];
      }
    }
    cur.push(p);
  }
  return cur.length > best.length ? cur : best;
}

/**
 * the corridor stations a known train runs along: its stops (HAFAS ids, in route order) mapped to
 * corridor indices, the longest run of consecutive stops that all lie on the corridor (≥ 2), else
 * none — e.g. RJ 658 Graz – Klagenfurt – Salzburg stops at two stations of the Ennstal sheet, but
 * runs elsewhere in between
 */
export function routeOnCorridor(stops: string[], idx: Map<string, number>): Set<number> {
  let best: number[] = [];
  let cur: number[] = [];
  for (const s of stops) {
    const i = idx.get(s);
    if (i === undefined) {
      if (cur.length > best.length) best = cur;
      cur = [];
    } else cur.push(i);
  }
  if (cur.length > best.length) best = cur;
  return new Set(best.length >= 2 ? best : []);
}

/**
 * a train known only from realtime enters the sheet at its first station and leaves it at its
 * last: no arrival at the first, no departure at the last (where known), like a timetable train —
 * WB 907 Saalfelden → Wien ends at its arrival in Salzburg Hbf, not at its departure towards Wien
 */
export function enterLeave(pts: LivePt[]): LivePt[] {
  return pts.map((p, k) => {
    const { arr, dep, ...rest } = p;
    const keepArr = arr && !(k === 0 && dep && pts.length > 1);
    const keepDep = dep && !(k === pts.length - 1 && arr && pts.length > 1);
    return { ...rest, ...(keepArr ? { arr } : {}), ...(keepDep ? { dep } : {}) };
  });
}

/** record a HAFAS stop event of train `key` at corridor station `i` */
export function addEvent(
  st: LiveState,
  key: string,
  i: number,
  kind: "arr" | "dep",
  e: StopEvent | undefined,
  day: string,
  cancelled = false,
) {
  if (!e) return;
  const m = st.rt.get(key) ?? new Map<number, StationRt>();
  const old = m.get(i) ?? {};
  m.set(i, {
    ...old,
    [kind]: {
      plan: minutesOn(day, e.planned),
      ...(e.actual ? { rt: minutesOn(day, e.actual) } : {}),
    },
    ...(cancelled || e.cancelled || old.cancelled ? { cancelled: true } : {}),
  });
  st.rt.set(key, m);
}

/**
 * Live runs from the collected realtime: GTFS trains along their planned path (realtime where
 * known), trains not in the GTFS through the stations they were seen at. Only trains with at
 * least one realtime time.
 */
export function buildRuns(
  st: LiveState,
  trains: CorridorTrain[],
  stations: CorridorStation[],
  nowMin: number,
  /** train key → stops (HAFAS ids, route order) of the trains in the train index */
  routes?: Map<string, string[][]>,
): Map<string, LiveRun> {
  const idx = new Map<string, number>();
  stations.forEach((s, i) => s.hafasId && idx.set(s.hafasId, i));
  const out = new Map<string, LiveRun>();
  const finish = (r: Omit<LiveRun, "final" | "delay">): LiveRun | null => {
    if (r.pts.length < 2) return null;
    let delay: number | undefined;
    let latest = Number.NEGATIVE_INFINITY;
    for (const p of r.pts)
      for (const e of [p.arr, p.dep])
        if (e?.rt !== undefined && e.rt <= nowMin + 1 && e.rt >= latest) {
          latest = e.rt;
          delay = e.rt - e.plan;
        }
    // no realtime yet at all (e.g. HAFAS only knows the plan): nothing to draw
    if (!r.pts.some((p) => p.arr?.rt !== undefined || p.dep?.rt !== undefined)) return null;
    const last = r.pts.at(-1)!;
    const end = last.arr?.rt ?? last.arr?.plan ?? last.dep?.rt ?? last.dep?.plan ?? 0;
    return { ...r, final: end < nowMin - 5, ...(delay !== undefined ? { delay } : {}) };
  };
  for (const t of trains) {
    const key = trainKey(t.cat, t.nr);
    const rt = st.rt.get(key);
    if (!rt) continue;
    const pts: LivePt[] = t.pts.map(([i, a, d]) => {
      const r = rt.get(i);
      const ev = (plan: number | null, e?: Ev) =>
        plan === null
          ? undefined
          : { plan, ...(e?.rt !== undefined ? { rt: plan + (e.rt - e.plan) } : {}) };
      const arr = ev(a, r?.arr);
      const dep = ev(d, r?.dep);
      return {
        i,
        ...(arr ? { arr } : {}),
        ...(dep ? { dep } : {}),
        ...(r?.cancelled ? { cancelled: true } : {}),
      };
    });
    const run = finish({
      key,
      cat: t.cat,
      nr: t.nr,
      origin: t.origin,
      headsign: t.headsign,
      pts,
      hafasOnly: false,
    });
    if (run) out.set(key, run);
  }
  for (const [key, x] of st.extra) {
    const rt = st.rt.get(key);
    if (!rt || !alongCorridor([...rt.keys()], stations)) continue;
    // known to the train index: only the stations where its route runs along the corridor
    const known = routes?.get(key);
    const on = known
      ? known
          .map((r) => routeOnCorridor(r, idx))
          .reduce((a, b) => (b.size > a.size ? b : a), new Set<number>())
      : undefined;
    const time = (s: StationRt) => s.arr?.plan ?? s.dep?.plan ?? 0;
    const pts = enterLeave(
      plausiblePiece(
        [...rt]
          .filter(([i]) => !on || on.has(i))
          .sort((a, b) => time(a[1]) - time(b[1]))
          .map(([i, s]) => ({ i, ...s })),
        trains,
      ),
    );
    if (
      !alongCorridor(
        pts.map((p) => p.i),
        stations,
      )
    )
      continue;
    const run = finish({
      key,
      cat: x.cat,
      nr: x.nr,
      origin: "",
      headsign: x.headsign,
      pts,
      hafasOnly: true,
    });
    if (run) out.set(key, run);
  }
  return out;
}

/** One round: boards (only when the window changed) and the radar. Mutates `st`. */
export async function refreshLive(o: {
  client: LiveClient;
  st: LiveState;
  day: string;
  nowMin: number;
  /** visible window, minutes */
  t0: number;
  t1: number;
  stations: CorridorStation[];
  /** station indices of the shown section */
  lo: number;
  hi: number;
  /** bounding box of the section's stations (for the radar) */
  bbox?: { north: number; south: number; west: number; east: number };
  /** GTFS trains of the day */
  trains: CorridorTrain[];
  /** called after each request (draw progressively) */
  onProgress?: () => void;
}): Promise<void> {
  const { client, st, day, nowMin, stations, lo, hi } = o;
  const gtfs = new Set(o.trains.map((t) => trainKey(t.cat, t.nr)));
  const idx = new Map<string, number>();
  stations.forEach((s, i) => s.hafasId && i >= lo && i <= hi && idx.set(s.hafasId, i));
  const at = (m: number) =>
    Temporal.PlainDate.from(day)
      .toZonedDateTime({ timeZone: VIENNA })
      .add({ minutes: Math.round(m) });
  const note = (k: string, line: Line, headsign: string) => {
    // a line number instead of a train number ("CJX 5", "S 2"): can't be matched, don't draw twice
    if (!line.trainNumber && /^\d{1,2}$/.test(line.number)) return;
    if (!gtfs.has(k) && !st.extra.has(k))
      st.extra.set(k, {
        cat: normCat(line.category),
        nr: line.trainNumber ?? line.number,
        headsign,
      });
  };

  // 1. boards at the major stations (+ arrivals at the section ends), once per window: the past
  const tag = `${lo}-${hi}@${o.t0}-${o.t1}`;
  const until = Math.min(o.t1, nowMin + 60);
  if (st.boardsFor !== tag && until > o.t0) {
    st.boardsFor = tag;
    // departures and arrivals: a wait (e.g. a closed line ahead) shows as a dwell at the station
    // instead of being spread over the stretch before it
    const boards: { i: number; arrivals: boolean }[] = stations
      .map((s, i) => ({ s, i }))
      .filter(({ s, i }) => i >= lo && i <= hi && s.hafasId && (s.major || i === lo || i === hi))
      .flatMap(({ i }) => [
        { i, arrivals: false },
        { i, arrivals: true },
      ]);
    await pool(boards, 2, async ({ i, arrivals }) => {
      // time range of the window's trains at this station (a train visible in the window may
      // pass this station before or after it)
      const ts = o.trains.flatMap((t) => {
        const p = t.pts.find(([j]) => j === i);
        const v = p && (arrivals ? p[1] : p[2]);
        if (v === null || v === undefined) return [];
        const ms = t.pts
          .flatMap(([j, a, d]) => (j >= lo && j <= hi ? [a, d] : []))
          .filter((x) => x !== null);
        return Math.min(...ms) <= until && Math.max(...ms) >= o.t0 ? [v] : [];
      });
      const from = Math.max(0, (ts.length ? Math.min(...ts) : o.t0) - 5);
      const to = Math.min(until, (ts.length ? Math.max(...ts) : until) + 5);
      // pages of up to 200 trains (a big station's board lists every line)
      for (let start = from, page = 0; start < to && page < 4; page++) {
        const b = await client.board(stations[i]!.hafasId!, {
          when: at(start),
          duration: Math.max(5, Math.round(to - start)),
          results: 200,
          products: RAIL_PRODUCTS & ~2, // no rail replacement buses
          ...(arrivals ? { arrivals: true } : {}),
        });
        for (const e of b) {
          const k = lineKey(e.line);
          addEvent(st, k, i, arrivals ? "arr" : "dep", e.when, day, e.cancelled);
          note(k, e.line, e.direction);
        }
        o.onProgress?.();
        if (b.length < 200) break;
        start = minutesOn(day, b.at(-1)!.when.planned) + 1;
      }
    });
  }

  // 2. radar: running trains, realtime of the stops around their position (also minor stations)
  if (o.bbox) {
    const ms = await client.radar(o.bbox, { results: 400, products: RAIL_PRODUCTS & ~2 });
    for (const m of ms) {
      const k = lineKey(m.line);
      for (const so of m.nextStops) {
        const i = idx.get(so.stop.id);
        if (i === undefined) continue;
        addEvent(st, k, i, "arr", so.arr, day, so.cancelled);
        addEvent(st, k, i, "dep", so.dep, day, so.cancelled);
        note(k, m.line, m.direction);
      }
    }
    o.onProgress?.();
  }
}

/** how many stations have reported times, and the last report up to now (station, minute, delay) */
export function lastReported(r: LiveRun, nowMin: number) {
  let best: { i: number; rt: number; delay: number } | undefined;
  let n = 0;
  for (const p of r.pts) {
    if (p.arr?.rt !== undefined || p.dep?.rt !== undefined) n++;
    for (const e of [p.arr, p.dep])
      if (e?.rt !== undefined && e.rt <= nowMin + 1 && (!best || e.rt >= best.rt))
        best = { i: p.i, rt: e.rt, delay: e.rt - e.plan };
  }
  return { stations: n, last: best };
}
