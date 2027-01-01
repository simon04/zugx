// A train name ("RJX 162", "162") → its HAFAS journeys on a day. Some feeds name trains otherwise
// than HAFAS does: search the number and keep the trains of the right operator.
// - Feeds without a train category name trains by operator ("SŽ 4205", see
//   packages/gtfs/countries.toml); HAFAS has the category ("R 4205").
// - Renfe's product names (AVLO, AVANT, IC, REG) differ from HAFAS's (AVL, ARC, IR); "IC 190" is
//   a Hungarian IC there. Applied to Spanish-only categories always, to shared ones (AVE, EM, IC)
//   when a Spanish train is meant.
import type { BoardEntry, Trip, TripMatch, When } from "@zugx/hafas";
import { api } from "./api.ts";
import { COUNTRIES, country, countryOfStation } from "./country.ts";
import { ms, viennaDate } from "./format.ts";
import { furthest } from "./furthest.ts";
import {
  byLikeness,
  candidates,
  entriesOf,
  likeness,
  NO_TRAIN,
  SAME_TIME,
  sameRun,
  timeAt,
  type Likeness,
} from "./same-train.ts";
import { loadStations, stationById } from "./stations.ts";
import { matchTrain, numberOf } from "./train-match.ts";
import { loadTrains, yearFor, type TrainEntry } from "./trains.ts";

const RENFE = /^renfe/i;
/** categories used as operator / own product names → HAFAS operator names */
const OPERATORS: Record<string, RegExp> = {
  SŽ: /^(SŽ|Slovenske [žz]eleznice)/i,
  HŽ: /^(HŽ|Hrvatske [žz]eljeznice)/i,
  AVLO: RENFE,
  AVANT: RENFE,
  REG: RENFE,
  C: RENFE,
};
const BY_COUNTRY: Record<string, Record<string, RegExp>> = {
  es: { AVE: RENFE, EM: RENFE, IC: RENFE },
};

/** the train stops in the country */
async function stopsIn(m: TripMatch, inCountry: string): Promise<boolean> {
  const trip = await api()
    .trip(m.journeyId)
    .catch(() => undefined);
  return !!trip?.stopovers.some((x) => countryOfStation(x.stop.id) === inCountry);
}

/** the sources don't agree which is which: EC 205 Kraków – Wien was the IC 205 in Austria's 2026 */
const ALIAS: Record<string, string> = { IC: "EC", EC: "IC" };

/**
 * the trains of a name in a country's timetable on a day (several: the number exists more than
 * once, see entriesOf), an IC also as EC and vice versa; empty if the index doesn't have it or
 * doesn't cover the day
 */
export async function indexEntries(
  name: string,
  date: string,
  inCountry: string = country.value,
  at?: readonly string[],
): Promise<TrainEntry[]> {
  const [cat, nr] = name.split(" ");
  const year = yearFor(date, inCountry);
  if (!cat || !nr || !year) return [];
  // the long-distance trains' file is small
  for (const full of [false, true]) {
    const idx = await loadTrains(year, full, inCountry);
    if (!idx || date < idx.begin || date > idx.end) continue;
    for (const c of [cat, ALIAS[cat.toUpperCase()]]) {
      const found = c ? entriesOf(idx, c, nr, date, at) : [];
      if (found.length) return found;
    }
  }
  return [];
}

/** stop lists looked at per search, at most */
const MAX_TRIPS = 12;

/** a journey of a departure board as one of the search by name */
function asMatch(b: BoardEntry, trip: Trip): TripMatch {
  const [first, last] = [trip.stopovers[0], trip.stopovers.at(-1)];
  return {
    journeyId: b.journeyId,
    date: trip.date,
    line: b.line,
    direction: b.direction,
    ...(first ? { origin: first.stop, ...(first.dep ? { dep: first.dep } : {}) } : {}),
    ...(last ? { destination: last.stop, ...(last.arr ? { arr: last.arr } : {}) } : {}),
  };
}

