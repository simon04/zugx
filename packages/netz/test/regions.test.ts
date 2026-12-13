import { describe, expect, it } from "vite-plus/test";
import { coveredDays } from "../src/build-regions.ts";
import { autoNodes, mergeTrains, nodeCodes, normaliseIds, stitch } from "../src/regions.ts";
import type { Trip } from "../src/gtfs.ts";
import { feed, lineStations, trip } from "./helpers.ts";

const everywhere = () => true;

describe("stitch", () => {
  // A —10— B —10— C —10— D; a train split at C (border) and listed in two feeds
  const st = lineStations(["A", "B", "C", "D"], [10, 10, 10]);
  it("joins pieces in time order and continues track positions at the shared station", () => {
    const a = trip("RB", "1", [
      ["A", 600, 600, 0],
      ["B", 610, 611, 10],
      ["C", 620, 622, 20],
    ]);
    const b = trip("S", "1", [
      ["C", 622, 622, 100],
      ["D", 632, 632, 110],
    ]);
    const t = stitch([a, b], st, (_, lon) => lon > st.get("B")!.lon);
    expect(t.stops.map((s) => s.st)).toEqual(["A", "B", "C", "D"]);
    expect(t.stops.map((s) => s.dist / 1000)).toEqual([0, 10, 20, 30]);
    expect(t.stops[2]).toMatchObject({ arr: 620, dep: 622 });
    // category of the piece with most stops in the region (C, D)
    expect(t.cat).toBe("S");
  });
});

describe("mergeTrains", () => {
  const st = lineStations(["A", "B", "C", "D"], [10, 10, 10]);
  it("joins same-number pieces and adds foreign trains reaching foreign-only nodes", () => {
    const base = feed(st, [
      trip("R", "7", [
        ["A", 600, 600, 0],
        ["B", 610, 610, 10],
      ]),
      trip("R", "7", [
        ["B", 612, 612, 0],
        ["C", 620, 620, 10],
      ]),
    ]);
    const foreign = feed(st, [
      // the same train from the other feed, beyond C
      trip("RB", "7", [
        ["C", 620, 621, 0],
        ["D", 630, 630, 10],
      ]),
      // a foreign train between foreign-only D and C
      trip("RB", "9", [
        ["D", 700, 700, 0],
        ["C", 710, 710, 10],
      ]),
      // a foreign train touching only nodes the base feed has: left out
      trip("RB", "11", [
        ["A", 700, 700, 0],
        ["C", 720, 720, 20],
      ]),
    ]);
    const out = mergeTrains(base, foreign, new Set(["A", "C", "D"]), everywhere);
    const nrs = out.trips.map((t) => t.nr).sort();
    expect(nrs).toEqual(["7", "9"]);
    expect(out.trips.find((t) => t.nr === "7")!.stops.map((s) => s.st)).toEqual([
      "A",
      "B",
      "C",
      "D",
    ]);
  });

  it("normalises foreign station ids to the parent form", () => {
    const f = normaliseIds(
      feed(new Map([["de:1:2", { id: "de:1:2", name: "X", lat: 47, lon: 11 }]]), [
        trip("RB", "1", [
          ["de:1:2", 0, 0, 0],
          ["at:47:3", 5, 5, 1],
        ]),
      ]),
    );
    expect([...f.stations.keys()]).toEqual(["Pde:1:2"]);
    expect(f.trips[0]!.stops.map((s) => s.st)).toEqual(["Pde:1:2", "Pat:47:3"]);
  });
});

describe("autoNodes", () => {
  // a line A–B–C–D with a branch C–E, an S-Bahn turning at B, a technical border point
  const st = lineStations(["A", "B", "C", "D", "E", "F"], [5, 5, 5, 5, 5]);
  st.set("E", { id: "E", name: "E", lat: 47.1, lon: st.get("C")!.lon });
  st.set("T", { id: "T", name: "TP T(Gr)", lat: 47, lon: 12.9 });
  const trips: Trip[] = [];
  for (let h = 6; h < 20; h++) {
    trips.push(
      trip("R", `${h}`, [
        ["A", h * 60, h * 60, 0],
        ["B", h * 60 + 5, h * 60 + 5, 5],
        ["C", h * 60 + 10, h * 60 + 10, 10],
        ["D", h * 60 + 15, h * 60 + 15, 15],
      ]),
      trip("S", `${h}`, [
        ["T", h * 60 - 5, h * 60 - 5, 0],
        ["A", h * 60 + 1, h * 60 + 1, 5],
        ["B", h * 60 + 6, h * 60 + 6, 10],
      ]),
      trip("R", `1${h}`, [
        ["C", h * 60, h * 60, 0],
        ["E", h * 60 + 8, h * 60 + 8, 11],
      ]),
      // express A → D without stops: no extra neighbours
      trip("IC", `2${h}`, [
        ["A", h * 60 + 30, h * 60 + 30, 0],
        ["D", h * 60 + 40, h * 60 + 40, 15],
      ]),
    );
  }
  it("picks junctions, line ends and turning points; follows lines out of the region", () => {
    // region: everything west of D
    const inside = (_: number, lon: number) => lon < st.get("D")!.lon - 0.01;
    const ids = autoNodes(feed(st, trips), inside).sort();
    // A (end), B (turning), C (junction), E (end), D (first special station outside: line end)
    expect(ids).toEqual(["A", "B", "C", "D", "E"]);
  });
});

describe("nodeCodes", () => {
  it("prefers given codes, then abbreviations, then letters of the name; keeps codes unique", () => {
    const abbr = new Map([["b", "Bf"]]);
    const codes = nodeCodes(
      [
        { id: "a", name: "München Hbf", code: "M" },
        { id: "b", name: "Bregenz" },
        { id: "c", name: "Garmisch-Partenkirchen" },
        { id: "d", name: "Garmisch-Partenkirchen" },
      ],
      (id) => abbr.get(id),
    ).map((n) => n.code);
    expect(codes).toEqual(["M", "Bf", "GarP", "GarP2"]);
  });
});

describe("coveredDays", () => {
  const types = [
    { type: "weekday", day: "2026-03-10", suffix: "" },
    { type: "saturday", day: "2026-03-14", suffix: "-saturday" },
    { type: "sunday", day: "2026-03-15", suffix: "-sunday" },
  ];
  it("keeps the days when covered, else moves to the nearest whole covered week", () => {
    expect(coveredDays(types, [{ begin: "2026-01-01", end: "2026-12-31" }])).toEqual(types);
    expect(
      coveredDays(types, [{ begin: "2026-11-07", end: "2027-03-31" }])!.map((t) => t.day),
    ).toEqual(["2026-11-10", "2026-11-14", "2026-11-15"]);
    expect(coveredDays(types, [{ begin: "2026-11-07", end: "2026-11-10" }])).toBeUndefined();
  });
});
