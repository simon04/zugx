// Bildfahrplan planning analyses (PLAN.md "Bildfahrplan as a planning tool"): transfers and
// Taktknoten at a station. Pure functions over the corridor trains of one day.
import type { CorridorTrain } from "@zugx/netz";

/**
 * passing points carry interpolated times with one decimal and arrival = departure (see
 * passingPoints in @zugx/netz); stops have whole minutes
 */
export const isPass = (a: number | null, d: number | null) => a !== null && a === d && a % 1 !== 0;
/**
 * the train halts there: also where its line on the sheet starts or ends, with one time only (it
 * may just pass the sheet's first or last station)
 */
export const isStop = (a: number | null, d: number | null) => {
  const t = a ?? d;
  return t !== null && ((a !== null && d !== null && a !== d) || t % 1 === 0);
};

/**
 * a train stopping at a station: arrival (null where it starts), departure (null where it ends);
 * `ext`: a train of another line (not on the sheet, from the station's boards) — `t.dir` is
 * meaningless then, `t.origin` / `t.headsign` come from the boards
 */
export interface Stop {
  t: CorridorTrain;
  a: number | null;
  d: number | null;
  ext?: boolean;
}
export function stopsAt(trains: CorridorTrain[], i: number, extra: Stop[] = []): Stop[] {
  const out: Stop[] = [];
  for (const t of trains)
    for (const [j, a, d] of t.pts)
      if (j === i && !isPass(a, d) && (a !== null || d !== null)) out.push({ t, a, d });
  return [...out, ...extra];
}
/** direction of a stop: along the sheet (1), against it (−1), another line (0) */
const dirOf = (s: Stop): 1 | -1 | 0 => (s.ext ? 0 : s.t.dir);

// ---- 1. transfers ----

export interface Transfer {
  t: CorridorTrain;
  d: number;
  /** transfer time in minutes */
  wait: number;
}
export interface ArrivalConnections {
  arr: Stop & { a: number };
  /** per direction (1 = corridor order, −1 = reverse, 0 = other lines) */
  dirs: {
    dir: 1 | -1 | 0;
    /** the arriving train itself continues in this direction */
    continues: boolean;
    /** first departure of another train reachable with the minimum transfer time */
    next?: Transfer;
    /** last departure missed by at most `nearMiss` minutes: `short` = minutes too short */
    missed?: Transfer & { short: number };
    /** other lines (dir 0): the first connection per destination, soonest first (≤ 3) */
    others?: Transfer[];
  }[];
}

/**
 * For every train arriving at station `i` in [t0, t1): the first connection per direction with
 * at least `minTransfer` minutes, and a near miss (departure just before that). With `extra`
 * (other lines from the station's boards) also to and from those (direction 0).
 */
export function connections(
  trains: CorridorTrain[],
  i: number,
  t0: number,
  t1: number,
  minTransfer = 3,
  maxWait = 90,
  nearMiss = 5,
  extra: Stop[] = [],
): ArrivalConnections[] {
  const stops = stopsAt(trains, i, extra);
  const dirs: (1 | -1 | 0)[] = extra.length ? [1, -1, 0] : [1, -1];
  const deps = stops
    .filter((s): s is Stop & { d: number } => s.d !== null)
    .sort((x, y) => x.d - y.d);
  return stops
    .filter((s): s is Stop & { a: number } => s.a !== null && s.a >= t0 && s.a < t1)
    .sort((x, y) => x.a - y.a)
    .map((arr) => ({
      arr,
      dirs: dirs.map((dir) => {
        const continues = arr.d !== null && dirOf(arr) === dir;
        const cands = deps.filter((s) => s.t !== arr.t && dirOf(s) === dir);
        const n = cands.find((s) => s.d >= arr.a + minTransfer && s.d <= arr.a + maxWait);
        const m = cands.findLast(
          (s) => s.d < arr.a + minTransfer && s.d >= arr.a + minTransfer - nearMiss,
        );
        // other lines lead to different places: the first connection to each destination
        const others: Transfer[] = [];
        if (dir === 0)
          for (const s of cands)
            if (
              s.d >= arr.a + minTransfer &&
              s.d <= arr.a + maxWait &&
              !others.some((o) => o.t.headsign === s.t.headsign) &&
              others.length < 3
            )
              others.push({ t: s.t, d: s.d, wait: s.d - arr.a });
        return {
          dir,
          continues,
          ...(others.length > 1 ? { others } : {}),
          ...(n ? { next: { t: n.t, d: n.d, wait: n.d - arr.a } } : {}),
          ...(m
            ? {
                missed: {
                  t: m.t,
                  d: m.d,
                  wait: m.d - arr.a,
                  short: Math.round(arr.a + minTransfer - m.d),
                },
              }
            : {}),
        };
      }),
    }));
}

