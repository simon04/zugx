// Keeps the index of the calendars (running-day bitsets, stored once per file) as it was, so that a
// rebuild changes only the rows that are different: the build numbers them in order of appearance,
// where one calendar more or less renumbers all after it. The same for the statistics' train rows;
// region-stats-<year>.toml beside them has one entry per row and is put in the same order.
//   stable-pools.ts <directory with the data before> <data file or directory>…
// Paths are relative to the repo, the directory with the data before has the same ones.
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fromToml, toToml } from "@zugx/toml";

/**
 * the pool in the order of before: what is still there keeps its index, new entries fill the gaps,
 * then come at the end; gaps left over are closed with the last ones. `index` maps the new pool's
 * index to that of `pool`.
 */
export function stablePool(before: string[], now: string[]): { pool: string[]; index: number[] } {
  const present = new Set(now);
  const old = new Set(before);
  const pool: (string | undefined)[] = before.map((x) => (present.has(x) ? x : undefined));
  const added = now.filter((x) => !old.has(x));
  for (let i = 0; i < pool.length && added.length; i++) pool[i] ??= added.shift();
  pool.push(...added);
  for (let i = 0; i < pool.length; i++) {
    while (pool.length > i && pool.at(-1) === undefined) pool.pop();
    if (i < pool.length && pool[i] === undefined) pool[i] = pool.pop();
  }
  const at = new Map(pool.map((x, i) => [x!, i]));
  return { pool: pool as string[], index: now.map((x) => at.get(x)!) };
}

/**
 * the statistics' trains in the order of before (the stations refer to them by index): the same
 * row first, then the same train with the same stops, then the same train; the others as in
 * stablePool. Without this one train more or less renumbers the lists of most stations.
 * Returns the new index of each row.
 */
function stableTrains(before: PoolFile, now: PoolFile): number[] {
  // per train row its keys, the most exact first
  const keys = (f: PoolFile) => {
    const rows = f.trains as Row[];
    const stops = rows.map((): string[] => []);
    for (const [id, , ...deltas] of f.stations!) {
      let i = 0;
      for (const d of deltas) stops[(i += d as number)]!.push(id as string);
    }
    return rows.map((r, i) => {
      const [cat, nr, km, min, cal] = r;
      const at = stops[i]!.sort().join();
      const train = `${cat} ${nr}`;
      return [
        [train, km, min, at, f.calendars[cal as number]].join("|"),
        [train, km, min, at].join("|"),
        train,
      ];
    });
  };
  const [a, b] = [keys(before), keys(now)];
  // names for the rows that are the same before and now, so that stablePool finds them
  const names = b.map((_, i) => `new ${i}`);
  const old = a.map((_, i) => `old ${i}`);
  const [freeA, freeB] = [new Set(a.keys()), new Set(b.keys())];
  for (let level = 0; level < 3; level++) {
    const free = new Map<string, number[]>();
    for (const i of freeA) {
      const l = free.get(a[i]![level]!);
      if (l) l.push(i);
      else free.set(a[i]![level]!, [i]);
    }
    for (const j of freeB) {
      const i = free.get(b[j]![level]!)?.shift();
      if (i === undefined) continue;
      names[j] = old[i]!;
      freeA.delete(i);
      freeB.delete(j);
    }
  }
  const { index } = stablePool(old, names);
  now.trains = reorder(now.trains as Row[], index);
  now.stations = now.stations!.map(([id, name, ...deltas]) => {
    let i = 0;
    const at = deltas.map((d) => index[(i += d as number)]!).sort((x, y) => x - y);
    return [id!, name!, ...at.map((x, k) => x - (at[k - 1] ?? 0))];
  });
  return index;
}

/** the rows at their new index */
function reorder<T>(rows: T[], index: number[]): T[] {
  const out: T[] = [];
  rows.forEach((r, i) => (out[index[i]!] = r));
  return out;
}

/** the statistics' region file, its trains in the new order of the statistics' */
export function reorderRegions(regions: string, index: number[]): string {
  const f = fromToml<{ trains: unknown[] }>(regions);
  if (f.trains.length !== index.length)
    throw new Error(`region-stats: ${f.trains.length} trains, statistics: ${index.length}`);
  return toToml({ ...f, trains: reorder(f.trains, index) });
}

type Row = (string | number | null)[];
interface PoolFile {
  calendars: string[];
  /** workings: rows per train; stats and sheets: a list of rows */
  trains: Row[] | Record<string, Row[]>;
  /** sheets only */
  turns?: Row[];
  texts?: string[];
  /** statistics only: id, name, train rows (delta-encoded indexes) */
  stations?: Row[];
}

/**
 * a data file with the calendars (and a sheet's texts) numbered as before; `moved` gets the new
 * index of each of the statistics' trains
 */
export function stableFile(before: string, now: string, moved?: (index: number[]) => void): string {
  if (before === now) return now;
  // a station's departures: written by hand, one JSON row per line
  const days = /^days = (\[.*\])$/m;
  const [a, b] = [days.exec(before)?.[1], days.exec(now)?.[1]];
  if (a && b) {
    const { pool, index } = stablePool(JSON.parse(a) as string[], JSON.parse(b) as string[]);
    let col = 5;
    return now
      .split("\n")
      .map((l) => {
        if (l.startsWith("days = ")) return `days = [${pool.map((x) => `"${x}"`).join(", ")}]`;
        if (l === "deps = [") col = 5;
        if (l === "arrs = [") col = 4;
        if (!l.startsWith("  [")) return l;
        const row = JSON.parse(l.replace(/,$/, "")) as Row;
        row[col] = index[row[col] as number]!;
        return `  ${JSON.stringify(row)},`;
      })
      .join("\n");
  }
  const [o, n] = [fromToml<Partial<PoolFile>>(before), fromToml<PoolFile>(now)];
  if (!o.calendars || !n.calendars) return now;
  const renumber = (rows: Row[], index: number[], col: number) => {
    for (const r of rows) r[col] = index[r[col] as number]!;
  };
  // sheets have stations as well, but no list of rows
  if (o.stations && Array.isArray(n.stations?.[0])) {
    const index = stableTrains(o as PoolFile, n);
    moved?.(index);
  }
  const { pool, index } = stablePool(o.calendars, n.calendars);
  n.calendars = pool;
  if (n.texts) {
    const rows = n.trains as Row[];
    const texts = stablePool(o.texts ?? [], n.texts);
    n.texts = texts.pool;
    renumber(rows, texts.index, 3);
    renumber(rows, texts.index, 4);
    renumber(rows, index, 5);
    renumber(n.turns ?? [], index, 2);
  } else if (Array.isArray(n.trains)) renumber(n.trains, index, 4);
  else for (const rows of Object.values(n.trains)) renumber(rows, index, 5);
  return toToml(n);
}

if (import.meta.main) {
  const [before, ...paths] = process.argv.slice(2).filter((x) => x !== "--");
  if (!before || !paths.length) throw new Error("stable-pools.ts <directory before> <path>…");
  const files = paths.flatMap((p) =>
    statSync(p).isDirectory() ? readdirSync(p).map((f) => join(p, f)) : [p],
  );
  for (const f of files) {
    const old = join(before, f);
    if (!existsSync(old)) continue;
    const now = readFileSync(f, "utf8");
    const regions = join(dirname(f), `region-${basename(f)}`);
    const text = stableFile(readFileSync(old, "utf8"), now, (index) => {
      if (existsSync(regions))
        writeFileSync(regions, reorderRegions(readFileSync(regions, "utf8"), index));
    });
    if (text !== now) writeFileSync(f, text);
  }
}
