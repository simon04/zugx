import { describe, expect, it } from "vite-plus/test";
import type { Leg } from "@zugx/hafas";
import {
  changeTime,
  facilitiesOf,
  loadChangeTimes,
  neededChange,
  useChangeTimes,
} from "./station-infra.ts";

describe("minimum change times", () => {
  it("looks up the pair of tracks in either direction, without sections", () => {
    expect(changeTime([7, "2-3:3", "4-5:3"], "3", "2")).toBe(3);
    expect(changeTime([7, "2-3:3"], "2A-C", "3D-F")).toBe(3);
    expect(changeTime([7, "2-3:3"], "2", "4")).toBe(7);
  });

  it("falls back to the usual one, and to the shortest on the same track", () => {
    expect(changeTime([7, "2-3:3"], undefined, "4")).toBe(7);
    expect(changeTime([7, "2-3:3"], "4", "4")).toBe(3);
    expect(changeTime([3], "1", "1")).toBe(3);
  });

  it("reads the committed data", async () => {
    expect((await loadChangeTimes())["8100002"]?.[0]).toBeGreaterThan(3);
    expect((await facilitiesOf("8100002"))?.wheelchair).toBe("yes");
    expect(await facilitiesOf("8000261")).toBeUndefined();
  });

  it("judges a change by its station and platforms", async () => {
    const leg = (id: string, platform: string) =>
      ({
        origin: { id },
        destination: { id },
        arr: { platform },
        dep: { platform },
      }) as unknown as Leg;
    expect(neededChange(leg("8100002", "1"), leg("8100002", "4"))).toBe(5); // not loaded yet
    useChangeTimes();
    await loadChangeTimes();
    expect(neededChange(leg("8100002", "1"), leg("8100002", "4C-F"))).toBe(7);
    expect(neededChange(leg("8100002", "2"), leg("8100002", "3"))).toBe(3);
    expect(neededChange(leg("8100002", "2"), leg("8100003", "3"))).toBe(5);
    expect(neededChange(leg("8000261", "2"), leg("8000261", "3"))).toBe(5);
  });
});
