// Vehicle workings per train (comes from / continues as), from
// packages/netz/data/<country>/workings-<year>/<nn>.toml (netz:build, docs/planning-features.md).
import type { WorkingRow, WorkingsFile } from "@zugx/netz/workings";
import { loadPerCountry, usableFiles } from "./country.ts";
import { daysBetween } from "./format.ts";

const files = usableFiles(
  import.meta.glob<{ default: WorkingsFile }>(
    "../../../../packages/netz/data/**/workings-*/*.toml",
  ),
);

export interface WorkingLink {
  kind: 1 | -1;
  train: string;
  station: string;
  arr: number;
  dep: number;
  inferred: boolean;
}

/** the workings of a train ("RJX 160") on `date` (YYYY-MM-DD), from every country's file */
export async function trainWorkings(name: string, date: string): Promise<WorkingLink[]> {
  const nr = name.split(" ").at(-1) ?? "";
  const bucket = nr.replace(/\D/g, "").padStart(2, "0").slice(-2);
  const paths = Object.keys(files).filter((p) => p.endsWith(`/${bucket}.toml`));
  if (!paths.length) return [];
  const loaded = await loadPerCountry(
    paths.map((p) => [p, async () => (await files[p]!()).default] as const),
  );
  const out: WorkingLink[] = [];
  const seen = new Set<string>();
  for (const [, f] of loaded) {
    const rows: WorkingRow[] = f.trains[name] ?? [];
    const i = daysBetween(f.begin, date);
    for (const [kind, train, station, arr, dep, cal, inferred] of rows) {
      const b64 = f.calendars[cal];
      if (!b64 || i < 0) continue;
      const bits = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      if ((((bits[i >> 3] ?? 0) >> (7 - (i & 7))) & 1) !== 1) continue;
      const k = `${kind}|${train}`;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push({ kind, train, station, arr, dep, inferred: inferred === 1 });
    }
  }
  return out.sort((a, b) => a.kind - b.kind);
}
