import { describe, expect, it } from "vite-plus/test";
import {
  douglasPeucker,
  elevationSummary,
  gradients,
  loess,
  railAt,
  trackElevation,
  type Sample,
} from "../src/elevation.ts";
import { tileId } from "../src/pmtiles.ts";

describe("PMTiles tile ids", () => {
  it("numbers tiles along the Hilbert curve, zoom by zoom", () => {
    expect(tileId(0, 0, 0)).toBe(0);
    expect([tileId(1, 0, 0), tileId(1, 0, 1), tileId(1, 1, 1), tileId(1, 1, 0)]).toEqual([
      1, 2, 3, 4,
    ]);
    expect(tileId(2, 0, 0)).toBe(5);
  });
});

describe("profile helpers", () => {
  it("simplifies to the vertices of a piecewise linear profile", () => {
    const pts = Array.from({ length: 21 }, (_, i) => [i * 100, i <= 10 ? i * 2 : 20 - (i - 10)]);
    expect(douglasPeucker(pts as [number, number][], 0.5)).toEqual([
      [0, 0],
      [1000, 20],
      [2000, 10],
    ]);
  });
  it("LOESS keeps a slope and ignores an outlier", () => {
    const x = Array.from({ length: 101 }, (_, i) => i * 20);
    const y = x.map((v) => v * 0.02);
    y[50] = 100; // a spike of ~80 m
    const f = loess(x, y, 300);
    expect(f[50]).toBeCloseTo(20, 0);
    expect(f[10]).toBeCloseTo(4, 1);
  });
  it("gradients in ‰, elevation at a km, summary", () => {
    const rail: [number, number][] = [
      [0, 500],
      [2, 550],
      [3, 540],
    ];
    expect(gradients(rail)).toEqual([
      [0, 2, 25],
      [2, 3, -10],
    ]);
    expect(railAt(rail, 1)).toBe(525);
    expect(railAt(rail, -1)).toBe(500);
    const s = elevationSummary(rail);
    expect(s.top).toEqual([2, 550]);
    expect(s.steepest).toEqual([0, 2, 25]);
    expect([s.up, s.down]).toEqual([50, 10]);
  });
});

describe("track elevation", () => {
  // 4 km at 10 ‰, a valley under a bridge at km 2.0–2.4
  const samples: Sample[] = Array.from({ length: 201 }, (_, i) => ({
    d: i * 20,
    km: i * 0.02,
    lat: 47,
    lon: 15,
  }));
  const ground = samples.map((s) => 400 + s.km * 10 - (s.km > 1.98 && s.km < 2.42 ? 30 : 0));
  const e = trackElevation("1", samples, ground, [
    { kind: "bridge", kmFrom: 2, kmTo: 2.4, length: 400 },
  ])!;
  it("spans the bridge instead of following the valley", () => {
    expect(railAt(e.rail, 2.2)).toBeCloseTo(422, 0);
    expect(e.rail.length).toBe(2);
    expect(gradients(e.rail)[0]![2]).toBeCloseTo(10, 0);
  });
  it("keeps the terrain (valley included) every 0.1 km", () => {
    expect(e.step).toBe(0.1);
    expect(e.from).toBe(0);
    expect(e.ground).toHaveLength(41);
    expect(e.ground[22]).toBe(392);
  });
});
