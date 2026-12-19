# Stubaitalbahn: dichterer Takt bis Fulpmes?

Analyse, ob die Stubaitalbahn (STB, Innsbruck Hbf – Mutters Kreith – Fulpmes) mit gleich vielen oder kaum
mehr Fahrzeugen und Fahrpersonal öfter bis Fulpmes fahren kann. Grundlage:

- **Fahrplan 2027** aus den Daten von zugx (Mobilitätsverbünde Österreich, Verbund-GTFS Tirol, Stand
  2026-12-18), ausgewertet für Dienstag 2027-03-09, Samstag 2027-03-13, Sonntag 2027-03-14 und
  Samstag 2027-07-10. Alle vier Tage haben dasselbe Angebot (71 Fahrten); am Wochenende sind nur die
  Fahrzeiten in der Stadt ein bis zwei Minuten kürzer.
- **Infrastruktur** laut Wikipedia-Artikel „Stubaitalbahn“: Die Überlandstrecke ist eingleisig, mit
  Ausweichen in Sonnenburgerhof, Hölltal, Mutters, Nockhofweg, Feldeler, Kreith, Telfer Wiesen,
  Luimes und Telfes, und Fulpmes hat drei Gleise. Fahrzeuge: sechs Flexity „Cityrunner“ (351–356)
  und zwei Stadtfahrzeuge, die zusätzlich das Zugleitsystem haben. Der Artikel hält schon für 2008
  fest: „Mit dem hierfür benötigten Triebwagenauslauf (fünf Kurse) könnte man allerdings auch einen
  Halbstundentakt durchgehend bis Fulpmes fahren.“

## Heute

Tagsüber (ca. 07–21 Uhr) jede Stunde gleich:

| Fahrt         | ab          | an          | Fahrzeit |
| ------------- | ----------- | ----------- | -------- |
| Hbf → Fulpmes | Hbf :47     | Fulpmes :50 | 63 min   |
| Hbf → Kreith  | Hbf :17     | Kreith :01  | 44 min   |
| Fulpmes → Hbf | Fulpmes :32 | Hbf :38     | 66 min   |
| Kreith → Hbf  | Kreith :20  | Hbf :08     | 48 min   |

- Bis Kreith ist das ein **Halbstundentakt**, bis Fulpmes ein **Stundentakt**.
- Gekreuzt wird in **Hölltal** (:12/:42), **Feldeler** (:27/:57, die Bergfahrt steht 3 Minuten) und
  **Luimes** (:41). Kreith und Fulpmes sind Endstellen.
- **Wendezeiten:** in Kreith 19 Minuten (an :01, ab :20), in Fulpmes 42 Minuten (an :50, ab :32),
  am Hbf 9 Minuten (an :08/:38, ab :17/:47; darin die Stehzeit im Terminal).
- **Fahrzeugbedarf:** Pro Stunde sind die Fahrzeuge 221 Minuten unterwegs (63 + 44 + 66 + 48) und
  stehen 79 Minuten (19 + 42 + 9 + 9). Das sind 300 Minuten pro Stunde, also **5 Fahrzeuge**.

Ein gutes Viertel der Fahrzeugzeit steht also in Kreith und Fulpmes.

## Variante A: Halbstundentakt bis Fulpmes – ohne zusätzliche Fahrzeuge ✅

Jede Kreith-Fahrt fährt bis Fulpmes weiter, mit den Minuten der heutigen Fulpmes-Fahrten um
30 Minuten versetzt:

|           | Hbf          | Stubaitalbahnhof | Hölltal   | Feldeler          | Kreith    | Luimes    | Fulpmes      |
| --------- | ------------ | ---------------- | --------- | ----------------- | --------- | --------- | ------------ |
| Bergfahrt | :17 / :47    | :32 / :02        | :42 / :12 | :57 / :27         | :01 / :31 | :11 / :41 | an :20 / :50 |
| Talfahrt  | an :08 / :38 | :51 / :21        | :42 / :12 | :54–:57 / :24–:27 | :20 / :50 | :11 / :41 | ab :02 / :32 |

