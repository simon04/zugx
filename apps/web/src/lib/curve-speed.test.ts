import { describe, expect, it } from "vite-plus/test";
import { curveProfile, curveSpeed, deficiencyFor, lateralAcc, smoothRises } from "./curve-speed.ts";

describe("curve speed", () => {
  it("√(R · (u + u_f) / 11.8), rounded down to 5 km/h", () => {
    expect(curveSpeed(300)).toBe(85); // 85.9
    expect(curveSpeed(1000)).toBe(155); // 156.8
    expect(curveSpeed(250, { cant: 100, deficiency: 100 })).toBe(65); // 65.1
    expect(curveSpeed(0)).toBe(0);
  });

  it("cant deficiency ↔ uncompensated lateral acceleration (a_q = g · u_f / 1500)", () => {
    expect(lateralAcc(130)).toBeCloseTo(0.85, 2);
    expect(deficiencyFor(1)).toBeCloseTo(152.9, 1);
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
      { cant: 160, deficiency: 130, smooth: 0 },
    );
    expect(p).toEqual([
      [0, 2, 140],
      [2, 3, 85],
      [3, 10, 140], // the wide curve allows more than the top speed: merged
    ]);
  });

  it("a rise counts only where it lasts: 5 km/h per 200 m", () => {
    // 80 → 100 for 0.5 km → 80: 20 km/h would need 800 m; 500 m allow 10
    expect(
      smoothRises(
        [
          [0, 1, 80],
          [1, 1.5, 100],
          [1.5, 3, 80],
        ],
        200,
      ),
    ).toEqual([
      [0, 1, 80],
      [1, 1.5, 90],
      [1.5, 3, 80],
    ]);
    // a 150 m straight between two curves: no rise at all, merged
    expect(
      smoothRises(
        [
          [0, 1, 85],
          [1, 1.15, 140],
          [1.15, 2, 85],
        ],
        200,
      ),
    ).toEqual([[0, 2, 85]]);
    // long enough: kept
    const long: [number, number, number][] = [
      [0, 1, 80],
      [1, 2, 100],
    ];
    expect(smoothRises(long, 200)).toEqual(long);
  });
});
