/**
 * Bildfahrplan (time–distance) corridors.
 *
 * A corridor is defined by ordered anchor stations. Its station list is the
 * anchors plus every station served between two consecutive anchors by a trip
 * that stops at both. Positions (km) come from GTFS shape_dist_traveled: anchor
 * distances are median track distances, intermediate stations are placed by
 * their relative position between the two anchors (haversine fallback).
 */
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { readToml, toToml } from "@zugx/toml";
import {
  haversineKm,
  shapeDistanceKm,
  shapeProjection,
  type Feed,
  type Shape,
  type StopTime,
  type Trip,
} from "./gtfs.ts";
import { encodeCorridor } from "./format.ts";
import type { Corridor, CorridorStation, CorridorTrain } from "./types.ts";
import type { Working } from "./workings.ts";

export interface CorridorDef {
  id: string;
  name: string;
  /** ÖBB Fahrplanbild number(s), e.g. "101" or "100/101" (https://www.oebb.at/de/fahrplan/fahrplanbilder) */
  oebb?: string;
  /** anchor station DHIDs in corridor order (all are `major`) */
  anchors: string[];
  /** additional major stations (labelled prominently) */
  major?: string[];
  /**
   * anchors whose segment to the next anchor is a high-speed line without
   * stations (stations served between them belong to a parallel line)
   */
  nonstop?: string[];
  /**
   * stations where trains go on under another number (REX 5598 Bludenz – Lindau-Reutin as REX 25956
   * to Friedrichshafen): they show the destination, or origin, of the whole journey
   */
  through?: string[];
  /**
   * the line's stations in order, where known (Italy: from the route diagram): a trip that
   * between two anchors stops at none of the line's stations between them, and mostly at others,
   * runs on another line (the loop via Tropea beside the Tirrenica meridionale) and is left out
   * there
   */
  lineStations?: string[];
  /** max. relative detour vs. the shortest anchor-to-anchor route (default 0.12) */
  detour?: number;
  /**
   * anchors whose segment to the next anchor, without track distances (Renfe, SŽ), measures that
   * route along the trip's stops (great circles) instead of skipping the test. Opt-in per segment:
   * where an express skips most stops of a winding line, a local train's path looks longer and
   * its stops would be lost.
   */
  detourByPath?: string[];
  /**
   * compare a hop's length with the trains with the most stops between the two anchors, not the
   * shortest of all (Italy: Trenitalia's track distances grow with the number of stops —
   * Gorizia – Monfalcone 14.8 km for an ICN running through, 20.5 km with all stops; Trento –
   * Borgo Valsugana Est 26.7 km with one stop, 37.4 km with eleven — so the stopping trains looked
   * like detours)
   */
  detourStopping?: boolean;
  /**
   * only trains of these categories: a light railway whose stop shares its station with the main
   * line's (the Stubaitalbahn at Innsbruck Westbahnhof) would get every main-line train between
   * the two otherwise
   */
  categories?: string[];
  /**
   * anchors whose segment to the next anchor keeps only the stations served in both directions:
   * where the two directions take different streets (the Stubaitalbahn's loop through Innsbruck),
   * the one-way stops would put every train past half of the stations; the trains run past them
   */
  bothWays?: string[];
  /**
   * the anchors' km, where the infrastructure manager publishes them (France: SNCF Réseau's line
   * kilometres): the sheet has exactly the anchors as its stations, at these km, and `major` alone
   * says which are major. For feeds without shapes, whose own distances are guesses.
   */
  km?: number[];
  /**
   * highest speed on the sheet's line, km/h: a train that skips stations and would have to
   * average over 92 % of it ran on another line (a TGV on the LGV beside the old line). For feeds
   * without shapes, where shapeOnLine can't tell. Uses the stations' km. A list gives the speed of
   * each stretch between two neighbouring stations (sheets that run onto another line).
   */
  maxSpeed?: number | number[];
}

/** Corridors spanning several Fahrplanbilder (or none), defined by zugx. */
const ZUGX_CORRIDORS: CorridorDef[] = [
  {
    id: "westbahn",
    oebb: "100/101",
    name: "Westbahn Wien – Salzburg",
    anchors: [
      "Pat:49:1349", // Wien Hbf
      "Pat:49:1015", // Wien Meidling
      "Pat:43:5759", // Tullnerfeld
      "Pat:43:4848", // St. Pölten Hbf
      "Pat:43:7234", // Amstetten
      "Pat:43:7242", // St. Valentin
      "Pat:44:41164", // Linz Hbf
      "Pat:44:42107", // Wels Hbf
      "Pat:44:47200", // Attnang-Puchheim
      "Pat:45:50002", // Salzburg Hbf
    ],
    // Neue Westbahn: Tullnerfeld → St. Pölten has no stations (the Tullnerfelder Bahn via Herzogenburg is parallel)
    nonstop: ["Pat:49:1015", "Pat:43:5759"],
  },
  {
    id: "suedbahn",
    oebb: "510/500/501",
    name: "Südbahn Wien – Semmering – Graz",
    anchors: [
      "Pat:49:1349", // Wien Hbf
      "Pat:49:1015", // Wien Meidling
      "Pat:43:3101", // Baden
      "Pat:43:5210", // Wiener Neustadt Hbf
      "Pat:43:8761", // Gloggnitz
      "Pat:43:8769", // Semmering
      "Pat:46:7426", // Mürzzuschlag
      "Pat:46:2065", // Bruck/Mur
      "Pat:46:3040", // Graz Hbf
    ],
  },
  {
    id: "koralm",
    oebb: "501",
    name: "Koralmbahn Graz – Klagenfurt – Villach",
    anchors: [
      "Pat:46:3040", // Graz Hbf
      // on the new line only: else the GKB trains via Lieboch, about as long, bring their stops
      "Pat:46:8499", // Hengsberg
      "Pat:46:30077", // Weststeiermark
      "Pat:42:3721", // St. Paul im Lavanttal
      "Pat:42:3831", // Kühnsdorf-Klopeiner See
      "Pat:42:3642", // Klagenfurt Hbf
      "Pat:42:3654", // Villach Hbf
    ],
    // Koralmbahn: St. Paul → Kühnsdorf is new line; Bleiburg lies on the old Jauntalbahn
    nonstop: ["Pat:42:3721"],
  },
  {
    id: "gisela",
    oebb: "200/201",
    name: "Giselabahn Salzburg – Zell am See – Wörgl",
    anchors: [
      "Pat:45:50002", // Salzburg Hbf
      "Pat:45:52099", // Bischofshofen
      "Pat:45:52197", // Schwarzach-St. Veit
      "Pat:45:54104", // Zell am See
      "Pat:45:54001", // Saalfelden
      "Pat:47:1160", // Kitzbühel
      "Pat:47:1170", // Wörgl Hbf
    ],
  },
  {
    id: "stammstrecke",
    oebb: "900",
    name: "S-Bahn-Stammstrecke Wien Floridsdorf – Meidling",
    anchors: [
      "Pat:49:334", // Wien Floridsdorf
      "Pat:49:1040", // Wien Praterstern
      "Pat:49:743", // Wien Mitte
      "Pat:49:1091", // Wien Rennweg
      "Pat:49:1346", // Wien Quartier Belvedere
      "Pat:49:1349", // Wien Hbf
      "Pat:49:1015", // Wien Meidling
    ],
  },
  // private railways (MVO's Verbund feeds), with the number of the ÖBB Fahrplanbild that has them
  {
    id: "stubaitalbahn",
    // its loop through Innsbruck: to Fulpmes via Triumphpforte and Anichstraße, back via Terminal
    // Marktplatz, Maria-Theresien-Straße and Museumstraße
    bothWays: ["Pat:47:1187"],
    name: "Stubaitalbahn Innsbruck – Fulpmes",
    categories: ["STB"],
    anchors: [
      "Pat:47:1187", // Innsbruck Hbf
      "Pat:47:65419", // Mutters Kreith
      "Pat:47:65344", // Fulpmes
    ],
  },
  {
    id: "zillertalbahn",
    oebb: "310",
    name: "Zillertalbahn Jenbach – Mayrhofen",
    anchors: [
      "Pat:47:61321", // Jenbach
      "Pat:47:2217", // Mayrhofen
    ],
  },
  {
    id: "mariazellerbahn",
    oebb: "115",
    name: "Mariazellerbahn St. Pölten – Mariazell",
    anchors: [
      "Pat:43:4848", // St. Pölten Hbf
      "Pat:43:7421", // Kirchberg an der Pielach
      "Pat:43:7427", // Laubenbachmühle
      "Pat:46:6625", // Mariazell
    ],
  },
  {
    id: "wachaubahn",
    oebb: "811",
    name: "Wachaubahn Krems – Emmersdorf",
    anchors: [
      "Pat:43:3993", // Krems
      "Pat:43:7186", // Spitz/Donau
      "Pat:43:7191", // Emmersdorf/Donau
      "Pat:43:7192", // Weitenegg
    ],
  },
  {
    id: "waldviertelbahn",
    oebb: "802",
    name: "Waldviertelbahn Alt-Nagelberg – Heidenreichstein",
    anchors: [
      "Pat:43:71982", // Alt-Nagelberg
      "Pat:43:70031", // Heidenreichstein
    ],
  },
  {
    id: "badner-bahn",
    name: "Badner Bahn Wien Oper – Baden",
    categories: ["WLB"],
    anchors: [
      "Pat:49:975", // Wien Oper
      "Pat:49:585", // Inzersdorf Lokalbahn
      "Pat:43:5201", // Wiener Neudorf
      "Pat:43:3121", // Baden Josefsplatz
    ],
  },
  {
    id: "gkb-koeflach",
    name: "GKB Graz – Lieboch – Köflach",
    anchors: [
      "Pat:46:3040", // Graz Hbf
      "Pat:46:1278", // Lieboch
      "Pat:46:498", // Köflach
    ],
  },
  {
    id: "gkb-wies",
    name: "GKB Graz – Deutschlandsberg – Wies-Eibiswald",
    anchors: [
      "Pat:46:3040", // Graz Hbf
      // on the old line only: else the S-Bahn on the Koralmbahn brings its stops (Hengsberg)
      "Pat:46:1278", // Lieboch
      "Pat:46:3146", // Wettmannstätten
      "Pat:46:1497", // Deutschlandsberg Stadt
      "Pat:46:1291", // Wies-Eibiswald
    ],
  },
  {
    id: "weiz",
    oebb: "531",
    name: "Gleisdorf – Weiz",
    anchors: [
      "Pat:46:28", // Gleisdorf
      "Pat:46:46", // Weiz
      "Pat:46:30088", // Weiz Nord
    ],
  },
  {
    id: "uebelbach",
    oebb: "540",
    name: "Peggau-Deutschfeistritz – Übelbach",
    anchors: [
      "Pat:46:1760", // Peggau-Deutschfeistritz
      "Pat:46:351", // Übelbach
    ],
  },
  {
    id: "gleichenberg",
    oebb: "532",
    name: "Feldbach – Bad Gleichenberg",
    anchors: [
      "Pat:46:1923", // Feldbach
      "Pat:46:1939", // Bad Gleichenberg
    ],
  },
  {
    id: "murtalbahn",
    oebb: "630",
    name: "Murtalbahn Unzmarkt – Murau – Tamsweg",
    anchors: [
      "Pat:46:5511", // Unzmarkt
      "Pat:46:5540", // Murau
      "Pat:45:56001", // Tamsweg
    ],
  },
  {
    id: "slb-lamprechtshausen",
    oebb: "210",
    name: "Salzburger Lokalbahn Salzburg – Lamprechtshausen",
    anchors: [
      "Pat:45:50002", // Salzburg Hbf
      "Pat:45:50077", // Bürmoos
      "Pat:45:56481", // Lamprechtshausen
    ],
  },
  {
    id: "slb-ostermiething",
    oebb: "210",
    name: "Salzburger Lokalbahn Salzburg – Bürmoos – Ostermiething",
    anchors: [
      "Pat:45:50002", // Salzburg Hbf
      "Pat:45:50077", // Bürmoos
      "Pat:44:47634", // Ostermiething
    ],
  },
  {
    id: "pinzgauer",
    oebb: "230",
    name: "Pinzgauer Lokalbahn Zell am See – Mittersill",
    anchors: [
      "Pat:45:54104", // Zell am See
      "Pat:45:54359", // Niedernsill
      "Pat:45:56676", // Mittersill
    ],
  },
  {
    id: "lilo",
    oebb: "143",
    name: "Linzer Lokalbahn Linz – Eferding – Peuerbach",
    anchors: [
      "Pat:44:41164", // Linz Hbf
      "Pat:44:42505", // Eferding
      "Pat:44:47570", // Waizenkirchen
      "Pat:44:47675", // Niederspaching
      "Pat:44:47680", // Peuerbach
    ],
  },
  {
    id: "lilo-neumarkt",
    oebb: "143",
    name: "Linzer Lokalbahn Neumarkt-Kallham – Niederspaching",
    anchors: [
      "Pat:44:40156", // Neumarkt-Kallham
      "Pat:44:47675", // Niederspaching
    ],
  },
  {
    id: "traunseetram",
    oebb: "160/161",
    name: "Vorchdorfer Bahn und Traunseetram Lambach – Vorchdorf – Gmunden",
    anchors: [
      "Pat:44:42790", // Lambach
      "Pat:44:46264", // Vorchdorf-Eggenberg
      "Pat:44:46002", // Gmunden Engelhof
      "Pat:44:46010", // Gmunden Bahnhof
    ],
  },
  {
    id: "atterseebahn",
    oebb: "180",
    name: "Atterseebahn Vöcklamarkt – Attersee",
    anchors: [
      "Pat:44:47860", // Vöcklamarkt
      "Pat:44:47360", // Attersee
    ],
  },
];

