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
- **Betriebliche Regeln der Stubaitalbahn:** Bahnhöfe sind zweigleisige Bereiche zum Kreuzen und
  Überholen; es gibt auch eingleisige Bahnhöfe ohne diese Möglichkeit (Natters). Ab der Trapeztafel
  (Bahnhofsgrenze) gilt Fahren auf Sicht mit höchstens 20 km/h, ab der Rückseite der
  Verschubhalttafel höchstens 15 km/h, spätestens vor der Weiche. Haltestellen auf der eingleisigen
  Strecke sind Bahnhaltestellen; entfällt dort der Fahrgastwechsel, darf mit höchstens 25 km/h
  durchgefahren werden.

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
- **Bahnhöfe:** Stubaitalbahnhof, Sonnenburgerhof, Hölltal, Natters (eingleisig), Mutters,
  Nockhofweg, Feldeler, Kreith, Telfer Wiesen, Luimes, Telfes und Fulpmes. Ab der Trapeztafel
  20 km/h, ab der Rückseite der Verschubhalttafel bis hinter die Ausfahrweiche 15 km/h. Lage der
  Tafeln und Weichen aus OpenStreetMap für Stubaitalbahnhof, Sonnenburgerhof, Telfes und Fulpmes;
  sonst angenommen: Weichen 50 m vor und hinter der Bahnhofsmitte, Verschubhalttafel 50 m und
  Trapeztafel 100 m vor der Weiche. In allen Bahnhöfen hält jede Fahrt (Haltezeit 20 Sekunden).
- **Bahnhaltestellen:** Gärberbach, Burgstall, Birchfeld, Raitis, Außerkreith, Brandeck und StuBay
  werden ohne Fahrgastwechsel mit 25 km/h durchfahren (±25 m um die Haltestelle).
- **Regelzuschlag:** 5 % auf die Mindestfahrzeit.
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

**Abgleich mit dem Fahrplan:** Die Mindestfahrzeit beträgt in der Bergfahrt 45,1 und in der
Talfahrt 45,2 Minuten, mit Regelzuschlag 47,2 und 47,3 Minuten; der Fahrplan hat 48 und 46 Minuten.
Hielte jede Fahrt auch an allen Bahnhaltestellen, betrüge schon die Mindestfahrzeit 48,9 und
49,0 Minuten. Der Fahrplan ist also so bemessen, dass Bahnhaltestellen ohne Fahrgastwechsel
durchfahren werden. Er enthält keine nennenswerte Fahrzeitreserve über den Regelzuschlag hinaus;
**eine kürzere Fahrzeit setzt höhere Geschwindigkeiten voraus**, auf der freien Strecke oder in den
Bahnhöfen.

## V_zul-Erhöhung auf der freien Strecke

Auf vielen Abschnitten liegt die zulässige Geschwindigkeit V_zul unter der bogenzulässigen
Geschwindigkeit V_Bo = √(r · a_q) (r = Bogenhalbmesser, a_q = freie Seitenbeschleunigung, abgerundet
auf 5 km/h; Überhöhung ist in den Daten nicht enthalten), zum Beispiel Hölltal – Natters (20 km/h),
Kreith – Telfer Wiesen (25–30 km/h) und Nockhofweg – Raitis (20–30 km/h). Die Bahnhofsbereiche
bleiben dabei bei 20/15 km/h. Regelfahrzeit Stubaitalbahnhof – Fulpmes, wenn V_zul auf der ganzen
freien Strecke auf V_Bo erhöht wird, höchstens auf V_max (Erhöhungslänge = Gleislänge mit erhöhter
V_zul):

| Fall                                             | Bergfahrt | Talfahrt | Fahrzeitgewinn je Richtung | Erhöhungslänge |
| ------------------------------------------------ | --------- | -------- | -------------------------- | -------------- |
| Ist-Zustand (V_zul heute)                        | 47,2 min  | 47,3 min | –                          | –              |
| a_q = 0,65 m/s², V_max = 40 km/h                 | 41,2 min  | 41,3 min | 6,0 min                    | 10,4 km        |
| a_q = 0,65 m/s², V_max = 50 km/h                 | 39,6 min  | 39,7 min | 7,6 min                    | 13,0 km        |
| a_q = 0,65 m/s², V_max = 60 km/h                 | 39,2 min  | 39,2 min | 8,0 min                    | 13,0 km        |
| a_q = 1,0 m/s², V_max = 70 km/h (Fahrzeuggrenze) | 36,3 min  | 36,3 min | 10,9 min                   | 14,5 km        |

