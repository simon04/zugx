// Bildfahrplan sheet numbers: the ÖBB Fahrplanbild number ("101", "100/101"), else — sheets of the
// other countries, ids "<country>-<line>" — the national line number ("si-10" → "10",
// "hr-m101" → "M101", "bg-1a" → "1A") or Kursbuch table ("de-200.15" → "200.15").
import type { CorridorIndexEntry } from "@zugx/netz";

export const sheetNumber = (c: Pick<CorridorIndexEntry, "id" | "oebb">): string | undefined =>
  c.oebb ?? /^[a-z]{2}-([a-z]?\d+[a-z]?(?:-\d|\.\d+)?)$/.exec(c.id)?.[1]?.toUpperCase();

/**
 * short label of a link to a sheet, from its id: the number ("300", "de-960" → "960"), else its
 * first word, abbreviated ("stubaitalbahn" → "Stub.", "gkb-wies" → "GKB")
 */
export function sheetLabel(id: string): string {
  const nr = /^\d/.test(id) ? id : sheetNumber({ id });
  if (nr) return nr;
  const word = id.replace(/^[a-z]{2}-/, "").split("-")[0]!;
  if (word.length <= 3) return word.toUpperCase();
  const short = word.length > 5 ? `${word.slice(0, 4)}.` : word;
  return short[0]!.toUpperCase() + short.slice(1);
}

/** book order of sheet numbers: alphabetical, numbers by value ("2" < "10", "L101" < "M101") */
export const compareSheetNumbers: (a: string, b: string) => number = new Intl.Collator("en", {
  numeric: true,
}).compare;

/**
 * the ids of the sheets chosen in a link (the Kursbuch's ?bilder=101,koralm): each entry is a sheet
 * id, else a sheet number ("960" → "de-960"; several sheets can share one). Ids win: "501" is the
 * sheet 501 only, not the Koralmbahn's, which has the same number.
 */
export function pickedSheets(
  sheets: readonly Pick<CorridorIndexEntry, "id" | "oebb">[],
  entries: readonly string[],
): Set<string> {
  const ids = new Set(sheets.map((c) => c.id));
  return new Set(
    entries.flatMap((e) =>
      ids.has(e) ? [e] : sheets.filter((c) => sheetNumber(c) === e).map((c) => c.id),
    ),
  );
}

/** a sheet number's section in the book: hundreds (1xx), tens for two digits, else its letter (M, R) */
export function sheetGroup(nr: string): string {
  if (/^\d{3,}(?:\.\d+)?$/.test(nr)) return `${nr[0]}00`;
  if (/^\d+$/.test(nr)) return `${nr[0]}0`;
  return nr[0] ?? "";
}
