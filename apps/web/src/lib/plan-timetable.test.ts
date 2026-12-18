import type { Corridor } from "@zugx/netz";
import { describe, expect, test } from "vite-plus/test";
import { sheetsOn, timetablePaths } from "./plan-timetable.ts";

const sheet = {
  id: "x",
  begin: "2026-12-13",
  stations: [
    { id: "a", name: "Salzburg Hbf", km: 0, major: true, hafasId: "8100002" },
    { id: "b", name: "Hallein", km: 17, major: false },
    { id: "c", name: "Elsewhere", km: 30, major: false },
  ],
  trains: [
    // runs every day (no bitset), calls at all three
    {
      cat: "S",
      nr: "3",
      dir: 1,
      origin: "",
      headsign: "",
      days: "",
      pts: [
        [0, null, 480],
        [1, 500, 501],
        [2, 510, null],
      ],
    },
    // only on the first day of the period (bit 0)
    {
      cat: "R",
      nr: "5",
      dir: 1,
      origin: "",
      headsign: "",
      days: btoa(String.fromCharCode(0x80)),
      pts: [
        [0, null, 600],
        [1, 620, null],
      ],
    },
  ],
} as unknown as Corridor;

describe("timetable trains in planning", () => {
  test("matched by UIC or name, filtered by day", () => {
    const stations = [
      { km: 0, name: "Salzburg Hauptbahnhof", uic: "8100002" },
      { km: 18.2, name: "Hallein" },
    ];
    const first = timetablePaths([sheet], stations, "2026-12-13");
    expect(first.map((t) => t.name)).toEqual(["S 3", "R 5"]);
    expect(first[0]!.path).toEqual([
      [0, 480],
      [18.2, 500],
      [18.2, 501],
    ]);
    expect(timetablePaths([sheet], stations, "2026-12-14").map((t) => t.name)).toEqual(["S 3"]);
  });

  test("sheets through the profile's lines", () => {
    const index = [
      { id: "101", lines: [{ id: "101-03", stations: 10 }] },
      { id: "200", lines: [{ id: "200-01", stations: 5 }] },
    ];
    expect(sheetsOn(index, ["101-03", "222-01"])).toEqual(["101"]);
  });
});
