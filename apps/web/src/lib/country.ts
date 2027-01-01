// The country selector (navbar): whose overviews are shown — train index, Bildfahrplan sheets,
// VzG lines and network map. Lookups (station search, departure plans, journeys) cover all
// countries. Remembered; ?land=si in a link selects it (on a train's page: only names the country
// whose train is meant). Countries: packages/gtfs/countries.toml.
import { useLocalStorage } from "@vueuse/core";
import { computed } from "vue";
import type { LocationQueryRaw, RouteLocationNormalized } from "vue-router";
import countriesToml from "@zugx/gtfs/countries.toml";
import { LOCALES, type Locale } from "../i18n/locales.ts";
import { isJourneyId, trainSlug } from "./url.ts";

export interface CountryInfo {
  id: string;
  name: Record<Locale, string>;
  /** UIC country code: its HAFAS station ids start with it ("81", "79") */
  uic: string;
  /** time zone of its timetable */
  timezone: string;
  /** licence of its timetable data (attribution); none for a {@link CountryInfo.vzgOnly} country */
  licence?: { name: string; url: string; source: string; page: string };
  /**
   * only VzG lines (from OSM), no timetable data (Hungary: MÁV's terms forbid republishing its
   * GTFS): the selector offers it, the timetable views say there's nothing
   */
  vzgOnly?: boolean;
  /** last day its timetable data may be shown (licence limit; ISO date), see {@link usable} */
  dataUntil?: string;
}

/** a usable country entry: everything the selector, copyright page and data lookups read */
export function completeCountry(c: Partial<Omit<CountryInfo, "id">> | undefined): boolean {
  return (
    !!c &&
    !!c.uic &&
    !!c.timezone &&
    !!c.name &&
    LOCALES.every((l) => !!c.name![l]) &&
    (c.vzgOnly === true ||
      (!!c.licence && (["name", "url", "source", "page"] as const).every((k) => !!c.licence![k])))
  );
}

/** the countries by id (the order of the menu); an incomplete entry is left out (with a warning), not breaking the others */
export const COUNTRIES: CountryInfo[] = Object.entries(
  countriesToml as Record<string, Partial<Omit<CountryInfo, "id">>>,
)
  .toSorted(([a], [b]) => a.localeCompare(b))
  .flatMap(([id, c]) => {
    if (completeCountry(c))
      return [
        {
          id,
          name: c.name!,
          uic: c.uic!,
          timezone: c.timezone!,
          ...(c.licence ? { licence: c.licence } : {}),
          ...(c.vzgOnly ? { vzgOnly: true } : {}),
          ...(c.dataUntil ? { dataUntil: c.dataUntil } : {}),
        },
      ];
    console.warn(`zugx: country "${id}" in countries.toml is incomplete, left out`);
    return [];
  });

export const DEFAULT_COUNTRY = "at";
const known = (id: unknown): id is string => COUNTRIES.some((c) => c.id === id);
const stored = useLocalStorage("zugx:land", DEFAULT_COUNTRY);

/** the selected country's id ("at", "si") */
export const country = computed<string>({
  get: () => (known(stored.value) ? stored.value : DEFAULT_COUNTRY),
  set: (v) => {
    if (known(v)) stored.value = v;
  },
});

/** the country in a link (?land=si), if it's a known one */
export function linkCountry(query: { land?: unknown }): string | undefined {
  const l = typeof query.land === "string" ? query.land.toLowerCase() : undefined;
  return known(l) ? l : undefined;
}

const OVERVIEW = /^\/(trains|stats|stations|kursbuch|vzg|netz)(\/|$)|^\/bf\/?$/;
/**
 * whether a page's address needs ?land to show the same to everyone: the overviews of the selected
 * country, VzG lines (some ids exist in several countries) and trains by name. A sheet, a station
 * and a journey id say it themselves.
 */
export const needsCountry = (to: Pick<RouteLocationNormalized, "path" | "params">): boolean =>
  OVERVIEW.test(to.path) || (isTrainPage(to.path) && !isJourneyId(String(to.params.id)));
export const isTrainPage = (path: string) => path.startsWith("/train/");

/**
 * link to a train's page by its name ("RE 4814"), with the country whose train is meant; `at`:
 * stations it calls at, as some numbers exist several times in a country (S-Bahn)
 */
export const trainLink = (
  name: string,
  day?: string,
  land: string = country.value,
  at: readonly string[] = [],
) => ({
  path: `/train/${trainSlug(name)}`,
  query: {
    ...(day ? { d: day } : {}),
    land,
    ...(at.length ? { at: at.join(",") } : {}),
  } as LocationQueryRaw,
});

/** the stations in a link to a train (?at=8000105,8000261) */
export const linkStations = (query: { at?: unknown }): string[] =>
  typeof query.at === "string" ? query.at.split(",").filter(Boolean) : [];

/**
 * the country of a data file: `packages/<pkg>/data/<country>/…`, Austria's directly in `data/`
 * (the original layout)
 */
export function countryOfPath(path: string): string {
  const m = /\/data\/([a-z]{2})\//.exec(path);
  return m && known(m[1]) ? m[1] : DEFAULT_COUNTRY;
}

/** whether the selected country has timetable data (not only VzG lines) */
export const hasTimetable = computed(() => !COUNTRIES.find((c) => c.id === country.value)?.vzgOnly);

/**
 * the country of a HAFAS station id (UIC prefix), undefined for stations abroad — and for a
 * VzG-only country's, whose plans come from the first country's feed like the others abroad
 */
export const countryOfStation = (hafasId: string): string | undefined =>
  COUNTRIES.find((c) => !c.vzgOnly && hafasId.startsWith(c.uic))?.id;

/**
 * whether a country's timetable data may still be shown: false after its `dataUntil` (Austria:
 * MVO licenses its data for the timetable year only and forbids it in public information systems
 * afterwards), checked against the day in the country's time zone
 */
export function usable(c: string, today?: string): boolean {
  const info = COUNTRIES.find((x) => x.id === c);
  if (!info?.dataUntil) return true;
  const day = today ?? Temporal.Now.plainDateISO(info.timezone).toString();
  return day <= info.dataUntil;
}

/**
 * an import.meta.glob result without the files of countries whose timetable data has expired
 * ({@link usable}): the time switch for the timetable views (train index, departure plans,
 * Bildfahrplan, Netzgrafik, lines, traffic density)
 */
export function usableFiles<T>(files: Record<string, T>, today?: string): Record<string, T> {
  return Object.fromEntries(Object.entries(files).filter(([p]) => usable(countryOfPath(p), today)));
}

/** the entries of an import.meta.glob result that belong to a country */
export function ofCountry<T>(files: Record<string, T>, c: string): Record<string, T> {
  return Object.fromEntries(Object.entries(files).filter(([p]) => countryOfPath(p) === c));
}

/**
 * load one file per country, each on its own: a country whose file fails to load (a broken data
 * chunk, a subtle bug) is left out with a warning instead of failing the others. Returns the
 * country id with each loaded value, the selected country first.
 */
export async function loadPerCountry<T>(
  entries: (readonly [path: string, load: () => Promise<T>])[],
): Promise<[country: string, value: T][]> {
  const settled = await Promise.allSettled(
    entries.map(async ([p, load]) => [countryOfPath(p), await load()] as [string, T]),
  );
  const out: [string, T][] = [];
  settled.forEach((r, i) => {
    if (r.status === "fulfilled") out.push(r.value);
    else console.warn(`zugx: ${entries[i]![0]} not loaded, left out:`, r.reason);
  });
  return out.sort((a, b) => Number(b[0] === country.value) - Number(a[0] === country.value));
}
