// stop_times.txt into node-gtfs's stop_times table, as its importGtfs would fill it, only faster
// (node-gtfs's CSV parsing takes most of a db:build: Germany's 2.5 million stop times, 13 of
// 16 s). Read like node-gtfs's csv-parse options (header row, BOM, whitespace around fields
// trimmed, not inside quotes, quotes in unquoted fields kept, empty lines skipped), each value
// normalised like its normalizeGtfsRecord (empty → null, times zero-padded); SQLite converts the
// texts by column type and computes the *_timestamp columns, as for node-gtfs's own inserts.
// The table's single-column indexes are made afterwards as node-gtfs does: partial (`where … is
// not null`) for columns filled in at most 10 % of the rows.
import { createReadStream, statSync } from "node:fs";
import { join } from "node:path";
import { streamZip } from "@zugx/gtfs";
import type { Db } from "./query.ts";

const FILE = "stop_times.txt";
/** node-gtfs's SPARSE_COLUMN_MAX_DENSITY */
const SPARSE = 0.1;

/** loads the feed's (zip or directory) stop_times.txt; returns the number of rows read */
async function loadStopTimes(db: Db, feed: string, orIgnore: boolean): Promise<number> {
  type Col = { name: string; type: string; notnull: number; dflt_value: unknown; hidden: number };
  const cols = (db.prepare(`pragma table_xinfo("stop_times")`).all() as Col[]).filter(
    (c) => c.hidden === 0,
  );
  // node-gtfs puts a column's default into the table definition; stop_times has none
  for (const c of cols)
    if (
      c.dflt_value !== null ||
      !["text", "time", "integer", "real"].includes(c.type.toLowerCase())
    )
      throw new Error(
        `stop_times.${c.name}: unexpected column (${c.type}, ${String(c.dflt_value)})`,
      );
  // the file's columns (the others stay null), several rows per statement
  let use: { name: string; at: number; time: boolean; required: boolean }[] | undefined;
  /** a required column the file lacks (node-gtfs: an error at the first row) */
  let missing: string | undefined;
  const PER = 64;
  type Stmt = { run(params: unknown[]): unknown };
  let insertOne: Stmt | undefined;
  let insertMany: Stmt | undefined;
  let line = 0;
  let vals: (string | null)[] = [];
  const flush = db.transaction((all: (string | null)[]) => {
    const w = use!.length;
    let k = 0;
    for (; k + PER * w <= all.length; k += PER * w) insertMany!.run(all.slice(k, k + PER * w));
    for (; k < all.length; k += w) insertOne!.run(all.slice(k, k + w));
  });
  const onRow = (fields: string[]) => {
    line++;
    if (!use) {
      missing = cols.find((c) => c.notnull === 1 && !fields.includes(c.name))?.name;
      use = cols
        .map((c) => ({
          name: c.name,
          at: fields.indexOf(c.name),
          time: c.type.toLowerCase() === "time",
          required: c.notnull === 1,
        }))
        .filter((c) => c.at >= 0);
      const names = use.map((c) => `"${c.name}"`).join(", ");
      const one = `(${use.map(() => "?").join(", ")})`;
      const head = `insert ${orIgnore ? "or ignore " : ""}into "stop_times" (${names}) values `;
      insertOne = db.prepare(head + one) as Stmt;
      insertMany = db.prepare(head + Array.from({ length: PER }, () => one).join(", ")) as Stmt;
      return;
    }
    if (missing)
      throw new Error(`Missing required value in ${FILE} for ${missing} on line ${line}.`);
    for (const c of use) {
      const v = fields[c.at];
      if (v === undefined || v === "") {
        if (c.required)
          throw new Error(`Missing required value in ${FILE} for ${c.name} on line ${line}.`);
        vals.push(null);
      } else vals.push(c.time ? padTime(v) : v);
    }
    if (vals.length >= 1 << 20) {
      flush(vals);
      vals = [];
    }
  };
  const reader = new LineRecords(onRow);
  const decoder = new TextDecoder();
  const data = (b: Uint8Array) => reader.push(decoder.decode(b, { stream: true }));
  const end = () => reader.push(decoder.decode(), true);
  if (statSync(feed).isDirectory()) {
    for await (const b of createReadStream(join(feed, FILE), { highWaterMark: 1 << 20 }))
      data(b as Buffer);
    end();
  } else await streamZip(feed, (name) => (name === FILE ? { data, end } : undefined));
  if (use) flush(vals);
  return Math.max(0, line - 1);
}

/** node-gtfs's padLeadingZeros */
function padTime(time: string): string | null {
  // "hh:mm:ss" stays as it is
  if (time.length === 8 && time[2] === ":" && time[5] === ":" && /^\d\d:\d\d:\d\d$/.test(time))
    return time;
  const split = time.split(":").map((d) => String(Number(d)).padStart(2, "0"));
  return split.length === 3 ? split.join(":") : null;
}

