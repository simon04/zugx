import type { TripMatch } from "@zugx/hafas";
import { ms } from "./format.ts";

/**
 * HAFAS lists a train that goes on under another number twice: REX 5598 Bludenz – Lindau-Reutin,
 * and with its continuation (as REX 25956) to Friedrichshafen. Same number, operator and departure:
 * only the one going furthest.
 */
export function furthest(matches: TripMatch[]): TripMatch[] {
  const at = (m: TripMatch) => ms(m.arr?.planned) || 0;
  const best = new Map<string, TripMatch>();
  for (const m of matches) {
    const nr = m.line.trainNumber ?? m.line.number;
    const dep = m.dep?.planned;
    // not enough known to tell: kept
    const k =
      nr && m.origin && dep
        ? [m.line.category, nr, m.line.operator, m.origin.id, ms(dep)].join("|")
        : m.journeyId;
    const b = best.get(k);
    if (!b || at(m) > at(b)) best.set(k, m);
  }
  return [...best.values()];
}
