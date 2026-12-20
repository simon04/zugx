// VzG data files of all countries (packages/vzg/data, data/<country>; from OSM, ODbL) and the
// traffic density of the netz build: the index, network, geometry and boundaries per country,
// the line files by their id ("101-01", "10"). Ids repeat across countries (Romania's "109" is
// also Switzerland's), so a line is looked up in the selected country first.
import type { VzgProblems } from "@zugx/vzg";
import { country, countryOfPath, ofCountry, usableFiles } from "./country.ts";

const FILES = import.meta.glob<{ default: unknown }>([
  "../../../../packages/vzg/data/**/*.toml",
  "!**/elevation/**",
]);
// elevation profiles (Mapterhorn terrain, scripts/elevation.ts): one file per line, loaded with it
const ELEVATION = import.meta.glob<{ default: unknown }>(
  "../../../../packages/vzg/data/**/elevation/*.toml",
);
const DENSITY = usableFiles(
  import.meta.glob<{ default: unknown }>("../../../../packages/netz/data/**/density.toml"),
);

/** a file by its name: the selected country's, else the first country's that has it */
function fileOf(files: Record<string, () => Promise<{ default: unknown }>>, name: string) {
  const all = Object.entries(files).filter(([p]) => p.endsWith(`/${name}.toml`));
  return all.find(([p]) => countryOfPath(p) === country.value) ?? all[0];
}

/** a country's file ("index", "network", "geometry", "boundaries") */
export async function vzgFile<T>(name: string, c: string): Promise<T | undefined> {
  const f = fileOf(ofCountry(FILES, c), name)?.[1];
  return f ? ((await f()).default as T) : undefined;
}

/** the country of a line (by its id; the selected one if it has it), undefined if there's none */
export function lineCountry(id: string): string | undefined {
  const f = fileOf(FILES, id);
  return f ? countryOfPath(f[0]) : undefined;
}

/** a line's file: the selected country's, else whichever country has it */
export async function vzgLine<T>(id: string): Promise<T | undefined> {
  const f = fileOf(FILES, id)?.[1];
  return f ? ((await f()).default as T) : undefined;
}

/** the known data problem of a line (problems.toml of its country), if any */
export async function vzgProblem(id: string): Promise<VzgProblems[string] | undefined> {
  const c = lineCountry(id);
  return c ? (await vzgFile<VzgProblems>("problems", c))?.[id] : undefined;
}

/** trains per day on each km of a country's lines (netz build, reference day) */
export async function densityOf<T>(c: string): Promise<T | undefined> {
  const f = Object.values(ofCountry(DENSITY, c))[0];
  return f ? ((await f()).default as T) : undefined;
}

/** a line's elevation profile, if built */
export async function vzgElevation<T>(id: string): Promise<T | undefined> {
  const f = fileOf(ELEVATION, id)?.[1];
  return f ? ((await f()).default as T) : undefined;
}
