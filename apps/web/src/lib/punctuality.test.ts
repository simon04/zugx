import { describe, expect, it } from "vite-plus/test";
import { curveOf, fileFor, punctualityOf } from "./punctuality.ts";

describe("punctuality", () => {
  const paths = ["x/punctuality-2026.toml", "x/punctuality-2027.toml"];

  it("takes the day's timetable year first, then the one before", () => {
    expect(fileFor(paths, "2027-03-01")).toEqual([paths[1], paths[0]]);
    expect(fileFor(paths, "2026-06-01")).toEqual([paths[0]]);
    expect(fileFor(paths, "2025-06-01")).toEqual([]);
  });

  it("puts the share at 5:30 into the curve, and 100 % after its end", () => {
    const c = curveOf([40, 70, 4, 7, 0, [0, 10, 20, 30, 50, 65, 80, 100]]);
    expect(c.slice(5, 10)).toEqual([
      [5, 65],
      [5.5, 70],
      [6, 80],
      [7, 100],
      [8, 100],
    ]);
  });

  it("finds a train of the data", async () => {
    const p = await punctualityOf("113", "2026-12-09");
    expect(p?.runs).toBeGreaterThan(19);
    expect(p?.onTime).toBeLessThanOrEqual(100);
    expect(await punctualityOf("0", "2026-12-09")).toBeUndefined();
  });
});
