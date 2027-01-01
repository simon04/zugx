import { describe, expect, it } from "vite-plus/test";
import { toToml } from "@zugx/toml";
import { reorderRegions, stableFile, stablePool } from "../src/stable-pools.ts";

describe("stablePool", () => {
  it("keeps the index of what is still there", () => {
    expect(stablePool(["a", "b", "c"], ["c", "x", "a"])).toEqual({
      pool: ["a", "x", "c"],
      index: [2, 1, 0],
    });
  });
  it("adds at the end and closes gaps with the last ones", () => {
    expect(stablePool(["a"], ["x", "a", "y"]).pool).toEqual(["a", "x", "y"]);
    expect(stablePool(["a", "b", "c", "d"], ["d", "c"])).toEqual({
      pool: ["d", "c"],
      index: [0, 1],
    });
    expect(stablePool(["a", "b"], []).pool).toEqual([]);
  });
});

describe("stableFile", () => {
  it("departures", () => {
    const file = (days: string, dep: number, arr: number) =>
      `id = "1"\ndays = [${days}]\ndeps = [\n  [391,"TER","1","2",["3"],${dep},"",1],\n]\n` +
      `arrs = [\n  [380,"TER","2","3",${arr},""],\n]\n\nnames = { 2 = "B" }\n`;
    const old = file('"a", "b"', 0, 1);
    expect(stableFile(old, file('"b", "a"', 1, 0))).toBe(old);
    expect(stableFile(old, file('"x", "a"', 1, 0))).toBe(file('"a", "x"', 0, 1));
  });
  it("sheets, statistics and workings", () => {
    const sheet = (texts: string[], calendars: string[], [o, h, d, t]: number[]) =>
      toToml({
        texts,
        calendars,
        trains: [["TER", "1", 1, o, h, d, "0,,1"]],
        turns: [[0, 1, t, 1]],
      });
    const old = sheet(["A", "B"], ["a", "b"], [0, 1, 0, 1]);
    expect(stableFile(old, sheet(["B", "A"], ["b", "a"], [1, 0, 1, 0]))).toBe(old);
    const stats = (calendars: string[], c: number) =>
      toToml({ calendars, trains: [["TER", "1", 5, 6, c]] });
    expect(stableFile(stats(["a", "b"], 1), stats(["b"], 0))).toBe(stats(["b"], 0));
    expect(stableFile(stats(["a", "b"], 1), stats(["b", "a"], 0))).toBe(stats(["a", "b"], 1));
    const work = (calendars: string[], c: number) =>
      toToml({ calendars, trains: { "TER 1": [[1, "TER 2", "A", 5, 6, c, 1]] } });
    expect(stableFile(work(["a", "b"], 1), work(["b", "a"], 0))).toBe(work(["a", "b"], 1));
  });
  it("the statistics' trains keep their row, and so the stations their lists", () => {
    const file = (trains: unknown[], a: number[], b: number[]) =>
      toToml({
        calendars: ["a"],
        trains,
        stations: [
          ["1", "A", ...a],
          ["2", "B", ...b],
        ],
      });
    const [t1, t2, t3] = [1, 2, 3].map((n) => ["TER", `${n}`, 5, 6, 0]);
    const old = file([t1, t2, t3], [0, 1], [1, 1]);
    // train 1 gone, 2 slower, 0 new
    const slow = ["TER", "2", 5, 7, 0];
    const t0 = ["TER", "0", 5, 6, 0];
    expect(stableFile(old, file([t0, slow, t3], [0, 1], [1, 1]))).toBe(
      file([t0, slow, t3], [0, 1], [1, 1]),
    );
    expect(stableFile(old, file([t0, t1, t2, t3], [0, 1, 1], [2, 1]))).toBe(
      file([t1, t2, t3, t0], [0, 1, 2], [1, 1]),
    );
    expect(stableFile(old, file([slow, t3], [0], [0, 1]))).toBe(file([t3, slow], [1], [0, 1]));
  });
  it("the regions follow the statistics' trains", () => {
    const file = (nrs: string[]) =>
      toToml({
        calendars: ["a"],
        trains: nrs.map((nr) => ["TER", nr, 5, 6, 0]),
        stations: [["1", "A", 0]],
      });
    let index: number[] = [];
    stableFile(file(["1", "2"]), file(["0", "1", "2"]), (x) => (index = x));
    const regions = (trains: unknown[]) => toToml({ trains, stations: [4] });
    expect(reorderRegions(regions([0, 1, [2, 30, 5]]), index)).toBe(regions([1, [2, 30, 5], 0]));
    expect(() => reorderRegions(regions([0]), index)).toThrow("1 trains");
  });
});