/** ÖBB Fahrplanbilder (https://www.oebb.at/de/fahrplan/fahrplanbilder), as far as they are trains in the ÖBB GTFS. */
export const OEBB_CORRIDORS: CorridorDef[] = [
  {
    id: "100",
    oebb: "100",
    name: "Flughafen Wien – Wien – St. Pölten – Linz",
    anchors: [
      "Pat:43:4708", // Flughafen Wien
      "Pat:49:1349", // Wien
      "Pat:43:4848", // St. Pölten
      "Pat:44:41164", // Linz
    ],
  },
  {
    id: "101",
    oebb: "101",
    name: "Linz – Wels – Attnang-Puchheim – Salzburg",
    anchors: [
      "Pat:44:41164", // Linz
      "Pat:44:42107", // Wels
      "Pat:44:47200", // Attnang-Puchheim
      "Pat:45:50002", // Salzburg
    ],
  },
  {
    id: "110",
    oebb: "110",
    name: "Wien Westbf – Neulengbach – St. Pölten",
    anchors: [
      "Pat:49:1468", // Wien Westbf
      "Pat:43:4337", // Neulengbach
      "Pat:43:4848", // St. Pölten
    ],
  },
  {
    id: "112",
    oebb: "112",
    name: "St. Pölten – Traismauer – Tullnerfeld – Tulln – Wien Franz-Josefs-Bahnhof",
    anchors: [
      "Pat:43:4848", // St. Pölten
      "Pat:43:5005", // Traismauer
      "Pat:43:5759", // Tullnerfeld
      "Pat:43:5034", // Tulln
      "Pat:49:345", // Wien Franz-Josefs-Bahnhof
    ],
  },
  {
    id: "113",
    oebb: "113",
    name: "St. Pölten Hbf – Traisen – Hainfeld / Lilienfeld – Schrambach",
    anchors: [
      "Pat:43:4848", // St. Pölten Hbf
      "Pat:43:7381", // Traisen
      "Pat:43:7403", // Hainfeld
      "Pat:43:7386", // Schrambach
    ],
  },
  {
    id: "120",
    oebb: "120",
    name: "Pöchlarn – Scheibbs",
    anchors: [
      "Pat:43:7227", // Pöchlarn
      "Pat:43:7450", // Scheibbs
    ],
  },
  {
    id: "130",
    oebb: "130",
    name: "Amstetten – Waidhofen a.d.Ybbs – Kleinreifling – Selzthal",
    anchors: [
      "Pat:43:7234", // Amstetten
      "Pat:43:7900", // Waidhofen/Ybbs
      "Pat:44:46950", // Kleinreifling
      "Pat:46:6938", // Selzthal
    ],
  },
  {
    id: "131",
    oebb: "131",
    name: "St. Valentin – Steyr – Kleinreifling – Selzthal",
    anchors: [
      "Pat:43:7242", // St. Valentin
      "Pat:44:43005", // Steyr
      "Pat:44:46950", // Kleinreifling
      "Pat:46:6938", // Selzthal
    ],
  },
  {
    id: "133",
    oebb: "133",
    name: "St. Valentin – Perg – St. Nikola-Struden",
    anchors: [
      "Pat:43:7242", // St. Valentin
      "Pat:44:44500", // Perg
      "Pat:44:44900", // St. Nikola-Struden
    ],
  },
  {
    id: "140",
    oebb: "140",
    name: "Linz Hbf – Kirchdorf a.d. Krems – Selzthal",
    anchors: [
      "Pat:44:41164", // Linz Hbf
      "Pat:44:43500", // Kirchdorf/Krems
      "Pat:46:6938", // Selzthal
    ],
  },
  {
    id: "141",
    oebb: "141",
    name: "Linz Hbf – Pregarten – Freistadt – Summerau",
    anchors: [
      "Pat:44:41164", // Linz Hbf
      "Pat:44:45090", // Pregarten
      "Pat:44:45000", // Freistadt
      "Pat:44:45260", // Summerau
    ],
  },
  {
    id: "142",
    oebb: "142",
    name: "Linz Urfahr – Rottenegg – Aigen-Schlägl",
    anchors: [
      "Pat:44:41272", // Linz Urfahr
      "Pat:44:44040", // Rottenegg
      "Pat:44:49844", // Aigen-Schlägl
    ],
  },
  {
    id: "150",
    oebb: "150",
    name: "Linz Hbf – Wels – Neumarkt-Kallham – Passau",
    anchors: [
      "Pat:44:41164", // Linz Hbf
      "Pat:44:42107", // Wels
      "Pat:44:40156", // Neumarkt-Kallham
      "Pde:09262:156", // Passau
    ],
  },
  {
    id: "151",
    oebb: "151",
    name: "Linz Hbf – Wels – Ried im Innkreis – Braunau – Simbach",
    anchors: [
      "Pat:44:41164", // Linz Hbf
      "Pat:44:42107", // Wels
      "Pat:44:48000", // Ried im Innkreis
      "Pat:44:49000", // Braunau
      "Pde:09277:80490", // Simbach
    ],
  },
  {
    id: "153",
    oebb: "153",
    name: "Wels Hbf – Sattledt – Grünau im Almtal",
    anchors: [
      "Pat:44:42107", // Wels Hbf
      "Pat:44:42431", // Sattledt
      "Pat:44:46340", // Grünau im Almtal
    ],
  },
  {
    id: "170",
    oebb: "170",
    name: "Attnang-Puchheim – Gmunden – Bad Ischl – Hallstatt – Bad Aussee – Stainach-Irdning – Selzthal",
    anchors: [
      "Pat:44:47200", // Attnang-Puchheim
      "Pat:44:46010", // Gmunden
      "Pat:44:46500", // Bad Ischl
      "Pat:44:46631", // Hallstatt
      "Pat:46:7063", // Bad Aussee
      "Pat:46:6892", // Stainach-Irdning
      "Pat:46:6938", // Selzthal
    ],
  },
  {
    id: "171",
    oebb: "171",
    name: "Attnang-Puchheim – Ried im Innkreis – Schärding",
    anchors: [
      "Pat:44:47200", // Attnang-Puchheim
      "Pat:44:48000", // Ried im Innkreis
      "Pat:44:48500", // Schärding
    ],
  },
  {
    id: "172",
    oebb: "172",
    name: "Vöcklabruck – Kammer-Schörfling",
    anchors: [
      "Pat:44:47000", // Vöcklabruck
      "Pat:44:47301", // Kammer-Schörfling
    ],
  },
  {
    id: "190",
    oebb: "190",
    name: "Freilassing – Salzburg – Neumarkt am Wallersee – Steindorf – Mattighofen – Braunau am Inn",
    // the Mattigtalbahn branches off the Westbahn at Steindorf (its trains stop at Straßwalchen
    // West, not at Straßwalchen, which lies beyond the junction on the Westbahn)
    anchors: [
      "Pde:09172:42293", // Freilassing
      "Pat:45:50002", // Salzburg
      "Pat:45:50281", // Steindorf
      "Pat:44:49650", // Mattighofen
      "Pat:44:49000", // Braunau
    ],
  },
  {
    id: "200",
    oebb: "200",
    name: "Freilassing – Salzburg – Schwarzach-St. Veit – Saalfelden",
    anchors: [
      "Pde:09172:42293", // Freilassing
      "Pat:45:50002", // Salzburg
      "Pat:45:52197", // Schwarzach-St. Veit
      "Pat:45:54001", // Saalfelden
    ],
  },
  {
    id: "201",
    oebb: "201",
    name: "Saalfelden – Wörgl – Innsbruck Hbf",
    anchors: [
      "Pat:45:54001", // Saalfelden
      "Pat:47:1170", // Wörgl
      "Pat:47:1187", // Innsbruck Hbf
    ],
  },
  {
    id: "220",
    oebb: "220",
    name: "Salzburg – Bischofshofen – Mallnitz-Obervellach – Spittal-Millstättersee – Villach – Klagenfurt – Graz",
    anchors: [
      "Pat:45:50002", // Salzburg
      "Pat:45:52099", // Bischofshofen
      "Pat:42:2121", // Mallnitz-Obervellach
      "Pat:42:2128", // Spittal-Millstätter See
      "Pat:42:3654", // Villach
      "Pat:42:3642", // Klagenfurt
      // the Koralmbahn's local stops before it (Grafenstein): else the REX Klagenfurt – Wolfsberg
      // runs leave the sheet there and lose their start at Klagenfurt
      "Pat:42:3831", // Kühnsdorf-Klopeiner See
      "Pat:46:3040", // Graz
    ],
  },
  {
    id: "221",
    oebb: "221",
    name: "Villach – Rosenbach – Jesenice",
    anchors: [
      "Pat:42:3654", // Villach
      "Pat:42:2143", // Rosenbach
      "Psi:63:5948", // Jesenice
    ],
  },
  {
    id: "223",
    oebb: "223",
    name: "Spittal-Millstättersee – Lienz – Sillian – San Candido/ Innichen",
    anchors: [
      "Pat:42:2128", // Spittal-Millstätter See
      "Pat:47:3873", // Lienz
      "Pat:47:3879", // Sillian
      "Pit:22021:1980", // San Candido
    ],
  },
  {
    id: "250",
    oebb: "250",
    name: "Bischofshofen – Schladming – Liezen – Selzthal – Leoben – Bruck/Mur",
    anchors: [
      "Pat:45:52099", // Bischofshofen
      "Pat:46:7208", // Schladming
      "Pat:46:7437", // Liezen
      "Pat:46:6938", // Selzthal
      "Pat:46:6344", // Leoben
      "Pat:46:2065", // Bruck
    ],
  },
  {
    id: "300",
    oebb: "300",
    name: "Salzburg Hbf – Kufstein – Innsbruck Hbf – Brennero/ Brenner",
    anchors: [
      "Pat:45:50002", // Salzburg Hbf
      "Pat:47:2184", // Kufstein
      "Pat:47:1187", // Innsbruck Hbf
      "Pit:22021:1389", // Brennero
    ],
  },
  {
    id: "400",
    oebb: "400",
    name: "Innsbruck – Ötztal – Landeck-Zams – Bludenz",
    anchors: [
      "Pat:47:1187", // Innsbruck
      "Pat:47:1204", // Ötztal
      "Pat:47:1212", // Landeck-Zams
      "Pat:48:130", // Bludenz
    ],
  },
  {
    id: "401",
    oebb: "401",
    // the branches to Buchs (430) and St. Margrethen show where they share the line
    name: "Bludenz – Feldkirch – Bregenz – Lindau",
    anchors: [
      "Pat:48:130", // Bludenz
      "Pat:48:817", // Feldkirch
      "Pat:48:585", // Dornbirn
      "Pat:48:452", // Bregenz
      "Pde:09776:1592", // Lindau-Reutin
      "Pde:09776:1546", // Lindau-Insel
    ],
    // REX 1 goes on to Friedrichshafen under another number, by the curve past Insel
    through: ["Pde:09776:1592"], // Lindau-Reutin
  },
  {
    id: "420",
    oebb: "420",
    name: "Bludenz – Schruns",
    anchors: [
      "Pat:48:130", // Bludenz
      "Pat:48:134", // Schruns
    ],
  },
  {
    id: "430",
    oebb: "430",
    name: "Feldkirch – Buchs",
    anchors: [
      "Pat:48:817", // Feldkirch
      "Pch:23016:20302", // Buchs SG
    ],
  },
  {
    id: "500",
    oebb: "500",
    name: "Wiener Neustadt Hbf – Semmering – Mürzzuschlag",
    anchors: [
      "Pat:43:5210", // Wiener Neustadt Hbf
      "Pat:43:8769", // Semmering
      "Pat:46:7426", // Mürzzuschlag
    ],
  },
  {
    id: "501",
    oebb: "501",
    name: "Flughafen Wien – Mürzzuschlag – Bruck/Mur – Graz – Klagenfurt – Villach",
    anchors: [
      "Pat:43:4708", // Flughafen Wien
      "Pat:46:7426", // Mürzzuschlag
      "Pat:46:2065", // Bruck
      "Pat:46:3040", // Graz
      "Pat:42:3642", // Klagenfurt
      "Pat:42:3654", // Villach
    ],
  },
  {
    id: "502",
    oebb: "502",
    name: "Graz – Leibnitz – Spielfeld-Straß – Bad Radkersburg",
    anchors: [
      "Pat:46:3040", // Graz
      "Pat:46:1827", // Leibnitz
      "Pat:46:1839", // Spielfeld-Straß
      "Pat:46:1891", // Bad Radkersburg
    ],
  },
  {
    id: "510",
    oebb: "510",
    name: "Wien – Baden – Wiener Neustadt – Payerbach-Reichenau",
    anchors: [
      "Pat:49:1349", // Wien
      "Pat:43:3101", // Baden
      "Pat:43:5210", // Wiener Neustadt
      "Pat:43:8763", // Payerbach-Reichenau
    ],
  },
  {
    id: "511",
    oebb: "511",
    name: "Wien – Pottendorf-Landegg – Ebenfurth – Wiener Neustadt",
    anchors: [
      "Pat:49:1349", // Wien
      "Pat:43:4562", // Pottendorf-Landegg
      "Pat:43:3318", // Ebenfurth
      "Pat:43:5210", // Wiener Neustadt
    ],
  },
  {
    id: "512",
    oebb: "512",
    name: "Wien – Ebenfurth – Sopron – Deutschkreutz",
    anchors: [
      "Pat:49:1349", // Wien
      "Pat:43:3318", // Ebenfurth
      "Phu:08518:27001898", // Sopron
      "Pat:41:3294", // Deutschkreutz
    ],
  },
  {
    id: "513",
    oebb: "513",
    name: "Leobersdorf – Berndorf – Weissenbach-Neuhaus",
    anchors: [
      "Pat:43:4084", // Leobersdorf
      "Pat:43:3160", // Berndorf
      "Pat:43:5195", // Weissenbach-Neuhaus
    ],
  },
  {
    id: "520",
    oebb: "520",
    name: "Wiener Neustadt Hbf – Aspang – Friedberg – Hartberg – Fehring",
    anchors: [
      "Pat:43:5210", // Wiener Neustadt Hbf
      "Pat:43:7041", // Aspang
      "Pat:46:7543", // Friedberg
      "Pat:46:2022", // Hartberg
      "Pat:46:1960", // Fehring
    ],
  },
  {
    id: "521",
    oebb: "521",
    name: "Wiener Neustadt Hbf – Waldegg – Gutenstein",
    anchors: [
      "Pat:43:5210", // Wiener Neustadt Hbf
      "Pat:43:7099", // Waldegg
      "Pat:43:7105", // Gutenstein
    ],
  },
  {
    id: "522",
    oebb: "522",
    name: "Wiener Neustadt Hbf – Grünbach – Puchberg am Schneeberg",
    anchors: [
      "Pat:43:5210", // Wiener Neustadt Hbf
      "Pat:43:7116", // Grünbach
      "Pat:43:7120", // Puchberg am Schneeberg
    ],
  },
  {
    id: "524",
    oebb: "524",
    name: "Wiener Neustadt Hbf – Sopron",
    anchors: [
      "Pat:43:5210", // Wiener Neustadt Hbf
      "Pat:41:4177", // Mattersburg
      "Phu:08518:27001898", // Sopron
    ],
  },
  {
    id: "530",
    oebb: "530",
    name: "Graz – Feldbach – Fehring – Szentgotthárd",
    anchors: [
      "Pat:46:3040", // Graz
      "Pat:46:1923", // Feldbach
      "Pat:46:1960", // Fehring
      "Phu:31583:27000652", // Szentgotthárd
    ],
  },
  {
    id: "600",
    oebb: "600",
    name: "Graz – Bruck/Mur – Unzmarkt – Klagenfurt",
    anchors: [
      "Pat:46:3040", // Graz
      "Pat:46:2065", // Bruck
      "Pat:46:5511", // Unzmarkt
      "Pat:42:3642", // Klagenfurt
    ],
  },
  {
    id: "601",
    oebb: "601",
    name: "Friesach – St. Veit a. d. Glan – Klagenfurt Hbf",
    anchors: [
      "Pat:42:3625", // Friesach
      "Pat:42:3633", // St. Veit a. d. Glan
      "Pat:42:3642", // Klagenfurt Hbf
    ],
  },
  {
    id: "620",
    oebb: "620",
    name: "Pusarnitz – Spittal-Millstättersee – Villach – Klagenfurt – Bleiburg – Wolfsberg",
    anchors: [
      "Pat:42:2127", // Pusarnitz
      "Pat:42:2128", // Spittal-Millstätter See
      "Pat:42:3654", // Villach
      "Pat:42:3642", // Klagenfurt
      "Pat:42:3825", // Bleiburg
      "Pat:42:3715", // Wolfsberg
    ],
  },
  {
    id: "650",
    oebb: "650",
    name: "St. Veit a. d. Glan – Feldkirchen in Kärnten – Villach",
    anchors: [
      "Pat:42:3633", // St. Veit a. d. Glan
      "Pat:42:3807", // Feldkirchen in Kärnten
      "Pat:42:3654", // Villach
    ],
  },
  {
    id: "660",
    oebb: "660",
    name: "Klagenfurt – Weizelsdorf",
    anchors: [
      "Pat:42:3642", // Klagenfurt
      "Pat:42:3844", // Weizelsdorf
    ],
  },
  {
    id: "670",
    oebb: "670",
    name: "Villach – Arnoldstein – Hermagor/ Tarvisio",
    anchors: [
      "Pat:42:3654", // Villach
      "Pat:42:3662", // Arnoldstein
      "Pat:42:3907", // Hermagor
    ],
  },
  {
    id: "700",
    oebb: "700",
    name: "Wien Hbf – Bruck a.d. Leitha – Pamhagen/ Eisenstadt/ Hegyeshalom",
    anchors: [
      "Pat:49:1349", // Wien Hbf
      "Pat:43:3209", // Bruck/Leitha
      "Phu:17905:27000493", // Hegyeshalom
    ],
  },
  {
    id: "701",
    oebb: "701",
    name: "Wien Hbf – Bruck a.d. Leitha – Kittsee – Bratislava hl.st.",
    anchors: [
      "Pat:49:1349", // Wien Hbf
      "Pat:43:3209", // Bruck/Leitha
      "Pat:41:5972", // Kittsee
      "Psk:56:2", // Bratislava-Petržalka
    ],
  },
  {
    id: "720",
    oebb: "720",
    name: "Wien Hbf – Kledering – Traiskirchen Aspangbahn – Wiener Neustadt",
    anchors: [
      "Pat:49:1349", // Wien Hbf
      "Pat:43:3895", // Kledering
      "Pat:43:4995", // Traiskirchen Aspangbahn
      "Pat:43:5210", // Wiener Neustadt
    ],
  },
  {
    id: "730",
    oebb: "730",
    name: "Wien Hbf – Neusiedl am See – Eisenstadt – Wulkaprodersdorf",
    anchors: [
      "Pat:49:1349", // Wien Hbf
      "Pat:41:4351", // Neusiedl am See
      "Pat:41:3351", // Eisenstadt
      "Pat:41:5286", // Wulkaprodersdorf
    ],
  },
  {
    id: "731",
    oebb: "731",
    name: "Wien Hbf – Neusiedl am See – Pamhagen – Fertöszentmiklós",
    anchors: [
      "Pat:49:1349", // Wien Hbf
      "Pat:41:4351", // Neusiedl am See
      "Pat:41:4464", // Pamhagen
      "Phu:15343:27001902", // Fertőszentmiklós
    ],
  },
  {
    id: "800",
    oebb: "800",
    name: "Wien Franz-Josefs-Bahnhof – Tulln – Sigmundsherberg – Gmünd NÖ – Ceské Velenice",
    anchors: [
      "Pat:49:345", // Wien Franz-Josefs-Bahnhof
      "Pat:43:5034", // Tulln
      "Pat:43:4789", // Sigmundsherberg
      "Pat:43:7169", // Gmünd NÖ
      "Pcz:0:5473632", // Ceské Velenice
    ],
  },
  {
    id: "810",
    oebb: "810",
    name: "Wien Franz-Josefs-Bahnhof – Tulln – Krems a.d. Donau",
    anchors: [
      "Pat:49:345", // Wien Franz-Josefs-Bahnhof
      "Pat:43:5034", // Tulln
      "Pat:43:3993", // Krems a.d. Donau
    ],
  },
  {
    id: "820",
    oebb: "820",
    name: "St. Pölten – Herzogenburg – Krems a.d. Donau – Hadersdorf am Kamp – Horn – Sigmundsherberg",
    anchors: [
      "Pat:43:4848", // St. Pölten
      "Pat:43:8003", // Herzogenburg
      "Pat:43:3993", // Krems
      "Pat:43:3660", // Hadersdorf/Kamp
      "Pat:43:3784", // Horn
      "Pat:43:4789", // Sigmundsherberg
    ],
  },
  {
    id: "900",
    oebb: "900",
    name: "Wien S-Bahn (Gesamtverkehr Mödling – Meidling – Floridsdorf – Strebersdorf)",
    anchors: [
      "Pat:43:4239", // Mödling
      "Pat:49:1015", // Wien Meidling
      "Pat:49:1349", // Wien Hbf
      "Pat:49:1040", // Wien Praterstern
      "Pat:49:334", // Wien Floridsdorf
      "Pat:49:1333", // Wien Strebersdorf
    ],
  },
  {
    id: "901",
    oebb: "901",
    name: "Wien – Gänserndorf – Hohenau – Břeclav/ Marchegg",
    anchors: [
      "Pat:49:1349", // Wien
      "Pat:43:3622", // Gänserndorf
      "Pat:43:3778", // Hohenau
      "Pcz:0:5433425", // Břeclav
    ],
  },
  {
    id: "902",
    oebb: "902",
    name: "Wien – Wolkersdorf – Mistelbach – Laa a.d. Thaya",
    anchors: [
      "Pat:49:1349", // Wien
      "Pat:43:5274", // Wolkersdorf
      "Pat:43:4202", // Mistelbach
      "Pat:43:4015", // Laa/Thaya
    ],
  },
  {
    id: "903",
    oebb: "903",
    name: "Wien – Stockerau – Tullnerfeld/ Hollabrunn – Retz – Znojmo",
    anchors: [
      "Pat:49:1349", // Wien
      "Pat:43:4884", // Stockerau
      "Pat:43:3780", // Hollabrunn
      "Pat:43:4656", // Retz
    ],
  },
  {
    id: "907",
    oebb: "907",
    name: "Wien Floridsdorf/ Wien Meidling – Flughafen Wien – Wolfsthal",
    anchors: [
      "Pat:49:334", // Wien Floridsdorf
      "Pat:43:4708", // Flughafen Wien
      "Pat:43:5271", // Wolfsthal
    ],
  },
  {
    id: "980",
    oebb: "980",
    name: "Wien Hütteldorf – Wien Hbf – Wien Hirschstetten – Marchegg – Bratislava",
    anchors: [
      "Pat:49:560", // Wien Hütteldorf
      "Pat:49:1349", // Wien Hbf
      "Pat:49:532", // Wien Hirschstetten
      "Pat:43:4132", // Marchegg
      "Psk:56:1", // Bratislava
    ],
  },
  {
    id: "917",
    oebb: "917",
    name: "Wien Mitte CAT – Flughafen Wien CAT",
    anchors: [
      "Pat:49:743", // Wien Mitte
      "Pat:43:4708", // Flughafen Wien
    ],
  },
  {
    id: "945",
    oebb: "945",
    name: "Wien Handelskai – Wien Heiligenstadt – Wien Hütteldorf",
    anchors: [
      "Pat:49:1705", // Wien Handelskai
      "Pat:49:491", // Wien Heiligenstadt
      "Pat:49:560", // Wien Hütteldorf
    ],
  },
];