- **Zwischen Innsbruck und Kreith ändert sich nichts.** Die heutigen Kreith-Fahrten (ab Hbf :17,
  ab Kreith :20) fahren minutengleich, sie beginnen bzw. enden nur in Fulpmes statt in Kreith. Die
  Fahrzeit Kreith – Fulpmes (19 Minuten Berg, 18 Minuten Tal) passt genau in die heutige Wendezeit
  von 19 Minuten in Kreith.
- **Kreuzungen:** Hölltal und Feldeler bleiben, wie sie sind. Die neuen Kreuzungen hinter Kreith
  liegen wieder in **Luimes** (:11 zusätzlich zu :41). Es braucht keine neue Ausweiche.
- **Umlauf:** Hbf :17 → Fulpmes :20 (63 min) → 12 min Wende → Fulpmes :32 → Hbf :38 (66 min) →
  9 min Stehzeit → Hbf :47 → … Ein Umlauf dauert 63 + 12 + 66 + 9 = **150 Minuten**. Bei einem
  30-Minuten-Takt sind das **5 Fahrzeuge**, gleich viele wie heute.
- **Fahrpersonal:** Die Dienststunden bleiben gleich, weil gleich viele Fahrzeuge gleich lange
  eingesetzt sind. Die Fahrer stehen aber nicht mehr 19 Minuten in Kreith und 42 Minuten in
  Fulpmes, sondern fahren. Pausen müssten dann über Ablösen am Hbf oder beim Betriebshof
  (Stubaitalbahnhof) gelegt werden statt in die Wendezeiten.
- **Mehrleistung:** Kreith – Fulpmes ist 7,5 km lang, mit 14 zusätzlichen Fahrten je Richtung
  sind das **etwa 210 Zugkilometer pro Tag** mehr (Energie, Verschleiß).
- **Anschlüsse am Hbf:** Die Zeiten am Hbf bleiben gleich (an :08/:38, ab :17/:47), die Anschlüsse
  an die ÖBB-Züge also auch. Der Innsbrucker Knoten liegt bei :04–:13 und :35–:46 (S-Bahn, REX,
  RJX :13/:46).
- **Nutzen:** Telfer Wiesen, Luimes, Telfes, StuBay und Fulpmes bekommen doppelt so viele Fahrten:
  alle 30 statt alle 60 Minuten, merkbar zu :02/:32 ab Fulpmes und :17/:47 ab Hbf.

**Zu prüfen:**

- Pünktlichkeit: Die langen Wendezeiten fangen heute Verspätungen aus dem Stadtverkehr auf. Mit
  12 Minuten in Fulpmes und 9 Minuten am Hbf bleibt weniger Puffer. Eine verspätete Bahn hält
  auf der eingleisigen Strecke auch die Gegenbahn auf; das Zugleitsystem kann Kreuzungen
  verlegen.
- Stromversorgung: Hinter Kreith fahren statt einer zwei Bahnen pro Stunde und Richtung.
- Übergänge am Morgen und am Abend:
  - Morgens fährt heute schon ein Teil der Fahrten ab Stubaitalbahnhof. Die erste Fahrt ab
    Fulpmes um :02 kann zum Beispiel die Fahrt ab Stubaitalbahnhof 05:48 sein, die bis Fulpmes
    weiterfährt (an 06:36).
  - Abends ist der Übergang zum Stundentakt bis Kreith im Detail zu planen. In der Remise
    Fulpmes stehen über Nacht zwei Fahrzeuge, wie heute nach den letzten Ankünften um 20:50
    und 21:50. Es dürfen also nicht mehr Fahrten in Fulpmes enden als heute.

## Variante B: 20-Minuten-Takt bis Fulpmes – machbar, aber 7–8 Fahrzeuge