/** colour class of a transfer time: short (≤ 10′), medium (≤ 20′), long */
export const waitClass = (w: number) => (w <= 10 ? "good" : w <= 20 ? "mid" : "bad");

// ---- 2. Taktknoten ----

const mod60 = (m: number) => ((Math.round(m) % 60) + 60) % 60;

/** a line at the station: category, direction, destination, with its typical minutes */
export interface LineAtNode {
  cat: string;
  /** 1 / −1 along / against the sheet, 0 another line */
  dir: 1 | -1 | 0;
  /** destination; for lines ending here (other lines): the origin, `from` set */
  to: string;
  from?: boolean;
  /** trains of the line stopping here on the day */
  n: number;
  /** most frequent arrival / departure minute of the hour (null: starts / ends here) */
  arrMin: number | null;
  depMin: number | null;
  /** share of the trains on these minutes (±1′): 1 = strict Takt */
  regular: number;
  /** most frequent headway in minutes (60, 30, 120 …), null for single trains */
  headway: number | null;
}

/** most frequent value (±1 tolerance) and its share */
function mode(xs: number[], wrap = 60): { v: number; share: number } | undefined {
  if (!xs.length) return undefined;
  let best = { v: xs[0]!, n: 0 };
  for (const x of xs) {
    const n = xs.filter((y) => Math.min(Math.abs(x - y), wrap - Math.abs(x - y)) <= 1).length;
    if (n > best.n) best = { v: x, n };
  }
  return { v: best.v, share: best.n / xs.length };
}

export function linesAtNode(trains: CorridorTrain[], i: number, extra: Stop[] = []): LineAtNode[] {
  const groups = new Map<string, Stop[]>();
  for (const s of stopsAt(trains, i, extra)) {
    // other lines ending here: grouped by where they come from
    const ends = s.ext && s.d === null;
    const k = `${s.t.cat}|${dirOf(s)}|${ends ? s.t.origin : s.t.headsign}|${ends ? 1 : 0}`;
    const list = groups.get(k) ?? [];
    list.push(s);
    groups.set(k, list);
  }
  const out: LineAtNode[] = [];
  for (const [k, list] of groups) {
    const [cat, dir, to, from] = k.split("|") as [string, string, string, string];
    const arr = mode(list.flatMap((s) => (s.a !== null ? [mod60(s.a)] : [])));
    const dep = mode(list.flatMap((s) => (s.d !== null ? [mod60(s.d)] : [])));
    const times = list
      .map((s) => s.d ?? s.a!)
      .sort((x, y) => x - y)
      .map(Math.round);
    const gaps = times.slice(1).map((t, j) => t - times[j]!);
    const hw = mode(gaps, Infinity);
    out.push({
      cat,
      dir: Number(dir) as 1 | -1 | 0,
      to,
      ...(from === "1" ? { from: true } : {}),
      n: list.length,
      arrMin: arr?.v ?? null,
      depMin: dep?.v ?? null,
      regular: Math.min(arr?.share ?? 1, dep?.share ?? 1),
      headway: hw && hw.share >= 0.4 ? hw.v : null,
    });
  }
  return out.sort((x, y) => y.n - x.n);
}

