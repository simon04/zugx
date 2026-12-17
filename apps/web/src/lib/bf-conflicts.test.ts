import { describe, expect, it } from "vite-plus/test";
import type { CorridorTrain } from "@zugx/netz";
import type { BlockBox } from "./bf-capacity.ts";
import { duplicateItems, pairItems, runningItems, SENSITIVITY, sortItems } from "./bf-conflicts.ts";

const tr = (nr: string, pts: CorridorTrain["pts"] = []): CorridorTrain => ({
  cat: "R",
  nr,
  dir: 1,
  origin: "",
  headsign: "",
  pts,
  days: "",
});
const box = (t: CorridorTrain, block: number, start: number, end: number): BlockBox => ({
  t,
  dir: 1,
  block,
  from: block,
  to: block + 1,
  start,
  end,
});

describe("conflict list", () => {
  it("merges the blocks of one pair: first place, largest overlap", () => {
    const [a, b] = [tr("1"), tr("2")];
    const items = pairItems([
      { a: box(a, 3, 603, 606), b: box(b, 3, 605, 609), opposite: false },
      { a: box(a, 2, 600, 604), b: box(b, 2, 601, 606), opposite: false },
    ]);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ kind: "block", sev: "red", from: 2, time: 601, amount: 3 });
    expect(items[0]!.blocks).toBe(2);
  });

  it("duplicate numbers only with different times", () => {
    const km = [0, 5];
    const x = tr("7", [
      [0, null, 600],
      [1, 605, null],
    ]);
    expect(duplicateItems([x, { ...x }], km)).toHaveLength(0);
    const y = tr("7", [
      [0, null, 660],
      [1, 665, null],
    ]);
    expect(duplicateItems([x, y], km)[0]).toMatchObject({
      kind: "duplicate",
      amount: 2,
      time: 600,
    });
  });

  it("running times by sensitivity; red before yellow", () => {
    const t = tr("1");
    const st = [
      { from: 0, to: 1, dep: 600, planned: 4, min: 4.3 }, // 0.3′ too fast
      { from: 1, to: 2, dep: 605, planned: 5, min: 4.95 }, // 1 % reserve
    ];
    const km = [0, 4, 9];
    expect(runningItems(t, st, km, SENSITIVITY.high).map((x) => x.kind)).toEqual([
      "faster",
      "tight",
    ]);
    expect(runningItems(t, st, km, SENSITIVITY.medium)).toHaveLength(0);
    expect(runningItems(t, st, km, SENSITIVITY.low)).toHaveLength(0);
    const all = sortItems([
      ...runningItems(t, st, km, SENSITIVITY.high),
      ...pairItems([{ a: box(t, 0, 700, 703), b: box(tr("2"), 0, 701, 704), opposite: false }]),
    ]);
    expect(all.map((x) => x.sev)).toEqual(["red", "yellow", "yellow"]);
  });
});
