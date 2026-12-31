// A train name ("RJX 162", "162") → its HAFAS journeys on a day. Some feeds name trains otherwise
// than HAFAS does: search the number and keep the trains of the right operator.
// - Feeds without a train category name trains by operator ("SŽ 4205", see
//   packages/gtfs/countries.toml); HAFAS has the category ("R 4205").
// - Renfe's product names (AVLO, AVANT, IC, REG) differ from HAFAS's (AVL, ARC, IR); "IC 190" is
//   a Hungarian IC there. Applied to Spanish-only categories always, to shared ones (AVE, EM, IC)
//   when a Spanish train is meant.
import type { TripMatch, When } from "@zugx/hafas";
import { api } from "./api.ts";
import { country, countryOfStation } from "./country.ts";
import { furthest } from "./furthest.ts";
import { matchTrain, numberOf } from "./train-match.ts";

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

/**
 * the trains of a name on a day. With a category only those of `inCountry` if it has any ("IC 562"
 * is a Swiss and an Italian train, a Calabrian sheet wants the Italian one; see matchTrain); a bare
 * number: all trains, the country's first.
 */
export async function findTrains(
  name: string,
  when: When,
  inCountry: string = country.value,
): Promise<TripMatch[]> {
  const [cat, nr] = name.includes(" ") ? (name.split(" ") as [string, string]) : ["", name];
  const c = cat.toUpperCase();
  const op = OPERATORS[c] ?? BY_COUNTRY[inCountry]?.[c];
  const home = (m: TripMatch) =>
    [m.origin?.id, m.destination?.id].some((id) => !!id && countryOfStation(id) === inCountry);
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
