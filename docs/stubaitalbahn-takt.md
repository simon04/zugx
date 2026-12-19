# Stubaitalbahn: dichterer Takt bis Fulpmes?

Untersucht wird, ob die Stubaitalbahn (STB, Innsbruck Hbf – Mutters Kreith – Fulpmes) mit gleichem
oder kaum höherem Fahrzeug- und Personalbedarf öfter bis Fulpmes fahren kann und was eine Erhöhung
der zulässigen Geschwindigkeit dazu beiträgt.

## Grundlagen

- **Fahrplan 2027** aus den Daten von zugx (Mobilitätsverbünde Österreich, Verbund-GTFS Tirol, Stand
  2026-12-18), ausgewertet für Dienstag 2027-03-09, Samstag 2027-03-13, Sonntag 2027-03-14 und
  Samstag 2027-07-10. Alle vier Verkehrstage haben dasselbe Angebot (71 Fahrten); am Wochenende sind
  nur die Fahrzeiten im Stadtabschnitt ein bis zwei Minuten kürzer.
- **Infrastruktur und Fahrzeuge** laut Wikipedia-Artikel „Stubaitalbahn“: Die Überlandstrecke ist
  eingleisig mit Ausweichen in Sonnenburgerhof, Hölltal, Mutters, Nockhofweg, Feldeler, Kreith,
  Telfer Wiesen, Luimes und Telfes; die Endstelle Fulpmes hat drei Gleise. Für die Überlandstrecke
  sind sechs Flexity „Cityrunner“ (351–356) und zwei Stadtfahrzeuge mit der Fahrzeugausrüstung für
  das Zugleitsystem vorhanden. Der Artikel hält schon für 2008 fest: „Mit dem hierfür benötigten
  Triebwagenauslauf (fünf Kurse) könnte man allerdings auch einen Halbstundentakt durchgehend bis
  Fulpmes fahren.“
- **Streckendaten** aus der VzG-Grafik von zugx: zulässige Geschwindigkeit je Fahrtrichtung,
  Bogenhalbmesser und Weichen aus OpenStreetMap, Höhen im Abstand von 100 m. Die Kilometrierung (km)
  beginnt am Stubaitalbahnhof.

## Begriffe

| Begriff                               | Bedeutung in diesem Dokument                                                                                                                 |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| zulässige Geschwindigkeit (V_zul)     | die heute signalisierte bzw. in den Streckendaten hinterlegte Höchstgeschwindigkeit eines Abschnitts, je Fahrtrichtung                       |
| bogenzulässige Geschwindigkeit (V_Bo) | V_Bo = √(r · a_q), abgerundet auf 5 km/h; r = Bogenhalbmesser, a_q = freie Seitenbeschleunigung. Überhöhung ist in den Daten nicht enthalten |
| V_zul-Erhöhung                        | Erhöhung von V_zul auf V_Bo, höchstens auf eine vorgegebene Obergrenze (V_max), ohne Änderung der Trassierung                                |
| Erhöhungslänge                        | Summe der Gleislängen, auf denen V_zul erhöht wird                                                                                           |
| Mindestfahrzeit                       | fahrdynamisch kürzeste Fahrzeit bei V_zul                                                                                                    |
| Regelfahrzeit                         | Mindestfahrzeit + 5 % Regelzuschlag + Haltezeiten                                                                                            |
| Kreuzungsstelle                       | Ausweiche, in der sich zwei Fahrten der Gegenrichtung begegnen                                                                               |
| Kreuzungsaufenthalt                   | Zeit, die eine Fahrt in der Kreuzungsstelle auf die Gegenfahrt wartet                                                                        |
| Wendezeit                             | Zeit zwischen Ankunft und Abfahrt an einer Endstelle                                                                                         |
| Umlaufzeit                            | Zeit, bis ein Fahrzeug wieder an derselben Stelle zur selben Taktminute steht (Hin- und Rückfahrt, Kreuzungsaufenthalte und Wendezeiten)     |
| Kurse                                 | gleichzeitig eingesetzte Fahrzeuge = Umlaufzeit / Taktzeit, aufgerundet; ohne Betriebsreserve                                                |
| Bergfahrt / Talfahrt                  | Fahrt Richtung Fulpmes / Richtung Innsbruck                                                                                                  |

## Ist-Zustand

