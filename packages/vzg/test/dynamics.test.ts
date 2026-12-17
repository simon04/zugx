import { describe, expect, it } from "vite-plus/test";
import { acceleration, kWh, simulate, vehicleFor } from "../src/dynamics.ts";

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

  it("traction energy: grows with speed and uphill, nothing while braking", () => {
    const n = 201;
    const run = (top: number, grade: number) =>
      simulate(
        vehicleFor("R"),
        Array.from({ length: n }, (_, i) => (i === 0 || i === n - 1 ? 0 : top)),
        new Array(n).fill(grade),
        0.05,
      );
    const e = (r: ReturnType<typeof run>) => kWh(r.e.at(-1)!, 150);
    const r = run(140, 0);
    // 10 km, 150 t, 140 km/h: some 50–120 kWh from the overhead line
    expect(e(r)).toBeGreaterThan(50);
    expect(e(r)).toBeLessThan(120);
    expect(e(run(100, 0))).toBeLessThan(e(r));
    expect(e(run(140, 5))).toBeGreaterThan(e(r));
    // monotonic, flat in the final braking
    expect(r.e.every((x, i) => i === 0 || x >= r.e[i - 1]!)).toBe(true);
    expect(r.e.at(-1)).toBe(r.e.at(-3));
  });

  it("minimum cruise time: lowers a short peak, slower but cheaper", () => {
    const n = 41; // 2 km between two stops, limit far above what it reaches
    const limit = Array.from({ length: n }, (_, i) => (i === 0 || i === n - 1 ? 0 : 160));
    const flat = new Array(n).fill(0);
    const pointed = simulate(vehicleFor("R"), limit, flat, 0.05);
    const held = simulate(vehicleFor("R"), limit, flat, 0.05, { cruise: 30 });
    expect(held.t.at(-1)!).toBeGreaterThan(pointed.t.at(-1)!);
    expect(held.e.at(-1)!).toBeLessThan(pointed.e.at(-1)!);
    // the top speed is held for at least 30 s
    const top = Math.max(...held.v);
    const at = held.v.map((v, i) => [v, i] as const).filter(([v]) => Math.abs(v - top) < 1e-6);
    const span = held.t[at.at(-1)![1]]! - held.t[at[0]![1]]!;
    expect(span).toBeGreaterThanOrEqual(30 - 1e-6);
    // a long run is not touched
    const long = Array.from({ length: 201 }, (_, i) => (i === 0 || i === 200 ? 0 : 120));
    const z = new Array(201).fill(0);
    expect(simulate(vehicleFor("R"), long, z, 0.05, { cruise: 30 }).t.at(-1)).toBe(
      simulate(vehicleFor("R"), long, z, 0.05).t.at(-1),
    );
  });
});