- **Kreuzungen:** Bei 20 Minuten Takt begegnen sich die Bahnen alle 10 Minuten Fahrzeit. Das
  passt mit je etwa einer Minute Wartezeit auf **Hölltal, Nockhofweg, Kreith und Luimes**. Es
  braucht keine neue Ausweiche.
- **Umlauf:** 63 + 66 Minuten Fahrt, dazu Wartezeiten bei Kreuzungen und Wenden. Mit 5 Minuten
  Stehzeit am Hbf und einer knappen Wende in Fulpmes sind es 140 Minuten, also 7 Fahrzeuge.
  Realistischer sind 160 Minuten, also 8 Fahrzeuge.
- **Fahrzeuge:** 2–3 mehr als heute. Das wären alle 8 Fahrzeuge mit Zugleitsystem, ohne
  Reserve. Es müssten also weitere Stadtfahrzeuge nachgerüstet und 2–3 Dienste je Schicht mehr
  besetzt werden.
- **Anschlüsse:** Ein 20-Minuten-Takt passt nicht zu den Taktknoten der ÖBB und des VVT
  (30/60 Minuten). Am Hbf und am Westbahnhof würden zwei von drei Fahrten die Anschlüsse
  verpassen.

## Variante C: 15-Minuten-Takt bis Fulpmes – nicht ohne Ausbau

- **Kreuzungen:** Die Bahnen begegnen sich alle 7,5 Minuten Fahrzeit. Hölltal, Mutters, Feldeler
  und Luimes passen, aber zwischen Kreith und Telfer Wiesen fehlt eine Ausweiche: Sie wäre in
  **Brandeck** nötig, das heute nur eine Haltestelle ist. Kurz vor Fulpmes (zwischen StuBay und
  Fulpmes) fiele eine weitere Kreuzung, die nur über längere Wartezeiten zu lösen wäre.
- **Fahrzeuge:** Der Umlauf dauert mindestens 143 Minuten. Bei 15 Minuten Takt sind das 150
  Minuten, also **10 Fahrzeuge**, doppelt so viele wie heute.
- Ein 15-Minuten-Takt nur bis Kreith bräuchte allein dafür 8 Fahrzeuge.

## Weitere Ideen

- **Abends:** Nach etwa 21 Uhr fährt heute nur noch stündlich eine Bahn bis Kreith. Dafür reicht
  1 Fahrzeug (Umlauf 60 Minuten). Fährt sie bis Fulpmes, dauert der Umlauf etwa 126 Minuten, es
  braucht also 3 Fahrzeuge (2 mehr) in den Abendstunden. Fahrzeuge gäbe es genug, Personal
  bräuchte es mehr.
- **Taktverdichtung zu Spitzenzeiten:** Einzelne Verstärker Hbf – Mutters/Nockhofweg, etwa im
  Winter für die Muttereralmbahn, lassen sich nur dort einlegen, wo die Ausweichen zum
  30-Minuten-Raster passen (Hölltal, Feldeler). Das ist eher ein Thema für eigene Fahrpläne als
  für den Grundtakt.

## Empfehlung

**Variante A**, der Halbstundentakt bis Fulpmes:

- Er braucht dieselben 5 Fahrzeuge und dieselben Dienststunden und ändert den Fahrplan zwischen
  Innsbruck und Kreith nicht.
- Er nutzt nur Ausweichen, an denen schon heute gekreuzt wird (Hölltal, Feldeler, Luimes).
- Er verdoppelt das Angebot in Telfes und Fulpmes.

Die Kosten sind etwa 210 Zugkilometer pro Tag, kürzere Wendezeiten, Pausen über Ablösen und
weniger Puffer gegen Verspätungen. 20- und 15-Minuten-Takte wären nur mit 2–5 Fahrzeugen mehr
möglich; der 15-Minuten-Takt bräuchte zusätzlich eine Ausweiche in Brandeck.
