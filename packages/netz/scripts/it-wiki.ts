/**
 * Italy's Bildfahrplan sheets from the route diagrams of Italian Wikipedia's railway line articles
 * ("Linee ferroviarie in Italia": a local folder of wikitext, one `<Article>.mw` per article, not
 * committed) → packages/netz/kbs/it-index.toml (one table per line: its stations as the route),
 * which packages/netz/scripts/kbs.ts turns into sheets like the German and Swiss tables.
 *
 *   COUNTRY=it vpx packages/netz/scripts/it-wiki.ts <wiki folder> [.cache/italy-YYMMDD.osm.pbf]
 *
 * A diagram ({{Diagramma_fer|percorso = …}}) is a list of {{Percorso_fer<N>|icon1|…|iconN|km|
 * name|notes}} rows (BS icons, as on Commons). A row is an open station where an icon is a
 * station or halt (BHF, HST, KBHF…) that is not closed ("ex…", "e…") or a tramway's ("u…"); its
 * name is the link "[[Stazione di Verona Porta Nuova|Verona Porta Nuova]]". Each station is
 * resolved to a stop of the timetable (.cache/zugx-it.sqlite) by name, else via the OSM station
 * node whose `wikipedia` tag is that article (its position → the nearest stop within 400 m).
 * The route lists the line's ends, its stations in bold (main stations) and the junctions (in
 * several articles), by the stops' own names, so kbs.ts finds them exactly; the stations between
 * them come from the trains (netz build). Lines with fewer than two served stations (closed,
 * tramways, freight) are left out. Facts only (station order); source: it.wikipedia.org (CC BY-SA
 * 4.0), named in the index.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { openZugxDb, rows } from "@zugx/db/query";
import { currentCountry, osmPbf } from "@zugx/gtfs/country";
import { readToml, writeToml } from "@zugx/toml";
import { readPbf } from "../../vzg/src/pbf.ts";

// --tables <it-intreno.toml>: the official timetable tables (it-intreno.py) instead of the
// Wikipedia diagrams: one line per table, its stations in line order, named by its number
const args = process.argv.slice(2).filter((a) => a !== "--");
const tablesArg = args.indexOf("--tables");
const tablesFile = tablesArg >= 0 ? args.splice(tablesArg, 2)[1] : undefined;
const [wikiDir, pbfArg] = args;
if (!wikiDir && !tablesFile) {
  console.error(
    "usage: COUNTRY=it vpx packages/netz/scripts/it-wiki.ts <wiki folder> [pbf] | --tables <file>",
  );
  process.exit(1);
}
const OUT = join(import.meta.dirname, "..", "kbs", "it-index.toml");

// ---- wikitext: the diagram rows
/** the parameters of a template call starting at `i` ("{{"), split at top-level "|"; end index */
function templateAt(s: string, i: number): { parts: string[]; end: number } {
  const parts: string[] = [];
  let cur = "";
  let depth = 0;
  let j = i + 2;
  for (; j < s.length; j++) {
    const two = s.slice(j, j + 2);
    if (two === "{{" || two === "[[") {
      depth++;
      cur += two;
      j++;
    } else if ((two === "}}" || two === "]]") && depth > 0) {
      depth--;
      cur += two;
      j++;
    } else if (two === "}}") {
      parts.push(cur);
      return { parts, end: j + 2 };
    } else if (s[j] === "|" && depth === 0) {
      parts.push(cur);
      cur = "";
    } else cur += s[j];
  }
  parts.push(cur);
  return { parts, end: j };
}

