import { describe, expect, it } from "vite-plus/test";
import { encodeDays } from "../src/corridors.ts";
import { buildStats, tripKm } from "../src/stats.ts";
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
    const f = buildStats(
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
    expect(f.calendars).toHaveLength(3); // {0,1,2}, {0,1}, {2} (station stops)
    // A: R 1 and R 3 on days 0, 1 (2 stops), R 1 on day 2 (1 stop)
    const a = f.stations.find((s) => s[0] === "A")!;
    const perCal = new Map<number, number>();
    for (let i = 2; i < a.length; i += 2) perCal.set(a[i] as number, a[i + 1] as number);
    expect(perCal.get(1)).toBe(2);
    expect([...perCal.values()].reduce((x, y) => x + y)).toBe(3);
  });
});
