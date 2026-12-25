// Build data/punctuality-<year>.toml: how punctual each train number was, from ÖBB-Infrastruktur's
// open data "Zugfahrten" (CC BY 3.0 AT): one zip with a CSV per week of the last twelve months,
// each with the planned and actual times of every passenger train at its first and last point on
// the ÖBB-Infrastruktur network (so for a train going abroad, the border, not its destination).
// Published weekly at
// https://static.web.oebb.at/open-data/infra/datenbereitstellung/delVO_mmtis/mmtis_zugfahrten.zip
// (accept the terms of use on data.oebb.at first). Put it into .cache/ and run:
//   vp run trains:punctuality   [-- <mmtis_zugfahrten.zip>]
// Train numbers change with the timetable, so the statistics are per timetable year. The zip is a
// rolling window: a year that has partly dropped out of it keeps its file from the earlier run
// (unless --force).
import { existsSync } from "node:fs";
import { join } from "node:path";
import { CsvParser, dataDir, newestInCache, streamZip, timetableYear } from "@zugx/gtfs";
import { readToml, sortKeys, writeToml } from "@zugx/toml";
import { DELAY_STEPS, type PunctualityFile, type PunctualityRow } from "./index.ts";

/** late from 5:30 min on, as ÖBB counts it */
const LATE_MIN = 5.5;
/** runs a train needs for a meaningful share */
export const MIN_RUNS = 20;
/** days of a timetable year the data must cover */
const MIN_DAYS = 28;
/** delays beyond these are wrong records (an actual time of another day), minutes */
const PLAUSIBLE = [-30, 720] as const;

export interface Run {
  nr: string;
  day: string;
  arrPlanned: string;
  arrActual: string;
  depActual: string;
}

/** delay at the last point in minutes; undefined: not measured, or not plausible */
export function delayOf(r: Run): number | undefined {
  if (!r.arrPlanned || !r.arrActual) return undefined;
  const d = (toMs(r.arrActual) - toMs(r.arrPlanned)) / 60_000;
  return d >= PLAUSIBLE[0] && d <= PLAUSIBLE[1] ? d : undefined;
}
/** "2026-11-16T06:47:00+0100": the offset without a colon isn't portable in Date.parse */
const toMs = (s: string) => Date.parse(s.replace(/([+-]\d\d)(\d\d)$/, "$1:$2"));

/** the timetable year of a day, e.g. 2025-12-14 → 2026 */
export function yearOf(day: string): number {
  const y = Number(day.slice(0, 4));
  let end = yearEnds.get(y);
  if (end === undefined) yearEnds.set(y, (end = timetableYear(y).end));
  return day > end ? y + 1 : y;
}
/** calendar year → the last day of its timetable year (asked for once per run) */
const yearEnds = new Map<number, string>();

/** nearest-rank quantile of sorted values */
const quantile = (sorted: number[], q: number) =>
  sorted[Math.max(0, Math.ceil(q * sorted.length) - 1)]!;

/** the row of one train; undefined with too few measured runs */
export function summarize(delays: number[], cancelled: number): PunctualityRow | undefined {
  if (delays.length < MIN_RUNS) return undefined;
  const s = [...delays].sort((a, b) => a - b);
  /** share of runs less than `min` minutes late, % */
  const below = (min: number) => Math.round((100 * s.filter((d) => d < min).length) / s.length);
  const distribution = DELAY_STEPS.map(below);
  const full = distribution.indexOf(100);
  // `+ 0`: no negative zero in the file
  const round = (d: number) => Math.round(d) + 0;
  return [
    s.length,
    below(LATE_MIN),
    round(quantile(s, 0.5)),
    round(quantile(s, 0.9)),
    cancelled,
    full < 0 ? distribution : distribution.slice(0, full + 1),
  ];
}

/** statistics per timetable year, collected run by run */
export class Punctuality {
  private years = new Map<
    number,
    { days: Set<string>; trains: Map<string, { delays: number[]; cancelled: number }> }
  >();
  /** runs seen (train number and day): the weekly files should not overlap, but may */
  private seen = new Set<string>();