export interface NodeVerdict {
  /** node minute (0, 15, 30, 45) where most lines meet, or undefined */
  minute?: number;
  /** lines arriving shortly before and departing shortly after that minute */
  meeting: number;
  /** lines considered (≥ 3 trains, regular) */
  lines: number;
  /** symmetry minute per category with both directions (European standard ≈ :00 / :30) */
  symmetry: { cat: string; minute: number }[];
}

/**
 * Taktknoten: the quarter hour around which the regular lines meet — arriving within 10′ before,
 * departing within 10′ after (a Vollknoten at :00, a Halbknoten at :30). Symmetry minute per
 * category: half the sum of one direction's departure and the other direction's arrival.
 */
export function nodeVerdict(lines: LineAtNode[]): NodeVerdict {
  const reg = lines.filter((l) => l.n >= 3 && l.regular >= 0.5);
  const meets = (l: LineAtNode, m: number) => {
    const before = (x: number | null) => x === null || mod60(m - x) <= 10;
    const after = (x: number | null) => x === null || mod60(x - m) <= 10;
    return before(l.arrMin) && after(l.depMin) && (l.arrMin !== null || l.depMin !== null);
  };
  let best: { m: number; n: number } = { m: 0, n: 0 };
  for (const m of [0, 15, 30, 45]) {
    const n = reg.filter((l) => meets(l, m)).length;
    if (n > best.n) best = { m, n };
  }
  const symmetry: { cat: string; minute: number }[] = [];
  for (const cat of new Set(reg.map((l) => l.cat))) {
    const up = reg.find((l) => l.cat === cat && l.dir === 1 && l.depMin !== null);
    const down = reg.find((l) => l.cat === cat && l.dir === -1 && l.arrMin !== null);
    if (!up || !down) continue;
    // t_dep(→) + t_arr(←) ≡ 2·s (mod 60): two solutions 30′ apart, report the one in [0, 30)
    const s = ((((up.depMin! + down.arrMin!) / 2) % 30) + 30) % 30;
    symmetry.push({ cat, minute: Math.round(s * 10) / 10 });
  }
  return {
    ...(best.n >= 2 ? { minute: best.m } : {}),
    meeting: best.n,
    lines: reg.length,
    symmetry,
  };
}

// ---- 4./5. crossings on single track ----

/** [km from, km to, tracks] along the corridor (Corridor.tracks) */
export type TrackRuns = [number, number, number][];

/** single track somewhere on the stretch between two km (≥ 300 m), false if double, undefined unknown */
export function singleTrack(tracks: TrackRuns, k1: number, k2: number): boolean | undefined {
  const [lo, hi] = k1 < k2 ? [k1, k2] : [k2, k1];
  let known = 0;
  let single = false;
  for (const [a, b, n] of tracks) {
    const len = Math.min(b, hi) - Math.max(a, lo);
    if (len <= 0) continue;
    known += len;
    if (n === 1 && len >= 0.3) single = true;
  }
  if (single) return true;
  return known >= (hi - lo) * 0.5 ? false : undefined;
}

export interface Crossing {
  /** train in corridor order (dir 1) and against it (dir −1) */
  up: CorridorTrain;
  down: CorridorTrain;
  /** station index where they cross; for a meeting on the line: the stretch [i, i2] */
  i: number;
  i2?: number;
  km: number;
  /** time of the meeting (station: when both are there; line: intersection) */
  time: number;
  /**
   * buffers in minutes, at a station crossing on single track: how late the other train may be
   * before this one has to wait (undefined where the stretch it enters is double track)
   */
  bufUp?: number;
  bufDown?: number;
  /** meeting on a single-track stretch between stations: impossible as planned */
  conflict: boolean;
  /** crossing at a passing loop between the stations (no passenger stop, from the signals) */
  loop?: boolean;
}

interface At {
  km: number;
  a: number;
  d: number;
}
function pointsOf(t: CorridorTrain, km: (i: number) => number): Map<number, At> {
  const m = new Map<number, At>();
  for (const [i, a, d] of t.pts) {
    if (a === null && d === null) continue;
    m.set(i, { km: km(i), a: (a ?? d)!, d: (d ?? a)! });
  }
  return m;
}