export const CORRIDORS: CorridorDef[] = [...OEBB_CORRIDORS, ...ZUGX_CORRIDORS];

/**
 * the Bildfahrplan sheets of a country: Austria's above, the others' from
 * `packages/netz/countries/<id>.toml` and generated `<id>-*.toml` (Germany: de-kbs.toml from the
 * Kursbuch's tables, scripts/kbs.ts) (`[[corridors]]`, none if there's no file)
 */
export function countryCorridors(country: string): CorridorDef[] {
  if (country === "at") return CORRIDORS;
  const dir = join(import.meta.dirname, "..", "countries");
  const files = readdirSync(dir)
    .filter((f) => f === `${country}.toml` || (f.startsWith(`${country}-`) && f.endsWith(".toml")))
    .sort();
  return files.flatMap(
    (f) => readToml<{ corridors?: CorridorDef[] }>(join(dir, f), {}).corridors ?? [],
  );
}

/** ids of zugx corridors replaced by ÖBB Fahrplanbilder (old links keep working) */
export const CORRIDOR_ALIASES: Record<string, string> = {
  brenner: "300",
  arlberg: "400",
  tauern: "220",
  pyhrn: "140",
  ennstal: "250",
  nordbahn: "901",
  ostbahn: "700",
  "westbahn-alt": "110",
  summerau: "141",
  fjb: "800",
  kamptal: "820",
  innviertel: "150",
  aspang: "520",
  rheintal: "401",
  "910": "980",
};

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

