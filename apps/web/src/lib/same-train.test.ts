import type { Trip, TripMatch } from "@zugx/hafas";
import type { TrainEntry } from "@zugx/trains";
import { describe, expect, it } from "vite-plus/test";
import { candidates, entriesOf, likeness, sameRun } from "./same-train.ts";

const ZONE = "Europe/Vienna";
const nowhere = () => undefined;
const entry = (x: Partial<TrainEntry>) =>
  ({ op: "oebb", cat: "EN", nr: "427", stops: [], via: [], days: "/w==", ...x }) as TrainEntry;
/** stops as [id, "MM-DDTHH:MM"] */
const trip = (...stops: [string, string][]) =>
  ({
    line: { category: "IC" },
    stopovers: stops.map(([id, t]) => {
      const planned = `2027-${t}:00+01:00`;
      return { stop: { id, name: id }, arr: { planned }, dep: { planned } };
    }),
  }) as unknown as Trip;

// EN 427 "Chopin": the timetable has it from the border, of the day it starts in Warszawa
const en427 = entry({
  from: ["5400202", "04:20", 1],
  to: ["8000298", "08:26", 1],
  stops: ["8103000", "8100013"],
});

describe("likeness", () => {
  const chopin = trip(
    ["5100172", "03-19T19:00"],
    ["5400202", "03-20T04:20"],
    ["8103000", "03-20T05:30"],
    ["8100013", "03-20T07:00"],
    ["8000298", "03-20T08:26"],
    ["8000261", "03-20T11:50"],
  );
  it("the same run, longer in HAFAS", () => {
    expect(likeness(en427, "2027-03-19", ZONE, chopin, nowhere)).toEqual({
      shared: 4,
      off: 0,
      days: 0,
    });
  });
  it("the run of another day", () => {
    expect(likeness(en427, "2027-03-20", ZONE, chopin, nowhere)?.days).toBe(-1);
  });
  it("not the tram of that number, nor the opposite direction", () => {
    const tram = trip(["8100150", "03-19T11:15"], ["8100151", "03-19T11:33"]);
    expect(likeness(en427, "2027-03-19", ZONE, tram, nowhere)).toBeUndefined();
    const back = trip(["8000298", "03-20T04:20"], ["5400202", "03-20T08:26"]);
    expect(likeness(en427, "2027-03-19", ZONE, back, nowhere)).toBeUndefined();
  });
  it("two stations in common at another time: another train", () => {
    const later = trip(["8103000", "03-20T15:30"], ["8000298", "03-20T18:26"]);
    expect(likeness(en427, "2027-03-19", ZONE, later, nowhere)).toBeUndefined();
  });
  it("cut short on the day: with the same category only", () => {
    const r = entry({ cat: "R", from: ["1", "07:00"], to: ["9", "09:00"], stops: ["2", "3", "4"] });
    const short = trip(["2", "03-19T07:20"], ["3", "03-19T07:30"], ["4", "03-19T07:40"]);
    expect(likeness(r, "2027-03-19", ZONE, short, nowhere)).toBeUndefined();
    short.line.category = "R";
    expect(likeness(r, "2027-03-19", ZONE, short, nowhere)?.shared).toBe(3);
  });
  it("a station under another id at the same place", () => {
    const t = trip(["1", "03-20T04:20"], ["8000298", "03-20T08:26"]);
    Object.assign(t.stopovers[0]!.stop, { lat: 48.754, lon: 16.892 });
    const at = (id: string) => (id === "5400202" ? { lat: 48.753, lon: 16.891 } : undefined);
    expect(likeness(en427, "2027-03-19", ZONE, t, at)?.shared).toBe(2);
  });
});

it("sameRun: without the number only at the same times", () => {
  const ter = entry({ from: ["1", "11:06"], to: ["3", "12:03"], stops: ["2"] });
  const ok = (t: Trip) =>
    sameRun(ter, "2027-01-14", ZONE, t, { shared: 3, off: 0, days: 0 }, nowhere);
  expect(ok(trip(["1", "01-14T11:06"], ["2", "01-14T11:30"], ["3", "01-14T12:03"]))).toBe(true);
  expect(ok(trip(["1", "01-14T11:06"], ["2", "01-14T11:30"], ["3", "01-14T12:15"]))).toBe(false);
});

it("entriesOf: the one that runs on the day and calls at the stations", () => {
  const berlin = entry({ cat: "S", nr: "7039", from: ["1", "05:00"], to: ["2", "06:00"] });
  const munich = entry({ cat: "S", nr: "7039", from: ["3", "05:00"], to: ["4", "06:00"] });
  const never = entry({
    cat: "S",
    nr: "7039",
    from: ["3", "07:00"],
    to: ["4", "08:00"],
    days: "AA==",
  });
  const idx = { begin: "2026-12-13", trains: [berlin, never, munich] };
  const of = (at?: string[]) => entriesOf(idx, "s", "7039", "2026-12-15", at);
  expect(of()).toEqual([berlin, munich]);
  expect(of(["3", "4"])).toEqual([munich]);
  expect(of(["9"])).toEqual([berlin, munich]);
});

it("candidates: no buses, the category first", () => {
  const m = (name: string, category: string, product: string) =>
    ({ journeyId: name, line: { name, category, product, trainNumber: "427" } }) as TripMatch;
  const [bus, ic, en] = [
    m("Bus", "Bus", "bus"),
    m("IC", "IC", "intercity"),
    m("EN", "EN", "night"),
  ];
  expect(candidates([bus, ic, en, en], "EN", "427", () => false)).toEqual([en, ic]);
});