- **a_q = 0,65 m/s²** ist ein üblicher Komfortwert für stehende Fahrgäste. **a_q = 1,0 m/s²** wäre
  bei gleichem Komfort nur mit Überhöhung erreichbar: 0,35 m/s² Überhöhungsanteil entsprechen bei
  Meterspur (Stützweite ≈ 1,06 m) rund 40 mm Überhöhung.
- **Über 40–50 km/h hinaus** bringt eine V_zul-Erhöhung kaum Fahrzeitgewinn (50 → 60 km/h:
  0,4 Minuten je Richtung). Zwischen zwei Bahnhöfen mit 15/20 km/h und den Bahnhaltestellen mit
  25 km/h bleibt kaum Strecke, auf der höhere Geschwindigkeiten erreicht werden.
- **Nicht jede Geschwindigkeitsbeschränkung folgt aus dem Bogenhalbmesser.** 20 km/h bei
  km 1,00–1,15 gelten im Innsbrucker Tunnel, 20 km/h bei km 7,71–8,01 vor der Mühlgrabenbrücke.
  Für 15 km/h bei km 7,05–7,17 (r = 210 m) gibt es in den Daten keine Erklärung; als Ursache
  kommt eine Eisenbahnkreuzung (Sichtraum, Sicherungsart) in Frage. Ob V_zul dort erhöht werden
  darf, beantwortet die Rechnung nicht; sie beziffert nur den Fahrzeitgewinn.

## Geschwindigkeit in den Bahnhöfen

In den zwölf Bahnhöfen gilt Fahren auf Sicht mit 20 km/h, über die Weichen 15 km/h. Jede Fahrt
fährt damit auf rund 3,3 km der 18,2 km langen Strecke mit höchstens 20 km/h.

Die Weichen haben bereits eine Endlagenüberwachung, angezeigt durch ein blaues Licht. Eine höhere
Bahnhofsgeschwindigkeit erfordert damit vor allem eine Änderung der Betriebsvorschrift (Fahren nach
Weichensignal statt auf Sicht im ganzen Bahnhofsbereich) und gegebenenfalls Ergänzungen der
Signalisierung, aber keinen Gleisbau. Grenzen setzen der Weichenradius im abzweigenden Strang und
der Sichtraum an Eisenbahnkreuzungen in den Bahnhofsbereichen; beides ist je Bahnhof zu prüfen.

| Bahnhofsbereich / Weichenbereich | Bergfahrt | Talfahrt | Fahrzeitgewinn je Richtung |
| -------------------------------- | --------- | -------- | -------------------------- |
| 20 / 15 km/h (heute)             | 47,2 min  | 47,3 min | –                          |
| 30 / 20 km/h                     | 44,3 min  | 44,3 min | 2,9 min                    |
| 40 / 30 km/h                     | 42,8 min  | 42,9 min | 4,4 min                    |

30/20 km/h in den Bahnhöfen bringen ohne Gleisbau mehr als 2,3 km V_zul-Erhöhung auf der
freien Strecke.

## Maßvoller Ausbau: 30-Minuten-Takt, V_max 40–50 km/h

Eine V_zul über 40–50 km/h ist auf der Strecke nicht zu erwarten, eine Taktzeit unter 30 Minuten
ebenfalls nicht.

### Nur freie Strecke

**Kein geringerer Kursbedarf.** Der 30-Minuten-Takt bis Fulpmes braucht bei V_max 40 oder 50 km/h
auch bei V_zul-Erhöhung auf der ganzen freien Strecke 5 Kurse: Die Umlaufzeit sinkt auf 131 bzw.
130 Minuten, für 4 Kurse dürfte sie höchstens 120 Minuten betragen. Auch der 60-Minuten-Takt bis
Fulpmes am Abend bleibt bei 3 Kursen.

**Fahrzeitgewinn und Pufferzeit.** Abschnitte mit dem größten Fahrzeitgewinn je Meter zuerst
(Fahrzeitgewinn als Summe von Berg- und Talfahrt):

| Erhöhungslänge | V_max 40 km/h      | V_max 50 km/h      |
| -------------- | ------------------ | ------------------ |
| 0,3 km         | 1,2 min            | 1,2 min            |
| 0,7 km         | 2,3 min            | 2,3 min            |
| 1,0 km         | 3,1 min            | 3,1 min            |
| 2,1–2,3 km     | 5,2 min            | 5,1 min            |
| 3,0–3,2 km     | 6,6 min            | 6,5 min            |
| 6,3–6,5 km     | 9,9 min            | 10,9 min           |
| ganze Länge    | 12,1 min (10,4 km) | 15,3 min (13,0 km) |

