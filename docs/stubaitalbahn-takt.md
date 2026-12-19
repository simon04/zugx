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
- **Strecke** aus der VzG-Grafik von zugx: zulässige Geschwindigkeiten je Richtung, Bogenradien und
  Weichen aus OpenStreetMap, Höhen alle 100 m. Kilometer zählen ab dem Stubaitalbahnhof.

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

## Fahrzeitmodell

Für die Varianten B und C reicht Abschätzen nicht, deshalb ein einfaches Modell der Strecke
Stubaitalbahnhof – Fulpmes (Skripte in `scripts/stubaitalbahn/`):

- **Fahrzeug:** Flexity mit 1,0 m/s² Anfahrbeschleunigung (darüber durch 9 kW/t Leistung
  begrenzt), 0,9 m/s² Bremsverzögerung und 70 km/h Höchstgeschwindigkeit. Die Steigungen bis
  55 ‰ sind berücksichtigt.
- **Halte:** 20 Sekunden an allen 18 Halten, also auch an den Bedarfshalten.
- **Fahrzeitreserve:** 5 % auf die kürzeste Fahrzeit, so viel wie heute im Fahrplan steckt.
- **Kreuzungen:** 0,5 Minuten je Kreuzung, bis beide Bahnen in der Ausweiche stehen und das
  Zugleitsystem freigibt.
- **Stadt:** Hbf → Stubaitalbahnhof 15 Minuten, zurück 17 Minuten, wie heute. Dazu kommen
  mindestens 5 Minuten Stehzeit am Hbf und 4 Minuten Wende in Fulpmes.
- **Taktregel:** Bei einem Takt von T Minuten kreuzen sich die Bahnen in festen Ausweichen. Zwischen
  zwei Kreuzungsausweichen muss die Summe aus Berg- und Talfahrzeit genau T Minuten sein; was fehlt,
  wird gewartet. Vom zweigleisigen Stubaitalbahnhof bis zur ersten Kreuzung und von der letzten
  Kreuzung bis zum dreigleisigen Fulpmes reichen höchstens T Minuten. Das Modell sucht die
  Kreuzungsfolge mit der kürzesten Wartezeit. Fahrzeuge = Umlaufzeit / T, aufgerundet.

Geprüft am heutigen Fahrplan: Das Modell braucht bergwärts 44,6 und talwärts 44,8 Minuten, der
Fahrplan 48 und 46 Minuten. Mit 5 % Reserve sind es 46,5 und 46,7 Minuten. Das Modell bildet den
Fahrplan also gut ab. Der heutige Fahrplan hat kaum Luft, und **ohne höhere zulässige
Geschwindigkeiten gibt es nichts zu beschleunigen**.

## Schneller auf den heutigen Gleisen

Viele Abschnitte sind langsamer, als die Bögen erlauben würden. Beispiele: Hölltal – Natters mit
20 km/h, Kreith – Telfer Wiesen mit 25–30 km/h, Nockhofweg – Raitis mit 20–30 km/h. Das Modell hebt
die Geschwindigkeit auf die Bogengeschwindigkeit an, also ohne neue Trasse: abgerundet auf 5 km/h
und gedeckelt auf eine angenommene Höchstgeschwindigkeit.

| Annahme                                           | Berg     | Tal      | Gewinn je Richtung | angehoben |
| ------------------------------------------------- | -------- | -------- | ------------------ | --------- |
| heute (zulässige Geschwindigkeit, mit Reserve)    | 46,5 min | 46,7 min | –                  | –         |
| Seitenbeschleunigung 0,65 m/s², höchstens 40 km/h | 39,2 min | 39,4 min | 7,3 min            | 13,1 km   |
| Seitenbeschleunigung 0,65 m/s², höchstens 50 km/h | 37,2 min | 37,4 min | 9,3 min            | 16,3 km   |
| Seitenbeschleunigung 0,65 m/s², höchstens 60 km/h | 36,6 min | 36,8 min | 9,9 min            | 16,3 km   |
| Seitenbeschleunigung 1,0 m/s², höchstens 70 km/h  | 33,1 min | 33,2 min | 13,4 min           | 17,9 km   |

- 0,65 m/s² ist ein komfortabler Wert ohne Überhöhung. 1,0 m/s² ist für stehende Fahrgäste
  schon unangenehm und braucht in der Praxis Überhöhung; Überhöhungen sind in den Daten nicht
  enthalten.
