import { describe, expect, it } from "vite-plus/test";
import type { CorridorTrain } from "@zugx/netz";
import {
  appliesOn,
  hits,
  possessionBoxes,
  possessionKm,
  type Possession,
} from "./bf-possession.ts";

const km = [0, 5, 10, 15];
const train = (pts: CorridorTrain["pts"], dir: 1 | -1 = 1): CorridorTrain => ({
  cat: "R",
  nr: "1",
  dir,
  origin: "",
  headsign: "",
  pts,
  days: "",
});
const p: Possession = {
  id: "x",
  from: "B",
  to: "C",
  start: 600,
  end: 720,
  tracks: "all",
  date: null,
  label: "",
};

describe("possessions", () => {
  it("km range from the stations, any order; days", () => {
    const st = ["A", "B", "C", "D"].map((id, i) => ({ id, km: km[i]! }));
    expect(possessionKm(p, st)).toEqual([5, 10]);
    expect(possessionKm({ from: "C", to: "B" }, st)).toEqual([5, 10]);
    expect(possessionKm({ from: "C", to: "Z" }, st)).toBeUndefined();
    expect(appliesOn({ ...p, date: "2026-12-17" }, "2026-12-18")).toBe(false);
    expect(appliesOn(p, "2026-12-18")).toBe(true);
  });

  it("hits trains running through the box, not those before, after or at its edge", () => {
    // through B–C at 10:05–10:10
    expect(
      hits(
        train([
          [0, null, 595],
          [1, 600, 600],
          [2, 610, 610],
          [3, 615, null],
        ]),
        km,
        5,
        10,
        600,
        720,
      ),
    ).toBe(true);
    // the same an hour earlier
    expect(
      hits(
        train([
          [0, null, 535],
          [1, 540, 540],
          [2, 550, 550],
          [3, 555, null],
        ]),
        km,
        5,
        10,
        600,
        720,
      ),
    ).toBe(false);
    // ends at B (edge) during the closure
    expect(
      hits(
        train([
          [0, null, 640],
          [1, 650, null],
        ]),
        km,
        5,
        10,
        600,
        720,
      ),
    ).toBe(false);
    // enters the stretch just before the end
    expect(
      hits(
        train([
          [1, null, 715],
          [2, 725, null],
        ]),
        km,
        5,
        10,
        600,
        720,
      ),
    ).toBe(true);
  });

  it("blocks every block of both directions that reaches into the range", () => {
    const bounds = { 1: [0, 3, 5, 7.5, 10, 15], [-1]: [15, 10, 5, 0] } as Record<1 | -1, number[]>;
    const b = possessionBoxes(p, 5, 10, bounds);
    expect(b.filter((x) => x.dir === 1).map((x) => x.block)).toEqual([2, 3]);
    expect(b.filter((x) => x.dir === -1).map((x) => x.block)).toEqual([1]);
    expect(b.every((x) => x.start === 600 && x.end === 720)).toBe(true);
  });
});
