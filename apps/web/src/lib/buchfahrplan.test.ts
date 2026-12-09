import { describe, expect, test } from "vite-plus/test";
import { runProfile, runTimes } from "./buchfahrplan.ts";

const MIN = 60_000;

describe("buchfahrplan run model", () => {
  // 0–10 km at 100 km/h, 10–20 km at 50 km/h; stops at 0 and 20
  const speeds: [number, number, number | null, number | null][] = [
    [0, 10, 100, 100],
    [10, 20, 50, 50],
  ];

  test("accelerates from and brakes to the stops, keeps to the limits", () => {
    const p = runProfile(speeds, 0, 20, [0, 20]);
    expect(p.v[0]).toBe(0);
    expect(p.v.at(-1)).toBe(0);
    expect(Math.max(...p.v)).toBeCloseTo(100, 5);
    // braking down to 50 before km 10
    expect(p.v[201]!).toBeLessThanOrEqual(50 + 1e-6);
    // pure running time 6 + 12 min plus acceleration/braking losses
    expect(p.t.at(-1)! / 60).toBeGreaterThan(18);
    expect(p.t.at(-1)! / 60).toBeLessThan(20);
  });

  test("stretches the profile to the timetable; position at a time and back", () => {
    const p = runProfile(speeds, 0, 20, [0, 20]);
    const t0 = 1_000_000_000_000;
    const r = runTimes(p, [
      { km: 0, dep: t0 },
      { km: 20, arr: t0 + 24 * MIN, dep: t0 + 26 * MIN },
    ]);
    expect(r.timeAt(0)).toBe(t0);
    expect(r.timeAt(20)).toBe(t0 + 24 * MIN);
    // the slow half takes about two thirds of the time
    const mid = r.timeAt(10)!;
    expect((mid - t0) / MIN).toBeGreaterThan(7);
    expect((mid - t0) / MIN).toBeLessThan(10);
    expect(r.at(mid)!.km).toBeCloseTo(10, 1);
    expect(r.at(t0 + 25 * MIN)).toEqual({ km: 20, v: 0, stopped: true });
    expect(r.at(t0 - MIN)).toBeUndefined();
    expect(r.at(t0 + 27 * MIN)).toBeUndefined();
  });

  test("runs towards decreasing km", () => {
    const p = runProfile(speeds, 20, 0, [20, 0]);
    expect(p.km[1]).toBeCloseTo(19.95, 6);
    const t0 = 0;
    const r = runTimes(p, [
      { km: 20, dep: t0 },
      { km: 0, arr: t0 + 24 * MIN },
    ]);
    expect(r.at(t0 + 12 * MIN)!.km).toBeLessThan(20);
    expect(r.at(t0 + 12 * MIN)!.km).toBeGreaterThan(5);
  });
});