Tagsüber (ca. 07–21 Uhr) gilt jede Stunde derselbe Fahrplan:

| Fahrt         | ab          | an          | Fahrzeit |
| ------------- | ----------- | ----------- | -------- |
| Hbf → Fulpmes | Hbf :47     | Fulpmes :50 | 63 min   |
| Hbf → Kreith  | Hbf :17     | Kreith :01  | 44 min   |
| Fulpmes → Hbf | Fulpmes :32 | Hbf :38     | 66 min   |
| Kreith → Hbf  | Kreith :20  | Hbf :08     | 48 min   |

- Bis Kreith gilt ein **30-Minuten-Takt**, bis Fulpmes ein **60-Minuten-Takt**.
- **Kreuzungsstellen:** Hölltal (:12/:42), Feldeler (:27/:57; die Bergfahrt hat 3 Minuten
  Kreuzungsaufenthalt) und Luimes (:41). Kreith und Fulpmes sind Endstellen.
- **Wendezeiten:** Kreith 19 Minuten (an :01, ab :20), Fulpmes 42 Minuten (an :50, ab :32), Hbf
  9 Minuten (an :08/:38, ab :17/:47; einschließlich Aufenthalt am Bahnsteig).
- **Kursbedarf:** Je Stunde fahren die Fahrzeuge zusammen 221 Minuten (63 + 44 + 66 + 48) und stehen
  79 Minuten (19 + 42 + 9 + 9), zusammen 300 Minuten je Stunde, also **5 Kurse**.

Gut ein Viertel der Einsatzzeit sind damit Wendezeiten in Kreith und Fulpmes.

## Variante A: 30-Minuten-Takt bis Fulpmes ohne zusätzliche Kurse ✅

Jede Fahrt nach Kreith wird bis Fulpmes verlängert; ihre Fahrplanlage ist die der heutigen
Fulpmes-Fahrten, um 30 Minuten verschoben:

|           | Hbf          | Stubaitalbahnhof | Hölltal   | Feldeler          | Kreith    | Luimes    | Fulpmes      |
| --------- | ------------ | ---------------- | --------- | ----------------- | --------- | --------- | ------------ |
| Bergfahrt | :17 / :47    | :32 / :02        | :42 / :12 | :57 / :27         | :01 / :31 | :11 / :41 | an :20 / :50 |
| Talfahrt  | an :08 / :38 | :51 / :21        | :42 / :12 | :54–:57 / :24–:27 | :20 / :50 | :11 / :41 | ab :02 / :32 |

- **Fahrplan Innsbruck – Kreith unverändert.** Die heutigen Kreith-Fahrten (ab Hbf :17, ab Kreith
  :20) behalten ihre Fahrplanlage; sie beginnen bzw. enden nur in Fulpmes statt in Kreith. Die
  Fahrzeit Kreith – Fulpmes (Bergfahrt 19 Minuten, Talfahrt 18 Minuten) entspricht der heutigen
  Wendezeit von 19 Minuten in Kreith.
- **Kreuzungsstellen:** Hölltal und Feldeler bleiben unverändert. Die zusätzlichen Kreuzungen
  südlich von Kreith liegen in Luimes (:11 zusätzlich zu :41). Eine neue Ausweiche ist nicht nötig.
- **Umlauf:** Hbf :17 → Fulpmes :20 (63 min) → 12 min Wendezeit → Fulpmes :32 → Hbf :38 (66 min) →
  9 min Wendezeit → Hbf :47 → … Umlaufzeit 63 + 12 + 66 + 9 = **150 Minuten**, bei 30 Minuten
  Taktzeit **5 Kurse**, wie heute.
- **Fahrpersonal:** Die Dienststunden bleiben gleich, weil gleich viele Kurse gleich lange im
  Einsatz sind. Die Wendezeiten in Kreith (19 Minuten) und Fulpmes (42 Minuten) entfallen aber als
  Pausen; Pausen sind über Ablösen am Hbf oder am Betriebshof Stubaitalbahnhof zu legen.
- **Mehrleistung:** Kreith – Fulpmes ist 7,5 km lang; 14 zusätzliche Fahrten je Richtung ergeben
  **rund 210 Zug-km je Tag** (Energie, Instandhaltung).