/** Ordered corridor stations with km. */
/** great-circle length (metres) of a trip's path from stop i to stop j (NaN if a station is unknown) */
function pathMetres(feed: Feed, trip: Trip, i: number, j: number): number {
  let km = 0;
  for (let m = i; m < j; m++) {
    const a = feed.stations.get(trip.stops[m]!.st);
    const b = feed.stations.get(trip.stops[m + 1]!.st);
    if (!a || !b) return NaN;
    km += haversineKm(a, b);
  }
  return km * 1000;
}

/**
 * whether a stop between stops i and j of the trip lacks a track distance: the shape has holes
 * there and its distance comes out short (MVO 2027: Schwarzach – Saalfelden 26 km on some trips,
 * 45 km on the others; St. Pölten – Linz 24 km instead of 122)
 */
const holed = (trip: Trip, i: number, j: number) =>
  trip.stops.slice(i + 1, j).some((x) => !Number.isFinite(x.dist));

export function corridorStations(
  feed: Feed,
  def: CorridorDef,
  names?: Map<string, string>,
  /**
   * trains of the whole year, for segments without a train on the reference day (a closure,
   * e.g. Finnentrop – Siegen on 2026-11-24): their stations from these
   */
  fallback?: Feed,
  /** gets the stations left out by `bothWays` */
  oneWay?: Set<string>,
): CorridorStation[] {
  if (def.km) {
    const major = new Set(def.major);
    return def.anchors
      .map((id, i) => ({
        id,
        name: names?.get(id) ?? feed.stations.get(id)?.name ?? id,
        km: Math.round(def.km![i]! * 10) / 10,
        major: major.has(id),
      }))
      .sort((a, b) => a.km - b.km);
  }
  const anchorIdx = new Map(def.anchors.map((a, i) => [a, i]));
  // station → relative positions (0..1) within anchor segment k, and the directions it's served
  // in (1 forward, 2 backward)
  const between = new Map<string, { k: number; f: number[]; d: number }>();

  // pass 1: every trip hop between two consecutive anchors
  interface Hop {
    trip: Trip;
    i: number;
    j: number;
    k: number;
    forward: boolean;
    /** track metres between the anchors (NaN if unknown) */
    span: number;
    /** span, or with detourByPath the great-circle path along the trip's stops (metres) */
    len: number;
    /** a stop between without track distance: span is only a lower bound (see holed) */
    holed: boolean;
  }
  const hops: Hop[] = [];
  const byPath = new Set((def.detourByPath ?? []).map((a) => def.anchors.indexOf(a)));
  const listed = def.lineStations ? new Set(def.lineStations) : undefined;
  const order = new Map((def.lineStations ?? []).map((id, n) => [id, n]));
  /** the trip runs on another line between its stops i and j (see lineStations) */
  const offLine = (trip: Trip, i: number, j: number) => {
    if (!listed || j - i < 2) return false;
    const a = order.get(trip.stops[i]!.st);
    const b = order.get(trip.stops[j]!.st);
    if (a === undefined || b === undefined) return false;
    // the line's own stations between the two: none listed (or not resolved) → can't tell
    const [lo, hi] = a < b ? [a, b] : [b, a];
    if (hi - lo < 2) return false;
    const stops = trip.stops.slice(i + 1, j).map((x) => x.st);
    const own = stops.filter((st) => {
      const n = order.get(st);
      return n !== undefined && n > lo && n < hi;
    }).length;
    return own === 0 && stops.filter((st) => !listed.has(st)).length > stops.length / 2;
  };
  const collect = (from: Feed, only?: Set<number>) => {
    // the trips with two anchor stops (no hop without), in feed order
    const ix = tripIndex(from);
    const anchorStops = new Uint8Array(from.trips.length);
    const withHops = new Set<number>();
    for (const id of anchorIdx.keys())
      for (const i of ix.byStation.get(id) ?? []) if (++anchorStops[i]! === 2) withHops.add(i);
    for (const n of [...withHops].sort((a, b) => a - b)) {
      const trip = from.trips[n]!;
      const idx = trip.stops.map((s) => anchorIdx.get(s.st));
      for (let i = 0; i < trip.stops.length; i++) {
        const ai = idx[i];
        if (ai === undefined) continue;
        // next anchor stop of this trip
        let j = i + 1;
        while (j < trip.stops.length && idx[j] === undefined) j++;
        const aj = idx[j];
        if (aj === undefined || Math.abs(aj - ai) !== 1) continue;
        const span = trip.stops[j]!.dist - trip.stops[i]!.dist;
        const k = Math.min(ai, aj);
        if (only && !only.has(k)) continue;
        const len = Number.isFinite(span) || !byPath.has(k) ? span : pathMetres(from, trip, i, j);
        if (offLine(trip, i, j)) continue;
        hops.push({ trip, i, j, k, forward: aj > ai, span, len, holed: holed(trip, i, j) });
      }
    }
  };
  collect(feed);
  if (fallback) {
    const empty = new Set(
      def.anchors.slice(1).flatMap((_, k) => (hops.some((h) => h.k === k) ? [] : [k])),
    );
    if (empty.size) collect(fallback, empty);
  }
  // the corridor follows the shortest route between anchors: hops more than
  // `detour` longer than the shortest one took a parallel line (see detourByPath without track
  // distances).
  const segDist: number[][] = def.anchors.slice(1).map(() => []);
  // a track distance clearly shorter than the straight line between the anchors is broken (it
  // would set minSpan and push the proper distances out as detours)
  const crow = def.anchors.slice(1).map((a, k) => {
    const A = feed.stations.get(def.anchors[k]!);
    const B = feed.stations.get(a);
    return A && B ? haversineKm(A, B) * 1000 : 0;
  });
  const plausible = (h: Hop) => !(h.len > 0) || h.len >= crow[h.k]! * 0.99;
  const minSpan = def.anchors.slice(1).map((_, k) => {
    const all = hops.filter((h) => h.k === k && h.len > 0 && !h.holed && plausible(h));
    // detourStopping: the trains with the most stops between the anchors (they measure the line
    // most finely), the shortest of them
    const most = Math.max(0, ...all.map((h) => Math.abs(h.j - h.i)));
    const ref = def.detourStopping ? all.filter((h) => Math.abs(h.j - h.i) === most) : all;
    const spans = ref.map((h) => h.len);
    return spans.length ? Math.min(...spans) : NaN;
  });
  const detour = def.detour ?? 0.12;
  const nonstop = new Set((def.nonstop ?? []).map((k) => def.anchors.indexOf(k)));

  for (const h of hops) {
    const { trip, i, j, k, forward, len } = h;
    // (a holed span is too short: still a detour if longer than allowed, else not a distance)
    if (len > 0 && len > minSpan[k]! * (1 + detour)) continue;
    if (!h.holed && !plausible(h)) continue;
    const span = h.holed ? NaN : h.span;
    if (span > 0) segDist[k]!.push(span / 1000);
    if (nonstop.has(k)) continue;
    const da = trip.stops[i]!.dist;
    for (let m = i + 1; m < j; m++) {
      const s = trip.stops[m]!;
      // by track distance; without it (no shape: MVO's Austrian feed lacks about half of them)
      // by the straight-line distances to the hop's ends
      let f = Number.isFinite(span) && span > 0 ? (s.dist - da) / span : NaN;
      if (!Number.isFinite(f)) {
        const A = feed.stations.get(trip.stops[i]!.st);
        const B = feed.stations.get(trip.stops[j]!.st);
        const S = feed.stations.get(s.st);
        if (!A || !B || !S) continue;
        const dA = haversineKm(A, S);
        f = dA / (dA + haversineKm(S, B) || 1);
      }
      if (!forward) f = 1 - f;
      let e = between.get(s.st);
      if (!e) between.set(s.st, (e = { k, f: [], d: 0 }));
      if (e.k === k) {
        e.f.push(Math.min(1, Math.max(0, f)));
        e.d |= forward ? 1 : 2;
      }
    }
  }

  // pass 2: local trains that start or end between anchors (e.g. the Semmering R trains
  // Payerbach-Reichenau ↔ Mürzzuschlag, which serve Küb, Eichberg, Wolfsbergkogel) never form an
  // anchor-to-anchor hop. Place their extra stops between two stations already known in the same
  // segment, by track distance, but only to close small gaps: the two must be neighbours in the
  // corridor and at most GAP_KM apart. Long-distance sheets (e.g. 501: Flughafen Wien →
  // Mürzzuschlag) intentionally show only the through trains' stops, the local ones are on their
  // own sheets. Repeat until nothing new.
  const GAP_KM = 20;
  const segLen = segDist.map((d) => (d.length ? median(d) : NaN));
  for (let iter = 0; iter < 5; iter++) {
    // corridor position: anchor index + fraction within the following segment
    const g = new Map<string, number>(def.anchors.map((a, i) => [a, i]));
    for (const [id, e] of between) if (!g.has(id)) g.set(id, e.k + median(e.f));
    const sortedG = [...new Set(g.values())].sort((x, y) => x - y);
    const neighbours = (x: number, y: number) => {
      const [lo, hi] = x < y ? [x, y] : [y, x];
      return !sortedG.some((v) => v > lo + 1e-9 && v < hi - 1e-9);
    };
    const found = new Map<string, { k: number; f: number[]; d: number }>();
    // only trips with two stops at known stations place any: from the station index, in feed order
    const ix = tripIndex(feed);
    const knownStops = new Uint32Array(feed.trips.length);
    const withTwo: number[] = [];
    for (const id of g.keys())
      for (const i of ix.byStation.get(id) ?? []) if (++knownStops[i]! === 2) withTwo.push(i);
    for (const t of withTwo.sort((a, b) => a - b)) {
      const trip = feed.trips[t]!;
      const known: number[] = [];
      trip.stops.forEach((st, i) => g.has(st.st) && known.push(i));
      for (let n = 0; n + 1 < known.length; n++) {
        const p = known[n]!;
        const q = known[n + 1]!;
        if (q - p < 2) continue;
        const gp = g.get(trip.stops[p]!.st)!;
        const gq = g.get(trip.stops[q]!.st)!;
        const k = Math.floor(Math.min(gp, gq));
        if (Math.max(gp, gq) > k + 1 || gp === gq || nonstop.has(k)) continue;
        if (!neighbours(gp, gq) || !(Math.abs(gq - gp) * segLen[k]! <= GAP_KM)) continue;
        // track distance must fit the corridor between the two (no parallel line)
        let span = trip.stops[q]!.dist - trip.stops[p]!.dist;
        const expected = Math.abs(gq - gp) * segLen[k]! * 1000;
        if (span > 0 && Number.isFinite(expected) && span > expected * (1 + detour)) continue;
        if (holed(trip, p, q)) span = NaN;
        for (let m = p + 1; m < q; m++) {
          const st = trip.stops[m]!;
          if (g.has(st.st)) continue;
          let frac =
            Number.isFinite(span) && span > 0 ? (st.dist - trip.stops[p]!.dist) / span : NaN;
          if (!Number.isFinite(frac)) {
            const A = feed.stations.get(trip.stops[p]!.st);
            const B = feed.stations.get(trip.stops[q]!.st);
            const S = feed.stations.get(st.st);
            if (!A || !B || !S) continue;
            const dA = haversineKm(A, S);
            frac = dA / (dA + haversineKm(S, B) || 1);
          }
          const f = gp + Math.min(1, Math.max(0, frac)) * (gq - gp) - k;
          let e = found.get(st.st);
          if (!e) found.set(st.st, (e = { k, f: [], d: 0 }));
          if (e.k === k) {
            e.f.push(f);
            e.d |= gq > gp ? 1 : 2;
          }
        }
      }
    }
    if (!found.size) break;
    for (const [id, e] of found) between.set(id, e);
  }

  const anchorKm = [0];
  def.anchors.slice(1).forEach((a, k) => {
    let d = segDist[k]!.length ? median(segDist[k]!) : NaN;
    if (!Number.isFinite(d)) {
      const A = feed.stations.get(def.anchors[k]!);
      const B = feed.stations.get(a);
      d = A && B ? haversineKm(A, B) * 1.15 : 0;
    }
    anchorKm.push(anchorKm[k]! + d);
  });

  const nameOf = (id: string) => names?.get(id) ?? feed.stations.get(id)?.name ?? id;
  const major = new Set([...def.anchors, ...(def.major ?? [])]);
  const out: CorridorStation[] = def.anchors.map((id, i) => ({
    id,
    name: nameOf(id),
    km: anchorKm[i]!,
    major: true,
  }));
  const bothWays = new Set((def.bothWays ?? []).map((a) => def.anchors.indexOf(a)));
  for (const [id, { k, f, d }] of between) {
    if (anchorIdx.has(id)) continue;
    if (bothWays.has(k) && d !== 3) {
      oneWay?.add(id);
      continue;
    }
    // positions from trips without a usable shape distance come out NaN (MVO's Austrian feed
    // lacks the shapes of about half its trips): leave them out, and the station if nothing is left
    const fs = f.filter(Number.isFinite);
    if (!fs.length) continue;
    const a = anchorKm[k]!;
    const b = anchorKm[k + 1]!;
    out.push({ id, name: nameOf(id), km: a + median(fs) * (b - a), major: major.has(id) });
  }
  out.sort((x, y) => x.km - y.km);
  for (const s of out) s.km = Math.round(s.km * 10) / 10;
  return out;
}

