import { describe, expect, it } from "vite-plus/test";
import { vehicleFor } from "@zugx/vzg/dynamics";
import { CURVE_DEFAULTS } from "./curve-speed.ts";
import {
  gradeSections,
  lengthOf,
  massOf,
  presetVehicle,
  headways,
  markPlanConflicts,
  newProject,
  parseProject,
  projectFilename,
  planBounds,
  planBoxes,
  planSpeeds,
  runTrain,
  scenarios,
  type PlanTrain,
} from "./plan.ts";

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

describe("plan download and upload", () => {
  it("reads a downloaded plan back, older files get the defaults", () => {
    const plan = { ...newProject("141-01"), name: "Takt 2030" };
    expect(parseProject(JSON.stringify(plan))).toEqual(plan);
    expect(parseProject('{"line":"141-01","trains":[],"curve":{"cant":100}}')).toEqual({
      ...newProject("141-01"),
      curve: { ...newProject().curve, cant: 100 },
    });
  });
  it("refuses other files", () => {
    for (const s of ["", "no json", "null", "[]", '{"line":"1"}'])
      expect(parseProject(s)).toBeUndefined();
    expect(parseProject('{"line":"1","trains":[],"route":"x"}')).toBeUndefined();
  });
  it("names the file after the plan, else its line or route", () => {
    const plan = newProject("141-01");
    expect(projectFilename({ ...plan, name: " Außerfern / Takt 30′ " })).toBe(
      "zugx-planung-Außerfern-Takt-30.json",
    );
    expect(projectFilename(plan)).toBe("zugx-planung-141-01.json");
    const route = [{ id: "1", name: "Wien Hbf" }, null, { id: "2", name: "Linz" }];
    expect(projectFilename({ ...plan, mode: "route", route })).toBe(
      "zugx-planung-Wien-Hbf-Linz.json",
    );
  });
});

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
    // picked stops override "every stop"
    const four = [...stations.slice(0, 2), { km: 7, name: "B2" }, stations[2]!];
    const picked = runTrain({ ...train, stops: [7] }, track.speeds, [], four)!;
    expect(picked.stops.map((s) => s.name)).toEqual(["A", "B2", "C"]);
    const none = runTrain({ ...train, stops: [] }, track.speeds, [], four)!;
    expect(none.stops.map((s) => s.name)).toEqual(["A", "C"]);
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

  it("generated blocks: stations plus evenly spaced signals", () => {
    const st = [
      { km: 0, name: "A" },
      { km: 3, name: "B" },
    ];
    expect(planBounds(st, 0, 5, 1500)).toEqual([0, 1.5, 3, 4, 5]);
    expect(planBounds(st, 0, 5, 0, [1, 4.2])).toEqual([0, 1, 3, 4.2, 5]);
  });

  it("blocking times, conflicts and the minimum headway", () => {
    const st = [
      { km: 0, name: "A", station: true },
      { km: 10, name: "C", station: true },
    ];
    const base: PlanTrain = {
      id: "a",
      name: "A",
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
    const a = runTrain(base, track.speeds, [], st)!;
    const b = runTrain({ ...base, id: "b", dep: 482 }, track.speeds, [], st)!;
    const bounds = planBounds(st, 0, 10, 1000);
    const ba = planBoxes(a, bounds);
    expect(ba).toHaveLength(10);
    // first block: from departure minus setup; blocks overlap along the run (approach)
    expect(ba[0]!.start).toBeCloseTo(480 - 0.4);
    expect(ba[1]!.start).toBeLessThan(ba[0]!.end);
    const bb = planBoxes(b, bounds);
    markPlanConflicts([...ba, ...bb], [0, 10], false);
    expect(ba.some((x) => x.conflict)).toBe(true); // 2 min behind: too close
    const [h] = headways([a, b], (r) => planBoxes(r, bounds));
    expect(h!.gap).toBeCloseTo(2);
    expect(h!.min).toBeGreaterThan(2);
    expect(h!.min).toBeLessThan(6);
    // shorter blocks, shorter headway
    const [h4] = headways([a, b], (r) => planBoxes(r, planBounds(st, 0, 10, 400)));
    expect(h4!.min).toBeLessThan(h!.min);
    // an opposite train on single track between the two stations: conflict
    const c = runTrain({ ...base, id: "c", from: 10, to: 0, dep: 485 }, track.speeds, [], st)!;
    const ca = planBoxes(a, bounds);
    const cc = planBoxes(c, bounds);
    markPlanConflicts([...ca, ...cc], [0, 10], true);
    expect(cc.some((x) => x.conflict)).toBe(true);
    const da = planBoxes(a, bounds);
    const dc = planBoxes(c, bounds);
    markPlanConflicts([...da, ...dc], [0, 10], false);
    expect(dc.some((x) => x.conflict)).toBe(false);
  });
});

describe("presetVehicle", () => {
  it("takes the type's dynamics, mass and length", () => {
    const veh = presetVehicle("5022");
    expect(veh.vmax).toBe(120);
    expect("name" in veh).toBe(false);
    const tr = { preset: "5022", veh } as Parameters<typeof lengthOf>[0];
    expect(lengthOf(tr)).toBe(42);
    expect(massOf(tr)).toBe(75);
    expect(presetVehicle("R").vmax).toBe(140);
  });
});
