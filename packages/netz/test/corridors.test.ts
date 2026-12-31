import { describe, expect, it } from "vite-plus/test";
import { fromToml } from "@zugx/toml";
import { decodeCorridor, type CorridorFile } from "../src/format.ts";
import {
  buildCorridor,
  corridorToml,
  corridorRuns,
  corridorStations,
  encodeDays,
  passingPoints,
  passTime,
  shapeOnLine,
  speedOnLine,
  straightOnLine,
} from "../src/corridors.ts";
import { shapeDistanceKm, type Shape } from "../src/gtfs.ts";
import { feed, lineStations, trip } from "./helpers.ts";

// A —10— a1 —10— B —20— C, plus a parallel line B — x1 — C (longer) and a branch y1
const stations = lineStations(["A", "a1", "B", "C", "x1", "y1"], [10, 10, 20, 5, 5]);

const local = (nr: string, t0: number) =>
  trip("R", nr, [
    ["A", t0, t0, 0],
    ["a1", t0 + 8, t0 + 9, 10],
    ["B", t0 + 17, t0 + 18, 20],
    ["C", t0 + 35, t0 + 35, 40],
  ]);
const express = (nr: string, t0: number) =>
  trip("RJX", nr, [
    ["C", t0, t0, 0],
    ["A", t0 + 25, t0 + 25, 40],
  ]);
// detour line B → x1 → C, 30 km instead of 20
const detour = trip("R", "900", [
  ["B", 600, 600, 0],
  ["x1", 615, 616, 12],
  ["C", 640, 640, 30],
]);
const branch = trip("S", "77", [
  ["y1", 500, 500, 0],
  ["B", 510, 511, 6],
  ["a1", 520, 520, 16],
]);

const def = { id: "test", name: "Test", anchors: ["A", "B", "C"] };

describe("corridorStations", () => {
  const f = feed(stations, [local("1", 360), local("3", 420), express("2", 400), detour, branch]);
  const st = corridorStations(f, def);

  it("orders stations by km and uses track distances", () => {
    expect(st.map((s) => s.id)).toEqual(["A", "a1", "B", "C"]);
    expect(st.map((s) => s.km)).toEqual([0, 10, 20, 40]);
    expect(st.filter((s) => s.major).map((s) => s.id)).toEqual(["A", "B", "C"]);
  });

  it("ignores track distances across stops without one (holes in the shape)", () => {
    // B → C over a shape with a hole at x1: 8 km instead of 20, would shrink the axis
    const holed = trip("R", "901", [
      ["B", 700, 700, 0],
      ["x1", 705, 706, NaN],
      ["C", 712, 712, 8],
    ]);
    const st2 = corridorStations(feed(stations, [local("1", 360), holed]), def);
    expect(st2.filter((s) => s.major).map((s) => s.km)).toEqual([0, 20, 40]);
  });

  it("skips stations of a parallel (longer) line", () => {
    expect(st.some((s) => s.id === "x1")).toBe(false);
  });

  it("drops intermediate stations of nonstop segments", () => {
    const st2 = corridorStations(f, { ...def, nonstop: ["A"] });
    expect(st2.map((s) => s.id)).toEqual(["A", "B", "C"]);
  });
});

describe("corridorRuns", () => {
  const idx = new Map(["A", "a1", "B", "C"].map((s, i) => [s, i]));

  it("extracts both directions with arr/dep minutes", () => {
    expect(corridorRuns(local("1", 360), idx)).toEqual([
      {
        cat: "R",
        nr: "1",
        dir: 1,
        headsign: "C",
        pts: [
          [0, null, 360],
          [1, 368, 369],
          [2, 377, 378],
          [3, 395, null],
        ],
      },
    ]);
    const [r] = corridorRuns(express("2", 400), idx);
    expect(r!.dir).toBe(-1);
    expect(r!.pts).toEqual([
      [3, null, 400],
      [0, 425, null],
    ]);
  });

  it("splits a run where the train leaves the corridor", () => {
    const runs = corridorRuns(detour, idx);
    // B → x1 (off corridor) → C: two single points, nothing left
    expect(runs).toEqual([]);
    const branchRuns = corridorRuns(branch, idx);
    expect(branchRuns).toHaveLength(1);
    expect(branchRuns[0]!.pts).toEqual([
      [2, null, 511],
      [1, 520, null],
    ]);
  });

  it("ignores trains touching only one station", () => {
    const t = trip("R", "5", [
      ["C", 100, 100, 0],
      ["x1", 110, 110, 5],
    ]);
    expect(corridorRuns(t, idx)).toEqual([]);
  });
});