- **Anschlüsse am Hbf:** Ankunft :08/:38 und Abfahrt :17/:47 bleiben, die Anschlüsse an die
  ÖBB-Züge damit auch. Der Anschlussknoten Innsbruck Hbf liegt bei :04–:13 und :35–:46 (S-Bahn, REX,
  RJX :13/:46).
- **Nutzen:** Telfer Wiesen, Luimes, Telfes, StuBay und Fulpmes erhalten den 30-Minuten-Takt statt
  des 60-Minuten-Takts, ab Fulpmes :02/:32, ab Hbf :17/:47.

**Offene Punkte:**

- **Pünktlichkeit:** Die langen Wendezeiten bauen heute Verspätungen aus dem Stadtabschnitt ab.
  Mit 12 Minuten Wendezeit in Fulpmes und 9 Minuten am Hbf bleibt weniger Pufferzeit. Auf der
  eingleisigen Strecke überträgt sich eine Verspätung über die Kreuzung auf die Gegenfahrt; das
  Zugleitsystem kann Kreuzungen verlegen.
- **Bahnstromversorgung:** Südlich von Kreith verkehren zwei statt einer Fahrt je Stunde und
  Richtung; die Leistung der Unterwerke ist zu prüfen.
- **Betriebsbeginn und -schluss:**
  - Morgens beginnt heute schon ein Teil der Fahrten am Stubaitalbahnhof. Die erste Fahrt ab
    Fulpmes zur Minute :02 kann zum Beispiel aus der Fahrt ab Stubaitalbahnhof 05:48 gebildet
    werden, verlängert bis Fulpmes (an 06:36).
  - Abends ist der Übergang zum 60-Minuten-Takt bis Kreith im Einzelnen zu planen. In der Remise
    Fulpmes werden über Nacht zwei Fahrzeuge abgestellt, heute nach den letzten Ankünften 20:50 und
    21:50. Es dürfen also nicht mehr Fahrten in Fulpmes enden als heute.

## Fahrzeitrechnung

Für die übrigen Varianten genügt keine Abschätzung; deshalb eine Fahrzeitrechnung für den Abschnitt
Stubaitalbahnhof – Fulpmes (Skripte in `scripts/stubaitalbahn/`):

- **Fahrzeug:** Flexity, Anfahrbeschleunigung 1,0 m/s² (darüber begrenzt durch 9 kW/t Leistung),
  Bremsverzögerung 0,9 m/s², Höchstgeschwindigkeit 70 km/h. Die Längsneigung (bis 55 ‰) ist
  berücksichtigt.
- **Haltezeit:** 20 Sekunden an allen 18 Haltestellen, auch an den Bedarfshaltestellen.
- **Regelzuschlag:** 5 % auf die Mindestfahrzeit; das entspricht dem heutigen Fahrplan.
- **Kreuzung:** 0,5 Minuten je Kreuzung, bis beide Fahrten in der Ausweiche stehen und das
  Zugleitsystem die Weiterfahrt zulässt.
- **Stadtabschnitt:** Hbf → Stubaitalbahnhof 15 Minuten, Stubaitalbahnhof → Hbf 17 Minuten, wie
  heute. Mindestwendezeit am Hbf 5 Minuten, in Fulpmes 4 Minuten.
- **Kreuzungsbedingung:** Bei der Taktzeit T kreuzen sich die Fahrten in festen Kreuzungsstellen.
  Zwischen zwei aufeinander folgenden Kreuzungsstellen muss die Summe der Regelfahrzeiten von
  Berg- und Talfahrt genau T betragen; eine Differenz wird als Kreuzungsaufenthalt eingeplant.
  Zwischen dem zweigleisigen Stubaitalbahnhof und der ersten Kreuzungsstelle sowie zwischen der
  letzten Kreuzungsstelle und der dreigleisigen Endstelle Fulpmes darf die Summe höchstens T
  betragen. Gewählt wird die Folge von Kreuzungsstellen mit der kleinsten Summe der
  Kreuzungsaufenthalte.

**Abgleich mit dem Fahrplan:** Die Mindestfahrzeit beträgt in der Bergfahrt 44,6 und in der
Talfahrt 44,8 Minuten, mit Regelzuschlag 46,5 und 46,7 Minuten; der Fahrplan hat 48 und 46 Minuten.
Die Rechnung bildet den Fahrplan damit hinreichend genau ab. Der Fahrplan enthält keine nennenswerte
Fahrzeitreserve über den Regelzuschlag hinaus; **eine kürzere Fahrzeit setzt eine V_zul-Erhöhung
voraus.**

