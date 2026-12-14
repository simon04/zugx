// Rail-only extract of a large all-modes GTFS feed (Germany: DELFI, 4.9 GB unpacked, mostly bus):
// keeps the rail routes (route_type 2 and 100–117), their trips, stop times, shapes, services and
// agencies, and the stops they use with their parent stations. Writes plain CSV files into a
// directory, which db:build imports like a zip. Streams the zip twice (trips.txt comes after
// stop_times.txt; three times where trips.txt precedes routes.txt), never unpacking it.
// Run: vp run gtfs:rail -- <feed.zip> <out dir>   (Germany: … .cache/de-rail)
// Options: --lines=STB,BB also keeps the non-rail routes of these short names (light railways a
// feed lists as trams: Stubaitalbahn, Badner Bahn); --prefix=vor: prefixes the route, trip,
// service, shape and agency ids, for a feed merged into another one with clashing ids (Austria:
// MVO's Verbund feeds next to its rail feed, both with service ids like "TA+hC")
import { createWriteStream, mkdirSync, rmSync, type WriteStream } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { CsvParser } from "./csv.ts";
import { timer } from "./util.ts";
import { streamZip, type EntrySink } from "./zip.ts";

const isRail = (type: string) => type === "2" || (Number(type) >= 100 && Number(type) <= 117);

/** CSV field, quoted when needed */
const cell = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v);

/** a record's field by column name */
type Row = (col: string) => string;

/** a sink parsing one CSV entry: `onRow` gets each record (fields by column name, and raw) */
function csvSink(onRow: (r: Row, raw: string[]) => void, onEnd?: () => void) {
  let header: string[] | undefined;
  let idx = new Map<string, number>();
  let raw: string[] = [];
  const get: Row = (col) => raw[idx.get(col) ?? -1] ?? "";
  const parser = new CsvParser((row) => {
    if (!header) {
      header = row;
      idx = new Map(row.map((h, i) => [h, i]));
      return;
    }
    raw = row;
    onRow(get, row);
  });
  const dec = new TextDecoder();
  const sink: EntrySink & { header: () => string[] | undefined } = {
    data: (chunk) => parser.push(dec.decode(chunk, { stream: true })),
    end: () => {
      parser.push(dec.decode());
      parser.end();
      onEnd?.();
    },
    header: () => header,
  };
  return sink;
}

/** the id columns --prefix changes (stop ids stay: the feeds share them) */
const PREFIXED = ["route_id", "trip_id", "service_id", "shape_id", "agency_id"];

/** an edit prefixing the id columns of a row (empty values stay empty) */
function prefixIds(prefix: string) {
  return (raw: string[], header: string[]) =>
    raw.map((v, i) => (v && PREFIXED.includes(header[i]!) ? prefix + v : v));
}

/** two row edits in a row */
const both =
  (a?: (raw: string[], h: string[]) => string[], b?: (raw: string[], h: string[]) => string[]) =>
  (raw: string[], h: string[]) =>
    (b ?? ((x) => x))((a ?? ((x) => x))(raw, h), h);

/** a sink copying the rows `keep` accepts into out/<name>, changed by `edit` */
function filterSink(
  out: string,
  name: string,
  keep: (r: Row) => boolean,
  edit?: (raw: string[], header: string[]) => string[],
) {
  let w: WriteStream | undefined;
  let n = 0;
  let headerWritten = false;
  const sink = csvSink(
    (r, raw) => {
      w ??= createWriteStream(join(out, name));
      if (!headerWritten) {
        w.write(sink.header()!.map(cell).join(",") + "\n");
        headerWritten = true;
      }
      if (!keep(r)) return;
      w.write((edit ? edit(raw, sink.header()!) : raw).map(cell).join(",") + "\n");
      n++;
    },
    () => {
      w?.end();
      console.log(`rail: ${name}: ${n} rows`);
    },
  );
  return sink;
}

/**
 * Sweden (Samtrafiken): the train number is in `samtrafiken_internal_trip_number` where
 * trip_short_name is empty (db:build drops the extra column): copied into trip_short_name
 */
function tripNumber(raw: string[], header: string[]): string[] {
  const own = header.indexOf("trip_short_name");
  const nr = header.indexOf("samtrafiken_internal_trip_number");
  if (own < 0 || nr < 0 || raw[own]?.trim() || !raw[nr]?.trim()) return raw;
  const out = [...raw];
  out[own] = raw[nr]!.trim();
  return out;
}

