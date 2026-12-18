// Matching GTFS stations to HAFAS stations: name normalization, similarity, candidate scoring.
import { RAIL_PRODUCTS, type Location } from "@zugx/hafas";

/**
 * Normalize a station name for comparison: case, diacritics, Hbf/Hauptbahnhof, St./Sankt and
 * " Bahnhof"-style suffixes. With `expand`, also abbreviations like "Wr." → "Wiener" (for matching;
 * the client search doesn't know those, so aliases are deduplicated without it).
 */
export function normalizeName(s: string, expand = false): string {
  let n = s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/ß/g, "ss")
    .replace(/hauptbahnhof/g, " hbf ")
    .replace(/\bsankt\b/g, "st")
    .replace(/\bst\./g, "st ");
  if (expand) n = n.replace(/\bwr\.\s*/g, "wiener ").replace(/\bbf\.?$/g, "");
  return n
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(bahnhof|bahnhst|bhf|bf|haltestelle|hst|station|bahnsteige?)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const tokens = (s: string) => normalizeName(s, true).split(" ").filter(Boolean);

/** the Nordic and German letters spelled out as HAFAS writes them abroad ("Åkarp" → "Aakarp") */
const spelledOut = (s: string) =>
  s.replace(/[åÅäÄöÖøØæÆüÜ]/g, (c) => {
    const l = { å: "aa", ä: "ae", ö: "oe", ø: "oe", æ: "ae", ü: "ue" }[c.toLowerCase()]!;
    return c === c.toLowerCase() ? l : l[0]!.toUpperCase() + l[1];
  });

/**
 * Token Dice similarity (0…1); tokens match if equal or one is a prefix (≥ 3 chars) of the other.
 * Either name may spell out å, ä, ö, ø, æ, ü (HAFAS: "Aakarp station" for Åkarp): the best of both.
 */
export function nameSimilarity(a: string, b: string): number {
  return Math.max(
    dice(a, b),
    dice(spelledOut(a), b),
    dice(a, spelledOut(b)),
    dice(spelledOut(a), spelledOut(b)),
  );
}

function dice(a: string, b: string): number {
  const ta = tokens(a);
  const tb = tokens(b);
  if (!ta.length || !tb.length) return 0;
  const used = new Set<number>();
  let hits = 0;
  for (const x of ta) {
    const j = tb.findIndex(
      (y, i) =>
        !used.has(i) &&
        (x === y ||
          (x.length >= 3 && y.startsWith(x)) ||
          (y.length >= 3 && x.startsWith(y)) ||
          (/^\d+$/.test(x) && x === y)),
    );
    if (j >= 0) {
      used.add(j);
      hits++;
    }
  }
  return (2 * hits) / (ta.length + tb.length);
}

/** UIC country codes of HAFAS station ids by DHID country prefix. */
export const UIC_COUNTRY: Record<string, string> = {
  at: "81",
  de: "80",
  ch: "85",
  it: "83",
  hu: "55",
  cz: "54",
  sk: "56",
  si: "79",
  hr: "78",
  pl: "51",
  ro: "53",
  ua: "22",
  be: "88",
  nl: "84",
  fr: "87",
  fl: "81",
};

/** Country prefix of a DHID ("at:41:3087:0:1", "Pat:41:3087" → "at"). */
export function dhidCountry(id: string): string {
  const m = /^P?([a-z]{2}):/.exec(id);
  return m?.[1] ?? "";
}

/** Strip HAFAS name suffixes we don't want to show, e.g. "Wien Hbf (Bahnsteige 3-12)" → "Wien Hbf", "Väse station" → "Väse". */
export function cleanHafasName(name: string, id = ""): string {
  return (
    name
      .replace(/\s*\((Bahnsteig|Bahnsteige|Bstg\.?|Gleis|Gleise)\s[^)]*\)\s*$/i, "")
      // Sweden: "Väse station", "Aamaal Station", "Kaegeröd st" (elsewhere lower case only: Swiss
      // "Thörishaus Station" is a name)
      .replace(id.startsWith("74") ? /\s+(station|stn|st)$/i : /\s+(station|st)$/, "")
      // Denmark: "Odense st", "Alken st(DK)", "Svenstrup st (Jylland)", "Aalborg St."
      .replace(id.startsWith("86") ? /\s+st\.?(?=(\s*\([^)]*\))?$)/i : /$^/, "")
      .replace(id.startsWith("86") ? /\s*\(DK\)$/ : /$^/, "")
      .replace(/\s+/g, " ")
      .trim()
  );
}

/**
 * The HAFAS name with its diacritics restored from a GTFS name that only differs by them (ÖBB
 * HAFAS writes foreign names without: "Divaca" → "Divača", or transliterated: "Bodoe" → "Bodø",
 * "Aandalsnes" → "Åndalsnes"); else the HAFAS name.
 */
