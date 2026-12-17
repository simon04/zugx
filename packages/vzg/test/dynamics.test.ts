import { describe, expect, it } from "vite-plus/test";
import { acceleration, simulate, vehicleFor } from "../src/dynamics.ts";

describe("running-time model", () => {
  it("accelerates less at speed and uphill", () => {
    const rj = vehicleFor("RJ");
    expect(acceleration(rj, 10, 0)).toBeGreaterThan(acceleration(rj, 50, 0));
    expect(acceleration(rj, 30, 20)).toBeLessThan(acceleration(rj, 30, 0));
    // top speed on the level: the power is enough to accelerate at 200 km/h
    expect(acceleration(rj, 200 / 3.6, 0)).toBeGreaterThan(0);
  });

  it("starts and stops at zero, keeps below the limits and the top speed", () => {
    const n = 201; // 10 km in 50 m steps
    const limit = Array.from({ length: n }, (_, i) => (i === 0 || i === n - 1 ? 0 : 250));
    const r = simulate(vehicleFor("R"), limit, new Array(n).fill(0), 0.05);
    expect(r.v[0]).toBe(0);
    expect(r.v.at(-1)).toBe(0);
    expect(Math.max(...r.v)).toBeLessThanOrEqual(140 + 1e-9);
    // 10 km with a 140 km/h multiple unit: a bit over 4 min
    expect(r.t.at(-1)! / 60).toBeGreaterThan(4.2);
    expect(r.t.at(-1)! / 60).toBeLessThan(6);
  });
});