## V_zul-Erhöhung ohne Trassierungsänderung

Auf vielen Abschnitten liegt V_zul unter V_Bo, zum Beispiel Hölltal – Natters (20 km/h), Kreith –
Telfer Wiesen (25–30 km/h) und Nockhofweg – Raitis (20–30 km/h). Regelfahrzeit Stubaitalbahnhof –
Fulpmes, wenn V_zul auf ganzer Länge auf V_Bo erhöht wird:

| Fall                                             | Bergfahrt | Talfahrt | Fahrzeitgewinn je Richtung | Erhöhungslänge |
| ------------------------------------------------ | --------- | -------- | -------------------------- | -------------- |
| Ist-Zustand (V_zul heute)                        | 46,5 min  | 46,7 min | –                          | –              |
| a_q = 0,65 m/s², V_max = 40 km/h                 | 39,2 min  | 39,4 min | 7,3 min                    | 13,1 km        |
| a_q = 0,65 m/s², V_max = 50 km/h                 | 37,2 min  | 37,4 min | 9,3 min                    | 16,3 km        |
| a_q = 0,65 m/s², V_max = 60 km/h                 | 36,6 min  | 36,8 min | 9,9 min                    | 16,3 km        |
| a_q = 1,0 m/s², V_max = 70 km/h (Fahrzeuggrenze) | 33,1 min  | 33,2 min | 13,4 min                   | 17,9 km        |

- **a_q = 0,65 m/s²** ist ein üblicher Komfortwert für stehende Fahrgäste. **a_q = 1,0 m/s²** wäre
  bei gleichem Komfort nur mit Überhöhung erreichbar: 0,35 m/s² Überhöhungsanteil entsprechen bei
  Meterspur (Stützweite ≈ 1,06 m) rund 40 mm Überhöhung.
- **Über 40–50 km/h hinaus** bringt eine V_zul-Erhöhung kaum Fahrzeitgewinn (50 → 60 km/h:
  0,6 Minuten je Richtung). Die Haltestellenabstände sind so kurz, dass höhere Geschwindigkeiten
  zwischen Anfahren und Bremsen kaum erreicht werden.
- **Nicht jede Geschwindigkeitsbeschränkung folgt aus dem Bogenhalbmesser.** Beispiele: 20 km/h bei
  km 1,00–1,15 (r = 230 m) und 15 km/h bei km 7,05–7,17 (r = 210 m). Als Ursache kommen
  Eisenbahnkreuzungen (Sichtraum, Sicherungsart), Weichen oder Kunstbauten in Frage. Ob V_zul dort
  erhöht werden darf, beantwortet die Rechnung nicht; sie beziffert nur den Fahrzeitgewinn.

## Maßvoller Ausbau: 30-Minuten-Takt, V_max 40–50 km/h

Eine V_zul über 40–50 km/h ist auf der Strecke nicht zu erwarten, eine Taktzeit unter 30 Minuten
ebenfalls nicht. Wirkung einer V_zul-Erhöhung in diesem Rahmen:

**Kein geringerer Kursbedarf.** Der 30-Minuten-Takt bis Fulpmes braucht bei V_max 40 oder 50 km/h
auch bei Erhöhung auf ganzer Länge 5 Kurse: Die Umlaufzeit sinkt auf 128 bzw. 123 Minuten, für
4 Kurse dürfte sie höchstens 120 Minuten betragen. Das gelingt erst mit a_q = 1,0 m/s² und
V_max 70 km/h. Auch der 60-Minuten-Takt bis Fulpmes am Abend bleibt bei 3 Kursen; für 2 Kurse wären
12 km Erhöhungslänge auf 40 km/h nötig.

**Fahrzeitgewinn und Pufferzeit.** Abschnitte mit dem größten Fahrzeitgewinn je Meter zuerst
(Fahrzeitgewinn als Summe von Berg- und Talfahrt):

| Erhöhungslänge | V_max 40 km/h    | V_max 50 km/h    |
| -------------- | ---------------- | ---------------- |
| 0,5 km         | 1,6 min          | 2,1 min          |
| 1 km           | 3,3 min          | 3,4 min          |
| 2 km           | 5,3 min          | 5,4 min          |
| 3,4 km         | 7,4 min          | 7,6 min          |
| 6 km           | 10,6 min         | 11,9 min         |
| ganze Länge    | 14,6 min (13 km) | 18,6 min (16 km) |

