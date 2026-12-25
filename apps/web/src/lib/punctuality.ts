// Punctuality per train number (packages/trains/data/punctuality-<year>.toml, ÖBB-Infrastruktur):
// measured at the train's last point in Austria. Loaded when a train page is opened.
import { DELAY_STEPS, type PunctualityFile, type PunctualityRow } from "@zugx/trains";

const files = import.meta.glob<{ default: PunctualityFile }>(
  "../../../../packages/trains/data/punctuality-*.toml",
);

export interface Punctuality {
  /** timetable year */
  year: number;
  /** first / last day with data (ISO) */
  from: string;
  to: string;
  /** measured runs */
  runs: number;
  /** share of them less than 5:30 min late, % */
  onTime: number;
  /** median delay, minutes */
  median: number;
  /** delay not exceeded by 9 of 10 runs, minutes */
  p90: number;
  cancelled: number;
  /** the runs less than so many minutes late: [minutes, %], rising */
  curve: CurvePoint[];
  /** the same for all trains together */
  allCurve: CurvePoint[];
}
export type CurvePoint = readonly [minutes: number, share: number];
/** a train counts as late from 5:30 min on (ÖBB) */
export const LATE_MIN = 5.5;

/** a row's distribution as points, with its share at {@link LATE_MIN} (after the last one: 100 %) */
export function curveOf([, onTime, , , , distribution]: PunctualityRow): CurvePoint[] {
  return [
    ...DELAY_STEPS.map((m, i) => [m, distribution[i] ?? 100] as const),
    [LATE_MIN, onTime] as const,
  ].sort((a, b) => a[0] - b[0]);
}

/**
 * the file for a day: its timetable year's, else the newest one before (a new timetable has no
 * statistics yet; the period is shown with them)
 */
export function fileFor(paths: string[], day: string): string[] {
  return paths
    .map((p) => ({ p, year: Number(/punctuality-(\d{4})\.toml$/.exec(p)?.[1]) }))
    .filter(({ year }) => `${year - 1}-12-01` <= day)
    .sort((a, b) => b.year - a.year)
    .map(({ p }) => p);
}

/** statistics of a train number for a day (ISO); undefined if there are none */
export async function punctualityOf(nr: string, day: string): Promise<Punctuality | undefined> {
  for (const p of fileFor(Object.keys(files), day)) {
    const f = (await files[p]!()).default;
    const row = f.trains[nr];
    if (!row) continue;
    const [runs, onTime, median, p90, cancelled] = row;
    return {
      year: f.year,
      from: f.from,
      to: f.to,
      runs,
      onTime,
      median,
      p90,
      cancelled,
      curve: curveOf(row),
      allCurve: curveOf(f.all),
    };
  }
  return undefined;
}