/**
 * Corridor runs of one trip: maximal sequences of consecutive trip stops that
 * are corridor stations in monotonic order. A non-corridor stop in between
 * (train left the corridor) or a direction change splits the run.
 */
export type CorridorRun = Omit<CorridorTrain, "days" | "origin">;

/**
 * Does the trip run along the corridor between its stops i and j, which skip the corridor
 * stations `skipped` (indexes)? false = it took a parallel line (e.g. the high-speed line Wien –
 * St. Pölten instead of the old line via Neulengbach), so the run is cut there.
 */
export type OnLine = (trip: Trip, i: number, j: number, skipped: number[]) => boolean;

/** a station's distance from a shape between two positions, kept across the sheets */
const distances = new WeakMap<Shape, Map<string, number>>();
function distanceOf(
  shape: Shape,
  id: string,
  st: { lat: number; lon: number },
  fromM: number,
  toM: number,
) {
  let m = distances.get(shape);
  if (!m) distances.set(shape, (m = new Map()));
  const key = `${id}|${fromM}|${toM}`;
  let d = m.get(key);
  if (d === undefined) m.set(key, (d = shapeDistanceKm(shape, st.lat, st.lon, fromM, toM)));
  return d;
}

/**
 * {@link OnLine} from the GTFS shapes: the train's route between the two stops must pass within
 * `maxKm` of every skipped station. 3 km separates the cases in the ÖBB data: bypasses of the same
 * corridor stay within 1.5 km (Westbahn at Säusenstein, Unterinntal line at Schwaz), parallel lines
 * are ≥ 3.6 km away (high-speed line vs. Neulengbach 8.7 km, Pottendorfer Linie 13 km, Jauntal
 * 3.6 km). Trips without shape or unknown stations count as on the line.
 */