Die ersten 2 km bringen fast so viel wie die folgenden 4 km. Es sind nahezu ausschließlich
Abschnitte mit V_zul 15–25 km/h:

| km          | Länge | V_zul heute | V_zul neu | zwischen                           |
| ----------- | ----- | ----------- | --------- | ---------------------------------- |
| 0,91–1,15   | 240 m | 20–25 km/h  | 40 km/h   | Stubaitalbahnhof – Sonnenburgerhof |
| 3,33–3,88   | 545 m | 20–25 km/h  | 40 km/h   | Gärberbach – Hölltal – Natters     |
| 6,66–6,71   | 50 m  | 25 km/h     | 40 km/h   | Mutters – Birchfeld                |
| 7,05–7,27   | 215 m | 15–25 km/h  | 40 km/h   | Birchfeld – Nockhofweg             |
| 7,71–8,01   | 305 m | 20 km/h     | 40 km/h   | Nockhofweg – Raitis                |
| 8,73–9,05   | 320 m | 25 km/h     | 40 km/h   | Raitis – Feldeler                  |
| 10,03–10,11 | 80 m  | 20–25 km/h  | 40 km/h   | Außerkreith – Kreith               |
| 15,26–15,29 | 30 m  | 25 km/h     | 40 km/h   | Luimes – Telfes                    |
| 17,51–17,77 | 260 m | 25 km/h     | 40 km/h   | StuBay – Fulpmes                   |

(beide Fahrtrichtungen; Erhöhungslänge zusammen 2,0 km, Fahrzeitgewinn 5,3 Minuten je Umlauf)

Auswirkung auf **Variante A**:

- **Fahrzeit:** Hbf – Fulpmes rund 60 statt 63 Minuten, Fulpmes – Hbf rund 63 statt 66 Minuten.
- **Pufferzeit:** Die Umlaufzeit bleibt bei 150 Minuten (5 Kurse × 30 Minuten). Der Fahrzeitgewinn
  von 5 Minuten verlängert die Wendezeiten in Fulpmes und am Hbf zusammen von 21 auf rund
  26 Minuten. Das gleicht den wesentlichen Nachteil von Variante A, die geringere Pufferzeit, aus.
- Mit 3,4 km Erhöhungslänge wären es 7–8 Minuten, gut ein Drittel mehr Wendezeit.

## Taktzeiten im Vergleich

Zur Einordnung alle Taktzeiten. Kursbedarf für den Tagestakt Hbf – Fulpmes – Hbf bei V_zul-Erhöhung
auf ganzer Länge, in Klammern die Summe der Kreuzungsaufenthalte je Umlauf:

| Taktzeit | Ist-Zustand (Rechnung) | a_q 0,65 m/s², 40 km/h | a_q 0,65 m/s², 50 km/h | a_q 0,65 m/s², 60 km/h | a_q 1,0 m/s², 70 km/h |
| -------- | ---------------------- | ---------------------- | ---------------------- | ---------------------- | --------------------- |
| 60 min   | 3                      | 2                      | 2                      | 2                      | 2                     |
| 30 min   | 5 (7 min)              | 5 (8 min)              | 5 (7 min)              | 5 (7 min)              | 4 (1 min)             |
| 20 min   | 8 (12 min)             | 7 (8 min)              | 7 (11 min)             | 7 (12 min)             | 6 (7 min)             |
| 15 min   | 12 (42 min)            | 10 (26 min)            | 10 (21 min)            | 10 (22 min)            | 8 (12 min)            |

- Im Ist-Zustand bestimmt die Lage der Ausweichen den Kursbedarf. Beim 15-Minuten-Takt betragen die
  Kreuzungsaufenthalte 42 Minuten je Umlauf, weil die Ausweichen nicht im Fahrzeitabstand von
  7,5 Minuten liegen.
- Eine V_zul-Erhöhung senkt den Kursbedarf vor allem dadurch, dass andere Ausweichen als
  Kreuzungsstellen passen, und erst in zweiter Linie durch die kürzere Fahrzeit.

### Erhöhungslänge je eingespartem Kurs

