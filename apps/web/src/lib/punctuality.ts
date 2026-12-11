// Punctuality per train number (packages/trains/data/punctuality-<year>.toml, ÖBB-Infrastruktur):
// measured at the train's last point in Austria. Loaded when a train page is opened.
import type { PunctualityFile } from "@zugx/trains";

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
    return { year: f.year, from: f.from, to: f.to, runs, onTime, median, p90, cancelled };
  }
  return undefined;
}
