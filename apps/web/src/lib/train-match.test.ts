import type { TripMatch } from "@zugx/hafas";
import { describe, expect, it } from "vite-plus/test";
import { matchTrain } from "./train-match.ts";

const train = (name: string, category: string, product: string, from: string, nr: string) =>
  ({
    journeyId: `${name}|${from}`,
    line: { name, category, product, trainNumber: nr },
    origin: { id: from },
    destination: { id: from },
  }) as unknown as TripMatch;

/** a search in a country (UIC code); `through`: the trains that also stop there */
const search = (uic: string, results: Record<string, TripMatch[]>, through: TripMatch[] = []) => ({
  search: async (q: string) => {
    if (!results[q]) throw new Error("Too many results.");
    return results[q];
  },
  home: (m: TripMatch) => !!m.origin?.id.startsWith(uic),
  stopsAtHome: async (m: TripMatch) => through.includes(m),
});

describe("matchTrain", () => {
  const swiss = train("RE 37", "RE", "regional", "8503000", "4814");
  const german = train("RE3", "NRE", "regional", "8003693", "4814");
  const czech = train("Os 4814", "Os", "regional", "5400014", "4814");
  const re4814 = { "RE 4814": [swiss], "4814": [czech, swiss, german] };

  it("the country's train, also under HAFAS's other name", async () => {
    expect(await matchTrain("RE", "4814", search("80", re4814))).toEqual([german]);
    expect(await matchTrain("RE", "4814", search("85", re4814))).toEqual([swiss]);
  });
  it("none in the country: the one abroad", async () => {
    expect(await matchTrain("RE", "4814", search("81", re4814))).toEqual([swiss]);
  });
  it("a train crossing the country before another one of that number", async () => {
    const nj = train("NJ 402", "NJ", "night", "8503000", "402");
    const ice = train("ICE 402", "ICE", "highspeed", "8000105", "402");
    const r = { "NJ 402": [nj], "402": [nj, ice] };
    expect(await matchTrain("NJ", "402", search("80", r, [nj]))).toEqual([nj]);
    expect(await matchTrain("NJ", "402", search("80", r))).toEqual([ice]);
  });
  it("another category: the same level first, no buses", async () => {
    const tgd = train("TGD 5376", "TGD", "highspeed", "8700011", "5376");
    const ter = train("TER 5376", "TER", "regional", "8700011", "5376");
    const bus = train("Bus 5", "Bus", "bus", "8700011", "5376");
    const r = { "TGV 5376": [], "5376": [bus, ter, tgd] };
    expect(await matchTrain("TGV", "5376", search("87", r))).toEqual([tgd]);
    expect(await matchTrain("TT", "5376", search("87", { "TT 5376": [], "5376": [bus] }))).toEqual(
      [],
    );
  });
  it("the number alone is too much for HAFAS: what the name found", async () => {
    const ic = train("IC 42", "IC", "intercity", "8503000", "42");
    expect(await matchTrain("IC", "42", search("80", { "IC 42": [ic] }))).toEqual([ic]);
  });
});
