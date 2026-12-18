// The journey router (crates/route, Rust compiled to WebAssembly; rebuild: `vp run route:wasm`):
// minotor's range RAPTOR on the routing data of `vp run route:build`. Plain exports over the
// module's memory: files are copied in, results come back as JSON.
import wasmUrl from "./route.wasm?url";

interface Exports {
  memory: WebAssembly.Memory;
  alloc(len: number): number;
  out_len(): number;
  load_stops(ptr: number, len: number): number;
  load_day(ptr: number, len: number): number;
  stops_json(): number;
  range_route(
    day: number,
    from: number,
    to: number,
    earliest: number,
    latest: number,
    maxTransfers: number,
    minTransferTime: number,
  ): number;
  routes_json(day: number): number;
  route_json(day: number, route: number): number;
}

export interface RouteStop {
  id: number;
  name: string;
  sourceStopId?: string;
  lat?: number;
  lon?: number;
  parent?: number;
  platform?: string;
}

/** a vehicle leg: [from stop, to stop, route name, departure, arrival] (minutes since midnight) */
export type RouteLeg = [number, number, string, number, number];
export interface RouteJourney {
  dep: number;
  arr: number;
  legs: RouteLeg[];
}
export interface RouteTrips {
  stops: number[];
  /** per trip: arrival, departure at each stop in turn */
  times: number[][];
}

export interface Router {
  stops: RouteStop[];
  bySource: Map<string, RouteStop>;
  /** a day's timetable (from <day>.bin); its handle */
  loadDay(bin: Uint8Array): number;
  rangeRoute(
    day: number,
    from: number,
    to: number,
    earliest: number,
    latest: number,
    o: { maxTransfers: number; minTransferTime: number },
  ): RouteJourney[];
  /** the day's routes: [name, number of trips] (index = route id) */
  routes(day: number): [string, number][];
  route(day: number, route: number): RouteTrips | null;
}

const decoder = new TextDecoder();

export async function createRouter(stopsBin: Uint8Array): Promise<Router> {
  const { instance } = await WebAssembly.instantiateStreaming(fetch(wasmUrl));
  const w = instance.exports as unknown as Exports;
  const put = (b: Uint8Array): [number, number] => {
    const p = w.alloc(b.length);
    new Uint8Array(w.memory.buffer, p, b.length).set(b);
    return [p, b.length];
  };
  const out = <T>(p: number): T =>
    JSON.parse(decoder.decode(new Uint8Array(w.memory.buffer, p, w.out_len()))) as T;
  if (!w.load_stops(...put(stopsBin))) throw new Error("stops.bin: cannot decode");
  type Raw = [string, string | null, number | null, number | null, number | null, string | null];
  const stops = out<Raw[]>(w.stops_json()).map(
    ([name, src, lat, lon, parent, platform], id): RouteStop => ({
      id,
      name,
      ...(src !== null ? { sourceStopId: src } : {}),
      ...(lat !== null && lon !== null ? { lat, lon } : {}),
      ...(parent !== null ? { parent } : {}),
      ...(platform !== null ? { platform } : {}),
    }),
  );
  const bySource = new Map<string, RouteStop>();
  for (const s of stops) if (s.sourceStopId !== undefined) bySource.set(s.sourceStopId, s);
  return {
    stops,
    bySource,
    loadDay(bin) {
      const h = w.load_day(...put(bin));
      if (!h) throw new Error("timetable: cannot decode");
      return h;
    },
    rangeRoute: (day, from, to, earliest, latest, o) =>
      out(w.range_route(day, from, to, earliest, latest, o.maxTransfers, o.minTransferTime)),
    routes: (day) => out(w.routes_json(day)),
    route: (day, route) => out(w.route_json(day, route)),
  };
}