describe("buildCorridor", () => {
  it("collects and sorts all trains and serialises one train per line", () => {
    const f = feed(stations, [local("3", 420), local("1", 360), express("2", 400), branch]);
    const c = buildCorridor(f, def, "2026-03-10", "test");
    // sorted by first departure: 360, 400, 420, 511
    expect(c.trains.map((t) => t.nr)).toEqual(["1", "2", "3", "77"]);
    // the file (compact format 2) reads back as the sheet, one train row per line
    const toml = corridorToml(c);
    expect(decodeCorridor(fromToml<CorridorFile>(toml))).toEqual(c);
    expect(toml.split("\n").filter((l) => /^ {2}\["/.test(l))).toHaveLength(4);
  });
});

describe("encodeDays", () => {
  it("sets bits MSB first", () => {
    expect(encodeDays([0], 8)).toBe(Buffer.from([0x80]).toString("base64"));
    expect(encodeDays([7, 8], 16)).toBe(Buffer.from([0x01, 0x80]).toString("base64"));
  });
});

describe("corridorStations: local trains between anchors", () => {
  // A —10— a1 —5— l1 —5— B —15— b1 —15— C ; anchors A, B, C
  const st0 = lineStations(["A", "a1", "l1", "B", "b1", "C"], [10, 5, 5, 15, 15]);
  const through = trip("R", "1", [
    ["A", 0, 0, 0],
    ["a1", 8, 9, 10],
    ["B", 17, 18, 20],
    ["C", 40, 40, 50],
  ]);
  // starts at a1 (not an anchor): the only train serving l1
  const shortLocal = trip("R", "2", [
    ["a1", 100, 100, 0],
    ["l1", 105, 106, 5],
    ["B", 110, 110, 10],
  ]);
  // local B → b1 → C
  const localBC = trip("S", "3", [
    ["B", 200, 200, 0],
    ["b1", 210, 211, 15],
    ["C", 220, 220, 30],
  ]);
  const st = corridorStations(feed(st0, [through, shortLocal, localBC]), {
    id: "t",
    name: "T",
    anchors: ["A", "B", "C"],
  });

  it("adds stops of trains starting between anchors in small gaps (Semmering: Küb …)", () => {
    expect(st.map((s) => s.id)).toEqual(["A", "a1", "l1", "B", "b1", "C"]);
    expect(st.find((s) => s.id === "l1")!.km).toBe(15);
  });

  it("keeps long gaps of through trains (long-distance sheets show only their stops)", () => {
    // sheet A – C: through trains stop at a1 and B; the 30 km gap B → C is not filled with b1
    const sheet = corridorStations(feed(st0, [through, shortLocal, localBC]), {
      id: "ld",
      name: "LD",
      anchors: ["A", "C"],
    });
    expect(sheet.map((s) => s.id)).toEqual(["A", "a1", "l1", "B", "C"]);
  });
});

describe("trains on a parallel line (GTFS shapes)", () => {
  // stations along lat 47, lon 13 … ; shape: a straight line at lat 47 (on the line), or a
  // detour 0.1° (≈ 11 km) north between the 2nd and 3rd point (parallel line)
  const st0 = lineStations(["A", "m1", "m2", "B"], [10, 10, 10]);
  const shape = (northKm: number): Shape => {
    const lon = [13, 13 + 10 / 75.8, 13 + 20 / 75.8, 13 + 30 / 75.8];
    const lat = [47, 47 + northKm / 111, 47 + northKm / 111, 47];
    return {
      lat: Float32Array.from(lat),
      lon: Float32Array.from(lon),
      dist: Float32Array.from([0, 10000, 20000, 30000]),
    };
  };
  const express = (shapeId: string) => ({
    ...trip("RJ", "1", [
      ["A", 0, 0, 0],
      ["B", 15, 15, 30],
    ]),
    shape: shapeId,
  });
  const def = { id: "t", name: "T", anchors: ["A", "B"] };
  const local = trip("R", "2", [
    ["A", 0, 0, 0],
    ["m1", 8, 8, 10],
    ["m2", 16, 16, 20],
    ["B", 24, 24, 30],
  ]);
  const f = feed(st0, [local]);
  const stations = corridorStations(f, def);
  const idx = new Map(stations.map((s, i) => [s.id, i]));
  const shapes = new Map([
    ["on", shape(0)],
    ["bypass", shape(1.5)],
    ["parallel", shape(11)],
  ]);
  const onLine = shapeOnLine(f, stations, shapes);

  it("measures the distance to the part of the shape between two stops", () => {
    expect(shapeDistanceKm(shapes.get("parallel")!, 47, 13 + 15 / 75.8)).toBeCloseTo(11, 0);
    expect(shapeDistanceKm(shapes.get("on")!, 47, 13 + 15 / 75.8)).toBeLessThan(0.01);
  });

  it("draws trains skipping stations only if they run along the line (bypasses ≤ 3 km)", () => {
    expect(corridorRuns(express("on"), idx, onLine)).toHaveLength(1);
    expect(corridorRuns(express("bypass"), idx, onLine)).toHaveLength(1);
    // parallel line: A and B are not connected on this sheet (single points are no run)
    expect(corridorRuns(express("parallel"), idx, onLine)).toEqual([]);
    // without shape: drawn as before
    expect(corridorRuns({ ...express("x"), shape: undefined }, idx, onLine)).toHaveLength(1);
  });
});

describe("shapes with straight lines between the stops", () => {
  // a1 lies 11 km off the straight line A – C, as the line makes a bend
  const st = lineStations(["A", "a1", "C"], [20, 20]);
  const at = (id: string) => st.get(id)!;
  const bend = new Map(st).set("a1", { ...at("a1"), lat: at("a1").lat + 0.1 });
  const f = { ...feed(st, [local("1", 360)]), stations: bend };
  const sheet = ["A", "a1", "C"].map((id, i) => ({ id, name: id, km: i * 20, major: true }));
  const idx = new Map(sheet.map((s, i) => [s.id, i]));
  const shape = (...p: [number, number][]): Shape => ({
    lat: Float32Array.from(p, (x) => x[0]),
    lon: Float32Array.from(p, (x) => x[1]),
    dist: Float32Array.from(p, () => NaN),
  });
  const [A, C] = [at("A"), at("C")];
  const shapes = new Map([
    ["straight", shape([A.lat, A.lon], [C.lat, C.lon])],
    ["other", shape([A.lat, A.lon], [A.lat - 0.1, (A.lon + C.lon) / 2], [C.lat, C.lon])],
  ]);
  const on = straightOnLine(f, sheet, shapes, shapeOnLine(f, sheet, shapes));
  // C → A, 40 km
  const run = (id: string, min: number) => ({
    ...trip("ICE", "218", [
      ["C", 0, 0, NaN],
      ["A", min, min, NaN],
    ]),
    shape: id,
  });
  it("the running time decides", () => {
    expect(corridorRuns(run("straight", 25), idx, on)).toHaveLength(1);
    expect(corridorRuns(run("straight", 12), idx, on)).toEqual([]);
  });
  it("a shape along another line still counts", () => {
    expect(corridorRuns(run("other", 25), idx, on)).toEqual([]);
  });
});

describe("sheets with given km (feeds without shapes)", () => {
  const f = feed(stations, [local("1", 360)]);
  const fixed = { ...def, anchors: ["A", "a1", "C"], km: [0, 10.04, 40], major: ["C"] };
  const st = corridorStations(f, fixed);
  it("has exactly the anchors, at their km", () => {
    expect(st.map((s) => [s.id, s.km, s.major])).toEqual([
      ["A", 0, false],
      ["a1", 10, false],
      ["C", 40, true],
    ]);
  });
  it("leaves out trains too fast for the line", () => {
    const idx = new Map(st.map((s, i) => [s.id, i]));
    // 40 km in 25 min = 96 km/h
    expect(corridorRuns(express("1", 0), idx, speedOnLine(st, 120))).toHaveLength(1);
    expect(corridorRuns(express("1", 0), idx, speedOnLine(st, 100))).toEqual([]);
    // a faster stretch on another line at the sheet's end
    const mixed = st.slice(1).map((_, k) => (k === 0 ? 100 : 300));
    expect(corridorRuns(express("1", 0), idx, speedOnLine(st, mixed))).toHaveLength(1);
  });
});

describe("passing points (trains running through a sheet without stopping)", () => {
  // sheet A – m1 – m2 – B on a straight line; an express from X (before A) to Y (after B) stops
  // nowhere on it, its shape runs straight through all four stations
  const st0 = lineStations(["X", "A", "m1", "m2", "B", "Y"], [10, 10, 10, 10, 10]);
  const local = trip("R", "1", [
    ["A", 0, 0, 0],
    ["m1", 8, 8, 10],
    ["m2", 16, 16, 20],
    ["B", 24, 24, 30],
  ]);
  const lon = (km: number) => 13 + km / 75.8;
  const straight: Shape = {
    lat: Float32Array.from([47, 47]),
    lon: Float32Array.from([lon(0), lon(50)]),
    dist: Float32Array.from([0, 50000]),
  };
  const express = {
    ...trip("RJX", "9", [
      ["X", 100, 100, 0],
      ["Y", 125, 125, 50],
    ]),
    shape: "s",
  };
  const f = feed(st0, [local, express]);
  const stations = corridorStations(feed(st0, [local]), {
    id: "t",
    name: "T",
    anchors: ["A", "B"],
  });
  const idx = new Map(stations.map((s, i) => [s.id, i]));
  const add = passingPoints(f, stations, new Map([["s", straight]]));

  it("interpolates passing times by track distance, off the whole minutes of stops", () => {
    const t = add(express);
    // 105, 110 … as good as exactly: 6 s beside them
    const near = [105, 110, 115, 120].flatMap((m) => [m - 0.1, m + 0.1]);
    expect(t.stops.filter((s) => s.pass).every((s) => near.includes(s.arr))).toBe(true);
    expect(t.stops.map((s) => [s.st, Math.round(s.arr)])).toEqual([
      ["X", 100],
      ["A", 105],
      ["m1", 110],
      ["m2", 115],
      ["B", 120],
      ["Y", 125],
    ]);
    const runs = corridorRuns(t, idx);
    expect(runs).toHaveLength(1);
    expect(runs[0]!.pts.map((p) => p[0])).toEqual([0, 1, 2, 3]);
  });

  it("moves a passing time off a whole minute, staying between the stops", () => {
    expect(passTime(105.04, 100, 125)).toBe(105.1);
    expect(passTime(104.96, 100, 125)).toBe(104.9);
    expect(passTime(99.99, 99, 100)).toBe(99.9);
    expect(passTime(99.01, 99, 100)).toBe(99.1);
    expect(passTime(105.32, 100, 125)).toBe(105.3);
    // both stops in the same minute: no room
    expect(passTime(100, 100, 100)).toBe(100);
  });

  it("weights passing times by the permitted speed where known", () => {
    // 10 km stretches X–A, A–m1 at 50 km/h (0.2 h each), m1–m2, m2–B, B–Y at 100 km/h (0.1 h):
    // the 25 minutes split 2:2:1:1:1
    const slow = new Set(["X", "A", "m1"]);
    const t = passingPoints(f, stations, new Map([["s", straight]]), undefined, (a, b) =>
      slow.has(a) && slow.has(b) ? 50 : 100,
    )(express);
    expect(t.stops.map((s) => [s.st, s.arr])).toEqual([
      ["X", 100],
      ["A", 107.1],
      ["m1", 114.3],
      ["m2", 117.9],
      ["B", 121.4],
      ["Y", 125],
    ]);
  });

  it("ignores lines running alongside (> 300 m from the stations)", () => {
    const beside: Shape = { ...straight, lat: Float32Array.from([47.01, 47.01]) }; // ≈ 1.1 km north
    const t = passingPoints(f, stations, new Map([["s", beside]]))(express);
    expect(t.stops.map((s) => s.st)).toEqual(["X", "Y"]);
  });
});

describe("bothWays", () => {
  // a loop: out via o1, back via r1; s1 is served both ways
  const st0 = lineStations(["H", "o1", "r1", "s1", "T"], [2, 0.5, 2, 10]);
  const out = trip("STB", "1", [
    ["H", 0, 0, 0],
    ["o1", 3, 3, 2],
    ["s1", 6, 6, 5],
    ["T", 20, 20, 15],
  ]);
  const back = trip("STB", "2", [
    ["T", 30, 30, 0],
    ["s1", 44, 44, 10],
    ["r1", 47, 47, 12.5],
    ["H", 50, 50, 15],
  ]);
  const f = feed(st0, [out, back]);
  const loop = { id: "t", name: "T", anchors: ["H", "T"] };

  it("lists the one-way stops without it", () => {
    expect(corridorStations(f, loop).map((s) => s.id)).toEqual(["H", "o1", "r1", "s1", "T"]);
  });

  it("keeps the stations served both ways, the trains run past the others", () => {
    const c = buildCorridor(f, { ...loop, bothWays: ["H"] }, "2026-03-10", "test");
    expect(c.stations.map((s) => s.id)).toEqual(["H", "s1", "T"]);
    // one run each, from end to end
    expect(c.trains.map((t) => t.pts.map((p) => p[0]))).toEqual([
      [0, 1, 2],
      [2, 1, 0],
    ]);
  });
});
