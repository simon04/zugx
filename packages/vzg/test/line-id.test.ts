import { describe, expect, it } from "vite-plus/test";
import { lineId } from "../src/types.ts";

describe("lineId", () => {
  it("keeps national numbers", () => {
    expect(lineId("101 01")).toBe("101-01");
    expect(lineId("26")).toBe("26");
  });
  it("spells out letters without a decomposition of their own", () => {
    expect(lineId("Østfoldbanen")).toBe("oestfoldbanen");
    expect(lineId("Frederiksværkbanen")).toBe("frederiksvaerkbanen");
    expect(lineId("Hanko–Hyvinkää")).toBe("hanko-hyvinkaeae");
    expect(lineId("Gjøvikbanen")).toBe("gjoevikbanen");
  });
});
