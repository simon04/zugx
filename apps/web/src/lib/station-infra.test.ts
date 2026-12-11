import { describe, expect, it } from "vite-plus/test";
import { changeTime, facilitiesOf, loadChangeTimes } from "./station-infra.ts";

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
});
