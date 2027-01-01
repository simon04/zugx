// Trains HAFAS doesn't know (Spain: Cercanías; or not as the train of our timetable) from the timetable: their stops and times on a day
// from packages/trains/data/<country>/runs-<year>/<nn>.toml (trains:build, Country.trainRuns), as
// a Trip without realtime data (countries without these files: the stops of the train index), so the train page can show them like any other.
import type { Line, ProductId, Trip } from "@zugx/hafas";
import { runsBucket, runsOn, type RunsFile, type TrainEntry } from "@zugx/trains";
import { COUNTRIES, country as selected, loadPerCountry, usableFiles } from "./country.ts";
import { indexEntries } from "./find-train.ts";
import { LONG_DISTANCE, NIGHT, REGIONAL, SUBURBAN } from "./products.ts";
import { timeAt } from "./same-train.ts";
import { loadStations, stationById } from "./stations.ts";
import { loadTrains, yearFor } from "./trains.ts";

const files = usableFiles(
  import.meta.glob<{ default: RunsFile }>("../../../../packages/trains/data/**/runs-*/*.toml"),
);

function productOf(cat: string): ProductId {
  if (NIGHT.has(cat)) return "night";
  if (["AVE", "AVLO", "TGV", "OUIGO"].includes(cat)) return "highspeed";
  if (LONG_DISTANCE.has(cat)) return "intercity";
  if (SUBURBAN.has(cat)) return "suburban";
  if (REGIONAL.has(cat)) return "regional";
  return "other";
}

const serviceDate = (date: string) => date.replaceAll("-", "");

/** a train of the index as a Trip: all its stops, times only at the first and last one */
async function indexTrip(e: TrainEntry, date: string, countryId: string): Promise<Trip> {
  await loadStations();
  const info = COUNTRIES.find((x) => x.id === countryId);
  const names = (await loadTrains(yearFor(date, countryId)!, true, countryId))?.stations ?? {};
  const zone = info?.timezone ?? "Europe/Vienna";
  const iso = (ref: TrainEntry["from"]) =>
    Temporal.Instant.fromEpochMilliseconds(timeAt(ref, date, zone)).toString({
      timeZone: zone,
      smallestUnit: "minute",
    });
  const ids = [e.from[0], ...e.stops, e.to[0]];
  const stopovers = ids.map((id, i) => {
    const s = stationById(id);
    return {
      stop: {
        id,
        name: s?.name ?? names[id] ?? id,
        type: "station" as const,
        ...(s ? { lat: s.lat, lon: s.lon } : {}),
      },
      ...(i === 0 ? { dep: { planned: iso(e.from) } } : {}),
      ...(i === ids.length - 1 ? { arr: { planned: iso(e.to) } } : {}),
    };
  });
  return {
    journeyId: `timetable:${e.cat} ${e.nr}:${date}`,
    date: serviceDate(date),
    line: {
      name: `${e.cat} ${e.nr}`,
      category: e.cat,
      number: e.nr,
      cls: 0,
      product: productOf(e.cat),
      operator: e.op,
    },
    direction: stopovers.at(-1)!.stop.name,
    stopovers,
    remarks: [],
  };
}

/**
 * a train ("C 19799", or the bare number) on `date` (YYYY-MM-DD) from the timetable, undefined if
 * it doesn't run on that day; the train of `inCountry` if several countries have one
 */
export async function timetableTrip(
  name: string,
  date: string,
  inCountry: string = selected.value,
  at?: readonly string[],
): Promise<Trip | undefined> {
  const [entry] = await indexEntries(name, date, inCountry, at);
  const trip = await runTrip(name, date, inCountry, !!entry);
  if (trip || !entry) return trip;
  const begin = (await loadTrains(yearFor(date, inCountry)!, false, inCountry))?.begin;
  return begin && runsOn(entry, date, begin) ? indexTrip(entry, date, inCountry) : undefined;
}

/** … from the runs files (`only`: of that country only) */
async function runTrip(
  name: string,
  date: string,
  inCountry: string,
  only: boolean,
): Promise<Trip | undefined> {
  const [cat, nr] = name.includes(" ") ? (name.split(" ") as [string, string]) : ["", name];
  const bucket = runsBucket(nr);
  const paths = Object.keys(files).filter((p) => p.endsWith(`/${bucket}.toml`));
  if (!paths.length) return undefined;
  const [, loaded] = await Promise.all([
    loadStations(),
    // each country on its own (a broken file doesn't hide the other countries' trains),
    // country's own first (below)
    loadPerCountry(paths.map((p) => [p, async () => (await files[p]!()).default] as const)),
  ]);
  loaded.sort(([a], [b]) => +(b === inCountry) - +(a === inCountry));
  for (const [countryId, f] of loaded) {
    if (only && countryId !== inCountry) continue;
    const key = Object.keys(f.trains).find(
      (k) => k.endsWith(` ${nr}`) && (!cat || k.split(" ")[0] === cat.toUpperCase()),
    );
    const run = key && f.trains[key]!.find((r) => runsOn(r, date, f.begin));
    if (!key || !run) continue;
    const country = COUNTRIES.find((x) => x.id === countryId);
    const midnight = Temporal.PlainDate.from(date).toZonedDateTime({
      timeZone: country?.timezone ?? "Europe/Vienna",
    });
    const at = (min: number) =>
      midnight.add({ minutes: min }).toString({ timeZoneName: "never", smallestUnit: "minute" });
    const [c] = key.split(" ") as [string];
    const line: Line = {
      name: key,
      category: c,
      number: nr,
      cls: 0,
      product: productOf(c),
      operator: f.source.replace(/\s*\(.*$/, "").replace(/\s+\d{4}$/, ""),
    };
    const stopovers = run.stops.map(([id, arr, dep], i) => {
      const s = stationById(id);
      return {
        stop: {
          id,
          name: s?.name ?? f.stations[id] ?? id,
          type: "station" as const,
          ...(s ? { lat: s.lat, lon: s.lon } : {}),
        },
        ...(i > 0 ? { arr: { planned: at(arr) } } : {}),
        ...(i < run.stops.length - 1 ? { dep: { planned: at(dep) } } : {}),
      };
    });
    return {
      journeyId: `timetable:${key}:${date}`,
      date: serviceDate(date),
      line,
      direction: stopovers.at(-1)!.stop.name,
      stopovers,
      remarks: [],
    };
  }
  return undefined;
}
