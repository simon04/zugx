import { describe, expect, it, vi } from "vite-plus/test";
import { indexEntries } from "./find-train.ts";

vi.mock("./api.ts", () => ({ api: () => ({}) })); // the app's client needs a browser

const names = async (name: string, date: string) =>
  (await indexEntries(name, date, "at")).map((e) => `${e.cat} ${e.nr} ${e.from[0]}`);

describe("indexEntries", () => {
  // issue #2: the link to IC 205 opened an Irish train
  it("an IC also as EC and vice versa, whatever the year's timetable calls it", async () => {
    expect(await names("IC 205", "2026-11-19")).toEqual(["IC 205 5400202"]);
    expect(await names("EC 205", "2026-11-19")).toEqual(["IC 205 5400202"]);
    expect(await names("IC 205", "2027-01-14")).toEqual(["EC 205 5400202"]);
  });
  it("no other category, and nothing outside the timetable", async () => {
    expect(await names("ICE 205", "2027-01-14")).toEqual([]);
    expect(await names("EC 205", "2035-01-14")).toEqual([]);
  });
});
