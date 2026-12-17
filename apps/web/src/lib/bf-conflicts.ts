// Conflict list (planning panel "Konflikte"): everything the sheet's planning models find wrong,
// in one list with a severity — red: two trains in one block, opposite trains on single track,
// a train number twice; yellow: scheduled faster than the calculated minimum, a reserve below 2 %.
// A sensitivity level sets the tolerances (timetable minutes are rounded). See
// docs/planning-ideas.md.
import type { CorridorTrain } from "@zugx/netz";
import type { ConflictPair } from "./bf-capacity.ts";
import type { TrainStretch } from "./bf-plan.ts";

export type Sensitivity = "high" | "medium" | "low";

export const SENSITIVITY: Record<
  Sensitivity,
  {
    /** block overlap tolerance, min */ overlap: number;
    /** faster than calculated by more than, min (null: no check) */ faster: number | null;
    /** flag reserves below this share, % (null: off) */ tight: number | null;
  }
> = {
  high: { overlap: 0, faster: 0.05, tight: 2 },
  medium: { overlap: 0.5, faster: 1, tight: null },
  low: { overlap: 1, faster: null, tight: null },
};

export type ConflictKind = "block" | "opposite" | "duplicate" | "faster" | "tight";

export interface ConflictItem {
  kind: ConflictKind;
  sev: "red" | "yellow";
  trains: CorridorTrain[];
  /** where: km range on the sheet */
  from: number;
  to: number;
  /** when: minutes (start of the overlap, departure of the stretch) */
  time: number;
  /** overlap / minutes too fast, or the reserve in % (tight) */
  amount: number;
  /** blocks of the same pair merged into this item */
  blocks?: number;
  /** stretch: station indices */
  i?: number;
  j?: number;
}

/** block conflicts merged per train pair and kind: the first place, the largest overlap */
export function pairItems(pairs: ConflictPair[]): ConflictItem[] {
  const out = new Map<string, ConflictItem>();
  for (const { a, b, opposite } of pairs) {
    const [x, y] = a.start <= b.start ? [a, b] : [b, a];
    const key = `${opposite}|${x.t.cat}${x.t.nr}|${y.t.cat}${y.t.nr}`;
    const from = Math.max(x.from, opposite ? y.from : x.from);
    const to = Math.min(x.to, opposite ? y.to : x.to);
    const amount = Math.min(x.end, y.end) - Math.max(x.start, y.start);
    const time = Math.max(x.start, y.start);
    const old = out.get(key);
    if (!old)
      out.set(key, {
        kind: opposite ? "opposite" : "block",
        sev: "red",
        trains: [x.t, y.t],
        from,
        to,
        time,
        amount,
        blocks: 1,
      });
    else {
      old.blocks! += 1;
      old.amount = Math.max(old.amount, amount);
      if (time < old.time) Object.assign(old, { time, from, to });
    }
  }
  return [...out.values()];
}

/** the same train number twice on the day (and direction) with different times */
export function duplicateItems(trains: CorridorTrain[], stationKm: number[]): ConflictItem[] {
  const by = new Map<string, CorridorTrain[]>();
  for (const t of trains) {
    if (!t.nr) continue;
    const k = `${t.cat}|${t.nr}|${t.dir}`;
    by.set(k, [...(by.get(k) ?? []), t]);
  }
  const out: ConflictItem[] = [];
  for (const ts of by.values()) {
    if (ts.length < 2) continue;
    const sig = (t: CorridorTrain) => JSON.stringify(t.pts);
    if (new Set(ts.map(sig)).size < 2) continue;
    const kms = ts.flatMap((t) => t.pts.map(([i]) => stationKm[i] ?? 0));
    const times = ts.flatMap((t) => t.pts.flatMap(([, a, d]) => [a ?? d ?? Infinity]));
    out.push({
      kind: "duplicate",
      sev: "red",
      trains: ts,
      from: Math.min(...kms),
      to: Math.max(...kms),
      time: Math.min(...times),
      amount: ts.length,
    });
  }
  return out;
}

/** running time per stretch: faster than calculated, or (high sensitivity) tight */
export function runningItems(
  t: CorridorTrain,
  stretches: TrainStretch[],
  stationKm: number[],
  s: (typeof SENSITIVITY)[Sensitivity],
): ConflictItem[] {
  const out: ConflictItem[] = [];
  for (const x of stretches) {
    const [ka, kb] = [stationKm[x.from] ?? 0, stationKm[x.to] ?? 0];
    const base = { trains: [t], from: Math.min(ka, kb), to: Math.max(ka, kb), time: x.dep };
    const where = { i: x.from, j: x.to };
    if (s.faster !== null && x.min - x.planned > s.faster)
      out.push({ kind: "faster", sev: "yellow", ...base, ...where, amount: x.min - x.planned });
    else if (s.tight !== null && x.planned >= x.min) {
      const r = ((x.planned - x.min) / x.min) * 100;
      if (r < s.tight) out.push({ kind: "tight", sev: "yellow", ...base, ...where, amount: r });
    }
  }
  return out;
}

/** red first, then by time */
export const sortItems = (xs: ConflictItem[]) =>
  [...xs].sort((a, b) => (a.sev === b.sev ? a.time - b.time : a.sev === "red" ? -1 : 1));