export function shapeOnLine(
  feed: Feed,
  stations: CorridorStation[],
  shapes: Map<string, Shape>,
  maxKm = 3,
): OnLine {
  const cache = new Map<string, boolean>();
  return (trip, i, j, skipped) => {
    const shape = trip.shape ? shapes.get(trip.shape) : undefined;
    if (!shape) return true;
    const a = trip.stops[i]!;
    const b = trip.stops[j]!;
    const key = `${trip.shape}|${a.st}|${b.st}|${skipped.join(",")}`;
    let ok = cache.get(key);
    if (ok === undefined) {
      ok = skipped.every((k) => {
        const st = feed.stations.get(stations[k]!.id);
        return !st || distanceOf(shape, stations[k]!.id, st, a.dist, b.dist) <= maxKm;
      });
      cache.set(key, ok);
    }
    return ok;
  };
}

/**
 * the shape is only a straight line between two stops (no point of it is more than 1 km away from
 * both): it doesn't tell which line the train takes
 */
export function straightBetween(
  shape: Shape,
  a: { lat: number; lon: number },
  b: { lat: number; lon: number },
): boolean {
  const nearest = (p: { lat: number; lon: number }) => {
    let [at, best] = [-1, 1];
    for (let i = 0; i < shape.lat.length; i++) {
      const d = haversineKm(p, { lat: shape.lat[i]!, lon: shape.lon[i]! });
      if (d < best) [at, best] = [i, d];
    }
    return at;
  };
  const [i, j] = [nearest(a), nearest(b)].sort((x, y) => x - y) as [number, number];
  if (i < 0 || i === j) return false;
  for (let k = i + 1; k < j; k++) {
    const p = { lat: shape.lat[k]!, lon: shape.lon[k]! };
    if (haversineKm(p, a) > 1 && haversineKm(p, b) > 1) return false;
  }
  return true;
}

/** top speed (km/h) assumed where the line's permitted speed isn't known */
const CLASSIC_LINE = 160;

/**
 * {@link OnLine} for shapes with straight lines between the stops (DELFI's long-distance trains:
 * ICE 218 Ravensburg – Biberach passes 6 km from Aulendorf): where the shape says no but knows
 * nothing in between, the running time decides, at the line's permitted speeds. A train on the
 * high-speed line is too fast for the old one.
 */
export function straightOnLine(
  feed: Feed,
  stations: CorridorStation[],
  shapes: Map<string, Shape>,
  byShape: OnLine,
  speed?: SpeedLookup,
): OnLine {
  const straight = new Map<string, boolean>();
  const byCat = new Map<string, OnLine>();
  return (trip, i, j, skipped) => {
    if (byShape(trip, i, j, skipped)) return true;
    const shape = trip.shape ? shapes.get(trip.shape) : undefined;
    const [a, b] = [trip.stops[i]!.st, trip.stops[j]!.st];
    const [A, B] = [feed.stations.get(a), feed.stations.get(b)];
    if (!shape || !A || !B) return false;
    const key = `${trip.shape}|${a}|${b}`;
    let only = straight.get(key);
    if (only === undefined) straight.set(key, (only = straightBetween(shape, A, B)));
    if (!only) return false;
    let bySpeed = byCat.get(trip.cat);
    if (!bySpeed) {
      const v = stations
        .slice(1)
        .map(
          (s, k) =>
            speed?.(stations[k]!.id, s.id, trip.cat, s.km - stations[k]!.km) ?? CLASSIC_LINE,
        );
      byCat.set(trip.cat, (bySpeed = speedOnLine(stations, v)));
    }
    return bySpeed(trip, i, j, skipped);
  };
}

/** {@link OnLine} from the running time: see CorridorDef.maxSpeed */
export function speedOnLine(stations: CorridorStation[], maxSpeed: number | number[]): OnLine {
  return (trip, i, j, skipped) => {
    const min = trip.stops[j]!.arr - trip.stops[i]!.dep;
    if (!Number.isFinite(min)) return true;
    // the shortest running time from the stop before the skipped stations to the one after
    let fastest = 0;
    for (let k = skipped[0]! - 1; k <= skipped.at(-1)!; k++) {
      const v = typeof maxSpeed === "number" ? maxSpeed : maxSpeed[k]!;
      fastest += (Math.abs(stations[k + 1]!.km - stations[k]!.km) / (v * 0.92)) * 60;
    }
    // times are whole minutes: up to one more than the timetable says
    return min > 0 && min + 1 > fastest;
  };
}

/** a station's projection onto a shape, kept per search radius and shape across the sheets */
const projections = new Map<number, WeakMap<Shape, Map<string, { km: number; alongM: number }>>>();
function projectionOf(shape: Shape, id: string, lat: number, lon: number, near: number) {
  let byShape = projections.get(near);
  if (!byShape) projections.set(near, (byShape = new WeakMap()));
  let m = byShape.get(shape);
  if (!m) byShape.set(shape, (m = new Map()));
  let p = m.get(id);
  if (!p) m.set(id, (p = shapeProjection(shape, lat, lon, near)));
  return p;
}

/**
 * Adds passing points: sheet stations the train passes without stopping (its shape runs within
 * `maxKm` of them) between two of its stops, with times interpolated by track distance. Without
 * them, trains running through a sheet non-stop (e.g. RJX Wien – Graz through Wiener Neustadt and
 * Mürzzuschlag on sheet 500) would have no points on it at all. 300 m: trains running through a
 * station pass within 0–140 m of its coordinate, lines alongside stay ≥ 640 m away (high-speed line
 * near Hütteldorf/Pottenbrunn).
 *
 * Times: with `speed` (permitted speeds from the VzG data) the running time between two stops is
 * spread over the passed stations by the time at the permitted speed (capped at the category's top
 * speed) per stretch; without, or where unknown, by distance.
 */
/** (station A, station B, category, stretch length km) → average speed km/h, if known */
export type SpeedLookup = (
  stA: string,
  stB: string,
  cat: string,
  lengthKm: number,
) => number | undefined;

/** a shape's bounding box [s, n, w, e], kept across the sheets */
const boxes = new WeakMap<Shape, [number, number, number, number]>();
function shapeBox(shape: Shape) {
  let b = boxes.get(shape);
  if (!b) {
    let [s, n, w, e] = [90, -90, 180, -180];
    for (let i = 0; i < shape.lat.length; i++) {
      s = Math.min(s, shape.lat[i]!);
      n = Math.max(n, shape.lat[i]!);
      w = Math.min(w, shape.lon[i]!);
      e = Math.max(e, shape.lon[i]!);
    }
    boxes.set(shape, (b = [s, n, w, e]));
  }
  return b;
}

/**
 * a passing time in tenths of a minute, never a whole minute (6 s beside it instead): the sheets
 * tell passing from stopping by that (isPass in the web app), stops have whole minutes. Between
 * the stops' times `from` and `to`; the same minute at both leaves no room for it.
 */
export function passTime(t: number, from: number, to: number): number {
  const v = Math.round(t * 10);
  if (v % 10 !== 0 || to <= from) return v / 10;
  const later = v / 10 >= to ? false : v / 10 <= from || t * 10 >= v;
  return (later ? v + 1 : v - 1) / 10;
}

