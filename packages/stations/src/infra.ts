// Build data/facilities.toml and data/change-times.toml: what ÖBB-Infrastruktur publishes about the
// Austrian stations as NeTEx, once per timetable year (CC BY 3.0 AT): barrier-free access,
// platforms, facilities, park and ride (SiteFrame) and the minimum change times between two tracks
// of the network statement, SNNB (ServiceFrame).
// Download NETEX_<year>_<year>.zip from
// https://data.oebb.at/de/datensaetze~datenbereitstellung_delegierte_verordnung_eu_2024-490~
// (the address of the file changes with each edition) into .cache/ and run:
//   vp run stations:infra   [-- <NETEX_….zip>]
// Stations are joined by their IFOPT id (at:49:1349) with gtfs-hafas-map.toml, so run it after
// stations:build; what finds no station there is listed.
import { join } from "node:path";
import { dataDir, newestInCache, streamZip } from "@zugx/gtfs";
import { readToml, sortKeys, writeToml } from "@zugx/toml";
import type {
  Access,
  ChangeTimes,
  ChangeTimesFile,
  FacilitiesFile,
  Facility,
  StationFacilities,
} from "./index.ts";

const SOURCE = "ÖBB-Infrastruktur AG, NeTEx (CC BY 3.0 AT)";

const decode = (s: string) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .trim();
/** text of the first <tag> in a piece of XML */
const text = (xml: string, tag: string) => {
  const m = new RegExp(`<${tag}(?: [^>]*)?>([^<]*)</${tag}>`).exec(xml);
  return m ? decode(m[1]!) || undefined : undefined;
};
/** the elements <tag id="…">…</tag> (not nested in themselves): attributes and content */
const elements = (xml: string, tag: string) =>
  [...xml.matchAll(new RegExp(`<${tag} ([^>]*[^/>])>([\\s\\S]*?)</${tag}>`, "g"))].map((m) => ({
    id: /\bid="([^"]*)"/.exec(m[1]!)?.[1] ?? "",
    body: m[2]!,
  }));

const ACCESS: Record<string, Access> = { true: "yes", partial: "partial", false: "no" };
const access = (xml: string, tag: string) => ACCESS[text(xml, tag) ?? ""];

/** facility lists of a SiteFacilitySet → our names; mobile ticketing is left out (every station) */
const FACILITIES: Record<string, Facility> = {
  personalAssistance: "assistance",
  lift: "lift",
  escalator: "escalator",
  wheelchairLift: "wheelchairLift",
  ticketOffice: "ticketOffice",
  ticketMachines: "ticketMachine",
  publicWifi: "wifi",
  carHire: "carHire",
};

/** platform names in order: "1", "2/3", "11/12" */
const byPlatform = (a: string, b: string) =>
  a.localeCompare(b, "en", { numeric: true, sensitivity: "base" });

/** SiteFrame → facilities by IFOPT id of the station */
export function parseSiteFrame(xml: string): Map<string, StationFacilities & { name: string }> {
  const out = new Map<string, StationFacilities & { name: string }>();
  for (const { id, body } of elements(xml, "StopPlace")) {
    const at = body.indexOf("<quays");
    const head = at < 0 ? body : body.slice(0, at);
    const wheelchair = access(head, "WheelchairAccess");
    const mobility = access(head, "MobilityImpairedAccess");
    const has = Object.entries(FACILITIES)
      .filter(([k]) => new RegExp(`FacilityList>[^<]*\\b${k}\\b`).test(head))
      .map(([, v]) => v);
    const platforms = new Set(
      (at < 0 ? [] : elements(body.slice(at), "Quay")).flatMap(
        (q) => text(q.body, "Label")?.replace(/^Bahnsteig\s+/, "") ?? [],
      ),
    );
    out.set(id, {
      name: text(head, "Name") ?? id,
      code: text(head, "ShortName")?.replace(/\s*,\s*/g, ", "),
      wheelchair,
      mobility: mobility === wheelchair ? undefined : mobility,
      platforms: platforms.size ? [...platforms].sort(byPlatform) : undefined,
      has: has.length ? has : undefined,
    });
  }
  for (const { body } of elements(xml, "Parking")) {
    const s = out.get(/<ParentSiteRef [^>]*\bref="([^"]*)"/.exec(body)?.[1] ?? "");
    const total = Number(text(body, "TotalCapacity") ?? 0);
    if (!s || !total) continue;
    // several car parks at one station: added up
    s.parking = (s.parking ?? 0) + total;
    for (const { body: p } of elements(body, "ParkingProperties")) {
      const n = Number(text(p, "NumberOfSpaces") ?? 0);
      if (text(p, "ParkingUserTypes") === "impairedMobility" && n)
        s.parkingDisabled = (s.parkingDisabled ?? 0) + n;
      const charging = Number(text(p, "NumberOfSpacesWithRechargePoint") ?? 0);
      if (charging) s.parkingCharging = (s.parkingCharging ?? 0) + charging;
    }
  }
  return out;
}

