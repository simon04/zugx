import { describe, expect, it } from "vite-plus/test";
import { curveProfile, curveSpeed } from "./curve-speed.ts";

describe("curve speed", () => {
  it("√(R · (u + u_f) / 11.8), rounded down to 5 km/h", () => {
    expect(curveSpeed(300)).toBe(85); // 85.9
    expect(curveSpeed(1000)).toBe(155); // 156.8
    expect(curveSpeed(250, { cant: 100, deficiency: 100 })).toBe(65); // 65.1
    expect(curveSpeed(0)).toBe(0);
  });

  it("top speed on straight track, the curve limit in curves", () => {
    const p = curveProfile(
      [
        [2, 3, 300],
        [5, 6, 5000],
      ],
      0,
      10,
      140,
    );
    expect(p).toEqual([
      [0, 2, 140],
      [2, 3, 85],
      [3, 10, 140], // the wide curve allows more than the top speed: merged
    ]);
  });
});