Die ersten 2,3 km bringen fast so viel wie die folgenden 4 km. Es sind nahezu ausschließlich
Abschnitte mit V_zul 15–25 km/h:

| km          | Länge | V_zul heute | V_zul neu | zwischen                           | Bemerkung            |
| ----------- | ----- | ----------- | --------- | ---------------------------------- | -------------------- |
| 0,91–1,15   | 240 m | 20–25 km/h  | 40 km/h   | Stubaitalbahnhof – Sonnenburgerhof | Innsbrucker Tunnel   |
| 2,80–2,87   | 70 m  | 25 km/h     | 40 km/h   | Sonnenburgerhof – Gärberbach       |                      |
| 3,70–3,88   | 180 m | 20 km/h     | 40 km/h   | Hölltal – Natters                  | anschließend an Bf   |
| 5,21–5,42   | 210 m | 25 km/h     | 40 km/h   | Natters – Burgstall                |                      |
| 5,47–5,82   | 355 m | 25 km/h     | 40 km/h   | Burgstall – Mutters                |                      |
| 6,10–6,24   | 140 m | 25 km/h     | 40 km/h   | Mutters – Birchfeld                |                      |
| 6,66–6,71   | 50 m  | 25 km/h     | 40 km/h   | Mutters – Birchfeld                |                      |
| 7,03–7,27   | 240 m | 15–25 km/h  | 40 km/h   | Birchfeld – Nockhofweg             | Ursache von 15 km/h? |
| 7,80–8,01   | 210 m | 20 km/h     | 40 km/h   | Nockhofweg – Raitis                | vor Mühlgrabenbrücke |
| 8,73–8,99   | 255 m | 25 km/h     | 40 km/h   | Raitis – Feldeler                  |                      |
| 10,03–10,11 | 80 m  | 20–25 km/h  | 40 km/h   | Außerkreith – Kreith               |                      |
| 17,51–17,77 | 260 m | 25 km/h     | 40 km/h   | StuBay – Fulpmes                   |                      |

(beide Fahrtrichtungen; Erhöhungslänge zusammen 2,3 km, Fahrzeitgewinn 5,2 Minuten je Umlauf)

### Freie Strecke und Bahnhöfe

Mit 30/20 km/h in den Bahnhöfen und **5,9 km Erhöhungslänge auf 40 km/h** sinkt die Umlaufzeit des
30-Minuten-Takts auf 120 Minuten: **4 statt 5 Kurse**. Kreuzungsstellen sind dann Mutters und
Telfer Wiesen statt Hölltal, Feldeler und Luimes. Mit 40/30 km/h in den Bahnhöfen genügen 3,5 km.
Die 120 Minuten enthalten aber nur die Mindestwendezeiten (5 Minuten am Hbf, 4 Minuten in Fulpmes)
und keine Pufferzeit; betrieblich ist das nur mit weiterem Fahrzeitgewinn tragfähig.

Gleiches gilt für den 60-Minuten-Takt am Abend: 2 statt 3 Kurse mit 30/20 km/h in den Bahnhöfen
und 5,7 km Erhöhungslänge.

### Auswirkung auf Variante A

Mit 2,3 km Erhöhungslänge auf der freien Strecke:

- **Fahrzeit:** Hbf – Fulpmes rund 60 statt 63 Minuten, Fulpmes – Hbf rund 63 statt 66 Minuten.
- **Pufferzeit:** Die Umlaufzeit bleibt bei 150 Minuten (5 Kurse × 30 Minuten). Der Fahrzeitgewinn
  von 5 Minuten verlängert die Wendezeiten in Fulpmes und am Hbf zusammen von 21 auf rund
  26 Minuten. Das gleicht den wesentlichen Nachteil von Variante A, die geringere Pufferzeit, aus.
- Zusammen mit 30/20 km/h in den Bahnhöfen kommen knapp 6 Minuten hinzu, zusammen rund 32 Minuten
  Wendezeit.

## Taktzeiten im Vergleich

Zur Einordnung alle Taktzeiten. Kursbedarf für den Tagestakt Hbf – Fulpmes – Hbf bei V_zul-Erhöhung
auf der ganzen freien Strecke (Bahnhöfe 20/15 km/h), in Klammern die Summe der
Kreuzungsaufenthalte je Umlauf:

| Taktzeit | Ist-Zustand (Rechnung) | a_q 0,65 m/s², 40 km/h | a_q 0,65 m/s², 50 km/h | a_q 0,65 m/s², 60 km/h | a_q 1,0 m/s², 70 km/h |
| -------- | ---------------------- | ---------------------- | ---------------------- | ---------------------- | --------------------- |
| 60 min   | 3                      | 3                      | 3                      | 2                      | 2                     |
| 30 min   | 5 (2 min)              | 5 (8 min)              | 5 (10 min)             | 5 (6 min)              | 4 (0 min)             |
| 20 min   | 8 (12 min)             | 7 (7 min)              | 7 (9 min)              | 7 (10 min)             | 7 (8 min)             |
| 15 min   | 12 (43 min)            | 11 (38 min)            | 10 (27 min)            | 10 (28 min)            | 10 (31 min)           |

- Im Ist-Zustand bestimmt die Lage der Ausweichen den Kursbedarf. Beim 15-Minuten-Takt betragen die
  Kreuzungsaufenthalte 43 Minuten je Umlauf, weil die Ausweichen nicht im Fahrzeitabstand von
  7,5 Minuten liegen.
- Eine V_zul-Erhöhung senkt den Kursbedarf vor allem dadurch, dass andere Ausweichen als
  Kreuzungsstellen passen, und erst in zweiter Linie durch die kürzere Fahrzeit.

### Erhöhungslänge je eingespartem Kurs

Die Rechnung erhöht V_zul zuerst auf den Abschnitten mit dem größten Fahrzeitgewinn je Meter, bis
die Kreuzungsbedingung für die Taktzeit erfüllt ist (Bahnhöfe 20/15 km/h; a_q = 0,65 m/s² mit
V_max 40 bzw. 50 km/h, dazu a_q = 1,0 m/s² mit V_max 70 km/h):

| Taktzeit | Kurse heute | Kurse | 40 km/h | 50 km/h | a_q 1,0 m/s², 70 km/h | Kreuzungsstellen                                                                     |
| -------- | ----------- | ----- | ------- | ------- | --------------------- | ------------------------------------------------------------------------------------ |
| 60 min   | 3           | 2     | –       | –       | 7,9 km                | Kreith                                                                               |
| 30 min   | 5           | 4     | –       | –       | 8,2 km                | Mutters, Telfer Wiesen                                                               |
| 20 min   | 8           | 7     | 0,3 km  | 0,3 km  | 0,2 km                | Sonnenburgerhof, Mutters, Feldeler, Telfer Wiesen, Telfes                            |
| 15 min   | 12          | 11    | 1,2 km  | 1,3 km  | 1,1 km                | Sonnenburgerhof, Hölltal, Mutters, Nockhofweg, Kreith, Telfer Wiesen, Luimes, Telfes |
| 15 min   | 12          | 10    | –       | 3,0 km  | 2,3 km                | Sonnenburgerhof, Hölltal, Mutters, Nockhofweg, Kreith, Telfer Wiesen, Telfes         |

„–“: auch bei V_zul-Erhöhung auf der ganzen freien Strecke nicht erreichbar. Weniger Kurse als
angegeben sind in keinem Fall erreichbar.

- **20-Minuten-Takt mit 7 statt 8 Kursen:** 290 m, Innsbrucker Tunnel (km 1,01–1,15, V_zul 20 →
  40 km/h) und km 3,73–3,88 hinter Hölltal (V_zul 20 → 50 km/h).
- **15-Minuten-Takt mit 10 statt 12 Kursen:** 3,0 km auf 40–50 km/h, vor allem Nockhofweg –
  Feldeler (km 7,80–8,99), Feldeler – Kreith (km 9,59–10,11) und Telfer Wiesen – Telfes
  (km 13,23–15,74). Mit 30/20 km/h in den Bahnhöfen genügen 1,1 km auf 40 km/h.

**Zusätzliche Ausweiche** (als Bahnhof mit 20/15 km/h, V_max 50 km/h):

- **Raitis:** Die Erhöhungslänge für den 15-Minuten-Takt mit 10 Kursen sinkt von 3,0 auf 2,2 km.
- **Brandeck:** keine Wirkung auf Kursbedarf oder Erhöhungslänge. Der zusätzliche Bahnhof kostet
  sogar Fahrzeit, weil Brandeck heute als Bahnhaltestelle mit 25 km/h durchfahren wird.

