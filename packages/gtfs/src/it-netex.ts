// Italy: the operators' static timetables on the national access point (NAP CCISS, NeTEx Italian
// profile, Livello 1; free reuse naming the source, confirmed by the NAP 2026-12-07, see
// docs/europe-rail-data.md) → one GTFS directory, imported by db:build like a feed.
//
//   vp run gtfs:it -- <out dir> <trenitalia.xml> [italo.xml]
//
// The files are big (Trenitalia: 480 MB unpacked), so they are read as a stream, element by
// element: ScheduledStopPoint (name, position), Line (the category: "Frecciarossa" → FR),
// ServiceLink (track distance and geometry between two stops), ServiceJourneyPattern (the stops
// in order, boarding/alighting, the links), UicOperatingPeriod + DayTypeAssignment (running days:
// a bit per day from FromDate), ServiceJourney (number, pattern, passing times with day offsets).
//
// Trenitalia: the number is the journey's Name; stop keys are the numeric codes after the last
// ":" (the same stop appears as "railTRENITALIA:…" and "otherTRENITALIA:…"); shapes and
// shape_dist_traveled come from the service links. Buses ("Autobus") are left out.
// Italo: the number is in the Line name ("9907_#1"). Lines with two numbers are connection offers
// (a train and an Italobus, "1012_9946": Sorrento → Napoli Afragola by bus, then train 9946; or
// two trains, "8134_8918") whose trains also run as journeys of their own: left out. Stops are
// matched to Trenitalia's within 500 m, so a station is one stop for both. No distances or shapes.
import { createReadStream, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { StringDecoder } from "node:string_decoder";

const [outDir, ...inputs] = process.argv.slice(2).filter((a) => a !== "--");
if (!outDir || !inputs.length) {
  console.error("usage: vp run gtfs:it -- <out dir> <trenitalia.xml> [italo.xml]");
  process.exit(1);
}

/** Trenitalia's categories by the Line name */
const CATEGORY: Record<string, string> = {
  Frecciarossa: "FR",
  Frecciargento: "FA",
  Frecciabianca: "FB",
  Intercity: "IC",
  InterCityNotte: "ICN",
  Eurocity: "EC",
  Euronight: "EN",
  Espresso: "EXP",
  "Regionale Veloce": "RV",
  Regionale: "R",
  Metropolitano: "MET",
  sfm: "SFM",
};

const TAGS = [
  "ScheduledStopPoint",
  "Line",
  "ServiceLink",
  "ServiceJourneyPattern",
  "UicOperatingPeriod",
  "DayTypeAssignment",
  "ServiceJourney",
] as const;
type Tag = (typeof TAGS)[number];
const START = new RegExp(`<(${TAGS.join("|")})[\\s>]`, "g");

/** calls `on` with every complete element of the TAGS, streaming (the same tag never nests) */
async function scan(file: string, on: (tag: Tag, xml: string) => void): Promise<void> {
  const dec = new StringDecoder("utf8");
  let buf = "";
  for await (const chunk of createReadStream(file, { highWaterMark: 1 << 22 })) {
    buf += dec.write(chunk as Buffer);
    let keep = Math.max(0, buf.length - 64);
    START.lastIndex = 0;
    for (let m = START.exec(buf); m; m = START.exec(buf)) {
      const tag = m[1] as Tag;
      const end = buf.indexOf(`</${tag}>`, m.index);
      if (end < 0) {
        keep = m.index;
        break;
      }
      on(tag, buf.slice(m.index, end));
      START.lastIndex = end;
      keep = end;
    }
    buf = buf.slice(keep);
  }
}

/** an element's text (plain or CDATA: "<![CDATA[CASTELLO D'ANNONE]]>") */
const text = (xml: string, el: string) => {
  const m = new RegExp(`<${el}>(?:<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>|([^<]*))</${el}>`).exec(xml);
  return (m?.[1] ?? m?.[2] ?? "").trim();
};
const attr = (xml: string, name: string) => new RegExp(`\\b${name}="([^"]*)"`).exec(xml)?.[1] ?? "";
const refs = (xml: string, el: string) =>
  [...xml.matchAll(new RegExp(`<${el}\\b[^>]*\\bref="([^"]*)"`, "g"))].map((m) => m[1]!);
const unescape = (s: string) =>
  s
    .replaceAll("&apos;", "'")
    .replaceAll("&quot;", '"')
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
/** the last part of a NeTEx id ("IT::ScheduledStopPoint:railTRENITALIA:830001003" → "830001003") */
const key = (id: string) => id.slice(id.lastIndexOf(":") + 1);

/** "CATANIA CENTRALE" → "Catania Centrale" (names in capitals only; others are kept) */
function nameCase(s: string): string {
  s = unescape(s).replaceAll("`", "'").replace(/\s+/g, " ").trim();
  if (s !== s.toUpperCase()) return s;
  return s
    .toLowerCase()
    .replace(/(^|[\s\-'(./])(\p{L})/gu, (_, p: string, c: string) => p + c.toUpperCase())
    .replace(/ (D|Dell|All|Sull)'/g, (w) => w.toLowerCase())
    .replace(/\b(Di|Del|Della|Dei|Delle|Da|In|Sul|Sulla|E)\b/g, (w, _1, i: number) =>
      i ? w.toLowerCase() : w,
    );
}

const hhmm = (t: string, offset: number) => {
  const [h, m, s] = t.split(":").map(Number) as [number, number, number];
  const hh = h + 24 * offset;
  return `${String(hh).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s || 0).padStart(2, "0")}`;
};
const csv = (rows: (string | number)[][]) =>
  `${rows
    .map((r) =>
      r
        .map((v) => (/[",\n]/.test(String(v)) ? `"${String(v).replaceAll('"', '""')}"` : v))
        .join(","),
    )
    .join("\n")}\n`;

const haversine = (a: [number, number], b: [number, number]) => {
  const r = Math.PI / 180;
  const dLat = (b[0] - a[0]) * r;
  const dLon = (b[1] - a[1]) * r;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
};

// ---- output tables
const stops = new Map<string, { name: string; lat: number; lon: number }>();
const usedStops = new Set<string>();
const routes = new Map<string, [string, string, string, number]>(); // id → agency, short, long, type
const trips: (string | number)[][] = [];
const stopTimes: (string | number)[][] = [];
const shapes: (string | number)[][] = [];
/** the links whose geometry strays from their two stops (see straySegment), drawn straight */
let strayLinks = 0;
/**
 * a link's geometry strays: a point lies further than half the stops' distance (and 5 km) off
 * the straight line between its first and last point. Some of Trenitalia's links carry another
 * stretch's points (IC 558, Brancaleone → Melito di Porto Salvo: points near Siderno and Locri,
 * 35 km away), which would put the train on another line
 */
function straySegment(pts: [number, number][]): boolean {
  if (pts.length < 3) return false;
  const a = pts[0]!;
  const b = pts.at(-1)!;
  // local plane, km
  const kx = 111.32 * Math.cos((a[0] * Math.PI) / 180);
  const xy = (p: [number, number]) => [(p[1] - a[1]) * kx, (p[0] - a[0]) * 110.57] as const;
  const [bx, by] = xy(b);
  const len2 = bx * bx + by * by;
  const limit = Math.max(5, Math.sqrt(len2) / 2);
  return pts.some((p) => {
    const [px, py] = xy(p);
    const t = len2 ? Math.min(1, Math.max(0, (px * bx + py * by) / len2)) : 0;
    return Math.hypot(px - t * bx, py - t * by) > limit;
  });
}
const services = new Map<string, string>(); // day list → service id
const calDates: string[][] = [];

function serviceOf(days: string[]): string {
  const k = days.join(",");
  let id = services.get(k);
  if (!id) {
    id = `s${services.size + 1}`;
    services.set(k, id);
    for (const d of days) calDates.push([id, d, "1"]);
  }
  return id;
}

/** days of an operating period: FromDate plus one bit per day */
function periodDays(xml: string): string[] {
  const from = Temporal.PlainDate.from(text(xml, "FromDate").slice(0, 10));
  const bits = text(xml, "ValidDayBits");
  const out: string[] = [];
  for (let i = 0; i < bits.length; i++)
    if (bits[i] === "1") out.push(from.add({ days: i }).toString().replaceAll("-", ""));
  return out;
}

interface Point {
  order: number;
  id: string;
  stop: string;
  link?: string;
  board: boolean;
  alight: boolean;
}

/** one operator's file → the tables above */
async function convert(file: string) {
  const isItalo = /italo/i.test(file);
  const agency = isItalo ? "ITALO" : "TRENITALIA";
  const own = new Map<string, { name: string; lat: number; lon: number }>();
  const lines = new Map<string, { cat: string; numbers: string[] }>();
  const links = new Map<string, { dist: number; coords: string }>();
  const patterns = new Map<string, { line: string; points: Point[] }>();
  const periods = new Map<string, string[]>();
  const dayTypes = new Map<string, string[]>();
  let nJourneys = 0;
  let nSkipped = 0;

  await scan(file, (tag, xml) => {
    switch (tag) {
      case "ScheduledStopPoint": {
        const lat = Number(text(xml, "Latitude"));
        const lon = Number(text(xml, "Longitude"));
        if (lat && lon) own.set(key(attr(xml, "id")), { name: text(xml, "Name"), lat, lon });
        break;
      }
      case "Line": {
        const name = unescape(text(xml, "Name"));
        if (text(xml, "TransportMode") !== "rail") break;
        if (isItalo)
          lines.set(attr(xml, "id"), {
            cat: "ITA",
            numbers: name.split("_").filter((x) => /^\d+$/.test(x)),
          });
        else if (CATEGORY[name]) lines.set(attr(xml, "id"), { cat: CATEGORY[name], numbers: [] });
        else console.warn(`it: unknown category "${name}"`);
        break;
      }
      case "ServiceLink": {
        links.set(attr(xml, "id"), {
          dist: Number(text(xml, "Distance")) || 0,
          coords: /<gml:posList>([^<]*)</.exec(xml)?.[1]?.trim() ?? "",
        });
        break;
      }
      case "ServiceJourneyPattern": {
        const points: Point[] = [];
        for (const m of xml.matchAll(
          /<StopPointInJourneyPattern\b([^>]*)>([\s\S]*?)<\/StopPointInJourneyPattern>/g,
        )) {
          const body = m[2]!;
          points.push({
            order: Number(attr(m[1]!, "order")),
            id: attr(m[1]!, "id"),
            stop: key(refs(body, "ScheduledStopPointRef")[0] ?? ""),
            link: refs(body, "OnwardServiceLinkRef")[0],
            board: text(body, "ForBoarding") !== "false",
            alight: text(body, "ForAlighting") !== "false",
          });
        }
        points.sort((a, b) => a.order - b.order);
        patterns.set(attr(xml, "id"), { line: refs(xml, "LineRef")[0] ?? "", points });
        break;
      }
      case "UicOperatingPeriod":
        periods.set(attr(xml, "id"), periodDays(xml));
        break;
      case "DayTypeAssignment": {
        const p = refs(xml, "OperatingPeriodRef")[0];
        const d = refs(xml, "DayTypeRef")[0];
        if (p && d) dayTypes.set(d, [...(dayTypes.get(d) ?? []), p]);
        break;
      }
      case "ServiceJourney": {
        const id = attr(xml, "id");
        const pattern = patterns.get(refs(xml, "ServiceJourneyPatternRef")[0] ?? "");
        const lineRef = refs(xml, "LineRef")[0] ?? pattern?.line ?? "";
        const line = lines.get(lineRef);
        if (!pattern || !line) {
          nSkipped++;
          break;
        }
        // Italo's connection offers (two numbers) duplicate their trains' own journeys
        if (isItalo && line.numbers.length !== 1) {
          nSkipped++;
          break;
        }
        const number = isItalo ? line.numbers[0] : text(xml, "Name");
        const days = [
          ...new Set(
            refs(xml, "DayTypeRef").flatMap((d) =>
              (dayTypes.get(d) ?? []).flatMap((p) => periods.get(p) ?? []),
            ),
          ),
        ].sort();
        if (!number || !days.length) {
          nSkipped++;
          break;
        }
        // passing times by their stop point in the pattern
        const times = new Map<string, { arr?: string; dep?: string }>();
        for (const m of xml.matchAll(
          /<TimetabledPassingTime\b[^>]*>([\s\S]*?)<\/TimetabledPassingTime>/g,
        )) {
          const b = m[1]!;
          const arr = text(b, "ArrivalTime");
          const dep = text(b, "DepartureTime");
          times.set(refs(b, "StopPointInJourneyPatternRef")[0] ?? "", {
            arr: arr ? hhmm(arr, Number(text(b, "ArrivalDayOffset")) || 0) : undefined,
            dep: dep ? hhmm(dep, Number(text(b, "DepartureDayOffset")) || 0) : undefined,
          });
        }
        // Italo: midnight crossings without day offsets — times go on above 24:00
        let pts = pattern.points.filter((p) => times.has(p.id) && own.has(p.stop));
        if (isItalo) pts = pts.filter((p) => !/\bBUS\b/i.test(own.get(p.stop)!.name));
        if (pts.length < 2) {
          nSkipped++;
          break;
        }
        const tripId = `${agency === "ITALO" ? "ita" : "ti"}-${key(id)}`;
        const routeId = `${agency}-${line.cat}`;
        if (!routes.has(routeId)) routes.set(routeId, [agency, line.cat, "", 2]);
        const stopIds = pts.map((p) => stopIdOf(agency, p.stop, own.get(p.stop)!));
        let dist = 0;
        let base = 0;
        let last = -1;
        /** the service links' geometry, each with its track distance and where it starts */
        const shape: { coords: string; from: number; dist: number }[] = [];
        const rows: (string | number)[][] = [];
        pts.forEach((p, i) => {
          const t = times.get(p.id)!;
          let arr = t.arr ?? t.dep!;
          let dep = t.dep ?? t.arr!;
          if (isItalo) {
            const sec = (x: string) => {
              const [h, m, s] = x.split(":").map(Number) as [number, number, number];
              return h * 3600 + m * 60 + s;
            };
            const fix = (x: string) => {
              let v = sec(x) + base;
              if (v < last) {
                base += 86400;
                v += 86400;
              }
              last = v;
              const h = Math.floor(v / 3600);
              return `${String(h).padStart(2, "0")}:${x.slice(3)}`;
            };
            arr = fix(arr);
            dep = fix(dep);
          }
          rows.push([
            tripId,
            arr,
            dep,
            stopIds[i]!,
            i + 1,
            p.board && i < pts.length - 1 ? 0 : 1,
            p.alight && i > 0 ? 0 : 1,
            isItalo ? "" : Math.round(dist),
          ]);
          const link = p.link ? links.get(p.link) : undefined;
          if (link && i < pts.length - 1) {
            shape.push({ coords: link.coords, from: dist, dist: link.dist });
            dist += link.dist;
          }
        });
        const shapeId = !isItalo && shape.length ? tripId : "";
        if (shapeId) {
          // shape_dist_traveled on the stops' scale (the links' track distances): within a link,
          // its points by their share of the link's length (the geometry is coarse, a few points
          // per link, so its own length would differ)
          let seq = 0;
          let prev: [number, number] | undefined;
          for (const l of shape) {
            const nums = l.coords.split(/\s+/).map(Number);
            let pts: [number, number][] = [];
            for (let k = 0; k + 1 < nums.length; k += 2) pts.push([nums[k]!, nums[k + 1]!]);
            if (straySegment(pts)) {
              pts = [pts[0]!, pts.at(-1)!];
              strayLinks++;
            }
            const seg = pts.slice(1).map((pt, k) => haversine(pts[k]!, pt));
            const len = seg.reduce((a, b) => a + b, 0) || 1;
            let along = 0;
            pts.forEach((pt, k) => {
              if (k) along += seg[k - 1]!;
              if (prev && pt[0] === prev[0] && pt[1] === prev[1]) return;
              shapes.push([
                shapeId,
                pt[0],
                pt[1],
                ++seq,
                Math.round(l.from + (along / len) * l.dist),
              ]);
              prev = pt;
            });
          }
        }
        // a stop twice in a row (two codes of one station merged: Palermo De Gasperi, Francia):
        // one stop, from the first arrival to the last departure
        for (let k = rows.length - 1; k > 0; k--)
          if (rows[k]![3] === rows[k - 1]![3]) {
            rows[k - 1]![2] = rows[k]![2]!;
            rows[k - 1]![5] = rows[k]![5]!;
            rows.splice(k, 1);
          }
        rows.forEach((r, k) => (r[4] = k + 1));
        stopTimes.push(...rows);
        for (const s of stopIds) usedStops.add(s);
        const headsign = stops.get(stopIds.at(-1)!)?.name ?? "";
        trips.push([routeId, serviceOf(days), tripId, `${line.cat} ${number}`, headsign, shapeId]);
        nJourneys++;
      }
    }
  });
  console.log(`it: ${file}: ${nJourneys} journeys, ${nSkipped} skipped`);
}

/** the GTFS stop of an operator's stop: Italo's onto Trenitalia's within 500 m */
function stopIdOf(agency: string, code: string, s: { name: string; lat: number; lon: number }) {
  if (agency === "TRENITALIA") {
    const same = sameAs.get(code);
    if (same) return same;
    if (!stops.has(code)) {
      // one station under two codes at the same place (Palermo De Gasperi = Palermo Francia, 1 m)
      for (const [id, t] of stops)
        if (!id.startsWith("ITA-") && haversine([s.lat, s.lon], [t.lat, t.lon]) < 15) {
          sameAs.set(code, id);
          return id;
        }
      stops.set(code, { name: nameCase(s.name), lat: s.lat, lon: s.lon });
    }
    return code;
  }
  const own = `ITA-${code}`;
  const cached = italoStop.get(own);
  if (cached) return cached;
  let best: [string, number] | undefined;
  for (const [id, t] of stops) {
    if (id.startsWith("ITA-")) continue;
    const d = haversine([s.lat, s.lon], [t.lat, t.lon]);
    if (d < 500 && (!best || d < best[1])) best = [id, d];
  }
  const id = best?.[0] ?? own;
  if (!best) stops.set(own, { ...s, name: unescape(s.name).replace(/\s*\([^)]*\)$/, "") });
  italoStop.set(own, id);
  return id;
}
const italoStop = new Map<string, string>();
/** Trenitalia stop codes merged into another at the same place */
const sameAs = new Map<string, string>();

for (const f of inputs) await convert(f);

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
const w = (name: string, rows: (string | number)[][]) =>
  writeFileSync(join(outDir, name), csv(rows));
w("agency.txt", [
  ["agency_id", "agency_name", "agency_url", "agency_timezone", "agency_lang"],
  ["TRENITALIA", "Trenitalia", "https://www.trenitalia.com", "Europe/Rome", "it"],
  ["ITALO", "Italo", "https://www.italotreno.com", "Europe/Rome", "it"],
]);
w("routes.txt", [
  ["route_id", "agency_id", "route_short_name", "route_long_name", "route_type"],
  ...[...routes].map(([id, r]) => [id, ...r]),
]);
w("trips.txt", [
  ["route_id", "service_id", "trip_id", "trip_short_name", "trip_headsign", "shape_id"],
  ...trips,
]);
w("stop_times.txt", [
  [
    "trip_id",
    "arrival_time",
    "departure_time",
    "stop_id",
    "stop_sequence",
    "pickup_type",
    "drop_off_type",
    "shape_dist_traveled",
  ],
  ...stopTimes,
]);
w("stops.txt", [
  ["stop_id", "stop_name", "stop_lat", "stop_lon", "location_type"],
  ...[...stops].filter(([id]) => usedStops.has(id)).map(([id, s]) => [id, s.name, s.lat, s.lon, 0]),
]);
w("calendar_dates.txt", [["service_id", "date", "exception_type"], ...calDates]);
w("shapes.txt", [
  ["shape_id", "shape_pt_lat", "shape_pt_lon", "shape_pt_sequence", "shape_dist_traveled"],
  ...shapes,
]);
w("feed_info.txt", [
  ["feed_publisher_name", "feed_publisher_url", "feed_lang"],
  [
    "Trenitalia, Italo via NAP CCISS",
    "https://www.cciss.it/nap/mmtis/public/catalog/Dataset",
    "it",
  ],
]);
console.log(
  `it: ${trips.length} trips, ${usedStops.size} stops, ${services.size} services, ${shapes.length} shape points (${strayLinks} stray links drawn straight) → ${outDir}`,
);
