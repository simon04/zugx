import { describe, expect, it } from "vite-plus/test";
import { sheetLabel } from "./sheets.ts";

describe("sheetLabel", () => {
  it.each([
    ["300", "300"],
    ["de-960", "960"],
    ["de-200.15", "200.15"],
    ["hr-m101", "M101"],
    ["stubaitalbahn", "Stub."],
    ["badner-bahn", "Badn."],
    ["gkb-wies", "GKB"],
    ["weiz", "Weiz"],
    ["ee-tartu", "Tartu"],
  ])("%s → %s", (id, label) => expect(sheetLabel(id)).toBe(label));
});
