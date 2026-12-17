import { describe, expect, it } from "vite-plus/test";
import { vehicleFor } from "@zugx/vzg/dynamics";
import { CURVE_DEFAULTS } from "./curve-speed.ts";
import { gradeSections, planSpeeds, runTrain, scenarios, type PlanTrain } from "./plan.ts";

const track = {
  kmFrom: 0,
  kmTo: 10,
  speeds: [
    [0, 5, 100, 100],
    [5, 10, 120, 120],
  ] as [number, number, number, number][],
  curves: [[2, 3, 300]] as [number, number, number][], // 85 km/h
};
const curve = { ...CURVE_DEFAULTS, smooth: 0, top: null };

describe("planning profile", () => {
  it("OSM, curve limit or the lower of both, overrides on top", () => {
    expect(planSpeeds(track, "osm", curve)).toEqual(track.speeds);
    const min = planSpeeds(track, "min", curve);
    expect(min.find((s) => s[0] === 2)).toEqual([2, 3, 85, 85]);
    expect(min.at(-1)).toEqual([5, 10, 120, 120]); // curve top = track top 120
    const ov = planSpeeds(track, "osm", curve, [[6, 8, 60]]);
    expect(ov).toEqual([
      [0, 5, 100, 100],
      [5, 6, 120, 120],
      [6, 8, 60, 60],
      [8, 10, 120, 120],
    ]);
  });

  it("gradients per mille from the rail vertices", () => {
    expect(
      gradeSections({
        track: "1",
        from: 0,
        step: 0.1,
        ground: [],
        rail: [
          [0, 200],
          [2, 220],
        ],
      }),
    ).toEqual([[0, 2, 10]]);
  });

  it("a test train: stops with dwell, supplement stretches the running time", () => {
    const stations = [
      { km: 0, name: "A" },
      { km: 5, name: "B" },
      { km: 10, name: "C" },
    ];
    const train: PlanTrain = {
      id: "t",
      name: "R",
      preset: "R",
      veh: vehicleFor("R"),
      from: 0,
      to: 10,
      dep: 480,
      allStops: true,
      dwell: 1,
      supplement: 0,
      color: "#000",
    };
    const r = runTrain(train, track.speeds, [], stations)!;
    expect(r.stops.map((s) => s.name)).toEqual(["A", "B", "C"]);
    expect(r.stops[1]!.dep! - r.stops[1]!.arr!).toBeCloseTo(1);
    // 10 km at ≤ 120 with two stops: more than 5, less than 10 minutes
    expect(r.total).toBeGreaterThan(5);
    expect(r.total).toBeLessThan(10);
    const slow = runTrain({ ...train, supplement: 10 }, track.speeds, [], stations)!;
    expect(slow.total - 1).toBeCloseTo((r.total - 1) * 1.1, 1);
    // backwards: same stops reversed
    const back = runTrain({ ...train, from: 10, to: 0 }, track.speeds, [], stations)!;
    expect(back.stops.map((s) => s.name)).toEqual(["C", "B", "A"]);
  });

  it("speed-cap scenarios: a higher cap is faster and costs more energy", () => {
    const train: PlanTrain = {
      id: "t",
      name: "R",
      preset: "R",
      veh: vehicleFor("R"),
      from: 0,
      to: 10,
      dep: 480,
      allStops: false,
      dwell: 1,
      supplement: 0,
      color: "#000",
    };
    const st = [
      { km: 0, name: "A" },
      { km: 10, name: "C" },
    ];
    const [now, c80, c140] = scenarios(
      { ...track, curves: [] },
      { source: "curve", curve, overrides: [], trains: [train], cruise: 0 },
      [],
      st,
      [80, 140],
    ).map((s) => s.runs[0]!);
    expect(c80!.total).toBeGreaterThan(now!.total);
    expect(c80!.energy).toBeLessThan(now!.energy);
    // no curves: the curve limit is the cap itself, 140 beats today's 120
    expect(c140!.total).toBeLessThan(now!.total);
    expect(c140!.energy).toBeGreaterThan(now!.energy);
  });
});
