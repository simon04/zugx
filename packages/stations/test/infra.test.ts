import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fromToml } from "@zugx/toml";
import { describe, expect, it } from "vite-plus/test";
import type { ChangeTimesFile, FacilitiesFile } from "../src/index.ts";
import { parseServiceFrame, parseSiteFrame } from "../src/infra.ts";

const access = (wheelchair: string, mobility = wheelchair) =>
  `<AccessibilityAssessment id="a"><MobilityImpairedAccess>${mobility}</MobilityImpairedAccess>
   <limitations><AccessibilityLimitation status="active"><WheelchairAccess>${wheelchair}</WheelchairAccess></AccessibilityLimitation></limitations></AccessibilityAssessment>`;
const quay = (label: string) => `<Quay id="q" version="any">${access("true")}${label}</Quay>`;

const SITE = `<StopPlace id="at:49:1" version="2"><Name lang="de">A &amp; B</Name><ShortName>NWH2,HAK</ShortName>
  ${access("false", "partial")}
  <facilities><SiteFacilitySet id="f"><AssistanceFacilityList>none</AssistanceFacilityList>
  <TicketingFacilityList>mobileTicketing ticketMachines</TicketingFacilityList>
  <AccessFacilityList>wheelchairLift</AccessFacilityList></SiteFacilitySet></facilities>
  <quays>${quay("<Label>Bahnsteig 11</Label>")}${quay("<Label>Bahnsteig 2/3</Label>")}${quay("")}</quays></StopPlace>
  <StopPlace id="at:49:2" version="2"><Name>C</Name>${access("unknown")}</StopPlace>
  ${[40, 10, 0]
    .map(
      (n) =>
        `<Parking id="p${n}" version="1"><Name>P+R</Name><ParentSiteRef ref="at:49:1" /><TotalCapacity>${n}</TotalCapacity>
    <ParkingProperties id="x"><ParkingUserTypes>impairedMobility</ParkingUserTypes><spaces><ParkingCapacity id="c"><NumberOfSpaces>1</NumberOfSpaces></ParkingCapacity></spaces></ParkingProperties></Parking>`,
    )
    .join("")}`;

const stop = (id: string, name: string) =>
  `<ScheduledStopPoint id="${id}" version="1"><Name>${name}</Name></ScheduledStopPoint>`;
const conn = (a: string, b: string, d: string) =>
  `<SiteConnection id="${a}-${b}" version="1"><WalkTransferDuration><DefaultDuration>${d}</DefaultDuration></WalkTransferDuration>
   <From><ScheduledStopPointRef ref="${a}" /></From><To><ScheduledStopPointRef ref="${b}" /></To></SiteConnection>`;

describe("NeTEx of ÖBB-Infrastruktur", () => {
  it("reads access, platforms, facilities and parking", () => {
    const m = parseSiteFrame(SITE);
    expect(m.get("at:49:1")).toEqual({
      name: "A & B",
      code: "NWH2, HAK",
      wheelchair: "no",
      mobility: "partial",
      platforms: ["2/3", "11"],
      // "wheelchairLift" is not a "lift"
      has: ["wheelchairLift", "ticketMachine"],
      parking: 50,
      parkingDisabled: 2,
    });
    expect(m.get("at:49:2")).toEqual({ name: "C" });
  });

  it("reads change times: the usual one and the pairs that differ", () => {
    const xml = [
      stop("at:49:1:0:1", "X Hbf G1 B-E"),
      stop("at:49:1:0:2", "X Hbf G2"),
      stop("at:49:1:0:3", "X Hbf G10 (S-Bahn)"),
      stop("at:49:2:0:1", "Y G1"),
      conn("at:49:1:0:1", "at:49:1:0:2", "PT7M"),
      conn("at:49:1:0:3", "at:49:1:0:1", "PT7M"),
      conn("at:49:1:0:3", "at:49:1:0:2", "PT3M"),
      conn("at:49:2:0:1", "at:49:2:0:1", "PT3M"),
    ].join("\n");
    expect(Object.fromEntries(parseServiceFrame(xml))).toEqual({
      "at:49:1": [7, "2-10:3"],
      "at:49:2": [3],
    });
  });
});

describe("committed data", () => {
  const load = <T>(f: string) =>
    fromToml<T>(readFileSync(join(import.meta.dirname, "..", "data", f), "utf8"));

  it("has facilities for most stations", () => {
    const f = load<FacilitiesFile>("facilities.toml");
    expect(Object.keys(f.stations).length).toBeGreaterThan(900);
    expect(f.stations["8100002"]).toMatchObject({ code: "SB", wheelchair: "yes" });
  });

  it("has plausible change times", () => {
    const f = load<ChangeTimesFile>("change-times.toml");
    expect(Object.keys(f.stations).length).toBeGreaterThan(900);
    const bad = Object.entries(f.stations).filter(
      ([, [usual, ...pairs]]) =>
        usual < 1 || usual > 20 || pairs.some((p) => !/^\d+-\d+:\d+$/.test(p)),
    );
    expect(bad).toEqual([]);
  });
});
