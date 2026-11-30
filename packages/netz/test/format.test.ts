import { describe, expect, it } from "vite-plus/test";
import { decodeCorridor, decodeStops, encodeCorridor, encodeStops } from "../src/format.ts";
import type { Corridor } from "../src/types.ts";

const DAYS = "///f////////////////////////////////////////////////////////8A==";
const sheet: Corridor = {
  id: "100",
  name: "Flughafen Wien – Wien – St. Pölten – Linz",
  day: "2026-03-10",
  begin: "2025-12-14",
  end: "2026-12-12",
  source: "test",
  stations: [],
  trains: [
    {
      cat: "RJ",
      nr: "820",
      dir: 1,
      origin: "Flughafen Wien",
      headsign: "Wels Hbf",
      pts: [
        [0, null, 2],
        [1, 17, 28],
        [2, 30.8, 30.8],
        [3, 33, 35],
      ],
      days: DAYS,
    },
    {
      cat: "S",
      nr: "28949",
      dir: -1,
      origin: "Wien Hbf",
      headsign: "Flughafen Wien",
      pts: [
        [3, null, 1442.5],
        [1, 1460, null],
      ],
      days: DAYS,
      via: [[1, 3, "122-01"]],
    },
  ],
};

describe("sheet file format 2", () => {
  it("writes a run's stops as differences", () => {
    expect(encodeStops(sheet.trains[0]!.pts)).toBe("0,,2 1,15,11 1,2.8,0 1,2.2,2");
    expect(encodeStops(sheet.trains[1]!.pts)).toBe("3,,1442.5 -2,17.5,");
  });

  it("reads them back exactly", () => {
    for (const t of sheet.trains) expect(decodeStops(encodeStops(t.pts))).toEqual(t.pts);
  });

  it("stores each running-day set and text once and restores the sheet", () => {
    const f = encodeCorridor(sheet);
    expect(f.format).toBe(2);
    expect(f.calendars).toEqual([DAYS]);
    expect(f.texts).toEqual(["Flughafen Wien", "Wels Hbf", "Wien Hbf"]);
    expect(f.trains[1]).toEqual([
      "S",
      "28949",
      -1,
      2,
      0,
      0,
      "3,,1442.5 -2,17.5,",
      [[1, 3, "122-01"]],
    ]);
    expect(decodeCorridor(f)).toEqual(sheet);
  });

  it("reads old files (no format) as they are", () => {
    expect(decodeCorridor(sheet)).toBe(sheet);
  });
});
