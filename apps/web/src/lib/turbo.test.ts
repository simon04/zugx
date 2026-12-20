import { expect, test } from "vite-plus/test";
import { speedColor } from "./turbo.ts";

test("speed colours follow OpenRailwayMap's Turbo scale", () => {
  // the ends are Turbo's first and last stops
  expect(speedColor(10)).toBe("#31123b");
  expect(speedColor(5)).toBe("#31123b");
  expect(speedColor(380)).toBe("#7b0503");
  expect(speedColor(500)).toBe("#7b0503");
  // slow blue, middle green, fast orange-red
  expect(speedColor(60)).toBe("#2f9eff");
  expect(speedColor(140)).toBe("#41e148");
  expect(speedColor(300)).toBe("#e6500e");
});
