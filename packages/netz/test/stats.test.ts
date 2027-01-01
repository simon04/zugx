import { describe, expect, it } from "vite-plus/test";
import { encodeDays } from "../src/corridors.ts";
import { buildStats, stationRows, tripKm } from "../src/stats.ts";
import { regionLookup, regionSplitter } from "../src/stats-regions.ts";
import { lineStations, trip } from "./helpers.ts";

const stations = lineStations(["A", "B", "C"], [10, 10]);
const run = (nr: string, t: number, service = "s") => ({
  ...trip("R", nr, [
    ["A", t, t, 0],
    ["B", t + 10, t + 11, 10],
    ["C", t + 20, t + 20, 20],
  ]),
  service,
});
const period = { begin: "2026-12-13", end: "2026-12-19" };

describe("stats", () => {
  it("takes the length from shape_dist_traveled, else the stations' beeline", () => {
    const t = run("1", 400);
    expect(tripKm(t, stations)).toBe(20);
    const noDist = { ...t, stops: t.stops.map((s) => ({ ...s, dist: NaN })) };
    expect(tripKm(noDist, stations)).toBeCloseTo(20, 0);
  });

  it("merges the periods of a train and counts the stops per station", () => {
    const days = new Map([
      ["s", new Set([0, 1])],
      ["t", new Set([2])],
    ]);
    const { stats: f } = buildStats(
      [run("1", 400), run("1", 400, "t"), run("3", 460)],
      days,
      stations,
      period,
      encodeDays,
      (id) => id,
    );
    expect(f.trains).toEqual([
      ["R", "1", 200, 20, 0],
      ["R", "3", 200, 20, 1],
    ]);
    expect(f.calendars).toHaveLength(2);
    const a = f.stations.find((s) => s[0] === "A")!;
    expect(stationRows(a)).toEqual([0, 1]);
  });
});

describe("statistics per federal state", () => {
  // a border between B and C, at 15 km
  const lon = (km: number) => 13 + km / 75.8;
  const box = (a: number, b: number): [number, number][] => [
    [46, lon(a)],
    [48, lon(a)],
    [48, lon(b)],
    [46, lon(b)],
  ];
  const areas = [
    { code: "X-1", name: "West", rings: [box(-5, 15)] },
    { code: "X-2", name: "East", rings: [box(15, 18)] },
  ];
  const split = regionSplitter(stations, undefined, regionLookup(areas));
  it("shares length and time along the way, without what is abroad", () => {
    const s = split(run("1", 400), 200, 20) as number[];
    // West: 15 km, 10′ + 1′ at B + half of 9′; East: about 3 km
    expect([s[0], s[3]]).toEqual([0, 1]);
    expect(s[1]).toBeGreaterThan(140);
    expect(s[1]).toBeLessThan(160);
    expect(s[2]).toBeGreaterThan(14);
    expect(s[4]).toBeLessThan(40);
  });
  it("a state inside another one (Vienna): the inner one", () => {
    const at = regionLookup([areas[0]!, { code: "X-3", name: "City", rings: [box(2, 4)] }]);
    expect([at(47, lon(3)), at(47, lon(8)), at(47, lon(40))]).toEqual([1, 0, -1]);
  });
  it("a train staying in one state: just the state", () => {
    const t = run("1", 400);
    expect(split({ ...t, stops: t.stops.slice(0, 2) }, 100, 10)).toBe(0);
  });
});
