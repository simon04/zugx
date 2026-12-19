// The ported GTFS parser (wasm/route-build.wasm) against minotor's own, on a synthetic routing GTFS
// with what the real one has: stations with platforms (sibling transfers), stops within 300 m of
// each other (straight-line transfers; more than 600 points, kdbush's sampling select), trains with
// the same stops (one route), stops without boarding, several days.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { zipSync } from "fflate";
import { GtfsParser, standardGtfsProfile, StraightLineTransferGenerator } from "minotor/parser";
import { afterAll, describe, expect, it } from "vite-plus/test";
import { routeBuilder } from "../src/wasm.ts";

const enc = (rows: (string | number)[][]) =>
  new TextEncoder().encode(
    rows
      .map((r) =>
        r
          .map((v) => (/[",\n]/.test(String(v)) ? `"${String(v).replaceAll('"', '""')}"` : v))
          .join(","),
      )
      .join("\n") + "\n",
  );

/** a deterministic pseudo-random sequence */
function rng(seed: number) {
  return () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
}

function feed() {
  const r = rng(7);
  const stops: (string | number)[][] = [
    [
      "stop_id",
      "stop_name",
      "stop_lat",
      "stop_lon",
      "location_type",
      "parent_station",
      "platform_code",
    ],
  ];
  const ids: string[] = [];
  for (let s = 0; s < 400; s++) {
    // clusters: stations near each other (some within 300 m)
    const lat = 47 + Math.floor(s / 10) * 0.05 + r() * 0.004;
    const lon = 13 + (s % 10) * 0.05 + r() * 0.004;
    const st = `st${s}`;
    stops.push([st, `Station "${s}", Ort`, lat, lon, 1, "", ""]);
    for (const p of [1, 2]) {
      // platforms at the station's coordinate or close by
      stops.push([
        `${st}:${p}`,
        `Station ${s}`,
        p === 1 ? lat : lat + 0.0003,
        lon,
        0,
        st,
        String(p),
      ]);
      ids.push(`${st}:${p}`);
    }
  }
  const routes: (string | number)[][] = [
    ["route_id", "agency_id", "route_short_name", "route_type"],
  ];
  const trips: (string | number)[][] = [["route_id", "service_id", "trip_id", "trip_headsign"]];
  const times: (string | number)[][] = [
    [
      "trip_id",
      "arrival_time",
      "departure_time",
      "stop_id",
      "stop_sequence",
      "pickup_type",
      "drop_off_type",
    ],
  ];
  const dates: (string | number)[][] = [["service_id", "date", "exception_type"]];
  const hhmm = (m: number) =>
    `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}:00`;
  for (let k = 0; k < 120; k++) {
    const name = `R ${k % 40}`;
    if (k < 40) routes.push([name, "zugx", name, k % 7 === 6 ? 3 : 2]);
    const id = `t${k}`;
    trips.push([name, id, id, "Ziel"]);
    for (const d of ["20261221", "20261222", "20261223"]) if (r() < 0.7) dates.push([id, d, 1]);
    // trains of the same line: the same stops, other times
    const line = k % 40;
    const n = 3 + (line % 6);
    let t = 300 + Math.floor(r() * 900);
    for (let i = 0; i < n; i++) {
      const stop = ids[(line * 17 + i * 23) % ids.length]!;
      const dwell = i === 0 || i === n - 1 ? 0 : 1;
      const noBoarding = i === 1 && line % 5 === 0 ? 1 : 0;
      times.push([id, hhmm(t), hhmm(t + dwell), stop, i, noBoarding, noBoarding]);
      t += dwell + 5 + Math.floor(r() * 20);
    }
  }
  return {
    "agency.txt": enc([
      ["agency_id", "agency_name", "agency_url", "agency_timezone"],
      ["zugx", "test", "https://example.org", "Europe/Vienna"],
    ]),
    "routes.txt": enc(routes),
    "trips.txt": enc(trips),
    "stop_times.txt": enc(times),
    "stops.txt": enc(stops),
    "calendar_dates.txt": enc(dates),
  };
}

describe("route-build.wasm", () => {
  const files = feed();
  const dir = mkdtempSync(join(tmpdir(), "zugx-route-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const zip = join(dir, "gtfs.zip");
  writeFileSync(zip, zipSync(files));
  const parser = new GtfsParser(
    zip,
    standardGtfsProfile,
    new StraightLineTransferGenerator({ maxDistanceMeters: 300 }),
  );
  const build = routeBuilder(files);

  it("writes minotor's stops.bin", async () => {
    expect(Buffer.from(build.stops())).toEqual(
      Buffer.from((await parser.parseStops()).serialize()),
    );
  });

  it("writes minotor's timetables, day by day", async () => {
    for (const day of ["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24"]) {
      const ref = (await parser.parseTimetable(new Date(`${day}T12:00:00Z`))).serialize();
      expect(Buffer.from(build.timetable(day)), day).toEqual(Buffer.from(ref));
    }
  });
});
