import type { Trip } from "@zugx/hafas";
import { describe, expect, test } from "vite-plus/test";
import {
  cancelledAt,
  freshChecks,
  missingTrains,
  plannedPosition,
  type PlannedTrip,
} from "./radar-ghosts.ts";

const trip: PlannedTrip = {
  name: "IC 756",
  cat: "IC",
  nr: "756",
  stops: [
    { id: "8103000", name: "Wien Hbf", lat: 48.18, lon: 16.38, arr: 384, dep: 384 },
    { id: "8100514", name: "Wien Meidling", lat: 48.17, lon: 16.33, arr: 389, dep: 391 },
    { name: "Wr.Neustadt Hbf", lat: 47.81, lon: 16.23, arr: 415, dep: 417 },
  ],
};
const box = { north: 49, south: 47, west: 16, east: 17 };
const run = (cancel: (i: number) => { arr?: boolean; dep?: boolean }) =>
  ({
    stopovers: ["Wien Hbf (Bahnsteige 3-12)", "Wien Meidling Bahnhof", "Wr.Neustadt Hbf"].map(
      (name, i) => {
        const c = cancel(i);
        return {
          stop: { id: i === 1 ? "8100514" : `x${i}`, name, type: "station" },
          arr: { planned: "", cancelled: c.arr },
          dep: { planned: "", cancelled: c.dep },
          cancelled: !!c.arr && !!c.dep,
        };
      },
    ),
  }) as unknown as Trip;

describe("cancelled trains on the radar", () => {
  test("planned position: between stops interpolated, standing at a stop", () => {
    const mid = plannedPosition(trip, 403)!;
    expect([mid.prev, mid.next]).toEqual([1, 2]);
    expect(mid.lat).toBeCloseTo((48.17 + 47.81) / 2, 2);
    expect(plannedPosition(trip, 390)).toMatchObject({ prev: 1, next: 1, lat: 48.17 });
    expect(plannedPosition(trip, 300)).toBeUndefined();
  });

  test("missing: planned in view, not live by number", () => {
    expect(missingTrains([trip], 403, box, new Set())).toHaveLength(1);
    expect(missingTrains([trip], 403, box, new Set(["IC 756"]))).toHaveLength(0);
    expect(missingTrains([trip], 403, { ...box, north: 47.5 }, new Set())).toHaveLength(0);
  });

  test("cancelled where it should be", () => {
    const pos = plannedPosition(trip, 403)!;
    expect(
      cancelledAt(
        run(() => ({ arr: true, dep: true })),
        pos,
      ),
    ).toBe(true);
    // ends early at Meidling: its departure there is cancelled
    expect(
      cancelledAt(
        run((i) => (i === 1 ? { dep: true } : i === 2 ? { arr: true, dep: true } : {})),
        pos,
      ),
    ).toBe(true);
    // cancelled later on, not on this stretch
    expect(
      cancelledAt(
        run(() => ({})),
        pos,
      ),
    ).toBe(false);
  });
});

describe("lookups kept in sessionStorage", () => {
  test("cancelled 10 min, running 5 min", () => {
    const t0 = 1_000_000;
    const checks = {
      "IC 756": { t: t0, jid: "j", cancelled: true, at: "1-2" },
      "RJX 162": { t: t0, cancelled: false, at: "3-4" },
    };
    expect(Object.keys(freshChecks(checks, t0 + 6 * 60_000))).toEqual(["IC 756"]);
    expect(freshChecks(checks, t0 + 11 * 60_000)).toEqual({});
  });
});