- Über 40–50 km/h hinaus bringt das Anheben wenig: Die Abschnitte zwischen den Halten sind kurz,
  und die Bahn kommt kaum auf höhere Geschwindigkeiten.
- **Nicht alles ist ein Bogen.** Einige der langsamsten Stellen erklären sich nicht aus dem Radius,
  zum Beispiel 20 km/h bei km 1,0–1,15 (Radius 230 m) und 15 km/h bei km 7,05–7,17 (Radius 210 m).
  Dort liegen vermutlich Eisenbahnkreuzungen, Weichen, Sichtbeschränkungen oder Brücken. Ob man
  dort schneller fahren darf, entscheidet das Modell nicht; es zeigt nur, was jede Stelle bringen
  würde.

## Realistischer Rahmen: 30-Minuten-Takt, höchstens 40–50 km/h

Mehr als 40–50 km/h sind auf der Strecke kaum zu erwarten, und ein dichterer Takt als 30 Minuten
ist nicht realistisch. Was bringt dann ein maßvoller Ausbau?

**Fahrzeuge spart er nicht.** Der 30-Minuten-Takt bis Fulpmes braucht mit 40 oder 50 km/h auch
dann 5 Fahrzeuge, wenn die ganze Strecke angehoben wird: Der Umlauf sinkt auf 128 bzw. 123 Minuten,
für 4 Fahrzeuge dürften es höchstens 120 sein. Das gelingt erst mit 1,0 m/s² und 70 km/h. Auch der
Abend-Stundentakt bis Fulpmes bleibt bei 3 Fahrzeugen; für 2 müssten 12 km auf 40 km/h angehoben
werden.

**Er bringt Fahrzeit und Pünktlichkeit.** Die Stellen mit dem größten Gewinn je Meter zuerst
(Minuten für Berg- und Talfahrt zusammen):

| angehoben | höchstens 40 km/h | höchstens 50 km/h |
| --------- | ----------------- | ----------------- |
| 0,5 km    | 1,6 min           | 2,1 min           |
| 1 km      | 3,3 min           | 3,4 min           |
| 2 km      | 5,3 min           | 5,4 min           |
| 3,4 km    | 7,4 min           | 7,6 min           |
| 6 km      | 10,6 min          | 11,9 min          |
| alles     | 14,6 min (13 km)  | 18,6 min (16 km)  |

Die ersten zwei Kilometer bringen fast so viel wie die nächsten vier. Es sind fast nur die Stellen
mit 15–25 km/h:

| km          | Länge | heute | neu | zwischen                           |
| ----------- | ----- | ----- | --- | ---------------------------------- |
| 0,91–1,15   | 240 m | 20–25 | 40  | Stubaitalbahnhof – Sonnenburgerhof |
| 3,33–3,88   | 545 m | 20–25 | 40  | Gärberbach – Hölltal – Natters     |
| 6,66–6,71   | 50 m  | 25    | 40  | Mutters – Birchfeld                |
| 7,05–7,27   | 215 m | 15–25 | 40  | Birchfeld – Nockhofweg             |
| 7,71–8,01   | 305 m | 20    | 40  | Nockhofweg – Raitis                |
| 8,73–9,05   | 320 m | 25    | 40  | Raitis – Feldeler                  |
| 10,03–10,11 | 80 m  | 20–25 | 40  | Außerkreith – Kreith               |
| 15,26–15,29 | 30 m  | 25    | 40  | Luimes – Telfes                    |
| 17,51–17,77 | 260 m | 25    | 40  | StuBay – Fulpmes                   |

(Geschwindigkeiten in km/h, beide Richtungen; zusammen 2,0 km für 5,3 Minuten.)

Für **Variante A** heißt das:

- **Fahrzeit:** Hbf – Fulpmes in etwa 60 statt 63 Minuten, Fulpmes – Hbf in etwa 63 statt
  66 Minuten.
- **Puffer:** Der Umlauf bleibt bei 150 Minuten (5 Fahrzeuge × 30 Minuten). Die gewonnenen
  5 Minuten gehen in die Wenden: zusammen etwa 26 statt 21 Minuten in Fulpmes und am Hbf. Das
  entschärft den größten Nachteil von Variante A, den knappen Puffer gegen Verspätungen.
- Mit etwa 3,4 km wären es 7–8 Minuten, also gut ein Drittel mehr Wendezeit.

## Takte im Vergleich