export function passingPoints(
  feed: Feed,
  stations: CorridorStation[],
  shapes: Map<string, Shape>,
  maxKm = 0.3,
  speed?: SpeedLookup,
): ((trip: Trip) => Trip) & {
  /** the trip's shape passes sheet stations (else the function returns the trip unchanged) */
  passes(trip: Trip): boolean;
  /** the sheet's stations' bounding box, padded: shapes not overlapping it pass none */
  box: { s: number; n: number; w: number; e: number };
} {
  // per station: maxKm in degrees (a hair more), in shapeProjection's metric (km per degree at
  // the station's latitude): a shape's bounding box farther away has no point within maxKm
  const padLat = (maxKm / 110.57) * 1.01 + 1e-6;
  const coords = stations.flatMap((s) => {
    const st = feed.stations.get(s.id);
    if (!st) return [];
    const padLon = (maxKm / (111.32 * Math.cos((st.lat * Math.PI) / 180))) * 1.01 + 1e-6;
    return [{ id: s.id, lat: st.lat, lon: st.lon, padLon }];
  });
  const pad = 0.02; // ≈ 2 km
  const box = coords.reduce(
    (b, c) => ({
      s: Math.min(b.s, c.lat - pad),
      n: Math.max(b.n, c.lat + pad),
      w: Math.min(b.w, c.lon - pad),
      e: Math.max(b.e, c.lon + pad),
    }),
    { s: 90, n: -90, w: 180, e: -180 },
  );
  // per shape: sheet stations on its route, with their position along the shape (in that order)
  const perShape = new Map<string, { id: string; alongM: number }[]>();
  const onShape = (id: string, shape: Shape) => {
    let r = perShape.get(id);
    if (r) return r;
    r = [];
    // shape's bounding box overlaps the sheet's (also long segments without a vertex inside)
    const [s, n, w, e] = shapeBox(shape);
    if (s <= box.n && n >= box.s && w <= box.e && e >= box.w)
      for (const c of coords) {
        if (
          c.lat < s - padLat ||
          c.lat > n + padLat ||
          c.lon < w - c.padLon ||
          c.lon > e + c.padLon
        )
          continue;
        // only segments within maxKm can give p.km <= maxKm: a search that far (a hair more)
        // finds the same nearest point, skipping more of the shape
        const p = projectionOf(shape, c.id, c.lat, c.lon, maxKm * 1.01 + 0.001);
        if (p.km <= maxKm && Number.isFinite(p.alongM)) r.push({ id: c.id, alongM: p.alongM });
      }
    r.sort((x, y) => x.alongM - y.alongM);
    perShape.set(id, r);
    return r;
  };
  const passedOf = (trip: Trip) => {
    const shape = trip.shape ? shapes.get(trip.shape) : undefined;
    return shape ? onShape(trip.shape!, shape) : [];
  };
  const add = (trip: Trip) => {
    const passed = passedOf(trip);
    if (!passed.length) return trip;
    let stopped: Set<string> | undefined;
    const extra: StopTime[] = [];
    for (let i = 0; i + 1 < trip.stops.length; i++) {
      const a = trip.stops[i]!;
      const b = trip.stops[i + 1]!;
      if (!(b.dist > a.dist) || !Number.isFinite(a.dep) || !Number.isFinite(b.arr)) continue;
      // the passed stations strictly between the two stops, along the shape: a range of `passed`
      let lo = 0;
      let hi = passed.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (passed[mid]!.alongM > a.dist) hi = mid;
        else lo = mid + 1;
      }
      const ps: { id: string; alongM: number }[] = [];
      for (let k = lo; k < passed.length && passed[k]!.alongM < b.dist; k++) {
        stopped ??= new Set(trip.stops.map((s) => s.st));
        if (!stopped.has(passed[k]!.id)) ps.push(passed[k]!);
      }
      if (!ps.length) continue;
      // stretches A → P1 → … → B: time per stretch ∝ length / speed
      const pts = [{ id: a.st, alongM: a.dist }, ...ps, { id: b.st, alongM: b.dist }];
      const lens = pts.slice(1).map((p, k) => (p.alongM - pts[k]!.alongM) / 1000);
      const vs = lens.map((len, k) => speed?.(pts[k]!.id, pts[k + 1]!.id, trip.cat, len));
      const known = vs.filter((v): v is number => v !== undefined);
      // unknown stretches: the average speed of the known ones (all unknown: by distance)
      const avg = known.length
        ? lens.filter((_, k) => vs[k] !== undefined).reduce((x, y) => x + y, 0) /
          lens.reduce((x, len, k) => x + (vs[k] !== undefined ? len / vs[k]! : 0), 0)
        : 1;
      const w = lens.map((len, k) => len / (vs[k] ?? avg));
      const total = w.reduce((x, y) => x + y, 0);
      let acc = 0;
      ps.forEach((p, k) => {
        acc += w[k]!;
        const t = a.dep + (acc / total) * (b.arr - a.dep);
        const tm = passTime(t, a.dep, b.arr);
        extra.push({ st: p.id, arr: tm, dep: tm, dist: p.alongM, pass: true });
      });
    }
    if (!extra.length) return trip;
    const stops = [...trip.stops, ...extra].sort((x, y) => x.dist - y.dist);
    return { ...trip, stops };
  };
  return Object.assign(add, { passes: (trip: Trip) => passedOf(trip).length > 0, box });
}

/**
 * per feed and shapes: the bounding box of each shape of tripIndex's byShape, in its order (s, n,
 * w, e; NaN without geometry), so a sheet tests them all without a call each
 */
const shapeBoxLists = new WeakMap<Feed, WeakMap<Map<string, Shape>, Float64Array>>();
function shapeBoxList(f: Feed, shapes: Map<string, Shape>): Float64Array {
  let perFeed = shapeBoxLists.get(f);
  if (!perFeed) shapeBoxLists.set(f, (perFeed = new WeakMap()));
  let b = perFeed.get(shapes);
  if (!b) {
    const ids = [...tripIndex(f).byShape.keys()];
    b = new Float64Array(ids.length * 4).fill(NaN);
    ids.forEach((id, k) => {
      const sh = shapes.get(id);
      if (sh) b!.set(shapeBox(sh), k * 4);
    });
    perFeed.set(shapes, b);
  }
  return b;
}

/** per list of workings: their indexes by the trip they start from */
const workingIndexes = new WeakMap<Working[], Map<string, number[]>>();
function workingsByFrom(ws: Working[]) {
  let m = workingIndexes.get(ws);
  if (!m) {
    m = new Map();
    ws.forEach((w, i) => {
      let l = m!.get(w.from.id);
      if (!l) m!.set(w.from.id, (l = []));
      l.push(i);
    });
    workingIndexes.set(ws, m);
  }
  return m;
}

/** per feed: the trips (indexes) stopping at each station, once per stop, and per shape */
const tripIndexes = new WeakMap<
  Feed,
  { byStation: Map<string, number[]>; byShape: Map<string, number[]> }
>();
function tripIndex(f: Feed) {
  let x = tripIndexes.get(f);
  if (!x) {
    x = { byStation: new Map(), byShape: new Map() };
    f.trips.forEach((t, i) => {
      for (const s of t.stops) {
        let l = x!.byStation.get(s.st);
        if (!l) x!.byStation.set(s.st, (l = []));
        l.push(i);
      }
      if (t.shape) {
        let l = x!.byShape.get(t.shape);
        if (!l) x!.byShape.set(t.shape, (l = []));
        l.push(i);
      }
    });
    tripIndexes.set(f, x);
  }
  return x;
}

export function corridorRuns(
  trip: Trip,
  stationIdx: Map<string, number>,
  onLine?: OnLine,
  /** called with the corridor station indexes (lo < hi) where the trip leaves the line */
  bypassed?: (lo: number, hi: number) => void,
): CorridorRun[] {
  const out: CorridorRun[] = [];
  let cur: [number, number | null, number | null][] = [];
  let passes: number[] = [];
  let dir: 1 | -1 | 0 = 0;
  const flush = () => {
    if (cur.length >= 2 && dir !== 0) {
      // start / end of the run: no arrival / departure shown
      cur[0]![1] = null;
      cur[cur.length - 1]![2] = null;
      const pass = passes.filter((k) => k !== cur[0]![0] && k !== cur.at(-1)![0]);
      out.push({
        cat: trip.cat,
        nr: trip.nr,
        dir,
        headsign: trip.headsign,
        pts: cur,
        ...(pass.length ? { pass } : {}),
      });
    }
    cur = [];
    passes = [];
    dir = 0;
  };
  let lastI = -1;
  trip.stops.forEach((s, i) => {
    const k = stationIdx.get(s.st);
    if (k === undefined) {
      flush();
      return;
    }
    // skipping stations of the corridor: only on the corridor's line (else the train left it)
    const prev = cur[cur.length - 1];
    if (prev && onLine && Math.abs(k - prev[0]) > 1) {
      const [lo, hi] = prev[0] < k ? [prev[0], k] : [k, prev[0]];
      const skipped = Array.from({ length: hi - lo - 1 }, (_, n) => lo + 1 + n);
      if (!onLine(trip, lastI, i, skipped)) {
        bypassed?.(lo, hi);
        flush();
      }
    }
    lastI = i;
    const pt: [number, number | null, number | null] = [k, s.arr, s.dep];
    if (i === 0) pt[1] = null;
    if (i === trip.stops.length - 1) pt[2] = null;
    const last = cur[cur.length - 1];
    if (last) {
      const d = k > last[0] ? 1 : k < last[0] ? -1 : 0;
      if (d === 0 || (dir !== 0 && d !== dir)) {
        flush();
      } else {
        dir = d;
      }
    }
    cur.push(pt);
    if (s.pass) passes.push(k);
  });
  flush();
  return out;
}

/** Base64 bitset, bit i = day i, MSB first. */
export function encodeDays(days: Iterable<number>, n: number): string {
  return bitsBase64(dayBits(days, n));
}

/** the bitset of encodeDays as bytes */
function dayBits(days: Iterable<number>, n: number): Uint8Array {
  const bytes = new Uint8Array(Math.ceil(n / 8));
  for (const i of days) if (i >= 0 && i < n) bytes[i >> 3]! |= 0x80 >> (i & 7);
  return bytes;
}

const bitsBase64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");

/** per running-days map and year length: each service's days as a bitset (dayBits), built once */
const serviceBitsCache = new WeakMap<
  Map<string, Set<number>>,
  Map<number, Map<string, Uint8Array>>
>();
function serviceBits(days: Map<string, Set<number>>, n: number): Map<string, Uint8Array> {
  let byN = serviceBitsCache.get(days);
  if (!byN) serviceBitsCache.set(days, (byN = new Map()));
  let m = byN.get(n);
  if (!m) {
    m = new Map([...days].map(([service, d]) => [service, dayBits(d, n)]));
    byN.set(n, m);
  }
  return m;
}

export interface YearTrips {
  /** all rail trips of the feed */
  feed: Feed;
  /** running days per service_id (day indexes from `begin`) */
  days: Map<string, Set<number>>;
  begin: string;
  end: string;
  /** vehicle workings between the trips (./workings.ts): drawn as turnarounds */
  workings?: Working[];
}

/** trip id → the trips it goes on as (`next`) or comes from (`prev`) at some stations */
interface Throughs {
  next: Map<string, Working[]>;
  prev: Map<string, Working[]>;
}
/** some of a trip's days, with the ends of the whole journey if it is longer than the trip */
interface Variant {
  origin?: string;
  headsign?: string;
  days: Set<number>;
}
/** the workings at the stations in which the train goes on, not back, after a short stop */
function throughLinks(ws: Working[], at: Set<string>): Throughs {
  const out: Throughs = { next: new Map(), prev: new Map() };
  const push = (m: Map<string, Working[]>, id: string, w: Working) =>
    m.set(id, [...(m.get(id) ?? []), w]);
  for (const w of ws) {
    const a = w.from.stops.at(-1)!;
    const b = w.to.stops[0]!;
    if (w.inferred || !at.has(a.st) || b.dep - a.arr > 15) continue;
    if (w.from.stops.at(-2)?.st === w.to.stops[1]?.st) continue;
    push(out.next, w.from.id, w);
    push(out.prev, w.to.id, w);
  }
  return out;
}
/**
 * a trip's running days by the destination and origin of the whole journey (undefined: its own);
 * the days on which the train runs only as this trip first
 */