  add(r: Run) {
    if (!/^\d+$/.test(r.nr) || !/^\d{4}-\d\d-\d\d$/.test(r.day)) return;
    const key = `${r.nr}|${r.day}`;
    if (this.seen.has(key)) return;
    this.seen.add(key);
    const year = yearOf(r.day);
    let y = this.years.get(year);
    if (!y) this.years.set(year, (y = { days: new Set(), trains: new Map() }));
    y.days.add(r.day);
    let t = y.trains.get(r.nr);
    if (!t) y.trains.set(r.nr, (t = { delays: [], cancelled: 0 }));
    // neither departed nor arrived: listed as cancelled (in the zip's *_ausgefallen.csv too)
    if (!r.depActual && !r.arrActual) t.cancelled++;
    const d = delayOf(r);
    if (d !== undefined) t.delays.push(d);
  }

  files(): PunctualityFile[] {
    return [...this.years]
      .sort(([a], [b]) => a - b)
      .filter(([, y]) => y.days.size >= MIN_DAYS)
      .filter(([, y]) => [...y.trains.values()].some((t) => t.delays.length >= MIN_RUNS))
      .map(([year, y]) => {
        const days = [...y.days].sort();
        const trains: Record<string, PunctualityRow> = {};
        for (const [nr, t] of y.trains) {
          const row = summarize(t.delays, t.cancelled);
          if (row) trains[nr] = row;
        }
        const all = [...y.trains.values()];
        return {
          year,
          from: days[0]!,
          to: days.at(-1)!,
          days: days.length,
          source: "ÖBB-Infrastruktur AG, Zugfahrten (CC BY 3.0 AT)",
          all: summarize(
            all.flatMap((t) => t.delays),
            all.reduce((n, t) => n + t.cancelled, 0),
          )!,
          trains: sortKeys(trains),
        };
      });
  }
}

const COLUMNS = {
  nr: "zugnummer",
  day: "betriebstag",
  arrPlanned: "ankunftzeit_soll",
  arrActual: "ankunftzeit_ist",
  depActual: "abfahrtzeit_ist",
} as const;

async function main() {
  const args = process.argv.slice(2).filter((a) => a !== "--");
  const force = args.includes("--force");
  const zip =
    args.find((a) => !a.startsWith("--")) ?? newestInCache(/^mmtis_zugfahrten.*\.zip$/, "the zip");
  const stats = new Punctuality();
  let files = 0;
  let rows = 0;
  await streamZip(zip, (name) => {
    if (!/_zugfahrten\.csv$/.test(name)) return undefined;
    files++;
    let at: Record<keyof Run, number> | undefined;
    const parser = new CsvParser((row) => {
      if (!at) {
        at = {} as Record<keyof Run, number>;
        for (const [k, col] of Object.entries(COLUMNS)) {
          const i = row.indexOf(col);
          if (i < 0) throw new Error(`${name}: no column ${col} (the format has changed)`);
          at[k as keyof Run] = i;
        }
        return;
      }
      rows++;
      const get = (k: keyof Run) => row[at![k]]?.trim() ?? "";
      stats.add({
        nr: get("nr"),
        day: get("day"),
        arrPlanned: get("arrPlanned"),
        arrActual: get("arrActual"),
        depActual: get("depActual"),
      });
    });
    const dec = new TextDecoder();
    return {
      data: (c) => parser.push(dec.decode(c, { stream: true })),
      end: () => {
        parser.push(dec.decode());
        parser.end();
      },
    };
  });
  if (!rows) throw new Error(`${zip}: no *_zugfahrten.csv with runs in it`);
  console.log(`punctuality: ${zip}: ${files} weeks, ${rows} runs`);
  for (const f of stats.files()) {
    const out = join(dataDir("trains"), `punctuality-${f.year}.toml`);
    const old = existsSync(out) ? readToml<PunctualityFile | null>(out, null) : null;
    if (old && old.days > f.days && !force) {
      console.log(`punctuality ${f.year}: kept (${old.days} days, the zip has ${f.days})`);
      continue;
    }
    writeToml(out, f);
    console.log(
      `punctuality ${f.year}: ${f.from} – ${f.to}, ${f.days} days, ${Object.keys(f.trains).length} trains → ${out}`,
    );
  }
}

if (import.meta.main) await main();
