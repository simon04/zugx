import { readFileSync } from "node:fs";
import { fromToml } from "@zugx/toml";
import type { VzgLine } from "@zugx/vzg";
import { describe, expect, test } from "vite-plus/test";
import { kmLine, project } from "./buchfahrplan-gps.ts";

const line = fromToml<VzgLine>(
  readFileSync(new URL("../../../../packages/vzg/data/222-01.toml", import.meta.url), "utf8"),
);

describe("GPS fixes on the Tauernbahn (222 01)", () => {
  const l = kmLine(line.tracks[0]!.geo)!;
  test("the stations come out at their km", () => {
    for (const p of line.tracks[0]!.points.filter((p) => p.kind === "station" && p.pos)) {
      if (p.km < 0 || p.km > 117) continue;
      const r = project(l, p.pos![0], p.pos![1]);
      expect(r.dist).toBeLessThan(80);
      expect(Math.abs(r.km - p.km), p.label).toBeLessThan(0.25);
    }
  });
  test("a fix 100 m beside the track: same km, the distance", () => {
    const r = project(l, 47.11177, 13.13192 + 0.0013);
    expect(r.dist).toBeGreaterThan(30);
    expect(r.dist).toBeLessThan(150);
    expect(r.km).toBeGreaterThan(29.6);
    expect(r.km).toBeLessThan(30.5);
  });
});