/** HAFAS's journeys that are these trains of the timetable (one per train), by their stops */
async function journeysOf(
  entries: TrainEntry[],
  date: string,
  inCountry: string,
  home: (m: TripMatch) => boolean,
): Promise<TripMatch[]> {
  const { cat, nr } = entries[0]!;
  const zone = COUNTRIES.find((c) => c.id === inCountry)?.timezone ?? "Europe/Vienna";
  await loadStations();
  const best = new Map<TrainEntry, { m: TripMatch; l: Likeness }>();
  const seen = new Set<string>();
  const open = () => entries.filter((e) => best.get(e)?.l.days !== 0);
  const look = async (found: TripMatch[]) => {
    const list = candidates(found, cat, nr, home).filter((m) => !seen.has(m.journeyId));
    await Promise.all(
      list.slice(0, MAX_TRIPS).map(async (m) => {
        seen.add(m.journeyId);
        const trip = await api().trip(m.journeyId, false);
        for (const e of entries) {
          const l = likeness(e, date, zone, trip, stationById);
          const b = best.get(e);
          if (l && (!b || byLikeness(l, b.l) < 0)) best.set(e, { m, l });
        }
      }),
    );
  };
  const when = Temporal.PlainDate.from(date).toZonedDateTime({
    timeZone: "Europe/Vienna",
    plainTime: "12:00",
  });
  await look(await api().tripsByName(`${cat} ${nr}`, when));
  // a short number alone can be too much for HAFAS ("Too many results")
  if (open().length)
    await look(
      await api()
        .tripsByName(nr, when)
        .catch(() => []),
    );
  // another number there (TER 835766 is 35766), or started abroad the day before: what leaves the
  // first station at that time
  for (const e of open()) {
    const dep = timeAt(e.from, date, zone);
    const board = await api()
      .board(e.from[0], {
        when: Temporal.Instant.fromEpochMilliseconds(dep - SAME_TIME * 60_000),
        duration: 2 * SAME_TIME,
      })
      .catch(() => []);
    for (const b of board.filter((x) => !NO_TRAIN.has(x.line.product)).slice(0, MAX_TRIPS)) {
      if (Math.abs(ms(b.when.planned) - dep) > SAME_TIME * 60_000) continue;
      const trip = await api().trip(b.journeyId, false);
      const l = likeness(e, date, zone, trip, stationById);
      if (!l || !(numberOf(b) === nr || sameRun(e, date, zone, trip, l, stationById))) continue;
      if (l.days !== 0) continue;
      best.set(e, { m: asMatch(b, trip), l });
      break;
    }
  }
  // a run of another day isn't the train asked for
  const out = [...best.values()].filter((b) => b.l.days === 0).map((b) => b.m);
  return [...new Map(out.map((m) => [m.journeyId, m])).values()];
}

/** found before (the pages ask again on every refresh) */
const known = new Map<string, TripMatch[]>();

/**
 * the trains of a name on a day. One of the country's timetable: exactly that train, whatever
 * HAFAS calls it, or none (`at`: stations it calls at, if the number exists several times). Else
 * (typed by hand, no timetable for the day) with a category those of `inCountry` if it has any
 * ("IC 562" is a Swiss and an Italian train; see matchTrain); a bare number: all trains, the
 * country's first.
 */
export async function findTrains(
  name: string,
  when: When,
  inCountry: string = country.value,
  at?: readonly string[],
): Promise<TripMatch[]> {
  const home = (m: TripMatch) =>
    [m.origin?.id, m.destination?.id].some((id) => !!id && countryOfStation(id) === inCountry);
  const date = viennaDate(when);
  const key = [name, date, inCountry, ...(at ?? [])].join("|");
  const before = known.get(key);
  if (before) return before;
  const entries = await indexEntries(name, date, inCountry, at);
  if (entries.length) {
    const found = await journeysOf(entries, date, inCountry, home);
    if (found.length) known.set(key, found);
    return found;
  }

  const [cat, nr] = name.includes(" ") ? (name.split(" ") as [string, string]) : ["", name];
  const c = cat.toUpperCase();
  const op = OPERATORS[c] ?? BY_COUNTRY[inCountry]?.[c];
  if (cat && !op)
    return furthest(
      await matchTrain(cat, nr, {
        search: (q) => api().tripsByName(q, when),
        home,
        stopsAtHome: (m) => stopsIn(m, inCountry),
      }),
    );
  const found = await api().tripsByName(nr, when);
  const exact = found.filter((m) => numberOf(m) === nr && (!op || op.test(m.line.operator ?? "")));
  // by operator: other operators' trains of that number aren't candidates
  const out = furthest(exact.length || op ? exact : found);
  return out.sort((a, b) => +home(b) - +home(a));
}