export function withDiacritics(hafas: string, gtfsNames: Iterable<string>): string {
  const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  // the Nordic letters as HAFAS spells them without: ø → oe, æ → ae, å → aa
  const translit = (s: string) =>
    plain(
      s
        .replace(/ø/g, "oe")
        .replace(/Ø/g, "Oe")
        .replace(/æ/g, "ae")
        .replace(/Æ/g, "Ae")
        .replace(/å/g, "aa")
        .replace(/Å/g, "Aa"),
    );
  // a name without any diacritics: the whole GTFS name, where it only differs by them
  if (plain(hafas) === hafas) {
    // a country suffix HAFAS adds to foreign names: "Pozega(HR)", "Jesenice(SLO)", "Bergen(N)"
    const base = /^(.*\S)\s*\([A-Z]{1,3}\)$/.exec(hafas)?.[1];
    for (const g of gtfsNames) {
      const c = cleanGtfsName(g);
      if (c === hafas) continue;
      for (const f of [plain, translit]) if (f(c) === hafas || (base && f(c) === base)) return c;
    }
  }
  // else word by word where HAFAS spells Nordic letters out and a GTFS name has the word ("Aange"
  // ← "Ånge bstn", "Erikslund (Aange kn)" ← "Ånge"; ä, ö too: "Aangelholm" → "Ängelholm")
  const spelled = (w: string) => plain(spelledOut(w));
  // only å spelled out, ä and ö kept ("Västeraas" for Västerås)
  const aa = (w: string) => w.replace(/å/g, "aa").replace(/Å/g, "Aa");
  const words = new Map<string, string>();
  for (const g of gtfsNames)
    for (const w of g.match(/\p{L}+/gu) ?? [])
      for (const f of [translit, spelled, aa]) if (f(w) !== plain(w)) words.set(f(w), w);
  return hafas.replace(/\p{L}+/gu, (w) => words.get(w) ?? w);
}

/**
 * the display name of a matched station (a gtfs-hafas-map entry): the HAFAS name, with diacritics
 * and without the country suffix where the GTFS name allows (withDiacritics)
 */
export function stationName(e: { id?: string | null; name?: string; gtfs: string }): string {
  return withDiacritics(cleanHafasName(e.name ?? e.gtfs, e.id ?? ""), [e.gtfs]);
}

/** Remove GTFS name suffixes like " Bahnhof", " stasjon" that HAFAS names don't carry. */
export function cleanGtfsName(name: string): string {
  return (
    name
      // Norway: "Bodø stasjon"; Sweden: "Åkarp station", "Enafors järnvägsstation"
      .replace(/\s+(Bahnhof|Bahnhst|Haltestelle|Bf|Bhf|stasjon|station|järnvägsstation)$/i, "")
      // Denmark: "Odense St.", "Svenstrup St. (Jylland)", "Vanløse St. (S-tog)" (apart from the
      // metro station)
      .replace(/\s+\(S-tog\)$/, "")
      .replace(/\s+St\.(?=(\s*\([^)]*\))?$)/, "")
      .replace(/\s+/g, " ")
      .trim()
  );
}

const popcount = (n: number) => {
  let c = 0;
  for (let x = n; x; x &= x - 1) c++;
  return c;
};

export interface Scored {
  loc: Location;
  dist: number;
  sim: number;
  score: number;
}

/** rail product classes without 2 (night), which some HAFAS bus stops carry */
export const RAIL_DAY = RAIL_PRODUCTS & ~2;

/** HAFAS tram and subway: light railways (Badner Bahn, Stubaitalbahn) stop at tram stops there */
export const LIGHT_RAIL = 256 | 512;

export const servesRail = (l: Location, products = RAIL_DAY) =>
  l.type === "station" && ((l.products ?? 0) & products) !== 0;

/** UIC-style station id (country code + 5 digits); HAFAS also has local transit meta stops like 1290401. */
export const isUicId = (id: string) => /^[2578]\d{6}$/.test(id);

export function distanceMetres(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const r = 6_371_000;
  const toRad = Math.PI / 180;
  const dLat = (bLat - aLat) * toRad;
  const dLon = (bLon - aLon) * toRad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(aLat * toRad) * Math.cos(bLat * toRad) * Math.sin(dLon / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(h));
}

/**
 * Score HAFAS candidates for a GTFS station (lower is better): distance in metres, plus penalties for
 * dissimilar names and non-UIC ids (local transit meta stops), minus a bonus for rail product classes.
 */
export function scoreCandidates(
  gtfs: { id: string; name: string; lat: number; lon: number },
  cands: Location[],
  /** HAFAS product classes a candidate must serve (one of) */
  products = RAIL_DAY,
): Scored[] {
  const uic = UIC_COUNTRY[dhidCountry(gtfs.id)];
  const seen = new Set<string>();
  const out: Scored[] = [];
  for (const loc of cands) {
    if (seen.has(loc.id) || loc.lat === undefined || loc.lon === undefined) continue;
    const dist = distanceMetres(gtfs.lat, gtfs.lon, loc.lat, loc.lon);
    const sim = Math.max(
      nameSimilarity(gtfs.name, loc.name),
      nameSimilarity(cleanGtfsName(gtfs.name), cleanHafasName(loc.name, loc.id)),
    );
    // HAFAS product classes are sometimes incomplete (e.g. Wien Quartier Belvedere: tram + bus only),
    // so a station of the expected country with (nearly) the same name is fine, too
    const sameName = sim >= 0.9 && !!uic && loc.id.startsWith(uic) && loc.type === "station";
    if (!servesRail(loc, products) && !sameName) continue;
    seen.add(loc.id);
    let score = dist + (1 - sim) * 400 - popcount((loc.products ?? 0) & RAIL_PRODUCTS) * 25;
    // prefer UIC ids; some (new) S-Bahn stations only exist as local transit stops (e.g. 1232406).
    // Not for light railways: their stops are local transit stops, a UIC id is the main-line
    // station nearby (Innsbruck Hbf for the Stubaitalbahn's Triumphpforte)
    if (products & LIGHT_RAIL) score += 0;
    else if (!isUicId(loc.id)) score += 2000;
    else if (uic && loc.id.startsWith(uic)) score += 0;
    else if (/^[578]/.test(loc.id)) score += 150;
    else score += 1000;
    out.push({ loc, dist, sim, score });
  }
  return out.sort((a, b) => a.score - b.score);
}
