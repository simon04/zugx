// Is a HAFAS journey the train of our timetable? HAFAS covers all of Europe: "427" is the EN 427
// Warszawa – München (there an IC of ČD), a tram in Gmunden, trains in Ireland and Sweden and a
// lot of buses. Category names and operators differ between the two sources, so the run decides:
// the stations in their order and the times.
import type { Trip, TripMatch } from "@zugx/hafas";
import type { TrainEntry, TrainIndex } from "@zugx/trains";
import { ms } from "./format.ts";
import { dayIndex, runsOnDay } from "./trains.ts";

const DAY = 24 * 60;
/** a train's times differ by this much (minutes) over the year at most (works, other patterns) */
const TOLERANCE = 60;

/** minutes between the two sources' times of one run, at most */
export const SAME_TIME = 2;

/** where a station is, to tell HAFAS's other ids of it (platforms, the station of another feed) */
export type Position = (id: string) => { lat: number; lon: number } | undefined;

/**
 * the trains of that category and number in a country's index: those running on the day, else all.
 * Some numbers exist several times (S-Bahn of different cities, museum railways): `at`, stations
 * the train calls at, says which one is meant.
 */
export function entriesOf(
  idx: Pick<TrainIndex, "begin" | "trains">,
  cat: string,
  nr: string,
  date: string,
  at: readonly string[] = [],
): TrainEntry[] {
  const c = cat.toUpperCase();
  const all = idx.trains.filter((e) => e.nr === nr && e.cat.toUpperCase() === c);
  const day = dayIndex(idx.begin, date);
  const running = all.filter((e) => runsOnDay(e, day));
  const list = running.length ? running : all;
  if (list.length < 2 || !at.length) return list;
  const score = (e: TrainEntry) => {
    const ids = new Set([e.from[0], ...e.stops, e.to[0]]);
    return at.filter((id) => ids.has(id)).length + (e.from[0] === at[0] ? 0.5 : 0);
  };
  const best = Math.max(...list.map(score));
  return list.filter((e) => score(e) === best);
}

/** the time of a first/last stop ([id, "HH:MM", day offset]) of the run of a day */
export const timeAt = ([, time, offset = 0]: TrainEntry["from"], date: string, zone: string) =>
  Temporal.PlainDate.from(date)
    .add({ days: offset })
    .toZonedDateTime({ timeZone: zone, plainTime: time }).epochMilliseconds;

export interface Likeness {
  /** stations in common, in the same order */
  shared: number;
  /** minutes between the times at the first or last stop, without whole days */
  off: number;
  /** whole days between the two runs: the same train, of another day */
  days: number;
}

function sameStation(id: string, s: Trip["stopovers"][number]["stop"], position: Position) {
  if (s.id === id) return true;
  const p = position(id);
  if (!p || s.lat === undefined || s.lon === undefined) return false;
  const dy = (p.lat - s.lat) * 111;
  const dx = (p.lon - s.lon) * 111 * Math.cos((p.lat * Math.PI) / 180);
  return Math.hypot(dx, dy) < 0.5;
}

/** how well a HAFAS journey fits the train of the index on a day; undefined: another train */
export function likeness(
  e: TrainEntry,
  date: string,
  zone: string,
  trip: Pick<Trip, "line" | "stopovers">,
  position: Position,
): Likeness | undefined {
  const ours = [e.from[0], ...e.stops, e.to[0]];
  let next = 0;
  let shared = 0;
  const diffs: number[] = [];
  ours.forEach((id, i) => {
    const k = trip.stopovers.findIndex((s, j) => j >= next && sameStation(id, s.stop, position));
    if (k < 0) return;
    next = k + 1;
    shared++;
    const s = trip.stopovers[k]!;
    const [ev, ref] =
      i === 0
        ? [s.dep ?? s.arr, e.from]
        : i === ours.length - 1
          ? [s.arr ?? s.dep, e.to]
          : [undefined, undefined];
    if (ev && ref) diffs.push((ms(ev.planned) - timeAt(ref, date, zone)) / 60_000);
  });
  if (shared < 2) return undefined;
  const rest = (d: number) => Math.abs(d - Math.round(d / DAY) * DAY);
  const d = diffs.toSorted((a, b) => rest(a) - rest(b))[0];
  // the same category and for the most part the same way: that train, even at another time or cut
  // short on the day (works)
  const sameWay =
    trip.line.category.toUpperCase() === e.cat.toUpperCase() &&
    shared >= 3 &&
    shared >= Math.min(ours.length, trip.stopovers.length) / 2;
  if (d === undefined) return sameWay ? { shared, off: TOLERANCE, days: 0 } : undefined;
  if (rest(d) > TOLERANCE && !sameWay) return undefined;
  return { shared, off: rest(d), days: Math.round(d / DAY) };
}

/** the same run even without the number: first and last stop at the same time, the way between too */
export function sameRun(
  e: TrainEntry,
  date: string,
  zone: string,
  trip: Pick<Trip, "stopovers">,
  l: Likeness,
  position: Position,
): boolean {
  const near = (ref: TrainEntry["from"], ev: "dep" | "arr") =>
    trip.stopovers.some(
      (s) =>
        sameStation(ref[0], s.stop, position) &&
        Math.abs(ms(s[ev]?.planned) - timeAt(ref, date, zone)) <= SAME_TIME * 60_000,
    );
  return l.shared >= (e.stops.length + 2) * 0.8 && near(e.from, "dep") && near(e.to, "arr");
}

/** the better fit first: of that day, more stations, nearer in time */
export const byLikeness = (a: Likeness, b: Likeness) =>
  Math.abs(a.days) - Math.abs(b.days) || b.shared - a.shared || a.off - b.off;

export const NO_TRAIN = new Set(["bus", "replacement", "ondemand", "ferry"]);

/** HAFAS's journeys of a number worth a look at their stops, the likeliest first */
export function candidates(
  found: TripMatch[],
  cat: string,
  nr: string,
  home: (m: TripMatch) => boolean,
) {
  const c = cat.toUpperCase();
  const rank = (m: TripMatch) => +(m.line.category.toUpperCase() === c) * 2 + +home(m);
  return [...new Map(found.map((m) => [m.journeyId, m])).values()]
    .filter((m) => (m.line.trainNumber ?? m.line.number) === nr && !NO_TRAIN.has(m.line.product))
    .toSorted((a, b) => rank(b) - rank(a));
}
