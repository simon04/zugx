import { describe, expect, it } from "vite-plus/test";
import { fileFor, punctualityOf } from "./punctuality.ts";

describe("punctuality", () => {
  const paths = ["x/punctuality-2026.toml", "x/punctuality-2027.toml"];

  it("takes the day's timetable year first, then the one before", () => {
    expect(fileFor(paths, "2027-03-01")).toEqual([paths[1], paths[0]]);
    expect(fileFor(paths, "2026-06-01")).toEqual([paths[0]]);
    expect(fileFor(paths, "2025-06-01")).toEqual([]);
  });

  it("finds a train of the data", async () => {
    const p = await punctualityOf("113", "2026-12-09");
    expect(p?.runs).toBeGreaterThan(19);
    expect(p?.onTime).toBeLessThanOrEqual(100);
    expect(await punctualityOf("0", "2026-12-09")).toBeUndefined();
  });
});
