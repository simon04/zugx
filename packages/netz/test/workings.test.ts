import { describe, expect, it } from "vite-plus/test";
import { buildCorridor, encodeDays } from "../src/corridors.ts";
import { decodeCorridor, encodeCorridor } from "../src/format.ts";
import { workings } from "../src/workings.ts";
import { feed, lineStations, trip } from "./helpers.ts";

const stations = lineStations(["A", "B", "C"], [10, 10]);
const out = (nr: string, t: number) =>
  trip("R", nr, [
    ["A", t, t, 0],
    ["B", t + 10, t + 11, 10],
    ["C", t + 20, t + 20, 20],
  ]);
const back = (nr: string, t: number) =>
  trip("R", nr, [
    ["C", t, t, 0],
    ["B", t + 10, t + 11, 10],
    ["A", t + 20, t + 20, 20],
  ]);
const days = new Map([["s", new Set([0, 1])]]);

describe("workings", () => {
  it("matches a returning train at the terminus, first in first out", () => {
    const trips = [out("1", 400), out("3", 430), back("2", 430), back("4", 460), back("6", 470)];
    const w = workings(trips, days);
    const pairs = w.map((x) => `${x.from.nr}>${x.to.nr}`).sort();
    // 1 arrives at C 420 → 2 leaves 430; 3 arrives 450 → 4 leaves 460; 6 has no vehicle left
    expect(pairs).toEqual(["1>2", "3>4"]);
    expect(w.every((x) => x.inferred && x.days.size === 2)).toBe(true);
  });

  it("needs the minimum turnaround and the same category", () => {
    const quick = back("2", 422);
    const ic = { ...back("8", 440), cat: "IC" };
    expect(workings([out("1", 400), quick, ic], days)).toEqual([]);
  });

  it("follows the block_id where there is one", () => {
    const a = { ...out("1", 400), block: "b1" };
    const b = { ...back("2", 500), block: "b1" }; // 80 min later: too long for matching
    const c = back("4", 430);
    const w = workings([a, b, c], days);
    expect(w.map((x) => `${x.from.nr}>${x.to.nr}:${x.inferred}`)).toEqual(["1>2:false"]);
  });
});

describe("turnarounds on a sheet", () => {
  it("links the runs and survives the file format", () => {
    const trips = [out("1", 400), back("2", 430)];
    const f = feed(stations, trips);
    const def = { id: "x", name: "A – C", anchors: ["A", "C"] };
    const c = buildCorridor(f, def, "2027-03-09", "test", undefined, {
      feed: f,
      days: new Map([["s", new Set([0])]]),
      begin: "2027-03-09",
      end: "2027-03-10",
      workings: workings(trips, new Map([["s", new Set([0])]])),
    });
    const i1 = c.trains.findIndex((t) => t.nr === "1");
    const i2 = c.trains.findIndex((t) => t.nr === "2");
    expect(c.turns).toEqual([[i1, i2, c.trains[i1]!.days, 1]]);
    expect(decodeCorridor(encodeCorridor(c)).turns).toEqual(c.turns);
  });
});

describe("trains going on under another number", () => {
  const st = lineStations(["A", "B", "C", "D"], [10, 10, 10]);
  // 1 A → C goes on as 91 to D on day 0 only
  const first = { ...out("1", 400), block: "b" };
  const on = trip("R", "91", [
    ["C", 425, 425, 0],
    ["D", 440, 440, 10],
  ]);
  const trips = [first, { ...on, block: "b", service: "day0" }];
  const f = feed(st, trips);
  const days = new Map([
    ["s", new Set([0, 1])],
    ["day0", new Set([0])],
  ]);
  const sheet = (through?: string[]) =>
    buildCorridor(
      f,
      { id: "x", name: "A – C", anchors: ["A", "C"], ...(through ? { through } : {}) },
      "2027-03-09",
      "test",
      undefined,
      {
        feed: f,
        days,
        begin: "2027-03-09",
        end: "2027-03-10",
        workings: workings(trips, days),
      },
    ).trains.map((t) => [t.nr, t.headsign, t.days]);

  it("shows the destination of the whole journey on its days, at `through` stations", () => {
    expect(sheet(["C"]).sort((a, b) => a[1]!.localeCompare(b[1]!))).toEqual([
      ["1", "C", encodeDays([1], 2)],
      ["1", "D", encodeDays([0], 2)],
    ]);
    expect(sheet()).toEqual([["1", "C", encodeDays([0, 1], 2)]]);
  });
});
