import { readFileSync } from "node:fs";
import { fromToml } from "@zugx/toml";
import type { Routing } from "@zugx/vzg/routing";
import { describe, expect, test } from "vite-plus/test";
import { routeStops } from "./buchfahrplan-route.ts";

const routing = fromToml<Routing>(
  readFileSync(new URL("../../../../packages/vzg/data/routing.toml", import.meta.url), "utf8"),
);

describe("routing a train over the VzG lines", () => {
  test("Salzburg – Schwarzach – Villach – Klagenfurt: three lines, one chain", () => {
    const stops = [
      { id: "8100002", lat: 47.81296, lon: 13.04545 }, // Salzburg Hbf
      { id: "8100044" }, // Schwarzach-St. Veit
      { id: "8100095" }, // Bad Gastein
      { id: "8103654" }, // Villach Hbf
      { id: "8100085", lat: 46.61566, lon: 14.31234 }, // Klagenfurt Hbf
    ];
    const chains = routeStops(routing.lines, stops);
    expect(chains).toHaveLength(1);
    expect(chains[0]!.legs.map((l) => l.line)).toEqual(["101-03", "222-01", "413-01"]);
    expect(chains[0]!.stops.map((s) => s.i)).toEqual([0, 1, 2, 3, 4]);
  });

  test("Hütteldorf – St. Pölten: the Neue Westbahn, not the old one", () => {
    const chains = routeStops(routing.lines, [
      { id: "8100447", lat: 48.19736, lon: 16.26112 }, // Wien Hütteldorf
      { id: "8100008", lat: 48.20828, lon: 15.62468 }, // St. Pölten Hbf
    ]);
    expect(chains[0]!.legs.map((l) => l.line)).toContain("130-01");
    expect(chains[0]!.legs.map((l) => l.line)).not.toContain("103-01");
  });

  test("Salzburg – Kufstein in 71 minutes: through Germany, not the Giselabahn", () => {
    const at = (h: number, m: number) => Date.UTC(2026, 11, 20, h, m);
    const stops = [
      { id: "8100002", lat: 47.81306, lon: 13.04586, dep: at(9, 39) }, // Salzburg Hbf
      { id: "8100001", lat: 47.58297, lon: 12.16573, arr: at(10, 50), dep: at(10, 51) }, // Kufstein
      { id: "8100099", lat: 47.49151, lon: 12.06062, arr: at(10, 59) }, // Wörgl Hbf
    ];
    const chains = routeStops(routing.lines, stops);
    expect(chains).toHaveLength(1);
    expect(chains[0]!.stops.map((s) => s.i)).toEqual([1, 2]);
    // without times: the only way in the data
    expect(
      routeStops(
        routing.lines,
        stops.map(({ id, lat, lon }) => ({ id, lat, lon })),
      )[0]!.legs[0]!.line,
    ).toBe("101-03");
  });

  test("a stop abroad breaks the route", () => {
    const chains = routeStops(routing.lines, [
      { id: "8000261", lat: 48.14, lon: 11.56 }, // München Hbf
      { id: "8100002", lat: 47.81296, lon: 13.04545 },
      { id: "8100044" },
    ]);
    expect(chains).toHaveLength(1);
    expect(chains[0]!.stops[0]!.i).toBe(1);
  });
});
