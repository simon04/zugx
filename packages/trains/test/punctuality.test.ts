import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fromToml } from "@zugx/toml";
import { describe, expect, it } from "vite-plus/test";
import type { PunctualityFile } from "../src/index.ts";
import { delayOf, MIN_RUNS, Punctuality, summarize, yearOf, type Run } from "../src/punctuality.ts";

const run = (o: Partial<Run> = {}): Run => ({
  nr: "113",
  day: "2026-01-05",
  arrPlanned: "2026-01-05T18:00:00+0100",
  arrActual: "2026-01-05T18:03:30+0100",
  depActual: "2026-01-05T12:00:00+0100",
  ...o,
});
const day = (i: number) => Temporal.PlainDate.from("2025-12-14").add({ days: i }).toString();

describe("punctuality", () => {
  it("computes the delay, also across the clock change", () => {
    expect(delayOf(run())).toBe(3.5);
    expect(
      delayOf(
        run({ arrPlanned: "2026-03-29T01:59:00+0100", arrActual: "2026-03-29T03:01:00+0200" }),
      ),
    ).toBe(2);
    expect(delayOf(run({ arrActual: "" }))).toBeUndefined();
    // an actual time of the day before
    expect(delayOf(run({ arrActual: "2026-01-04T18:03:30+0100" }))).toBeUndefined();
  });

  it("puts days into timetable years", () => {
    expect(yearOf("2025-12-13")).toBe(2025);
    expect(yearOf("2025-12-14")).toBe(2026);
    expect(yearOf("2026-12-12")).toBe(2026);
    expect(yearOf("2026-12-13")).toBe(2027);
  });

  it("summarizes a train's runs", () => {
    const delays = [...Array(18).fill(2), 5.4, 5.5, 60, 90, -0.4, -0.4];
    expect(summarize(delays, 3)).toEqual([
      24,
      88,
      2,
      6,
      3,
      // -0.4 twice, 2 min 18 times, 5.4, 5.5, 60, 90
      [8, 8, 8, 83, 83, 83, 92, 92, 92, 92, 92, 92, 92, 92, 92, 92, 92, 92, 96, 100],
    ]);
    expect(Object.is(summarize(Array(MIN_RUNS).fill(-0.4), 0)![2], 0)).toBe(true);
    expect(summarize(Array(MIN_RUNS - 1).fill(0), 0)).toBeUndefined();
  });

  it("counts each run once and leaves out years with few days", () => {
    const p = new Punctuality();
    for (let i = -5; i < 40; i++) {
      p.add(run({ day: day(i) }));
      p.add(run({ day: day(i) }));
    }
    p.add(run({ day: day(40), arrActual: "", depActual: "" }));
    const files = p.files();
    expect(files.map((f) => [f.year, f.from, f.days])).toEqual([[2026, "2025-12-14", 41]]);
    expect(files[0]!.trains["113"]).toEqual([40, 100, 4, 4, 1, [0, 0, 0, 0, 100]]);
    expect(files[0]!.all).toEqual(files[0]!.trains["113"]);
  });
});

const dir = join(import.meta.dirname, "..", "data");
describe.each(readdirSync(dir).filter((f) => /^punctuality-\d{4}\.toml$/.test(f)))("%s", (file) => {
  const f = fromToml<PunctualityFile>(readFileSync(join(dir, file), "utf8"));
  it("has plausible rows", () => {
    expect(file).toBe(`punctuality-${f.year}.toml`);
    expect(yearOf(f.from)).toBe(f.year);
    expect(yearOf(f.to)).toBe(f.year);
    const bad = Object.entries(f.trains).filter(
      ([nr, [n, share, median, p90, cancelled, dist]]) =>
        !/^\d+$/.test(nr) ||
        n < MIN_RUNS ||
        n + cancelled > f.days ||
        share > 100 ||
        p90 < median ||
        dist.some((x, i) => x < (dist[i - 1] ?? 0) || x > 100) ||
        share < dist[Math.min(5, dist.length - 1)]! ||
        share > (dist[6] ?? 100),
    );
    expect(bad).toEqual([]);
    expect(Object.keys(f.trains).length).toBeGreaterThan(5000);
  });
});