/**
 * Where trains of opposite directions meet, on stretches with single track next to them:
 * crossings at stations (both there at the same time) with the buffer each way, and meetings
 * between stations on single track (conflicts). Only trains meeting in [t0, t1).
 */
export function crossings(
  trains: CorridorTrain[],
  stationKm: number[],
  tracks: TrackRuns,
  t0: number,
  t1: number,
  /** crossing places between the timetable's stations (passing loops, Corridor.blocks.places) */
  places: number[] = [],
): Crossing[] {
  const km = (i: number) => stationKm[i] ?? 0;
  const ups = trains.filter((t) => t.dir === 1).map((t) => ({ t, p: pointsOf(t, km) }));
  const downs = trains.filter((t) => t.dir === -1).map((t) => ({ t, p: pointsOf(t, km) }));
  const span = (p: Map<number, At>) => {
    let lo = Infinity;
    let hi = -Infinity;
    for (const x of p.values()) [lo, hi] = [Math.min(lo, x.a), Math.max(hi, x.d)];
    return [lo, hi] as const;
  };
  const out: Crossing[] = [];
  for (const U of ups) {
    const [ul, uh] = span(U.p);
    if (uh < t0 - 60 || ul > t1 + 60) continue;
    for (const D of downs) {
      const [dl, dh] = span(D.p);
      if (dh < ul || dl > uh) continue;
      // stations both trains have a time at, in km order
      const common = [...U.p.keys()].filter((i) => D.p.has(i)).sort((x, y) => km(x) - km(y));
      for (let k = 0; k < common.length; k++) {
        const i = common[k]!;
        const u = U.p.get(i)!;
        const d = D.p.get(i)!;
        // both at the station at the same time
        if (Math.max(u.a, d.a) <= Math.min(u.d, d.d)) {
          const next = common[k + 1];
          const prev = common[k - 1];
          // the up train enters the stretch towards `next`, the down train came from there
          const sUp = next !== undefined ? singleTrack(tracks, km(i), km(next)) : undefined;
          const sDown = prev !== undefined ? singleTrack(tracks, km(prev), km(i)) : undefined;
          if (!sUp && !sDown) break;
          const time = Math.max(u.a, d.a);
          if (time >= t0 && time < t1)
            out.push({
              up: U.t,
              down: D.t,
              i,
              km: km(i),
              time,
              ...(sUp ? { bufUp: Math.round(u.d - d.a) } : {}),
              ...(sDown ? { bufDown: Math.round(d.d - u.a) } : {}),
              conflict: false,
            });
          break;
        }
        // meeting on the line between i and the next common station
        const i2 = common[k + 1];
        if (i2 === undefined) break;
        const u2 = U.p.get(i2)!;
        const d2 = D.p.get(i2)!;
        if (u.d < d.a && d2.d < u2.a) {
          // intersection of up (km(i), u.d) → (km(i2), u2.a) and down (km(i2), d2.d) → (km(i), d.a)
          const L = km(i2) - km(i) || 1e-6;
          const su = (u2.a - u.d) / L;
          const sd = (d.a - d2.d) / L; // time per km going down
          const x = (d.a - u.d) / (su + sd); // km from station i
          const time = u.d + su * x;
          const single = singleTrack(tracks, km(i), km(i2));
          // a passing loop between the two stations: the crossing happens there
          const loop = places
            .filter((p) => p > km(i) && p < km(i2))
            .sort((a, b) => Math.abs(a - km(i) - x) - Math.abs(b - km(i) - x))[0];
          if (single && time >= t0 && time < t1)
            out.push({
              up: U.t,
              down: D.t,
              i,
              i2,
              km: loop ?? km(i) + x,
              time,
              conflict: loop === undefined,
              ...(loop !== undefined ? { loop: true } : {}),
            });
          break;
        }
      }
    }
  }
  return out.sort((a, b) => a.time - b.time);
}

/** colour class of a crossing buffer: fragile (≤ 2′), tight (≤ 5′), comfortable */
export const bufferClass = (b: number) => (b <= 2 ? "bad" : b <= 5 ? "mid" : "good");

