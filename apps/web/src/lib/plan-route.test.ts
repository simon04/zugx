import { readFileSync } from "node:fs";
import { fromToml } from "@zugx/toml";
import type { VzgLine } from "@zugx/vzg";
import type { Routing } from "@zugx/vzg/routing";
import { describe, expect, test } from "vite-plus/test";
import { routeStops } from "./buchfahrplan-route.ts";
import { buildSheet } from "./buchfahrplan-sheet.ts";
import { routeTrack } from "./plan-route.ts";
import { stationsOf } from "./plan.ts";

const DATA = new URL("../../../../packages/vzg/data/", import.meta.url);
const routing = fromToml<Routing>(readFileSync(new URL("routing.toml", DATA), "utf8"));
const line = (id: string) => fromToml<VzgLine>(readFileSync(new URL(`${id}.toml`, DATA), "utf8"));

describe("planning over a route", () => {
  test("Salzburg – Schwarzach – Villach: one virtual track over two lines", () => {
    const chains = routeStops(routing.lines, [
      { id: "8100002", lat: 47.81296, lon: 13.04545 }, // Salzburg Hbf
      { id: "8100044" }, // Schwarzach-St. Veit
      { id: "8103654" }, // Villach Hbf
    ]);
    const ids = chains[0]!.legs.map((l) => l.line);
    const lines = new Map(ids.map((id) => [id, line(id)]));
    const t = routeTrack(
      buildSheet(chains.slice(0, 1), lines, ["Salzburg", "Schwarzach", "Villach"]),
    );
    expect(t.legs.map((l) => l.line)).toEqual(["101-03", "222-01"]);
    expect(t.kmFrom).toBe(0);
    expect(t.kmTo).toBeGreaterThan(150);
    expect(t.kmTo).toBeLessThan(220);
    const st = stationsOf(t);
    expect(st[0]!.name).toMatch(/Salzburg/);
    expect(st.at(-1)!.name).toMatch(/Villach/);
    expect(st.some((s) => /Schwarzach/.test(s.name))).toBe(true);
    // the permitted speeds cover the route, in order
    expect(t.speeds[0]![0]).toBeLessThan(1);
    expect(t.speeds.at(-1)![1]).toBeGreaterThan(t.kmTo - 1);
    expect(t.curves.length).toBeGreaterThan(10);
    expect(t.points.some((p) => p.kind === "signal" && p.dir === -1)).toBe(true);
  });
});