async function main() {
  const { values, positionals } = parseArgs({
    args: process.argv.slice(2).filter((a) => a !== "--"),
    options: { lines: { type: "string" }, prefix: { type: "string" } },
    allowPositionals: true,
  });
  const [zipArg, outArg] = positionals;
  if (!zipArg || !outArg)
    throw new Error("usage: gtfs:rail [--lines=STB,BB] [--prefix=p:] <feed.zip> <out dir>");
  const lines = new Set((values.lines ?? "").split(",").filter(Boolean));
  const pre = values.prefix ? prefixIds(values.prefix) : undefined;
  const zip = resolve(zipArg);
  const out = resolve(outArg);
  const t = timer();
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });

  // pass 1: rail routes and their trips
  const routes = new Set<string>();
  const agencies = new Set<string>();
  const trips = new Set<string>();
  const services = new Set<string>();
  const shapes = new Set<string>();
  const routeRows: string[][] = [];
  let routeHeader: string[] = [];
  const routeSink = csvSink((r, raw) => {
    if (!isRail(r("route_type")) && !lines.has(r("route_short_name"))) return;
    routes.add(r("route_id"));
    agencies.add(r("agency_id"));
    routeRows.push(raw);
  });
  const tripSink = () =>
    filterSink(
      out,
      "trips.txt",
      (r) => {
        if (!routes.has(r("route_id"))) return false;
        trips.add(r("trip_id"));
        services.add(r("service_id"));
        if (r("shape_id")) shapes.add(r("shape_id"));
        return true;
      },
      both(tripNumber, pre),
    );
  // routes.txt precedes trips.txt in the DELFI zip; trips are kept only once routes are known,
  // so where trips.txt comes first (Entur) it is read in a pass of its own
  let routesRead = false;
  let tripsRead = false;
  await streamZip(zip, (name) => {
    if (name === "routes.txt") return ((routesRead = true), routeSink);
    if (name === "trips.txt" && routesRead) return ((tripsRead = true), tripSink());
    return undefined;
  });
  if (!tripsRead) await streamZip(zip, (name) => (name === "trips.txt" ? tripSink() : undefined));
  routeHeader = routeSink.header() ?? [];
  const rw = createWriteStream(join(out, "routes.txt"));
  rw.write(routeHeader.map(cell).join(",") + "\n");
  for (const r of routeRows) rw.write((pre ? pre(r, routeHeader) : r).map(cell).join(",") + "\n");
  rw.end();
  console.log(
    `rail: ${routes.size} routes, ${trips.size} trips, ${services.size} services (${t()})`,
  );

  // pass 2: everything that hangs off them; stops are buffered to add the parents of used ones
  const usedStops = new Set<string>();
  const stopRows = new Map<string, { parent: string; raw: string[] }>();
  const stopSink = csvSink((r, raw) =>
    stopRows.set(r("stop_id"), { parent: r("parent_station"), raw }),
  );
  const keepService = (r: Row) => services.has(r("service_id"));
  const sinks: Record<string, EntrySink> = {
    "agency.txt": filterSink(out, "agency.txt", (r) => agencies.has(r("agency_id")), pre),
    "calendar.txt": filterSink(out, "calendar.txt", keepService, pre),
    "calendar_dates.txt": filterSink(out, "calendar_dates.txt", keepService, pre),
    "feed_info.txt": filterSink(out, "feed_info.txt", () => true),
    "shapes.txt": filterSink(out, "shapes.txt", (r) => shapes.has(r("shape_id")), pre),
    "stop_times.txt": filterSink(
      out,
      "stop_times.txt",
      (r) => {
        if (!trips.has(r("trip_id"))) return false;
        usedStops.add(r("stop_id"));
        return true;
      },
      pre,
    ),
    "stops.txt": stopSink,
  };
  await streamZip(zip, (name) => sinks[name]);
  const keep = new Set<string>();
  for (const id of usedStops) {
    for (let s: string | undefined = id; s && !keep.has(s); s = stopRows.get(s)?.parent)
      keep.add(s);
  }
  const sw = createWriteStream(join(out, "stops.txt"));
  sw.write((stopSink.header() ?? []).map(cell).join(",") + "\n");
  for (const [id, { raw }] of stopRows) if (keep.has(id)) sw.write(raw.map(cell).join(",") + "\n");
  sw.end();
  console.log(`rail: stops.txt: ${keep.size} of ${stopRows.size} stops; done in ${t()}`);
}

await main();
