// Which of HAFAS's trains is "RE 4814" of a country? HAFAS searches all of Europe and names many
// trains otherwise than the timetable data does: the German RE 4814 is "RE3" of category NRE there
// (found only by its number), a TGV is a TGD, an Italian RV a RE, an Avant an ARC; and the search
// for "RE 4814" gives only a Swiss train. So the number decides, together with the country.
import type { ProductId, TripMatch } from "@zugx/hafas";
import { LONG_DISTANCE, NIGHT } from "./products.ts";

const LONG = new Set<ProductId>(["highspeed", "intercity", "interregional", "night"]);
const LOCAL = new Set<ProductId>(["regional", "suburban"]);

export const numberOf = (m: TripMatch) => m.line.trainNumber ?? m.line.number;

/** named by the category: "NRE" (DB Regio's RE), or a line "RE3", "DB S6" */
function named(m: TripMatch, cat: string): boolean {
  return (
    [cat, `N${cat}`].includes(m.line.category.toUpperCase()) ||
    m.line.name
      .toUpperCase()
      .split(/\s+/)
      .some((w) => w.replace(/\d+$/, "") === cat)
  );
}

export interface TrainSearch {
  /** HAFAS's trains for a name or a number */
  search: (query: string) => Promise<TripMatch[]>;
  /** the train starts or ends in the country */
  home: (m: TripMatch) => boolean;
  /** the train stops in the country (a request per train) */
  stopsAtHome: (m: TripMatch) => Promise<boolean>;
}

/**
 * the trains meant by category and number in a country, only the best kind of match:
 * 1. that category, starting or ending in the country
 * 2. HAFAS's other name for it there (RE 4814 → NRE "RE3")
 * 3. that category from abroad to abroad, stopping in the country (NJ 402 in Germany)
 * 4. another category of the same level there (TGV → TGD), else any train of that number there
 * 5. that category abroad; else whatever HAFAS found
 */
export async function matchTrain(cat: string, nr: string, s: TrainSearch): Promise<TripMatch[]> {
  const c = cat.toUpperCase();
  const found = await s.search(`${cat} ${nr}`);
  const exact = found.filter((m) => numberOf(m) === nr && m.line.category.toUpperCase() === c);
  const own = exact.filter(s.home);
  if (own.length) return own;

  // a short number alone can be too much for HAFAS ("Too many results")
  const numbered = await s.search(nr).catch(() => []);
  const long = LONG_DISTANCE.has(c) || NIGHT.has(c);
  const there = numbered.filter(
    (m) =>
      numberOf(m) === nr && s.home(m) && (LONG.has(m.line.product) || LOCAL.has(m.line.product)),
  );
  const other = there.filter((m) => named(m, c));
  if (other.length) return other;

  if (there.length && exact.length) {
    const stops = await Promise.all(exact.slice(0, 5).map((m) => s.stopsAtHome(m)));
    const through = exact.filter((_, i) => stops[i]);
    if (through.length) return through;
  }
  const level = there.filter((m) => LONG.has(m.line.product) === long);
  if (level.length) return level;
  if (there.length) return there;
  return exact.length ? exact : found;
}
