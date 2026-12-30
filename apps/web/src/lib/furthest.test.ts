import type { TripMatch } from "@zugx/hafas";
import { describe, expect, it } from "vite-plus/test";
import { furthest } from "./furthest.ts";

const match = (journeyId: string, nr: string, from: string, dep: string, arr: string) =>
  ({
    journeyId,
    line: { category: "REX", trainNumber: nr, operator: "ÖBB" },
    origin: { id: from },
    dep: { planned: `2026-12-30T${dep}:00+01:00` },
    arr: { planned: `2026-12-30T${arr}:00+01:00` },
  }) as unknown as TripMatch;

describe("furthest", () => {
  it("a train listed twice: the run that goes on", () => {
    const short = match("short", "5598", "8100067", "21:00", "21:58");
    const long = match("long", "5598", "8100067", "21:00", "22:24");
    expect(furthest([short, long])).toEqual([long]);
    expect(furthest([long, short])).toEqual([long]);
  });
  it("other trains of that number stay", () => {
    const a = match("a", "562", "8100067", "21:00", "21:58");
    const b = match("b", "562", "8500010", "21:00", "22:24");
    const c = match("c", "562", "8100067", "09:00", "10:24");
    expect(furthest([a, b, c])).toEqual([a, b, c]);
  });
});
