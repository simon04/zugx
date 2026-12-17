import type { CorridorTrain } from "@zugx/netz";
import { describe, expect, it } from "vite-plus/test";
import { BLOCK_DEFAULTS, blockBounds, blockingTimes } from "./bf-capacity.ts";
import { findPath, PATH_DEFAULTS, segmentTime, type PathContext } from "./bf-path.ts";

const train = (nr: string, dir: 1 | -1, pts: CorridorTrain["pts"]): CorridorTrain => ({
  cat: "R",
  nr,
  dir,
  origin: "",
  headsign: "",
  pts,
  days: "",
});

// A (km 0) – B (10) – C (20), single track; stations are the block boundaries; 10 min per pair
const stations = ["A", "B", "C"].map((name, i) => ({ id: name, name, km: i * 10 }));
const km = stations.map((s) => s.km);
const corridor = {
  stations,
  minRun: { R: [[10, 10] as [number, number], [10, 10] as [number, number]] },
  tracks: [[0, 20, 1]] as [number, number, number][],
  blocks: { up: [], down: [], known: [[0, 20]] },
} as unknown as PathContext["corridor"];
const bounds = {
  1: blockBounds(undefined, km, 0, 20, 1),
  [-1]: blockBounds(undefined, km, 0, 20, -1),
};
const ctxWith = (trains: CorridorTrain[]): PathContext => ({
  corridor,
  boxes: trains.flatMap((t) => blockingTimes(t, km, bounds[t.dir], BLOCK_DEFAULTS)),
  bounds,
  crossingKm: km,
});
const req = {
  from: 0,
  to: 2,
  cat: "R",
  dep: 480,
  allStops: false,
  ...PATH_DEFAULTS,
  supplement: 0,
};

describe("path search", () => {
  it("starting and braking add to the running time", () => {
    expect(segmentTime(10, 10, "R", false, false)).toBeCloseTo(10);
    expect(segmentTime(10, 10, "R", true, true)).toBeGreaterThan(10.1);
  });

  it("departs at once on an empty line", () => {
    const r = findPath(ctxWith([]), req)!;
    expect(r.shift).toBe(0);
    expect(r.waits).toEqual([]);
    expect(r.train.pts[0]![2]).toBe(480);
  });

  it("waits at the station in between for an opposite train", () => {
    // C 8:05 → B 8:15/8:16 → A 8:26: our train would meet it between A and B
    const opp = train("2", -1, [
      [2, null, 485],
      [1, 495, 496],
      [0, 506, null],
    ]);
    const r = findPath(ctxWith([opp]), req)!;
    expect(r).toBeDefined();
    // it can't leave A before the opposite train arrives there: later departure, or (if it reached
    // B in time) a crossing stop at B
    const meets = r.waits.length ? r.waits[0]![0] : -1;
    expect(r.shift > 0 || meets === 1).toBe(true);
  });

  it("crosses at B instead of shifting the departure", () => {
    // C 8:08 → A: we reach B at ~8:11 and wait there for it
    const opp = train("2", -1, [
      [2, null, 488],
      [1, 498, 498],
      [0, 508, null],
    ]);
    const r = findPath(ctxWith([opp]), { ...req, dep: 480 })!;
    expect(r.shift).toBe(0);
    expect(r.waits[0]?.[0]).toBe(1);
  });

  it("moves the departure behind a train of the same direction", () => {
    const ahead = train("3", 1, [
      [0, null, 481],
      [2, 501, null],
    ]);
    const r = findPath(ctxWith([ahead]), req)!;
    expect(r.train.pts[0]![2]).toBeGreaterThan(481 + 10);
  });
});