/**
 * the feeds' stop_times.txt into the table (`orIgnore`: keep the first of rows with the same
 * key); its indexes made again afterwards, as node-gtfs does (see the header)
 */
export async function importStopTimes(db: Db, feeds: string[], orIgnore: boolean): Promise<number> {
  const indexes = (
    db
      .prepare(
        `select name, sql from sqlite_master where type = 'index' and tbl_name = 'stop_times' and sql is not null order by rowid`,
      )
      .all() as { name: string; sql: string }[]
  ).map(({ name, sql }) => ({
    sql: sql.replace(/ WHERE .*$/s, ""),
    cols: (db.prepare(`pragma index_info("${name}")`).all() as { name: string }[]).map(
      (c) => c.name,
    ),
    name,
  }));
  for (const { name } of indexes) db.prepare(`drop index "${name}"`).run();
  let rows = 0;
  for (const f of feeds) rows += await loadStopTimes(db, f, orIgnore);
  const n = (db.prepare(`select count(*) n from "stop_times"`).get() as { n: number }).n;
  for (const { sql, cols } of indexes) {
    let s = sql;
    if (cols.length === 1 && n > 0) {
      const c = cols[0]!;
      const filled = (db.prepare(`select count("${c}") n from "stop_times"`).get() as { n: number })
        .n;
      if (filled / n <= SPARSE) s += ` WHERE "${c}" IS NOT NULL`;
    }
    db.prepare(s).run();
  }
  return rows;
}

const TRIM = /^\s+|\s+$/g;
/** a field without the whitespace around it (the regular expression only where an end may have some) */
function trim(f: string): string {
  const a = f.charCodeAt(0);
  const b = f.charCodeAt(f.length - 1);
  return a <= 32 || a >= 0x80 || b <= 32 || b >= 0x80 ? f.replace(TRIM, "") : f;
}

/**
 * CSV records line by line (fields trimmed, as csv-parse's `trim`): a line without quotes is
 * split at commas; one with quotes is parsed field by field, a quoted field may span lines
 */
export class LineRecords {
  private rest = "";
  private first = true;
  constructor(private readonly onRow: (fields: string[]) => void) {}

  push(text: string, last = false): void {
    let s = this.rest + text;
    if (this.first && s.length) {
      this.first = false;
      if (s.charCodeAt(0) === 0xfeff) s = s.slice(1);
    }
    let pos = 0;
    const n = s.length;
    while (pos < n) {
      let nl = s.indexOf("\n", pos);
      if (nl < 0) {
        if (!last) break;
        nl = n;
      }
      // (quotes looked for in the line, not in the rest of the chunk: that costs its length per line)
      const l = s.charCodeAt(nl - 1) === 13 ? s.slice(pos, nl - 1) : s.slice(pos, nl);
      if (!l.includes('"')) {
        pos = nl + 1;
        if (!l.length) continue;
        const fields = l.split(",");
        for (let i = 0; i < fields.length; i++) fields[i] = trim(fields[i]!);
        this.onRow(fields);
        continue;
      }
      const end = this.quoted(s, pos, last);
      if (end < 0) break; // a quoted field runs on into the next chunk
      pos = end;
    }
    this.rest = pos < n ? s.slice(pos) : "";
  }

  /** the record from `pos` (it has quotes); returns where the next one starts, -1 if incomplete */
  private quoted(s: string, pos: number, last: boolean): number {
    const n = s.length;
    const fields: string[] = [];
    let i = pos;
    for (;;) {
      // leading whitespace (not the line end)
      while (i < n && s[i] !== "\n" && s[i] !== "," && /\s/.test(s[i]!)) i++;
      if (s[i] === '"') {
        let v = "";
        let j = i + 1;
        for (;;) {
          const k = s.indexOf('"', j);
          if (k < 0) {
            if (!last) return -1;
            throw new Error(`${FILE}: unclosed quote`);
          }
          if (k + 1 >= n && !last) return -1;
          v += s.slice(j, k);
          if (s[k + 1] === '"') {
            v += '"';
            j = k + 2;
          } else {
            i = k + 1;
            break;
          }
        }
        while (i < n && s[i] !== "\n" && s[i] !== "," && /\s/.test(s[i]!)) i++;
        if (i < n && s[i] !== "," && s[i] !== "\n")
          throw new Error(`${FILE}: characters after a closing quote`);
        fields.push(v);
      } else {
        let j = i;
        while (j < n && s[j] !== "," && s[j] !== "\n") j++;
        fields.push(trim(s.slice(i, j)));
        i = j;
      }
      if (i >= n) {
        if (!last) return -1;
        break;
      }
      if (s[i] === "\n") {
        i++;
        break;
      }
      i++; // ","
    }
    this.onRow(fields);
    return i;
  }
}