Der Vollständigkeit halber alle Takte. Fahrzeuge für den ganzen Tagestakt bis Fulpmes
(Hbf – Fulpmes – Hbf, ohne Reservefahrzeuge), wenn die ganze Strecke angehoben ist, mit Wartezeit an
den Kreuzungen je Umlauf:

| Takt   | heute (Modell) | 0,65 m/s², 40 km/h | 0,65 m/s², 50 km/h | 0,65 m/s², 60 km/h | 1,0 m/s², 70 km/h |
| ------ | -------------- | ------------------ | ------------------ | ------------------ | ----------------- |
| 60 min | 3              | 2                  | 2                  | 2                  | 2                 |
| 30 min | 5 (7 min)      | 5 (8 min)          | 5 (7 min)          | 5 (7 min)          | 4 (1 min)         |
| 20 min | 8 (12 min)     | 7 (8 min)          | 7 (11 min)         | 7 (12 min)         | 6 (7 min)         |
| 15 min | 12 (42 min)    | 10 (26 min)        | 10 (21 min)        | 10 (22 min)        | 8 (12 min)        |

- Heute bestimmen die Kreuzungen den Takt. Bei 15 Minuten stehen die Bahnen 42 Minuten je Umlauf
  in den Ausweichen, weil die Ausweichen nicht im 7,5-Minuten-Abstand liegen.
- Schnellere Fahrt spart Fahrzeuge vor allem, weil damit andere Ausweichen passen, nicht nur
  durch die kürzere Fahrzeit.

### Wie viel Strecke für ein Fahrzeug weniger?

Das Modell hebt die Abschnitte mit dem größten Gewinn je Meter zuerst an, bis die Kreuzungsfolge
des Takts passt (Seitenbeschleunigung 0,65 m/s² mit höchstens 40 bzw. 50 km/h, dazu 1,0 m/s² mit
70 km/h):

| Takt   | heute | Fahrzeuge | 40 km/h | 50 km/h | 1,0 m/s², 70 km/h | Kreuzungen                                                                   |
| ------ | ----- | --------- | ------- | ------- | ----------------- | ---------------------------------------------------------------------------- |
| 60 min | 3     | 2         | 11,8 km | 8,9 km  | 6,5 km            | Mutters                                                                      |
| 30 min | 5     | 4         | –       | –       | 6,9 km            | Mutters, Telfer Wiesen                                                       |
| 20 min | 8     | 7         | 0,8 km  | 0,6 km  | 0,5 km            | Sonnenburgerhof, Mutters, Feldeler, Telfer Wiesen, Telfes                    |
| 20 min | 8     | 6         | –       | –       | 7,6 km            | Sonnenburgerhof, Mutters, Kreith, Luimes                                     |
| 15 min | 12    | 11        | 0,5 km  | 0,5 km  | 0,4 km            | alle außer Luimes                                                            |
| 15 min | 12    | 10        | 1,9 km  | 1,9 km  | 1,7 km            | Sonnenburgerhof, Hölltal, Mutters, Nockhofweg, Kreith, Telfer Wiesen, Telfes |
| 15 min | 12    | 9         | –       | –       | 5,0 km            | Hölltal, Mutters, Nockhofweg, Kreith, Telfer Wiesen, Telfes                  |
| 15 min | 12    | 8         | –       | –       | 9,2 km            | Hölltal, Mutters, Feldeler, Telfer Wiesen, Telfes                            |

„–“ heißt: nicht erreichbar.

- **15 Minuten mit 10 statt 12 Fahrzeugen:** 1,9 km auf 40 km/h, vor allem Nockhofweg – Feldeler
  (km 7,71–9,05), Außerkreith – Kreith (km 9,98–10,11) und Luimes – Telfes (km 15,26–15,74).
- **20 Minuten mit 7 statt 8 Fahrzeugen:** 640 m um Hölltal, km 3,33–3,88 (20–25 → 40–50 km/h) und
  km 4,27–4,36 (30 → 50 km/h).
- Für 8 Fahrzeuge im 15-Minuten-Takt müsste fast die ganze Strecke mit 1,0 m/s² und bis 70 km/h
  befahren werden, also mit Überhöhungen. Das Ergebnis wäre ein Umlauf von genau 120 Minuten ohne
  jeden Puffer.

**Eine zusätzliche Ausweiche** hilft weniger als gedacht:

- In **Raitis** sinkt der Bedarf für den 15-Minuten-Takt mit 10 Fahrzeugen von 1,9 auf 0,9 km.
- In **Brandeck** allein hilft sie nicht: Ohne Anheben bleiben es 12 Fahrzeuge, und 10 Fahrzeuge
  brauchen gleich viel Anheben wie ohne Brandeck. Erst mit 5,6 km Anheben wären 9 Fahrzeuge
  möglich.

## Variante B: 20-Minuten-Takt bis Fulpmes – 8 Fahrzeuge, mit 640 m Ausbau 7

- **Heute:** Kreuzungen in Hölltal, Mutters, Feldeler, Telfer Wiesen und Telfes. Die Bahnen warten
  dabei zusammen 12 Minuten je Umlauf, weil die Ausweichen nicht im 10-Minuten-Abstand liegen. Der
  Umlauf dauert 146 Minuten, also **8 Fahrzeuge**, 3 mehr als heute. (Die erste Fassung dieser
  Analyse nahm je eine Minute Wartezeit an Hölltal, Nockhofweg, Kreith und Luimes an; das geht mit
  den heutigen Fahrzeiten nicht.)
- **Mit 640 m schnellerer Strecke** um Hölltal passen die Ausweichen Sonnenburgerhof, Mutters,
  Feldeler, Telfer Wiesen und Telfes. Der Umlauf sinkt auf 139 Minuten, also **7 Fahrzeuge**.
- **Fahrzeuge:** 7–8 wären fast alle 8 Fahrzeuge mit Zugleitsystem, ohne Reserve. Es müssten also
  weitere Stadtfahrzeuge nachgerüstet und 2–3 Dienste je Schicht mehr besetzt werden.
- **Anschlüsse:** Ein 20-Minuten-Takt passt nicht zu den Taktknoten der ÖBB und des VVT
  (30/60 Minuten). Am Hbf und am Westbahnhof würden zwei von drei Fahrten die Anschlüsse
  verpassen.

## Variante C: 15-Minuten-Takt bis Fulpmes – 10 Fahrzeuge mit 1,9 km Ausbau

- **Heute:** Möglich, aber mit Kreuzungen in allen Ausweichen und 42 Minuten Wartezeit je Umlauf.
  Das sind **12 Fahrzeuge**, mehr als die Bahn hat.
- **Mit 1,9 km schnellerer Strecke** (40 km/h genügen) sind es **10 Fahrzeuge**. Kreuzungen in
  Sonnenburgerhof, Hölltal, Mutters, Nockhofweg, Kreith, Telfer Wiesen und Telfes, Umlauf 148
  Minuten. Das sind doppelt so viele Fahrzeuge wie heute.
- **Weniger als 10 Fahrzeuge** gehen nur mit Überhöhungen und bis 70 km/h.
- Ein 15-Minuten-Takt nur bis Kreith bräuchte allein dafür 8 Fahrzeuge.

## Weitere Ideen

- **Abends:** Nach etwa 21 Uhr fährt heute nur noch stündlich eine Bahn bis Kreith (42 Minuten hin,
  43–46 zurück, 22 Minuten Wende in Kreith). Das sind 2 Fahrzeuge. Bis Fulpmes (61 und 64 Minuten)
  dauert der Umlauf mit den Mindestwenden 134 Minuten, es braucht also 3 Fahrzeuge, eines mehr.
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
weniger Puffer gegen Verspätungen.

Dazu passt als zweiter Schritt ein **maßvoller Ausbau auf 40 km/h an den langsamsten Stellen**:
etwa 2 km in neun Abschnitten, vor allem dort, wo heute 15–25 km/h gelten. Das spart je Umlauf gut
5 Minuten, verkürzt die Fahrt Hbf – Fulpmes auf etwa 60 Minuten und gibt Variante A den Puffer
zurück, den die kürzeren Wenden kosten. Fahrzeuge spart das nicht; dafür bräuchte es Überhöhungen
und Geschwindigkeiten bis 70 km/h.

20- und 15-Minuten-Takte bleiben auch mit Ausbau teuer (7 bzw. 10 Fahrzeuge), und ein 20-Minuten-Takt
passt nicht zu den Taktknoten. Eine neue Ausweiche in Brandeck bringt allein nichts.

Ob die angehobenen Geschwindigkeiten an Eisenbahnkreuzungen, Weichen und Sichtstellen zulässig
sind, muss vor Ort geprüft werden. Gerade die langsamsten Stellen sind oft keine Bögen, sondern
Kreuzungen; dort hieße Ausbau eher eine bessere Sicherung als neue Gleise.