function throughVariants(
  trip: Trip,
  days: Set<number>,
  { next, prev }: Throughs,
  name: (st: string) => string,
): Variant[] {
  const to = next.get(trip.id);
  const from = prev.get(trip.id);
  if (!to && !from) return [{ days }];
  const out = new Map<string, Variant>();
  for (const d of days) {
    const headsign = to?.find((w) => w.days.has(d))?.to.headsign;
    const first = from?.find((w) => w.days.has(d))?.from.stops[0]!.st;
    const origin = first === undefined ? undefined : name(first);
    const k = `${origin ?? ""}|${headsign ?? ""}`;
    let v = out.get(k);
    if (!v)
      out.set(
        k,
        (v = { ...(origin ? { origin } : {}), ...(headsign ? { headsign } : {}), days: new Set() }),
      );
    v.days.add(d);
  }
  return [...out].sort(([a], [b]) => a.length - b.length).map(([, v]) => v);
}

/**
 * Builds a corridor: stations from the reference-day feed, trains from the whole
 * timetable year; runs with identical times are merged and carry their running days.
 */
export function buildCorridor(
  feed: Feed,
  def: CorridorDef,
  day: string,
  source: string,
  names?: Map<string, string>,
  year?: YearTrips,
  shapes?: Map<string, Shape>,
  speed?: SpeedLookup,
  /** the railway line (VzG id) a trip runs on between two positions of its shape (metres) */
  lineOf?: (trip: Trip, fromM: number, toM: number) => string | undefined,
  /** km: a skipped station's distance from the shape still on the line, a passed one's (coarse shapes) */
  tolerance?: { line?: number; passing?: number },
): Corridor {
  if (def.categories) {
    const cats = new Set(def.categories);
    const only = (f: Feed): Feed => ({ ...f, trips: f.trips.filter((t) => cats.has(t.cat)) });
    feed = only(feed);
    if (year) year = { ...year, feed: only(year.feed) };
  }
  const oneWay = new Set<string>();
  const stations = corridorStations(feed, def, names, year?.feed, oneWay);
  const idx = new Map(stations.map((s, i) => [s.id, i]));
  const allFeed = year?.feed ?? feed;
  const byShape = shapes
    ? straightOnLine(
        allFeed,
        stations,
        shapes,
        shapeOnLine(allFeed, stations, shapes, tolerance?.line),
        speed,
      )
    : undefined;
  const bySpeed = def.maxSpeed ? speedOnLine(stations, def.maxSpeed) : undefined;
  const onLine: OnLine | undefined = bySpeed
    ? (...a) => bySpeed(...a) && (byShape?.(...a) ?? true)
    : byShape;
  const withPassing = shapes
    ? passingPoints(year?.feed ?? feed, stations, shapes, tolerance?.passing, speed)
    : undefined;
  const begin = year?.begin ?? day;
  const end = year?.end ?? day;
  const n = Temporal.PlainDate.from(begin).until(end).days + 1;
  const merged = new Map<
    string,
    { t: Omit<CorridorTrain, "days">; days: Uint8Array; segs?: [number, number, string][] }
  >();
  const src = (year ?? { feed }).feed;
  const throughs = def.through && throughLinks(year?.workings ?? [], new Set(def.through));
  /** station pairs (lo-hi) where trains leave the line in between → their train-days */
  const bypass = new Map<string, number>();
  /** trip id → key of its run that ends at the trip's last stop / starts at its first stop */
  const endKey = new Map<string, string>();
  const startKey = new Map<string, string>();
  // a run needs two corridor points: the trips with two stops on the sheet, or whose shape passes
  // its stations (the others have no runs), in feed order
  const ix = tripIndex(src);
  const stopsOn = new Uint8Array(src.trips.length);
  const candidates = new Set<number>();
  for (const id of idx.keys())
    for (const i of ix.byStation.get(id) ?? []) if (++stopsOn[i]! === 2) candidates.add(i);
  if (withPassing) {
    // shapes whose box misses the sheet's pass none of its stations (passes() is false for them)
    const sb = shapeBoxList(src, shapes!);
    const { box } = withPassing;
    let k = 0;
    for (const ts of ix.byShape.values()) {
      const o = 4 * k++;
      if (!(sb[o]! <= box.n && sb[o + 1]! >= box.s && sb[o + 2]! <= box.e && sb[o + 3]! >= box.w))
        continue;
      if (withPassing.passes(src.trips[ts[0]!]!)) for (const i of ts) candidates.add(i);
    }
  }
  for (const i of [...candidates].sort((a, b) => a - b)) {
    const trip = src.trips[i]!;
    const tripDays = year ? year.days.get(trip.service) : new Set([0]);
    if (!tripDays?.size) continue;
    const tripBits = year ? serviceBits(year.days, n).get(trip.service)! : dayBits([0], n);
    const first = trip.stops[0]!.st;
    const origin = src.stations.get(first)?.name ?? first;
    let tp = withPassing ? withPassing(trip) : trip;
    // the stops left out by bothWays: the train runs past them
    if (oneWay.size) tp = { ...tp, stops: tp.stops.filter((s) => !oneWay.has(s.st)) };
    const runs = corridorRuns(tp, idx, onLine, (lo, hi) => {
      const k = `${lo}-${hi}`;
      bypass.set(k, (bypass.get(k) ?? 0) + tripDays.size);
    });
    const lastStop = trip.stops.at(-1)!;
    const firstStop = trip.stops[0]!;
    const variants: Variant[] = throughs
      ? throughVariants(trip, tripDays, throughs, (st) => src.stations.get(st)?.name ?? st)
      : [{ days: tripDays }];
    for (const v of variants)
      for (const run of runs) {
        const { pts, headsign: own, ...head } = run;
        // key order of the JSON lines
        const t = { ...head, origin: v.origin ?? origin, headsign: v.headsign ?? own, pts };
        const bits = v.days === tripDays ? tripBits : dayBits(v.days, n);
        const key = JSON.stringify(t);
        const [ei] = pts.at(-1)!;
        if (ei === idx.get(lastStop.st)) {
          // turnarounds are of the days it does not go on
          if (!v.headsign || !endKey.has(trip.id)) endKey.set(trip.id, key);
        }
        const [si] = pts[0]!;
        if (si === idx.get(firstStop.st) && !startKey.has(trip.id)) startKey.set(trip.id, key);
        let m = merged.get(key);
        if (!m) {
          merged.set(key, (m = { t, days: new Uint8Array(tripBits.length) }));
          // the line of each stretch between two of its corridor stations (once per run)
          if (lineOf) {
            const distAt = new Map<number, number>();
            for (const s of tp.stops) {
              const k = idx.get(s.st);
              if (k !== undefined && !distAt.has(k) && Number.isFinite(s.dist))
                distAt.set(k, s.dist);
            }
            m.segs = [];
            for (let q = 1; q < pts.length; q++) {
              const [i] = pts[q - 1]!;
              const [j] = pts[q]!;
              const a = distAt.get(i);
              const b = distAt.get(j);
              const line =
                a !== undefined && b !== undefined && b > a ? lineOf(tp, a, b) : undefined;
              if (line) m.segs.push([i, j, line]);
            }
          }
        }
        for (let b = 0; b < tripBits.length; b++) m.days[b]! |= bits[b]!;
      }
  }
  // the line of every stretch (merged where consecutive stretches share it); the build keeps only
  // those on another line than the sheet's own (see build.ts)
  const trainOf = new Map<string, CorridorTrain>();
  const trains: CorridorTrain[] = [...merged].map(([key, { t, days, segs }]) => {
    const via: [number, number, string][] = [];
    for (const [i, j, line] of segs ?? []) {
      const last = via.at(-1);
      if (last && last[1] === i && last[2] === line) last[1] = j;
      else via.push([i, j, line]);
    }
    const train = { ...t, days: bitsBase64(days), ...(via.length ? { via } : {}) };
    trainOf.set(key, train);
    return train;
  });
  const t0 = (t: CorridorTrain) => t.pts[0]![2] ?? t.pts[0]![1] ?? 0;
  trains.sort((a, b) => t0(a) - t0(b) || a.nr.localeCompare(b.nr));
  // turnarounds: a run ending where its trip ends, the vehicle then working a run that starts
  // where the next trip starts (./workings.ts)
  const pos = new Map(trains.map((t, i) => [t, i]));
  const turnDays = new Map<
    string,
    { a: number; b: number; days: Set<number>; inferred: boolean }
  >();
  // only workings from a trip whose run ends on the sheet: from the index, in their order
  const ws = year?.workings ?? [];
  const byFrom = workingsByFrom(ws);
  const mine = [...endKey.keys()].flatMap((id) => byFrom.get(id) ?? []).sort((x, y) => x - y);
  for (const w of mine.map((i) => ws[i]!)) {
    const ka = endKey.get(w.from.id);
    const kb = startKey.get(w.to.id);
    const a = ka ? trainOf.get(ka) : undefined;
    const b = kb ? trainOf.get(kb) : undefined;
    // the same direction: the train continues under another number, no turnaround
    if (!a || !b || a === b || a.dir === b.dir) continue;
    const ia = pos.get(a)!;
    const ib = pos.get(b)!;
    const k = `${ia}>${ib}`;
    let e = turnDays.get(k);
    if (!e) turnDays.set(k, (e = { a: ia, b: ib, days: new Set(), inferred: w.inferred }));
    for (const d of w.days) e.days.add(d);
    e.inferred &&= w.inferred;
  }
  const turns = [...turnDays.values()]
    .sort((p, q) => p.a - q.a || p.b - q.b)
    .map((e): [number, number, string, 0 | 1] => [
      e.a,
      e.b,
      encodeDays(e.days, n),
      e.inferred ? 1 : 0,
    ]);
  // stretches with a parallel line, taken by the timetable's trains on more than a few days
  const bypasses = [...bypass]
    .filter(([, n]) => n >= 10)
    .map(([k]) => k.split("-").map(Number) as [number, number])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return {
    id: def.id,
    name: def.name,
    day,
    begin,
    end,
    source,
    stations,
    trains,
    ...(bypasses.length ? { bypass: bypasses } : {}),
    ...(turns.length ? { turns } : {}),
  };
}

/** TOML text of a corridor: one station / train per line. */
/** a sheet's file (compact layout, format 2: ./format.ts) */
export function corridorToml(c: Corridor): string {
  return toToml(encodeCorridor(c));
}
