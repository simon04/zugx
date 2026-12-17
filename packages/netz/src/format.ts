// Compact storage of a Bildfahrplan sheet (data/corridors/*.toml), format 2: the trains as rows
// instead of inline tables, each distinct running-day bitset and each origin/headsign once (S-Bahn
// sheets have thousands of runs and few patterns), and a run's stops as one string of
// differences. Still TOML (readable, diffable); decodeCorridor restores the Corridor the app uses.
// Files without `format` (the old layout) are read as they are.
import type { Corridor, CorridorTrain } from "./types.ts";

/**
 * a train: category, number, direction, origin and headsign (index into `texts`), running days
 * (index into `calendars`), stops (see encodeStops), stretches on another line (optional)
 */
export type TrainRow = [
  cat: string,
  nr: string,
  dir: 1 | -1,
  origin: number,
  headsign: number,
  days: number,
  stops: string,
  via?: [number, number, string][],
];

export interface CorridorFile extends Omit<Corridor, "trains" | "turns"> {
  format: 2;
  /** turnarounds as in Corridor.turns, the days as an index into `calendars` */
  turns?: [number, number, number, 0 | 1][];
  /** origins and headsigns */
  texts: string[];
  /** distinct running-day bitsets (base64, see CorridorTrain.days) */
  calendars: string[];
  trains: TrainRow[];
}

const tenths = (t: number) => Math.round(t * 10);
const fmt = (d10: number) => (d10 % 10 === 0 ? String(d10 / 10) : (d10 / 10).toFixed(1));

/**
 * a run's stops [station index, arrival, departure] (minutes, tenths) as "i,a,d i,a,d …": the
 * index as the difference to the previous stop's (the first absolute), each time as the
 * difference to the previous time of the run (the first absolute), empty for none
 */
export function encodeStops(pts: CorridorTrain["pts"]): string {
  let prevIdx = 0;
  let prevT: number | undefined;
  return pts
    .map(([i, a, d]) => {
      const di = i - prevIdx;
      prevIdx = i;
      const t = (x: number | null) => {
        if (x === null) return "";
        const v = tenths(x);
        const out = prevT === undefined ? fmt(v) : fmt(v - prevT);
        prevT = v;
        return out;
      };
      const sa = t(a);
      const sd = t(d);
      return `${di},${sa},${sd}`;
    })
    .join(" ");
}

export function decodeStops(s: string): CorridorTrain["pts"] {
  let idx = 0;
  let prevT: number | undefined;
  return s.split(" ").map((p) => {
    const [di, sa, sd] = p.split(",");
    idx += Number(di);
    const t = (x: string | undefined): number | null => {
      if (!x) return null;
      const v = Math.round(Number(x) * 10) + (prevT ?? 0);
      prevT = v;
      return v / 10;
    };
    const a = t(sa);
    const d = t(sd);
    return [idx, a, d];
  });
}

/** a sheet in the compact file layout (format 2) */
export function encodeCorridor(c: Corridor): CorridorFile {
  const texts: string[] = [];
  const textIdx = new Map<string, number>();
  const text = (s: string) => {
    let i = textIdx.get(s);
    if (i === undefined) textIdx.set(s, (i = texts.push(s) - 1));
    return i;
  };
  const calendars: string[] = [];
  const calIdx = new Map<string, number>();
  const cal = (s: string) => {
    let i = calIdx.get(s);
    if (i === undefined) calIdx.set(s, (i = calendars.push(s) - 1));
    return i;
  };
  const { trains, turns, ...rest } = c;
  const rows = trains.map((t): TrainRow => {
    const row: TrainRow = [
      t.cat,
      t.nr,
      t.dir,
      text(t.origin),
      text(t.headsign),
      cal(t.days),
      encodeStops(t.pts),
    ];
    if (t.via?.length) row.push(t.via);
    return row;
  });
  return {
    ...rest,
    format: 2,
    texts,
    calendars,
    trains: rows,
    ...(turns?.length
      ? {
          turns: turns.map(([a, b, d, inf]): [number, number, number, 0 | 1] => [
            a,
            b,
            cal(d),
            inf,
          ]),
        }
      : {}),
  };
}

/** the sheet as the app uses it, from either file layout */
export function decodeCorridor(f: Corridor | CorridorFile): Corridor {
  if (!("format" in f) || f.format !== 2) return f as Corridor;
  const { format: _, texts, calendars, trains, turns, ...rest } = f;
  return {
    ...rest,
    ...(turns?.length
      ? {
          turns: turns.map(([a, b, d, inf]): [number, number, string, 0 | 1] => [
            a,
            b,
            calendars[d] ?? "",
            inf,
          ]),
        }
      : {}),
    trains: trains.map(([cat, nr, dir, origin, headsign, days, stops, via]): CorridorTrain => ({
      cat,
      nr,
      dir,
      origin: texts[origin] ?? "",
      headsign: texts[headsign] ?? "",
      pts: decodeStops(stops),
      days: calendars[days] ?? "",
      ...(via?.length ? { via } : {}),
    })),
  };
}