// ---- 8. running-time reserve ----

export interface ReserveRow {
  /** stop → next stop (station indices, travel order) */
  from: number;
  to: number;
  cat: string;
  dir: 1 | -1;
  /** trains */
  n: number;
  /** median scheduled running time and the minimum at the permitted speed, minutes */
  planned: number;
  min: number;
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

/** adjustable assumptions of the running-time reserve (planners know their rolling stock) */
export interface ReserveParams {
  /** starting acceleration, m/s²: multiple units (S, R, REX, CJX) and locomotive-hauled trains */
  accelMU: number;
  accelLoco: number;
  /** service braking deceleration, m/s² */
  brake: number;
  /** standard running-time supplement (Regelzuschlag), % of the minimum: below = tight */
  supplement: number;
  /** from this reserve on (%), "much reserve" (room for faster trains) */
  slack: number;
}
export const RESERVE_DEFAULTS: ReserveParams = {
  accelMU: 0.7,
  accelLoco: 0.5,
  brake: 0.6,
  supplement: 7,
  slack: 25,
};
const MU = new Set(["S", "R", "REX", "CJX"]);

/**
 * Minimum running time (minutes) from stop to stop: the time at the permitted speed `atSpeed`
 * over `km` plus starting and stopping — accelerating to the average permitted speed v costs
 * v/(2a), braking from it v/(2b); where v is not reached on a short stretch, √(2L(1/a + 1/b)).
 */
export function minStopToStop(
  atSpeed: number,
  km: number,
  cat: string,
  p: ReserveParams = RESERVE_DEFAULTS,
): number {
  const L = km * 1000;
  if (L <= 0 || atSpeed <= 0) return atSpeed;
  const v = L / (atSpeed * 60);
  const a = Math.max(0.05, MU.has(cat) ? p.accelMU : p.accelLoco);
  const b = Math.max(0.05, p.brake);
  const ramps = (v * v) / (2 * a) + (v * v) / (2 * b);
  const s = L >= ramps ? L / v + v / (2 * a) + v / (2 * b) : Math.sqrt(2 * L * (1 / a + 1 / b));
  return s / 60;
}

/**
 * Scheduled running time between consecutive stops vs. the minimum at the permitted speed
 * (`minRun`, per category and neighbouring station pair, plus starting and stopping, see
 * {@link minStopToStop}), aggregated per stretch, category and direction (median over the
 * trains). Only stops within [lo, hi]; passes are skipped (their times are estimated from the
 * speed limits themselves).
 */
export function runningReserve(
  trains: CorridorTrain[],
  minRun: Record<string, [number | null, number | null][]>,
  stationKm: number[],
  lo: number,
  hi: number,
  params: ReserveParams = RESERVE_DEFAULTS,
): ReserveRow[] {
  const groups = new Map<
    string,
    { from: number; to: number; cat: string; dir: 1 | -1; p: number[]; m: number }
  >();
  for (const t of trains)
    for (const x of trainStretches(t, minRun, stationKm, lo, hi, params)) {
      const key = `${x.from}|${x.to}|${t.cat}`;
      const g = groups.get(key) ?? {
        from: x.from,
        to: x.to,
        cat: t.cat,
        dir: t.dir,
        p: [],
        m: x.min,
      };
      g.p.push(x.planned);
      groups.set(key, g);
    }
  return [...groups.values()].map((g) => ({
    from: g.from,
    to: g.to,
    cat: g.cat,
    dir: g.dir,
    n: g.p.length,
    planned: median(g.p),
    min: Math.round(g.m * 10) / 10,
  }));
}

export interface TrainStretch {
  /** stop → next stop, station indices */
  from: number;
  to: number;
  /** departure at `from`, minutes */
  dep: number;
  /** scheduled and minimum running time, minutes */
  planned: number;
  min: number;
}

/** one train's stretches from stop to stop with scheduled and minimum running time */
export function trainStretches(
  t: CorridorTrain,
  minRun: Record<string, [number | null, number | null][]>,
  stationKm: number[],
  lo: number,
  hi: number,
  params: ReserveParams = RESERVE_DEFAULTS,
): TrainStretch[] {
  const mr = minRun[t.cat];
  if (!mr) return [];
  const out: TrainStretch[] = [];
  const stops = t.pts.filter(([i, a, d]) => i >= lo && i <= hi && !isPass(a, d));
  for (let k = 0; k + 1 < stops.length; k++) {
    const [i, , d] = stops[k]!;
    const [j, a] = stops[k + 1]!;
    if (d === null || a === null || a <= d) continue;
    let min = 0;
    let ok = true;
    for (let q = Math.min(i, j); q < Math.max(i, j); q++) {
      const v = mr[q]?.[t.dir === 1 ? 0 : 1];
      if (v === null || v === undefined) {
        ok = false;
        break;
      }
      min += v;
    }
    if (!ok || min <= 0) continue;
    min = minStopToStop(min, Math.abs((stationKm[j] ?? 0) - (stationKm[i] ?? 0)), t.cat, params);
    out.push({ from: i, to: j, dep: d, planned: a - d, min });
  }
  return out;
}

/**
 * reserve share of the minimum: below the minimum (rounded minutes / data), tight (below the
 * standard supplement), usual, slack (≥ `slack` %: room for faster trains)
 */
export const reserveClass = (
  planned: number,
  min: number,
  p: Pick<ReserveParams, "supplement" | "slack"> = RESERVE_DEFAULTS,
) => {
  const r = ((planned - min) / min) * 100;
  return r < 0 ? "neg" : r < p.supplement ? "mid" : r >= p.slack ? "slack" : "good";
};

// ---- 6. punctuality: where trains lose time (live data) ----

/** delay gained by one train on one stretch (`i` → `j`) or while standing at `i` (`j` = `i`) */
export interface Loss {
  i: number;
  j: number;
  gain: number;
}
interface LiveEvent {
  i: number;
  arr?: { plan: number; rt?: number };
  dep?: { plan: number; rt?: number };
}

/**
 * Delay changes of a live run between its observed events (realtime times up to `nowMin`, so
 * forecasts don't count): on each stretch from one reported station to the next (arrival delay −
 * departure delay before) and while standing at a station (departure − arrival delay).
 */
export function lossesOf(pts: LiveEvent[], nowMin: number): Loss[] {
  const obs = (e?: { plan: number; rt?: number }) =>
    e?.rt !== undefined && e.rt <= nowMin ? e.rt - e.plan : undefined;
  const out: Loss[] = [];
  let prev: { i: number; delay: number } | undefined;
  for (const p of pts) {
    const a = obs(p.arr);
    const d = obs(p.dep);
    if (prev && a !== undefined) out.push({ i: prev.i, j: p.i, gain: a - prev.delay });
    if (a !== undefined && d !== undefined) out.push({ i: p.i, j: p.i, gain: d - a });
    const last = d ?? a;
    // stations without an observation: the next stretch starts at the last reported one
    if (last !== undefined) prev = { i: p.i, delay: last };
  }
  return out;
}

export interface LossRow {
  i: number;
  j: number;
  /** observed runs */
  n: number;
  /** mean delay gained (minutes; negative = time made up) */
  mean: number;
  /** share of runs gaining ≥ 2′ */
  bad: number;
}

/** per stretch / station over all observations, most time lost first */
export function lossTable(samples: Loss[][]): LossRow[] {
  const m = new Map<string, { i: number; j: number; g: number[] }>();
  for (const run of samples)
    for (const l of run) {
      const k = `${l.i}|${l.j}`;
      const x = m.get(k) ?? { i: l.i, j: l.j, g: [] };
      x.g.push(l.gain);
      m.set(k, x);
    }
  return [...m.values()]
    .map((x) => ({
      i: x.i,
      j: x.j,
      n: x.g.length,
      mean: Math.round((x.g.reduce((a, b) => a + b, 0) / x.g.length) * 10) / 10,
      bad: x.g.filter((g) => g >= 2).length / x.g.length,
    }))
    .sort((a, b) => b.mean - a.mean);
}
