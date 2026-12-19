import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { closeDb, importGtfs, openDb } from "gtfs";
import { afterAll, describe, expect, it } from "vite-plus/test";
import { importStopTimes, LineRecords } from "../src/stop-times.ts";

// BOM, CRLF, quoted fields (escaped quotes, a comma and a line break inside), whitespace around
// fields, a quote inside an unquoted field, an empty line, short times
const STOP_TIMES = [
  "﻿trip_id,arrival_time,departure_time,stop_id,stop_sequence,stop_headsign,pickup_type,drop_off_type,shape_dist_traveled",
  "t1,8:00:00,08:00:00,s1,1,,0,0,0",
  '"t1" , "08:05:00","8:6:0", s2 ,2,"Wien ""Hbf""",,1,1200.5',
  "",
  't1,08:10:00,08:10:00,s3,3,"a, b\nc",,,',
  't2,  ,09:00:00,s1,1,x"y,1,,   ',
  "t2,09:30:00,09:30:00,s2,2,,,,",
  "",
].join("\r\n");

const FEED: Record<string, string> = {
  "agency.txt":
    "agency_id,agency_name,agency_url,agency_timezone\na,A,https://example.org,Europe/Vienna\n",
  "stops.txt":
    "stop_id,stop_name,stop_lat,stop_lon\ns1,S1,48,16\ns2,S2,48.1,16.1\ns3,S3,48.2,16.2\n",
  "routes.txt": "route_id,agency_id,route_short_name,route_type\nr,a,R,2\n",
  "calendar.txt":
    "service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nc,1,1,1,1,1,0,0,20261213,20271211\n",
  "trips.txt": "route_id,service_id,trip_id\nr,c,t1\nr,c,t2\n",
  "stop_times.txt": STOP_TIMES,
};

const dir = mkdtempSync(join(tmpdir(), "zugx-stop-times-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** the stop_times rows and index definitions of a database */
function dump(path: string) {
  const db = openDb({ sqlitePath: path });
  const out = {
    rows: db.prepare(`select rowid, * from stop_times order by rowid`).all(),
    indexes: db
      .prepare(`select name, sql from sqlite_master where tbl_name = 'stop_times' order by name`)
      .all(),
  };
  closeDb(db);
  return out;
}

describe("importStopTimes", () => {
  it("fills stop_times as node-gtfs's importGtfs does", async () => {
    const feed = join(dir, "feed");
    rmSync(feed, { recursive: true, force: true });
    mkdirSync(feed);
    for (const [f, text] of Object.entries(FEED)) writeFileSync(join(feed, f), text);
    const logLevel = "silent" as const;
    const theirs = join(dir, "theirs.sqlite");
    await importGtfs({ sqlitePath: theirs, agencies: [{ path: feed }], logLevel });
    const ours = join(dir, "ours.sqlite");
    await importGtfs({
      sqlitePath: ours,
      agencies: [{ path: feed, exclude: ["stop_times"] }],
      logLevel,
    });
    const db = openDb({ sqlitePath: ours });
    expect(await importStopTimes(db, [feed], false)).toBe(5);
    closeDb(db);
    const a = dump(theirs);
    expect(a.rows).toHaveLength(5);
    expect(dump(ours)).toEqual(a);
  });
});

describe("LineRecords", () => {
  it("gives the same records however the text is split into chunks", () => {
    const parse = (chunks: string[]) => {
      const out: string[][] = [];
      const r = new LineRecords((f) => out.push(f));
      chunks.forEach((c, i) => r.push(c, i === chunks.length - 1));
      return out;
    };
    const whole = parse([STOP_TIMES]);
    expect(whole).toHaveLength(6);
    expect(whole[2]).toEqual([
      "t1",
      "08:05:00",
      "8:6:0",
      "s2",
      "2",
      'Wien "Hbf"',
      "",
      "1",
      "1200.5",
    ]);
    expect(whole[3]![5]).toBe("a, b\nc");
    expect(whole[4]![5]).toBe('x"y');
    for (let i = 0; i <= STOP_TIMES.length; i++)
      for (const j of [i, i + 1, i + 7])
        expect(
          parse([STOP_TIMES.slice(0, i), STOP_TIMES.slice(i, j), STOP_TIMES.slice(j)]),
        ).toEqual(whole);
  });
});