/** an open station or halt among the icons (not closed, not a tramway's) */
const STATION = /^(?:[vdthlSk]|\(?)*(?:K?BHF|HST|SBHF|SHST|LBHF|LHST|BHFSPL)/;
/** an icon (or its parts: "vSTR-HST" two tracks, one with a halt; "BHF!~…" stacked) */
const isStation = (icon: string) =>
  icon
    .split(/\s*!~\s*|-/)
    .some((x) => STATION.test(x.trim()) && !/^(u|ex|e(?!x)|x)/.test(x.trim()));

interface WikiStation {
  /** the link target: the station's article ("Stazione di Verona Porta Nuova"), if linked */
  article?: string;
  name: string;
  bold: boolean;
  /**
   * its place among the diagram's station-like rows (any not closed station, halt or service
   * point icon, or a link to a "Stazione di …" article; also those not taken as open stations,
   * as "BST" Villapiana Lido, "pBHF"): two stations next to each other here have no station
   * between them
   */
  row: number;
  /** km in the timetable table (--tables) */
  km?: number;
}

/** a closed station or halt (to tell closed lines: most of their stations are) */
const CLOSED = /^(?:[vdthlSk])*(?:ex|e)(?:K?BHF|HST|LHST|LBHF)/;
const isClosed = (icon: string) => icon.split(/\s*!~\s*|-/).some((x) => CLOSED.test(x.trim()));

function diagram(text: string): WikiStation[] & { closed?: number } {
  const out: WikiStation[] & { closed?: number } = [];
  out.closed = 0;
  let row = 0;
  const re = /\{\{\s*Percorso[_ ]fer(\d*)\s*\|/g;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const { parts, end } = templateAt(text, m.index);
    re.lastIndex = end;
    const n = Number(m[1] || 1);
    const pos = parts.slice(1).filter((p) => !/^\s*[A-Za-z]\d*=/.test(p));
    // the icons and their overlays ("O2=BHF")
    const icons = [
      ...pos.slice(0, n),
      ...parts.flatMap((p) => /^\s*O\d+=(.*)$/s.exec(p)?.[1] ?? []),
    ];
    // italics mark closed or former stations; a row may have both ("''Sturla'' / [[Stazione di
    // Genova Sturla|Genova Sturla]]": the old station closed, the new one open)
    const label = (pos[n + 1] ?? "").replace(/(?<!')''(?!')(.*?)(?<!')''(?!')/g, "").trim();
    const italic = !label || /^[/\s,]*$/.test(label.replace(/\[\[[^\]]*\]\]/g, "x"));
    const stationLike =
      !italic &&
      (/\[\[\s*[Ss]tazione di/.test(label) ||
        icons.some((i) =>
          i
            .split(/\s*!~\s*|-/)
            .some((x) => /(BHF|HST|BST)/.test(x) && !/^(u|ex|e(?!x)|x)/.test(x.trim())),
        ));
    if (stationLike) row++;
    if (!icons.some(isStation)) {
      if (icons.some(isClosed)) out.closed!++;
      continue;
    }
    if (italic) continue; // italics: closed or former
    const link = /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/.exec(label);
    const name = (link?.[2] ?? link?.[1] ?? label)
      .replace(/'''?|<[^>]+>|\{\{[^}]*\}\}/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!name || /^(per|bivio|pm|posto)\b/i.test(name)) continue;
    out.push({
      article: link?.[1]
        ?.trim()
        .replace(/_/g, " ")
        .replace(/^\p{Ll}/u, (c) => c.toUpperCase()),
      name,
      bold: label.includes("'''"),
      row: stationLike ? row : row + 0.5,
    });
  }
  return out;
}

/**
 * an article's lines: its diagram, and each further section of it as a line of its own
 * ("{{Percorso_fer_titolo|nome = Tratta Eccellente-Rosarno (via Tropea)}}" after the main line:
 * the loop via Tropea beside it, not the main line's continuation)
 */
function sections(
  title: string,
  text: string,
): { title: string; stations: ReturnType<typeof diagram> }[] {
  // the diagrams ({{Diagramma_fer …}}; an article may have several: Napoli-Foggia has a small one
  // of the Aversa-Caserta stretch before the main one), else the whole text
  const diagrams: string[] = [];
  for (let i = text.search(/\{\{\s*Diagramma[_ ]fer/); i >= 0;) {
    const { end } = templateAt(text, i);
    diagrams.push(text.slice(i, end));
    const next = text.slice(end).search(/\{\{\s*Diagramma[_ ]fer/);
    i = next < 0 ? -1 : end + next;
  }
  // a line of another gauge (Bari–Matera, 950 mm, Ferrovie Appulo Lucane): no Trenitalia trains,
  // and its stations' names would match the standard-gauge ones (Bari Centrale)
  const gauge = /\|\s*scartamento\s*=([^\n]*)/.exec(text)?.[1] ?? "";
  if (/\d{3}/.test(gauge) && !/1[.\s]?435/.test(gauge)) return [];
  let main = "";
  const out: { title: string; stations: ReturnType<typeof diagram> }[] = [];
  for (const d of diagrams.length ? diagrams : [text]) {
    const parts = d.split(/\{\{\s*Percorso[_ ]fer[_ ]titolo\s*\|/);
    main += parts[0];
    for (const part of parts.slice(1)) {
      const nome = (/^\s*nome\s*=\s*([^}|]*)/.exec(part)?.[1] ?? "")
        .replace(/<ref[\s\S]*$|''|\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, (_, a: string) => a ?? "")
        .replace(/^Tratta\s+/i, "")
        .trim();
      if (nome) out.push({ title: `Ferrovia ${nome}`, stations: diagram(part) });
    }
  }
  return [{ title, stations: diagram(main) }, ...out];
}

interface Line {
  title: string;
  /** the sheet's number and name (timetable tables), else from the title */
  nr?: string;
  name?: string;
  /** from a timetable table (--tables), not a route diagram */
  table?: boolean;
  stations: ReturnType<typeof diagram>;
}
const fromTables = (file: string): Line[] =>
  readToml<{ tables: { nr: string; title: string; stations: [string, number][] }[] }>(file, {
    tables: [],
  }).tables.map((t) => {
    const stations: ReturnType<typeof diagram> = t.stations.map(([name, km], i) => ({
      name,
      bold: false,
      row: i + 1,
      km,
    }));
    stations.closed = 0;
    return { title: t.title, nr: t.nr.toLowerCase(), name: t.title, table: true, stations };
  });
// the tables (--tables) and/or the route diagrams (a wiki folder; with --tables only the lines
// the tables lack, see below)
const articles: Line[] = [
  ...(tablesFile ? fromTables(tablesFile) : []),
  ...(wikiDir
    ? readdirSync(wikiDir)
        .filter((f) => f.endsWith(".mw") && !f.startsWith("Categoria:"))
        .flatMap((f) =>
          // file names on macOS are decomposed (NFD): "velocità" as "velocita" + accent
          sections(
            f.slice(0, -3).replace(/_/g, " ").normalize("NFC"),
            readFileSync(join(wikiDir, f), "utf8"),
          ),
        )
    : []),
]
  // closed lines (most stations closed): their open stations are other lines' junctions
  .filter((a) => a.stations.length >= 2 && a.stations.length >= (a.stations.closed ?? 0));
console.log(`${articles.length} articles with a route diagram`);
// DEBUG=<article title>: its diagram's stations
const debug = process.env.DEBUG;
if (debug) console.log(articles.find((a) => a.title === debug)?.stations);

// ---- OSM: station nodes by their Wikipedia article
const osm = new Map<string, [number, number]>();
let pbf: string | undefined;
try {
  pbf = pbfArg ?? osmPbf();
} catch {
  console.warn("no OSM extract: stations by name only");
}
if (pbf && wikiDir)
  readPbf(pbf, {
    node: (n) => {
      const t = n.tags;
      if (!t || !/^(station|halt)$/.test(t.railway ?? t.public_transport ?? "")) return;
      const w = t.wikipedia;
      if (w?.startsWith("it:")) osm.set(w.slice(3).replace(/_/g, " "), [n.lat, n.lon]);
    },
  });
console.log(`${osm.size} OSM stations with an Italian Wikipedia article`);

// ---- the timetable's stops (on any day: a line's stations may have works on the reference day)
const db = openZugxDb();
const day = (currentCountry().day ?? "2026-12-15").replaceAll("-", "");
const RUNNING = `trip_id in (select trip_id from trips join calendar_dates using(service_id)
  where date = '${day}' and exception_type = 1)`;
const stops = rows<{ stop_id: string; stop_name: string; lat: number; lon: number; n: number }>(
  db,
  `select s.stop_id, s.stop_name, s.stop_lat lat, s.stop_lon lon, count(*) n
     from stops s join stop_times st using(stop_id) group by s.stop_id`,
);
/** stops served on the reference day */
const servedOnDay = new Set(
  rows<{ stop_id: string }>(db, `select distinct stop_id from stop_times where ${RUNNING}`).map(
    (r) => r.stop_id,
  ),
);
const norm = (s: string | null) =>
  (s ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\bstazione di\b|\(.*?\)/g, " ")
    .replace(/\bs\.?\s*m\.?\s*n\.?\b|\bsanta maria novella\b/g, "smn")
    .replace(/\bcentrale\b|\bc\.le\b/g, "c")
    .replace(/\b(santa|santo|san|sant)\b/g, "s")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const byName = new Map<string, (typeof stops)[number]>();
for (const s of stops.sort((a, b) => a.n - b.n)) byName.set(norm(s.stop_name), s);
const dist = (a: [number, number], b: [number, number]) => {
  const k = Math.PI / 180;
  const x = (b[1] - a[1]) * k * Math.cos(((a[0] + b[0]) / 2) * k);
  const y = (b[0] - a[0]) * k;
  return Math.hypot(x, y) * 6371000;
};
/** the stop of a diagram station: by name, else by the OSM node of its article */
function stopOf(w: WikiStation): (typeof stops)[number] | undefined {
  const named = byName.get(norm(w.name)) ?? (w.article ? byName.get(norm(w.article)) : undefined);
  if (named) return named;
  const at = w.article ? osm.get(w.article) : undefined;
  if (at) {
    let best: [(typeof stops)[number], number] | undefined;
    for (const s of stops) {
      const d = dist(at, [s.lat, s.lon]);
      if (d < 400 && (!best || d < best[1])) best = [s, d];
    }
    if (best) return best[0];
  }
  return abbreviated(w.name);
}

/**
 * a stop by an abbreviated name, as the timetable book has them ("Castelbolognese-Riolo T." =
 * Castel Bolognese-Riolo Terme, "Musiano-Pian di M."): compared without spaces and punctuation, a
 * word ending in "." stands for any word starting so; the busiest of the matches
 */
/** without spaces and the articles "di", "del" …, which one source has and the other not */
const squeeze = (s: string) =>
  s.replace(/\b(di|de|del|della|dei|delle|d)\b/g, "").replaceAll(" ", "");
const squeezed = stops.map((s) => ({ s, k: squeeze(norm(s.stop_name)) }));
function abbreviated(name: string): (typeof stops)[number] | undefined {
  const words =
    name
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .replace(/\b(santa|santo|san|sant)\b/g, "s")
      // as norm() writes the stops' names ("Reggio Cal. C.le" = Reggio di Calabria Centrale)
      .replace(/\bc\.le\b/g, "c")
      // words, each "x." an abbreviation of its own ("S.M.Novella": s., m., novella)
      .match(/[a-z0-9]+\.?/g)
      ?.filter((w) => !/^(di|de|del|della|dei|delle|d|fs)\.?$/.test(w)) ?? [];
  if (!words.length) return undefined;
  const pattern = new RegExp(
    `^${words.map((w) => (w.endsWith(".") ? `${w.replace(/\./g, "")}[a-z]*` : w.replace(/\./g, ""))).join("")}$`,
  );
  const hits = squeezed.filter((x) => pattern.test(x.k)).map((x) => x.s);
  if (hits.length) return hits.sort((a, b) => b.n - a.n)[0];
  // the stop's name goes on ("Rho Fiera" = Rho-Fiera Milano): only if a single stop fits
  const open = new RegExp(pattern.source.replace(/\$$/, ""));
  const longer = squeezed.filter((x) => open.test(x.k));
  if (longer.length === 1) return longer[0]!.s;
  // a bilingual name (South Tyrol: "Bolzano Bozen", "Fortezza Franzensfeste"): its first words
  const parts = name.split(/\s+/);
  for (let k = parts.length - 1; k >= 1; k--) {
    const s = byName.get(norm(parts.slice(0, k).join(" ")));
    if (s) return s;
  }
  return undefined;
}

/** each trip's stops in order, on any day of the timetable */
const allTrips = new Map<string, string[]>();
for (const r of rows<{ trip_id: string; stop_id: string }>(
  db,
  "select trip_id, stop_id from stop_times order by trip_id, stop_sequence",
))
  (allTrips.get(r.trip_id) ?? allTrips.set(r.trip_id, []).get(r.trip_id)!).push(r.stop_id);
const allTripSets = new Map([...allTrips].map(([id, st]) => [id, new Set(st)]));

// ---- per line: the route
const resolved = articles.map((a) => {
  const ss = a.stations.flatMap((w) => {
    const s = stopOf(w);
    return s ? [{ w, s }] : [];
  });
  // a table's leading stations at km 0 are a city's stations in no order, often alternative
  // origins (Roma Tiburtina, Termini, Ostiense, Tuscolana before Capannelle; Firenze Castello,
  // Rifredi, S.M.N., Campo di Marte, Rovezzano before Compiobbi): the line starts with the
  // longest sequence of them the trains run often up to the first station with km
  const lead = ss.findIndex((x) => (x.w.km ?? 0) > 0);
  if (a.table && lead > 1) {
    const head = new Map(ss.slice(0, lead).map((x) => [x.s.stop_id, x]));
    const after = new Set(ss.slice(lead).map((x) => x.s.stop_id));
    const count = new Map<string, number>();
    for (const st of allTrips.values()) {
      // the trip's first stop on the line after the city's stations (Compiobbi, or Sieci)
      const k = st.findIndex((id) => after.has(id));
      if (k < 0) continue;
      // the trip's cluster stops right before (or, the other way, after) the first station
      for (const dir of [-1, 1]) {
        const seq: string[] = [];
        for (let m = k + dir; m >= 0 && m < st.length && head.has(st[m]!); m += dir)
          seq.unshift(st[m]!);
        if (seq.length) count.set(seq.join(" "), (count.get(seq.join(" ")) ?? 0) + 1);
      }
    }
    // the longest of the frequent ones (Firenze S.M.N. – Campo di Marte – Rovezzano, not
    // Rovezzano alone; most trains run through without stopping): a tenth of the most common
    // one's trains
    const most = Math.max(0, ...count.values());
    const best = [...count]
      .filter(([, n]) => n >= most / 10)
      .sort((a, b) => b[0].split(" ").length - a[0].split(" ").length || b[1] - a[1])[0];
    if (best) {
      const chain = best[0].split(" ").map((id) => head.get(id)!);
      chain.forEach((x, k) => (x.w = { ...x.w, row: ss[lead]!.w.row - chain.length + k }));
      ss.splice(0, lead, ...chain);
    }
  }
  // the same stop twice in a row (two diagram rows of one station) once
  // each stop once (two diagram rows of one station; a branch back to the main line)
  const seen = new Set<string>();
  return {
    title: a.title,
    nr: a.nr,
    name: a.name,
    table: a.table,
    all: a.stations.length,
    ss: ss.filter((x) => !seen.has(x.s.stop_id) && seen.add(x.s.stop_id)),
  };
});
// junctions: stops on several lines
const lines = new Map<string, number>();
for (const r of resolved)
  for (const id of new Set(r.ss.map((x) => x.s.stop_id))) lines.set(id, (lines.get(id) ?? 0) + 1);

// each trip's stops in order (to find where the trains start, end, join or leave a line)
const tripStops = new Map<string, string[]>();
for (const r of rows<{ trip_id: string; stop_id: string }>(
  db,
  `select trip_id, stop_id from stop_times where ${RUNNING} order by trip_id, stop_sequence`,
)) {
  const a = tripStops.get(r.trip_id);
  if (a) a.push(r.stop_id);
  else tripStops.set(r.trip_id, [r.stop_id]);
}
/**
 * per station of a line: of the trains (on any day) stopping at both its neighbours on the line,
 * the share that stop there too (Castelrosso between Chivasso and Torrazza: hardly any; Arezzo
 * between Ponticino and Castiglion Fiorentino: all). Trains via a parallel line (Frecce on the
 * Direttissima) stop at neither neighbour and don't count
 */
function stopShare(ids: string[]): Map<string, number> {
  const out = new Map<string, number>();
  for (let k = 1; k + 1 < ids.length; k++) {
    const [a, x, b] = [ids[k - 1]!, ids[k]!, ids[k + 1]!];
    let both = 0;
    let stop = 0;
    for (const st of allTripSets.values())
      if (st.has(a) && st.has(b)) {
        both++;
        if (st.has(x)) stop++;
      }
    if (both) out.set(x, stop / both);
  }
  return out;
}

/**
 * a line's stations where at least 3 trains begin or end their run on the line: the sheet must
 * break there, as its stations between two anchors are those of the trains stopping at both
 * (Torino – Bardonecchia locals, Torino – Modane TGVs)
 */
function termini(ids: string[]): Set<string> {
  const at = new Map(ids.map((id, i) => [id, i]));
  const n = new Map<string, number>();
  for (const st of tripStops.values()) {
    const on = st.filter((id) => at.has(id));
    if (on.length < 2) continue;
    for (const id of [on[0]!, on.at(-1)!]) n.set(id, (n.get(id) ?? 0) + 1);
  }
  return new Set([...n].filter(([, k]) => k >= 3).map(([id]) => id));
}

const position = new Map(stops.map((s) => [s.stop_id, [s.lat, s.lon] as [number, number]]));
/**
 * trains run between a and b only along another line: each of them (on any day) takes a way more
 * than 1.6 times the straight distance (its stops' great circles; for 10 km and more). Alcamo
 * Diramazione → Trapani:
 * the direct line via Milo is closed, the trains go via Castelvetrano and Marsala
 */
function otherWayOnly(a: (typeof stops)[number], b: (typeof stops)[number]): boolean {
  const straight = dist([a.lat, a.lon], [b.lat, b.lon]);
  // short stretches curve a lot (Palermo's city line around the centre)
  if (straight < 10000) return false;
  let any = false;
  for (const st of allTrips.values()) {
    let i = st.indexOf(a.stop_id);
    let j = st.indexOf(b.stop_id);
    if (i < 0 || j < 0) continue;
    if (i > j) [i, j] = [j, i];
    let way = 0;
    for (let k = i; k < j; k++) {
      const p = position.get(st[k]!);
      const q = position.get(st[k + 1]!);
      if (p && q) way += dist(p, q);
    }
    if (way <= straight * 1.6) return false;
    any = true;
  }
  return any;
}

const tables: {
  nr: string;
  name: string;
  route: string;
  nonstop?: string[];
  stations?: string[];
  /** from a timetable table (only for the fallback below, not written) */
  table?: boolean;
}[] = [];
const skipped: string[] = [];
// a line whose stations all lie on another, longer line (a planned high-speed line along the
// existing one, "Venezia-Trieste (alta velocità)"): the longer one's sheet has them already
const sets = resolved.map((r) => new Set(r.ss.map((x) => x.s.stop_id)));
// (a table only against other tables: a route diagram doesn't replace an official table)
const inOther = (i: number) =>
  sets.some(
    (o, j) =>
      j !== i &&
      (!resolved[i]!.table || resolved[j]!.table) &&
      o.size > sets[i]!.size &&
      [...sets[i]!].every((id) => o.has(id)),
  );
for (const [i, r] of resolved.entries()) {
  if (r.ss.length >= 2 && inOther(i)) {
    skipped.push(`${r.title} (on another line)`);
    continue;
  }
  // lines without trains on the reference day (suspended, or run by an operator not in the
  // data, as Trenord and Trenitalia Tper) are left out
  const onDay = r.ss.filter((x) => servedOnDay.has(x.s.stop_id)).length;
  if (onDay < 2) {
    skipped.push(`${r.title} (${onDay}/${r.all} stations served on the reference day)`);
    continue;
  }
  // a stretch the trains run only along another line (otherWayOnly): the line ends there; the part
  // with the most stations becomes the sheet (Palermo-Trapani: Palermo – Alcamo Diramazione, the
  // trains on to Trapani are on the sheet of the line via Castelvetrano)
  const parts: (typeof r.ss)[] = [[]];
  r.ss.forEach((x, i) => {
    const prev = r.ss[i - 1];
    if (prev && otherWayOnly(prev.s, x.s)) parts.push([]);
    parts.at(-1)!.push(x);
  });
  const served = parts.sort((a, b) => b.length - a.length)[0]!;
  if (served.length < 2) {
    skipped.push(`${r.title} (trains only along other lines)`);
    continue;
  }
  const ends = termini(served.map((x) => x.s.stop_id));
  // a branch's end inside the diagram (the airport between Orsa and Cinisi on Palermo-Trapani):
  // no train runs through it, its trains come from one side only, and other trains run on past
  // it — not on the line
  const ids0 = served.map((x) => x.s.stop_id);
  const pos0 = new Map(ids0.map((id, i) => [id, i]));
  const branchEnd = (id: string, p: number) => {
    const sides = new Set<number>();
    for (const st of allTrips.values()) {
      const k = st.indexOf(id);
      if (k < 0) continue;
      if (k > 0 && k < st.length - 1) return false; // runs through
      const other = st.slice(k === 0 ? 1 : 0, k === 0 ? undefined : k).find((x) => pos0.has(x));
      if (other !== undefined) sides.add(Math.sign(pos0.get(other)! - p));
    }
    if (sides.size !== 1) return false;
    // and the line goes on past it: trains stop on both sides of it, without it (Piraineto →
    // Cinisi past the airport); not where service just ends (Melfi, Foggia – Melfi without trains)
    for (const st of allTrips.values()) {
      if (st.includes(id)) continue;
      const on = st.flatMap((x) => (pos0.has(x) ? [pos0.get(x)!] : []));
      if (on.some((q) => q < p) && on.some((q) => q > p)) return true;
    }
    return false;
  };
  const line = served.filter(
    (x, i) => i === 0 || i === served.length - 1 || !!r.table || !branchEnd(x.s.stop_id, i),
  );
  served.splice(0, served.length, ...line);
  const share = stopShare(served.map((x) => x.s.stop_id));
  if (debug === r.title)
    console.log(
      served
        .map(
          (x) =>
            `${x.s.stop_name} ${(share.get(x.s.stop_id) ?? -1).toFixed(2)} ${ends.has(x.s.stop_id) ? "T" : ""}${(lines.get(x.s.stop_id) ?? 0) > 1 ? "J" : ""}`,
        )
        .join("; "),
    );
  /**
   * at least 3 trains start or end at x and don't stop at the line's end station `end`, which
   * has more trains than x (Milano Centrale beside Porta Garibaldi; not Napoli Centrale beside the
   * city line's Piazza Garibaldi, where the city trains would lose Gianturco)
   */
  const secondTerminus = (x: string, end: string) => {
    let n = 0;
    let atX = 0;
    let atEnd = 0;
    for (const st of allTripSets.values()) {
      if (st.has(x)) atX++;
      if (st.has(end)) atEnd++;
    }
    if (atEnd <= atX) return false;
    for (const st of allTrips.values())
      if (
        (st[0] === x || st.at(-1) === x) &&
        !st.includes(end) &&
        st.some((id) => pos0.has(id) && id !== x)
      )
        n++;
    return n >= 3;
  };

  const keep = served.filter(
    (x, i) =>
      i === 0 ||
      i === served.length - 1 ||
      // where most trains on the line stop (an anchor most trains pass would lose their stops:
      // Castelrosso on Torino – Milano, Vignale on Novara – Domodossola, Orsa near Palermo)
      ((share.get(x.s.stop_id) ?? 1) >= 0.5 &&
        (x.w.bold || (lines.get(x.s.stop_id) ?? 0) > 1 || ends.has(x.s.stop_id))) ||
      // a second terminus near the line's end (Milano Porta Garibaldi beside Centrale): its trains
      // don't run to the end station, so their stops need it as an anchor, though the trains from
      // the end station pass it
      ((i <= 2 || i >= served.length - 3) &&
        secondTerminus(x.s.stop_id, served[i <= 2 ? 0 : served.length - 1]!.s.stop_id)),
  );
  const nr =
    r.nr ??
    r.title
      .replace(/^Ferrovia\s+/i, "")
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  // "Ferrovia Milano-Venezia" → "Milano – Venezia"; "Ferrovia del Brennero" stays
  const name =
    r.name ??
    (/^Ferrovia\s+\p{Lu}/u.test(r.title)
      ? r.title.replace(/^Ferrovia\s+/, "").replace(/-/g, " – ")
      : r.title);
  // stretches without stations: two route stations next to each other in the diagram, and all of a
  // high-speed line or the Direttissima (their diagrams also show the old line's junctions, and
  // the regional trains on the old line beside them would put its stations on the sheet)
  const fast = /alta velocità|direttissima|\bAV\b/i.test(r.title);
  const nonstop = keep.flatMap((x, k) => {
    const next = keep[k + 1];
    return next && (fast || Math.abs(next.w.row - x.w.row) === 1) ? [x.s.stop_name] : [];
  });
  tables.push({
    nr,
    name,
    route: keep.map((x) => x.s.stop_name).join(" - "),
    ...(nonstop.length ? { nonstop } : {}),
    // all the line's stations in the timetable: trains stopping mostly elsewhere are on another
    stations: r.ss.map((x) => x.s.stop_id),
    ...(r.table ? { table: true } : {}),
  });
}
// with timetable tables, a route diagram's line only where three or more, and at least half, of
// its served stations are on no table (lines the book shows only as connections: Torino – Ceres,
// Palermo's ring)
if (tables.some((t) => t.table)) {
  const covered = new Set(tables.filter((t) => t.table).flatMap((t) => t.stations ?? []));
  for (let i = tables.length - 1; i >= 0; i--) {
    const t = tables[i]!;
    if (t.table) continue;
    const served = (t.stations ?? []).filter((id) => servedOnDay.has(id));
    const own = served.filter((id) => !covered.has(id));
    // most of it (a main line's diagram whose few stations the tables didn't name alike stays out)
    if (own.length < 3 || own.length < served.length / 2) tables.splice(i, 1);
  }
}
for (const t of tables) delete t.table;
// corrections where a diagram can't be read right (kbs/it-overrides.toml): the route by stop names
const overrides = readToml<{ lines?: { nr: string; name?: string; route: string }[] }>(
  join(import.meta.dirname, "..", "kbs", "it-overrides.toml"),
  {},
).lines;
const byStopName = new Map(stops.map((s) => [s.stop_name, s.stop_id]));
for (const o of overrides ?? []) {
  // a sheet of its own where the table has none (with a name): the loop via Tropea of table 88
  let t = tables.find((x) => x.nr === o.nr);
  if (!t && o.name) tables.push((t = { nr: o.nr, name: o.name, route: "" }));
  if (!t) continue;
  const names = o.route.split(" - ");
  const missing = names.filter((n) => !byStopName.has(n));
  if (missing.length) console.warn(`override ${o.nr}: unknown stops ${missing.join(", ")}`);
  t.route = o.route;
  t.stations = names.flatMap((n) => byStopName.get(n) ?? []);
  delete t.nonstop;
}
tables.sort((a, b) => a.nr.localeCompare(b.nr));
writeToml(OUT, {
  source:
    "Italian Wikipedia, route diagrams of the railway line articles (https://it.wikipedia.org/wiki/Categoria:Linee_ferroviarie_in_Italia, CC BY-SA 4.0): station order; stations: Trenitalia, Italo (NAP CCISS)",
  tables,
});
console.log(`${tables.length} lines → ${OUT}; ${skipped.length} without two served stations`);
