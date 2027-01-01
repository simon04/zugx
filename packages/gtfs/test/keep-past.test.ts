import { describe, expect, it } from "vite-plus/test";
import { keepPast, type Gtfs } from "../src/keep-past.ts";

/** a feed of trips: [id, number, departure, days, block] */
const feed = (...trips: [string, string, string, string[], string?][]): Gtfs => ({
  trips: {
    header: ["route_id", "service_id", "trip_id", "trip_headsign", "block_id"],
    rows: trips.map(([id, nr, , , b], i) => ["R", `s${i}`, `X${nr}:TER:${id}`, nr, b ?? `${i}`]),
  },
  stop_times: {
    header: ["trip_id", "arrival_time", "departure_time", "stop_id"],
    rows: trips.flatMap(([id, nr, dep]) => [
      [`X${nr}:TER:${id}`, dep, dep, "A"],
      [`X${nr}:TER:${id}`, "12:00:00", "12:00:00", "B"],
    ]),
  },
  calendar_dates: {
    header: ["service_id", "date", "exception_type"],
    rows: trips.flatMap(([, , , days], i) => days.map((d) => [`s${i}`, d, "1"])),
  },
  stops: { header: ["stop_id"], rows: [["A"], ["B"]] },
});
/** "id departure: days" per trip */
const list = (g: Gtfs) =>
  g.trips!.rows.map((t) => {
    const dep = g.stop_times!.rows.find((r) => r[0] === t[2])![1];
    const days = g.calendar_dates!.rows.filter((r) => r[0] === t[1]).map((r) => r[1]);
    return `${t[2]} ${dep}: ${days.join(" ")}`;
  });

describe("keepPast", () => {
  const old = feed(
    ["a", "1", "10:00:00", ["20261222", "20261226"]],
    ["b", "2", "11:00:00", ["20261222", "20261227"]],
    ["c", "3", "09:00:00", ["20261227"]],
  );

  it("keeps the days before, and the id of a trip that is still there", () => {
    const g = keepPast(old, feed(["z", "1", "10:00:00", ["20261226", "20261227"], "77"]));
    expect(list(g)).toEqual([
      "X1:TER:a 10:00:00: 20261222 20261226 20261227",
      "X2:TER:b 11:00:00: 20261222",
    ]);
    expect(g.trips!.rows.map((r) => r[4])).toEqual(["", ""]);
  });
  it("a retimed trip is a new one from then on, also with its id of before", () => {
    const g = keepPast(old, feed(["a", "1", "10:05:00", ["20261226"]]));
    expect(list(g)).toEqual([
      "X1:TER:a 10:00:00: 20261222",
      "X2:TER:b 11:00:00: 20261222",
      "X1:TER:a+ 10:05:00: 20261226",
    ]);
  });
  it("the same version again changes nothing", () => {
    const g = keepPast(old, old);
    expect(list(g)).toEqual(list(old));
    expect(keepPast(g, old)).toEqual(g);
  });
  it("a few days more at the end wait until it is four weeks", () => {
    const more = (d: string) =>
      feed(
        ["a", "1", "10:00:00", ["20261226", d]],
        ["b", "2", "11:00:00", ["20261227"]],
        ["c", "3", "09:00:00", ["20261227"]],
        ["n", "4", "08:00:00", [d]],
      );
    expect(list(keepPast(old, more("20270123")))).toEqual(list(old));
    expect(list(keepPast(old, more("20270124")))).toEqual([
      "X1:TER:a 10:00:00: 20261222 20261226 20270124",
      ...list(old).slice(1),
      "X4:TER:n 08:00:00: 20270124",
    ]);
  });
  it("keepEnd: no new days at the end, however many", () => {
    const next = feed(
      ["a", "1", "10:00:00", ["20261226", "20270301"]],
      ["b", "2", "11:00:00", ["20261227"]],
      ["c", "3", "09:00:00", ["20261227"]],
      ["n", "4", "08:00:00", ["20270301"]],
    );
    expect(list(keepPast(old, next, { keepEnd: true }))).toEqual(list(old));
  });
  it("minutes: a small move stays as before, also over several versions", () => {
    const at = (t: string) => feed(["z", "1", t, ["20261226"]]);
    const before = feed(["a", "1", "10:00:00", ["20261222", "20261226"]]);
    const first = keepPast(before, at("10:01:00"), { minutes: 1 });
    expect(list(first)).toEqual(list(before));
    expect(list(keepPast(first, at("10:02:00"), { minutes: 1 }))).toEqual([
      "X1:TER:a 10:00:00: 20261222",
      "X1:TER:z 10:02:00: 20261226",
    ]);
  });
  it("drops the timetable year before", () => {
    const g = keepPast(
      feed(["a", "1", "10:00:00", ["20261212", "20261213"]]),
      feed(["a", "1", "10:00:00", ["20261214"]]),
    );
    expect(list(g)).toEqual(["X1:TER:a 10:00:00: 20261213 20261214"]);
  });
  it("refuses blocks of several trips and other columns", () => {
    const blocks = feed(
      ["a", "1", "10:00:00", ["20261226"], "9"],
      ["b", "2", "11:00:00", ["20261226"], "9"],
    );
    expect(() => keepPast(old, blocks)).toThrow(/blocks/);
    const other = structuredClone(old);
    other.trips!.header.push("shape_id");
    expect(() => keepPast(old, other)).toThrow(/columns/);
  });
});
