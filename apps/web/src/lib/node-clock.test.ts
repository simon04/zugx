import { describe, expect, it } from "vite-plus/test";
import type { ArrRow, DepRow } from "./departure-plan.ts";
import { clockTrains, clockVerdict, lanes, regularTrains } from "./node-clock.ts";

// hourly: RJ 08:56–09:04, S starting 09:05, R ending 08:53; one odd train
const deps: DepRow[] = [];
const arrs: ArrRow[] = [];
for (let h = 6; h < 12; h++) {
  deps.push([h * 60 + 4, "RJ", `${h}0`, "W", [], 0, "1", 8]);
  deps.push([h * 60 + 5, "S", `${h}1`, "G", [], 0, "2"]);
  arrs.push([h * 60 - 7, "R", `${h}2`, "L", 0, "3"]);
}
deps.push([500, "IC", "9", "V", [], 0, "1", 2], [501, "IC", "10", "V", [], 1, "1", 2]);
const trains = clockTrains(
  { deps, arrs },
  (di) => di === 0,
  (c, nr) => (c === "S" ? `S ${nr.at(-1)}` : undefined),
);

describe("node clock", () => {
  it("the day's trains with arrival and departure", () => {
    expect(trains).toHaveLength(19);
    expect(trains[0]).toMatchObject({ line: "R", arr: 353, dep: null });
    expect(trains[1]).toMatchObject({ line: "RJ", arr: 356, dep: 364, other: "W" });
    expect(trains[2]).toMatchObject({ line: "S 1", arr: null, dep: 365 });
  });
  it("the regular pattern: what repeats, across the full hour", () => {
    expect(regularTrains(trains).map((t) => [t.line, t.arr, t.dep, t.n])).toEqual([
      ["RJ", -4, 4, 6],
      ["S 1", null, 5, 6],
      ["R", 53, null, 6],
    ]);
  });
  it("trains at the same time on different lanes, also over the full hour", () => {
    const [rj, s, r] = lanes(regularTrains(trains));
    expect(new Set([rj, s]).size).toBe(2);
    expect(s).toBe(0);
    expect(r).toBe(0);
  });
  it("the node: all lines meet at the full hour", () => {
    expect(clockVerdict(trains)).toMatchObject({ minute: 0, meeting: 3, lines: 3 });
  });
});