Die Rechnung erhöht V_zul zuerst auf den Abschnitten mit dem größten Fahrzeitgewinn je Meter, bis
die Kreuzungsbedingung für die Taktzeit erfüllt ist (a_q = 0,65 m/s² mit V_max 40 bzw. 50 km/h,
dazu a_q = 1,0 m/s² mit V_max 70 km/h):

| Taktzeit | Kurse heute | Kurse | 40 km/h | 50 km/h | a_q 1,0 m/s², 70 km/h | Kreuzungsstellen                                                             |
| -------- | ----------- | ----- | ------- | ------- | --------------------- | ---------------------------------------------------------------------------- |
| 60 min   | 3           | 2     | 11,8 km | 8,9 km  | 6,5 km                | Mutters                                                                      |
| 30 min   | 5           | 4     | –       | –       | 6,9 km                | Mutters, Telfer Wiesen                                                       |
| 20 min   | 8           | 7     | 0,8 km  | 0,6 km  | 0,5 km                | Sonnenburgerhof, Mutters, Feldeler, Telfer Wiesen, Telfes                    |
| 20 min   | 8           | 6     | –       | –       | 7,6 km                | Sonnenburgerhof, Mutters, Kreith, Luimes                                     |
| 15 min   | 12          | 11    | 0,5 km  | 0,5 km  | 0,4 km                | alle außer Luimes                                                            |
| 15 min   | 12          | 10    | 1,9 km  | 1,9 km  | 1,7 km                | Sonnenburgerhof, Hölltal, Mutters, Nockhofweg, Kreith, Telfer Wiesen, Telfes |
| 15 min   | 12          | 9     | –       | –       | 5,0 km                | Hölltal, Mutters, Nockhofweg, Kreith, Telfer Wiesen, Telfes                  |
| 15 min   | 12          | 8     | –       | –       | 9,2 km                | Hölltal, Mutters, Feldeler, Telfer Wiesen, Telfes                            |

„–“: auch bei Erhöhung auf ganzer Länge nicht erreichbar.

- **15-Minuten-Takt mit 10 statt 12 Kursen:** 1,9 km Erhöhungslänge auf 40 km/h, vor allem
  Nockhofweg – Feldeler (km 7,71–9,05), Außerkreith – Kreith (km 9,98–10,11) und Luimes – Telfes
  (km 15,26–15,74).
- **20-Minuten-Takt mit 7 statt 8 Kursen:** 640 m bei Hölltal, km 3,33–3,88 (V_zul 20–25 →
  40–50 km/h) und km 4,27–4,36 (V_zul 30 → 50 km/h).
- **15-Minuten-Takt mit 8 Kursen:** V_zul-Erhöhung nahezu auf ganzer Länge mit a_q = 1,0 m/s² und
  V_max 70 km/h, also mit Überhöhung. Die Umlaufzeit betrüge genau 120 Minuten, ohne Pufferzeit.

**Zusätzliche Ausweiche:**

- **Raitis:** Die Erhöhungslänge für den 15-Minuten-Takt mit 10 Kursen sinkt von 1,9 auf 0,9 km.
- **Brandeck:** Ohne V_zul-Erhöhung bleibt der Kursbedarf bei 12; für 10 Kurse ist dieselbe
  Erhöhungslänge nötig wie ohne Ausweiche Brandeck. 9 Kurse erfordern 5,6 km Erhöhungslänge.

## Variante B: 20-Minuten-Takt bis Fulpmes – 8 Kurse, mit 640 m Erhöhungslänge 7

- **Ist-Zustand:** Kreuzungsstellen Hölltal, Mutters, Feldeler, Telfer Wiesen und Telfes. Die
  Kreuzungsaufenthalte betragen zusammen 12 Minuten je Umlauf, weil die Ausweichen nicht im
  Fahrzeitabstand von 10 Minuten liegen. Umlaufzeit 146 Minuten, also **8 Kurse**, 3 mehr als heute.
  (Die erste Fassung dieser Analyse ging von je einer Minute Kreuzungsaufenthalt in Hölltal,
  Nockhofweg, Kreith und Luimes aus; mit den heutigen Fahrzeiten ist das nicht möglich.)
- **Mit 640 m Erhöhungslänge** bei Hölltal werden Sonnenburgerhof, Mutters, Feldeler, Telfer Wiesen
  und Telfes Kreuzungsstellen. Umlaufzeit 139 Minuten, also **7 Kurse**.
