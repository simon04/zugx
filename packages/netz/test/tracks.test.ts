import { describe, expect, it } from "vite-plus/test";
import { alongLine, corridorTracks, trackLookup } from "../src/tracks.ts";

// a line due east along 47° N, 0.01° ≈ 0.76 km per step
const line: [number, number][] = [0, 1, 2, 3, 4, 5].map((i) => [47, 13 + i * 0.01]);

describe("alongLine", () => {
  it("samples the line between the points nearest to both ends, from a to b", () => {
    const pts = alongLine(line, [47.001, 13.045], [47.001, 13.005])!;
    expect(pts[0]![1]).toBeCloseTo(13.045, 4);
    expect(pts.at(-1)![1]).toBeCloseTo(13.005, 4);
    // 0.04° ≈ 3 km every 100 m
    expect(pts.length).toBeGreaterThan(28);
    expect(pts.length).toBeLessThan(34);
  });
  it("is undefined if the line doesn't pass both", () => {
    expect(alongLine(line, [47, 13.01], [47.1, 13.02])).toBeUndefined();
  });
});

describe("corridorTracks without train shapes", () => {
  it("takes the track count along a line through both stations", () => {
    const lookup = trackLookup([
      { pts: line.slice(0, 3), tr: 2 },
      { pts: line.slice(2), tr: 1 },
    ]);
    const pos = new Map<string, [number, number]>([
      ["A", [47, 13]],
      ["B", [47, 13.05]],
    ]);
    const st = [
      { id: "A", name: "A", km: 0, major: true },
      { id: "B", name: "B", km: 3.8, major: true },
    ];
    const tr = corridorTracks(st, new Map(), new Map(), lookup, [line], (id) => pos.get(id));
    expect(tr.map(([, , n]) => n)).toEqual([2, 1]);
    expect(tr[0]![0]).toBe(0);
    expect(tr.at(-1)![1]).toBe(3.8);
  });
});
