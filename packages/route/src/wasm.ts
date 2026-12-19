// route:build's GTFS parser as WebAssembly (crates/route-build, a port of minotor's; committed as
// wasm/route-build.wasm, rebuilt by `vp run route:wasm`): the routing GTFS's tables in, minotor's
// stops.bin and per-day timetables out, byte for byte as minotor's GtfsParser writes them.
import { readFileSync } from "node:fs";
import { join } from "node:path";

const WASM = join(import.meta.dirname, "..", "wasm", "route-build.wasm");

interface Exports {
  memory: WebAssembly.Memory;
  alloc(len: number): number;
  table(ptr: number, len: number): void;
  parse(): number;
  out_len(): number;
  stops_bin(): number;
  timetable(date: number): number;
}

/** the tables it reads, in the order it takes them */
const TABLES = ["stops", "routes", "trips", "stop_times", "calendar_dates"] as const;

export interface RouteBuilder {
  /** StopsIndex.serialize() */
  stops(): Uint8Array;
  /** GtfsParser.parseTimetable(<day> at noon UTC).serialize() */
  timetable(day: string): Uint8Array;
}

/** a builder for a routing GTFS (`<table>.txt` → CSV) */
export function routeBuilder(files: Record<string, Uint8Array>): RouteBuilder {
  const instance = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(WASM)));
  const w = instance.exports as unknown as Exports;
  for (const name of TABLES) {
    const b = files[`${name}.txt`] ?? new Uint8Array();
    const p = w.alloc(b.length);
    new Uint8Array(w.memory.buffer, p, b.length).set(b);
    w.table(p, b.length);
  }
  if (!w.parse()) throw new Error("route: the routing GTFS is not UTF-8");
  const out = (p: number) => new Uint8Array(w.memory.buffer, p, w.out_len()).slice();
  return {
    stops: () => out(w.stops_bin()),
    timetable(day) {
      // the service date as minotor takes it from the Date (its local calendar date)
      const d = new Date(`${day}T12:00:00Z`);
      const bin = out(
        w.timetable(d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate()),
      );
      if (!bin.length) throw new Error(`route: ${day}: no timetable`);
      return bin;
    },
  };
}