## Variante B: 20-Minuten-Takt bis Fulpmes – 8 Kurse, mit 290 m Erhöhungslänge 7

- **Ist-Zustand:** Kreuzungsstellen Hölltal, Mutters, Feldeler, Telfer Wiesen und Telfes. Die
  Kreuzungsaufenthalte betragen zusammen 12 Minuten je Umlauf, weil die Ausweichen nicht im
  Fahrzeitabstand von 10 Minuten liegen. Umlaufzeit 147 Minuten, also **8 Kurse**, 3 mehr als heute.
  (Die erste Fassung dieser Analyse ging von je einer Minute Kreuzungsaufenthalt in Hölltal,
  Nockhofweg, Kreith und Luimes aus; mit den heutigen Fahrzeiten ist das nicht möglich.)
- **Mit 290 m Erhöhungslänge** (Innsbrucker Tunnel, Ausfahrt Hölltal) werden Sonnenburgerhof,
  Mutters, Feldeler, Telfer Wiesen und Telfes Kreuzungsstellen. Umlaufzeit 140 Minuten, also
  **7 Kurse**. Dasselbe erreichen 30/20 km/h in den Bahnhöfen ohne V_zul-Erhöhung.
- **Fahrzeuge:** 7–8 Kurse erfordern nahezu alle 8 Fahrzeuge mit Zugleitsystem-Ausrüstung, ohne
  Betriebsreserve. Weitere Stadtfahrzeuge müssten nachgerüstet und je Schicht 2–3 Dienste mehr
  besetzt werden.
- **Anschlüsse:** Der 20-Minuten-Takt passt nicht zum 30/60-Minuten-Takt von ÖBB und VVT. Am Hbf und
  am Westbahnhof bestünden nur bei jeder dritten Fahrt die heutigen Anschlüsse.

## Variante C: 15-Minuten-Takt bis Fulpmes – 10 Kurse mit 3,0 km Erhöhungslänge

- **Ist-Zustand:** fahrbar, aber mit Kreuzungen in allen Ausweichen und 43 Minuten
  Kreuzungsaufenthalt je Umlauf. Das ergibt **12 Kurse**, mehr als Fahrzeuge vorhanden sind.
- **Mit 3,0 km Erhöhungslänge** auf 40–50 km/h (oder 1,1 km zusammen mit 30/20 km/h in den
  Bahnhöfen): **10 Kurse**, Kreuzungsstellen Sonnenburgerhof, Hölltal, Mutters, Nockhofweg, Kreith,
  Telfer Wiesen und Telfes, Umlaufzeit 149 Minuten. Das ist der doppelte Kursbedarf von heute.
- **Weniger als 10 Kurse** sind mit 20/15 km/h in den Bahnhöfen nicht erreichbar.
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

Als zweiter Schritt, in dieser Reihenfolge:

1. **Höhere Bahnhofsgeschwindigkeit (30/20 km/h):** knapp 6 Minuten je Umlauf ohne Gleisbau. Da die
   Weichen bereits endlagenüberwacht sind, ist das vor allem eine Änderung der Betriebsvorschrift;
   damit kehrt die Pufferzeit zurück, die Variante A durch kürzere Wendezeiten verliert, und
   Hbf – Fulpmes dauert rund 60 Minuten.
2. **V_zul-Erhöhung auf 40 km/h an den langsamsten Abschnitten der freien Strecke:** rund 2,3 km in
   zwölf Abschnitten mit heute 15–25 km/h, davon 240 m im Innsbrucker Tunnel. Weitere 5 Minuten je
   Umlauf; Hbf – Fulpmes in rund 57–58 Minuten.
3. **4 statt 5 Kurse** im 30-Minuten-Takt erst mit beidem und rund 6 km Erhöhungslänge, dann ohne
   Pufferzeit über die Mindestwendezeiten hinaus.

20- und 15-Minuten-Takt bleiben auch mit V_zul-Erhöhung aufwendig (7 bzw. 10 Kurse); der
20-Minuten-Takt passt zudem nicht zu den Anschlussknoten. Eine Ausweiche Brandeck senkt den
Kursbedarf nicht.

Ob V_zul an Eisenbahnkreuzungen, Weichen und Stellen mit eingeschränktem Sichtraum erhöht werden
darf, ist örtlich zu prüfen. Wo eine Beschränkung von einer Eisenbahnkreuzung herrührt, bedeutet
die Erhöhung eher eine Änderung der Sicherungsart als einen Umbau des Gleises.
