import { describe, expect, it } from "vite-plus/test";
import { pickedSheets, sheetLabel } from "./sheets.ts";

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

describe("pickedSheets", () => {
  const sheets = [
    { id: "501", oebb: "501" },
    { id: "koralm", oebb: "501" },
    { id: "slb-a", oebb: "210" },
    { id: "slb-b", oebb: "210" },
    { id: "badner-bahn" },
    { id: "de-960" },
  ];
  it.each([
    [["501"], ["501"]],
    [["koralm"], ["koralm"]],
    [["210"], ["slb-a", "slb-b"]],
    [
      ["badner-bahn", "960"],
      ["badner-bahn", "de-960"],
    ],
    [["-"], []],
  ])("%j → %j", (entries, ids) => expect([...pickedSheets(sheets, entries)]).toEqual(ids));
});