- **Fahrzeuge:** 7–8 Kurse erfordern nahezu alle 8 Fahrzeuge mit Zugleitsystem-Ausrüstung, ohne
  Betriebsreserve. Weitere Stadtfahrzeuge müssten nachgerüstet und je Schicht 2–3 Dienste mehr
  besetzt werden.
- **Anschlüsse:** Der 20-Minuten-Takt passt nicht zum 30/60-Minuten-Takt von ÖBB und VVT. Am Hbf und
  am Westbahnhof bestünden nur bei jeder dritten Fahrt die heutigen Anschlüsse.

## Variante C: 15-Minuten-Takt bis Fulpmes – 10 Kurse mit 1,9 km Erhöhungslänge

- **Ist-Zustand:** fahrbar, aber mit Kreuzungen in allen Ausweichen und 42 Minuten
  Kreuzungsaufenthalt je Umlauf. Das ergibt **12 Kurse**, mehr als Fahrzeuge vorhanden sind.
- **Mit 1,9 km Erhöhungslänge** (V_max 40 km/h genügt): **10 Kurse**, Kreuzungsstellen
  Sonnenburgerhof, Hölltal, Mutters, Nockhofweg, Kreith, Telfer Wiesen und Telfes, Umlaufzeit
  148 Minuten. Das ist der doppelte Kursbedarf von heute.
- **Weniger als 10 Kurse** erfordern Überhöhung und V_max 70 km/h.
- Ein 15-Minuten-Takt nur bis Kreith bräuchte bereits 8 Kurse.

## Weitere Ansätze

- **Abendverkehr:** Ab etwa 21 Uhr verkehrt stündlich eine Fahrt bis Kreith (Bergfahrt 42 Minuten,
  Talfahrt 43–46 Minuten, Wendezeit in Kreith 22 Minuten); das sind 2 Kurse. Bis Fulpmes
  (61 bzw. 64 Minuten) beträgt die Umlaufzeit mit Mindestwendezeiten 134 Minuten, also 3 Kurse,
  einer mehr.
- **Verstärkerfahrten zur Hauptverkehrszeit:** Einzelne Verstärker Hbf – Mutters/Nockhofweg, etwa im
  Winter für die Muttereralmbahn, lassen sich nur einlegen, wo die Ausweichen im 30-Minuten-Takt
  als Kreuzungsstellen frei sind (Hölltal, Feldeler). Das ist Gegenstand eigener Fahrplanstudien,
  nicht des Grundtakts.

## Empfehlung

**Variante A**, der 30-Minuten-Takt bis Fulpmes:

- gleicher Kursbedarf (5) und gleiche Dienststunden, unveränderter Fahrplan Innsbruck – Kreith;
- nur Kreuzungsstellen, die schon heute genutzt werden (Hölltal, Feldeler, Luimes);
- doppeltes Angebot in Telfes und Fulpmes.

Dem stehen rund 210 Zug-km je Tag, kürzere Wendezeiten, Pausen über Ablösen und weniger Pufferzeit
gegenüber.

Als zweiter Schritt: **V_zul-Erhöhung auf 40 km/h an den langsamsten Abschnitten**, rund 2 km
Erhöhungslänge in neun Abschnitten mit heute 15–25 km/h. Fahrzeitgewinn gut 5 Minuten je Umlauf;
Hbf – Fulpmes in rund 60 Minuten; die Pufferzeit, die Variante A durch kürzere Wendezeiten verliert,
wird ausgeglichen. Der Kursbedarf sinkt dadurch nicht; dafür wären Überhöhungen und V_max 70 km/h
nötig.

20- und 15-Minuten-Takt bleiben auch mit V_zul-Erhöhung aufwendig (7 bzw. 10 Kurse); der
20-Minuten-Takt passt zudem nicht zu den Anschlussknoten. Eine Ausweiche Brandeck allein senkt den
Kursbedarf nicht.

Ob V_zul an Eisenbahnkreuzungen, Weichen und Stellen mit eingeschränktem Sichtraum erhöht werden
darf, ist örtlich zu prüfen. Wo eine Beschränkung von einer Eisenbahnkreuzung herrührt, bedeutet
die Erhöhung eher eine Änderung der Sicherungsart als einen Umbau des Gleises.