/** "PT7M" → 7 */
const minutes = (iso: string) => Math.ceil(Temporal.Duration.from(iso).total("minutes"));

/**
 * ServiceFrame → change times by IFOPT id of the station: the most frequent value, then the pairs
 * of tracks that differ from it ("2-3:3")
 */
export function parseServiceFrame(xml: string): Map<string, ChangeTimes> {
  /** stop point → its station and track ("Salzburg Hbf G4" → 4, "Graz Hbf G1 B-E" → 1) */
  const stops = new Map<string, { station: string; track?: string }>();
  for (const { id, body } of elements(xml, "ScheduledStopPoint"))
    stops.set(id, {
      station: id.split(":").slice(0, 3).join(":"),
      track: / G(\d+)\b/.exec(text(body, "Name") ?? "")?.[1],
    });
  const pairs = new Map<string, Map<string, number>>();
  for (const { body } of elements(xml, "SiteConnection")) {
    const [a, b] = [...body.matchAll(/<ScheduledStopPointRef [^>]*\bref="([^"]*)"/g)].map((m) =>
      stops.get(m[1]!),
    );
    const d = text(body, "DefaultDuration");
    if (!a?.track || !b?.track || !d || a.station !== b.station) continue;
    const key = [a.track, b.track].sort(byPlatform).join("-");
    const p = pairs.get(a.station) ?? new Map<string, number>();
    // listed twice (per direction, per sector): the longer one
    p.set(key, Math.max(p.get(key) ?? 0, minutes(d)));
    pairs.set(a.station, p);
  }
  const out = new Map<string, ChangeTimes>();
  for (const [station, p] of pairs) {
    const count = new Map<number, number>();
    for (const m of p.values()) count.set(m, (count.get(m) ?? 0) + 1);
    const std = [...count].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]![0];
    out.set(station, [
      std,
      ...[...p]
        .filter(([, m]) => m !== std)
        .map(([k, m]) => `${k}:${m}`)
        .sort(byPlatform),
    ]);
  }
  return out;
}

async function main() {
  const zip =
    process.argv.slice(2).find((a) => a !== "--") ??
    newestInCache(/^NETEX_\d{4}_\d{4}.*\.zip$/i, "the NeTEx zip");
  const xml: Partial<Record<"SITEFRAME" | "SERVICEFRAME", string>> = {};
  await streamZip(zip, (name) => {
    const frame = /_(SITEFRAME|SERVICEFRAME)_[^/]*\.xml$/i.exec(name)?.[1]?.toUpperCase();
    if (!frame) return undefined;
    const parts: Uint8Array[] = [];
    return {
      data: (c) => void parts.push(c),
      end: () => void (xml[frame as keyof typeof xml] = Buffer.concat(parts).toString("utf8")),
    };
  });
  if (!xml.SITEFRAME || !xml.SERVICEFRAME)
    throw new Error(`${zip}: no SITEFRAME or SERVICEFRAME file in it`);

  const dir = dataDir("stations");
  const map = readToml<Record<string, { id: string }>>(join(dir, "gtfs-hafas-map.toml"), {});
  /** IFOPT id → HAFAS id */
  const hafas = new Map(
    Object.entries(map).map(([k, v]) => [
      k.replace(/^P/, "").split(":").slice(0, 3).join(":"),
      v.id,
    ]),
  );
  const sites = parseSiteFrame(xml.SITEFRAME);
  const changes = parseServiceFrame(xml.SERVICEFRAME);
  if (!sites.size || !changes.size)
    throw new Error(`${zip}: no stations or change times found (the format has changed)`);
  const head = {
    from: text(xml.SITEFRAME, "FromDate")?.slice(0, 10) ?? null,
    to: text(xml.SITEFRAME, "ToDate")?.slice(0, 10) ?? null,
    source: SOURCE,
  };

  const stations: FacilitiesFile["stations"] = {};
  const missing: string[] = [];
  for (const [ifopt, { name, ...s }] of sites) {
    const id = hafas.get(ifopt);
    if (id) stations[id] = s;
    else missing.push(name);
  }
  const times: ChangeTimesFile["stations"] = {};
  for (const [ifopt, t] of changes) {
    const id = hafas.get(ifopt);
    if (id) times[id] = t;
  }
  writeToml(join(dir, "facilities.toml"), { ...head, stations: sortKeys(stations) });
  writeToml(join(dir, "change-times.toml"), { ...head, stations: sortKeys(times) });
  console.log(
    `infra: ${zip} (${head.from} – ${head.to}): ${Object.keys(stations).length} of ${sites.size} stations, change times at ${Object.keys(times).length} of ${changes.size}`,
  );
  if (missing.length) console.log(`infra: not in gtfs-hafas-map.toml: ${missing.join(", ")}`);
}

if (import.meta.main) await main();
