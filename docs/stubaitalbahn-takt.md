# Stubaitalbahn: Taktvarianten und Maßnahmen im Vergleich

Verglichen werden Taktvarianten der Stubaitalbahn (STB, Innsbruck Hbf – Mutters Kreith – Fulpmes)
und Maßnahmen, die die Fahrzeit verkürzen: höhere Geschwindigkeit in den Bahnhöfen und höhere
zulässige Geschwindigkeit (V_zul) auf der freien Strecke. Maßstab ist jeweils der Kursbedarf, also
die Zahl der gleichzeitig eingesetzten Fahrzeuge mit Fahrpersonal. Aussagen über Ursachen von
Geschwindigkeitsbeschränkungen, Investitionen oder betriebliche Zulässigkeit macht dieses Dokument
nur, wo eine Quelle genannt ist; alles andere ist Rechnung unter den genannten Annahmen.

## Übersicht

| Variante                                                      | Takt bis Kreith | Takt bis Fulpmes | Fahrten je Stunde Kreith / Fulpmes | Kurse, Geschwindigkeiten heute | Kurse mit Maßnahmen                                            |
| ------------------------------------------------------------- | --------------- | ---------------- | ---------------------------------- | ------------------------------ | -------------------------------------------------------------- |
| Ist-Zustand                                                   | 30 min          | 60 min           | 2 / 1                              | 5                              | –                                                              |
| [A](#variante-a-30-minuten-takt-bis-fulpmes)                  | 30 min          | 30 min           | 2 / 2                              | **5**                          | 4 mit Bahnhöfen 30/20 km/h und 5,9 km auf 40 km/h, ohne Puffer |
| [B](#variante-b-20-minuten-takt-bis-fulpmes)                  | 20 min          | 20 min           | 3 / 3                              | 8                              | 7 mit 290 m auf 40–50 km/h oder Bahnhöfen 30/20 km/h           |
| [C](#variante-c-15-minuten-takt-bis-fulpmes)                  | 15 min          | 15 min           | 4 / 4                              | 12                             | 10 mit 3,0 km auf 40–50 km/h oder 1,1 km und Bahnhöfen 30/20   |
| [D](#variante-d-20-minuten-bis-kreith-40-minuten-bis-fulpmes) | 20 min          | 40 min           | 3 / 1,5                            | 7                              | 6 mit Bahnhöfen 40/30 km/h oder 10,4 km auf 40 km/h            |
| [E](#variante-e-20-minuten-bis-kreith-60-minuten-bis-fulpmes) | 20 min          | 60 min           | 3 / 1                              | 7                              | 6 mit Bahnhöfen 40/30 km/h oder 10,4 km auf 40 km/h            |

- **Variante A** verdoppelt das Angebot südlich von Kreith ohne zusätzlichen Kurs.
- **Maßnahmen** verkürzen die Fahrzeit; ein Kurs weniger ergibt sich daraus nur in einzelnen Fällen
  (siehe [Kursbedarf je Taktzeit](#kursbedarf-je-taktzeit-und-maßnahme)).
- **Freie Taktzeiten:** Mit 5 Kursen sind auch 21 Minuten bis Kreith möglich, mit 6 Kursen
  26 Minuten bis Fulpmes; gemischt mit 5 Kursen 25 Minuten bis Kreith und jede zweite Fahrt bis
  Fulpmes (knapp), mit 6 Kursen 22/44 Minuten; solche Taktzeiten geben aber nicht jede Stunde dieselben Abfahrtsminuten
  (siehe [Freie Taktzeiten](#freie-taktzeiten-und-endstellen)).
- **Bus:** Nach Fulpmes fährt der Bus viermal je Stunde in etwa der halben Fahrzeit; zwischen
  Natters und Kreith halten diese Buslinien nicht (siehe [Bus](#bus-innsbruck--stubaital)).

## Grundlagen

- **Fahrplan 2027:** Verbund-GTFS Tirol der Mobilitätsverbünde Österreich (feed_version 2026-12-12),
  wie in zugx verarbeitet; ausgewertet für Dienstag 2027-03-09, Samstag 2027-03-13, Sonntag
  2027-03-14 und Samstag 2027-07-10. Alle vier Verkehrstage haben 71 Fahrten mit denselben
  Abfahrtszeiten an den Anfangshaltestellen. Dienstag und die beiden Samstage sind identisch; am
  Sonntag weichen nur die Zeiten an den Innsbrucker Stadthaltestellen um ein bis zwei Minuten ab.
- **Busverkehr:** derselbe Verbund-GTFS, Dienstag 2027-03-09, Fahrten ab Innsbruck Hauptbahnhof
  zwischen 10 und 11 Uhr.
- **Wikipedia-Artikel „Stubaitalbahn“:**
  - Bahnhöfe mit Ausweiche: Sonnenburgerhof, Hölltal, Mutters, Nockhofweg, Feldeler, Kreith, Telfer
    Wiesen, Luimes und Telfes, „im Regelfall im Linksverkehr befahren“; der Endbahnhof Fulpmes ist
    dreigleisig. Die übrigen Stationen der Überlandstrecke führt das Streckenband als Haltestellen,
    auch Natters.
  - Eisenbahnkreuzungen mit Kilometerangabe (Streckenband).
  - Fahrzeuge: Flexity Outlook („Cityrunner“) 351–356; zusätzlich wurden zwei Stadtfahrzeuge mit dem
    Zugleitsystem ausgerüstet.
  - In der Remise Fulpmes sind über Nacht zwei Fahrzeuge untergebracht.
  - Zur Taktverdichtung 2008: „Mit dem hierfür benötigten Triebwagenauslauf (fünf Kurse) könnte man
    allerdings auch einen Halbstundentakt durchgehend bis Fulpmes fahren.“
  - Größte Steigungen „bis zu 46 ‰“, auf der Mutterer Brücke „etwas über 50 ‰“.
- **Betriebliche Regeln der Stubaitalbahn:** Bahnhöfe sind zweigleisige Bereiche, in denen Züge
  kreuzen oder überholen können; es gibt auch eingleisige Bahnhöfe ohne diese Möglichkeit, zum
  Beispiel Natters. Ab der Trapeztafel (Bahnhofsgrenze) gilt Fahren auf Sicht mit höchstens 20 km/h,
  ab der Rückseite der Verschubhalttafel höchstens 15 km/h, spätestens vor der Weiche. Haltestellen
  auf eingleisigen Streckenabschnitten sind Bahnhaltestellen; entfällt dort der Fahrgastwechsel,
  darf mit höchstens 25 km/h durchgefahren werden.
- **Streckendaten** aus der VzG-Grafik von zugx (OpenStreetMap): zulässige Geschwindigkeit je
  Fahrtrichtung, Bogenhalbmesser, Signale, Tunnel und Brücken; Geländehöhen im Abstand von 100 m.
  Die Kilometrierung (km) ist aus der OSM-Geometrie ab dem Stubaitalbahnhof berechnet und weicht von
  der im Wikipedia-Artikel um bis zu 0,1 km ab (z. B. Kreith 10,56 gegenüber 10,650).

## Ist-Zustand

Von 06:47 bis 20:48 (ab Hbf) gilt jede Stunde derselbe Fahrplan; ab 20 Uhr fahren die Bergfahrten
eine Minute später ab Hbf (:18/:48):

| Fahrt         | ab          | an          | Fahrzeit |
| ------------- | ----------- | ----------- | -------- |
| Hbf → Fulpmes | Hbf :47     | Fulpmes :50 | 63 min   |
| Hbf → Kreith  | Hbf :17     | Kreith :01  | 44 min   |
| Fulpmes → Hbf | Fulpmes :32 | Hbf :38     | 66 min   |
| Kreith → Hbf  | Kreith :20  | Hbf :08     | 48 min   |

- Bis Kreith gilt ein **30-Minuten-Takt**, bis Fulpmes ein **60-Minuten-Takt**.
- **Kreuzungen:** in Hölltal (:12 und :42), in Feldeler (:27 und :57; jeweils hat die Talfahrt
  3 Minuten Aufenthalt, an :54/:24, ab :57/:27) und in Luimes (:41). Kreith und Fulpmes sind
  Endstellen.
- **Wendezeiten** bei der Umlaufbildung Hbf → Kreith → Hbf → Fulpmes → Hbf: Kreith 19 Minuten
  (an :01, ab :20), Fulpmes 42 Minuten (an :50, ab :32), Hbf je 9 Minuten (an :08/:38, ab
  :17/:47).
- **Kursbedarf:** Je Stunde sind 221 Minuten Fahrzeit (63 + 44 + 66 + 48) und 79 Minuten Wendezeit
  (19 + 42 + 9 + 9) abzudecken, zusammen 300 Minuten, also **5 Kurse**; das deckt sich mit den
  „fünf Kursen“ im Wikipedia-Artikel.

Gut ein Fünftel der Einsatzzeit (61 von 300 Minuten) sind Wendezeiten in Kreith und Fulpmes.

### Bus Innsbruck – Stubaital

Zwischen 10 und 11 Uhr fahren ab Innsbruck Hauptbahnhof vier Buslinien nach Fulpmes, jede
stündlich:

| Linie | ab Hbf | Telfes Ort | Fulpmes Bahnhof | Fulpmes Ortsmitte/Hypo |
| ----- | ------ | ---------- | --------------- | ---------------------- |
| 590   | :05    | –          | –               | +34 min                |
| 591   | :20    | +27 min    | +29 min         | +37 min                |
| 592   | :35    | –          | –               | +34 min                |
| 593   | :50    | +28 min    | +30 min         | +38 min                |
| STB   | :47    | +57 min    | +63 min         | –                      |

- Nach Fulpmes ist der Bus etwa halb so lang unterwegs wie die STB und fährt viermal je Stunde.
- Diese vier Linien halten zwischen Innsbruck und Telfes bzw. Schönberg nur an der Natterer
  Auffahrt. Natters und Mutters bedienen am Dienstag auch die Linien 401 und 405 (405: 35 Fahrten in
  beiden Richtungen über Mutters Dorfstraße). Bushaltestellen mit den Namen der STB-Stationen
  Raitis bis Brandeck, darunter Feldeler und Kreith, enthält der Fahrplan nicht.

## Fahrzeitrechnung

Für alle Varianten außer A genügt keine Abschätzung aus dem Fahrplan; deshalb eine Fahrzeitrechnung
für den Abschnitt Stubaitalbahnhof – Fulpmes (Skripte in `scripts/stubaitalbahn/`). Annahmen:

- **Fahrzeug:** Anfahrbeschleunigung 1,0 m/s², darüber begrenzt durch 9 kW/t Antriebsleistung;
  Bremsverzögerung 0,9 m/s²; Höchstgeschwindigkeit 70 km/h. Diese Werte sind angenommen, nicht dem
  Datenblatt entnommen.
- **Längsneigung:** aus den Geländehöhen abgeleitet, über 400 m gemittelt und auf ±55 ‰ begrenzt.
  Auf Brücken und in Einschnitten weicht das Gelände von der Gradiente ab.
- **Bahnhöfe:** Stubaitalbahnhof, Sonnenburgerhof, Hölltal, Natters (eingleisig), Mutters,
  Nockhofweg, Feldeler, Kreith, Telfer Wiesen, Luimes, Telfes und Fulpmes, mit 20 km/h ab der
  Trapeztafel und 15 km/h ab der Verschubhalttafel bis hinter die Ausfahrweiche. Für Stubaitalbahnhof,
  Sonnenburgerhof, Telfes und Fulpmes ist die Lage der Tafeln und Weichen aus den OSM-Signalen und
  Lücken der Geschwindigkeitsangaben abgeleitet. Sonst ist sie angenommen: Weichen 50 m vor und
  hinter der Bahnhofsmitte, Verschubhalttafel 50 m und Trapeztafel 100 m vor der Weiche; in Natters
  20 km/h auf 240 m. In allen Bahnhöfen hält jede Fahrt 20 Sekunden.
- **Bahnhaltestellen:** Gärberbach, Burgstall, Birchfeld, Raitis, Außerkreith, Brandeck und StuBay
  werden ohne Halt mit höchstens 25 km/h durchfahren (auf ±25 m um die Haltestelle).
- **Regelzuschlag:** 5 % auf die Mindestfahrzeit.
- **Kreuzung:** 0,5 Minuten je Kreuzung, bis beide Fahrten in der Ausweiche stehen und weiterfahren
  dürfen.
- **Stadtabschnitt:** Hbf → Stubaitalbahnhof 15 Minuten, Stubaitalbahnhof → Hbf 17 Minuten, wie
  heute. Mindestwendezeit am Hbf 5 Minuten, in Fulpmes 4 Minuten.
- **Kreuzungsbedingung:** Bei der Taktzeit T kreuzen sich die Fahrten in festen Kreuzungsstellen.
  Zwischen zwei aufeinander folgenden Kreuzungsstellen muss die Summe der Regelfahrzeiten von
  Berg- und Talfahrt genau T betragen; eine Differenz wird als Kreuzungsaufenthalt eingeplant.
  Zwischen dem zweigleisigen Stubaitalbahnhof und der ersten Kreuzungsstelle sowie zwischen der
  letzten Kreuzungsstelle und der dreigleisigen Endstelle Fulpmes darf die Summe höchstens T
  betragen. Gewählt wird die Folge von Kreuzungsstellen mit der kleinsten Summe der
  Kreuzungsaufenthalte. Für Varianten mit unterschiedlichem Takt bis Kreith und Fulpmes (D) dient
  stattdessen eine periodische Simulation (siehe dort).

**Abgleich mit dem Fahrplan:** Die Mindestfahrzeit beträgt in der Bergfahrt 45,1 und in der
Talfahrt 45,2 Minuten, mit Regelzuschlag 47,2 und 47,3 Minuten; der Fahrplan hat 48 und 46 Minuten.
Hielte jede Fahrt an allen Haltestellen, betrüge schon die Mindestfahrzeit 48,9 und 49,0 Minuten,
mehr als der Fahrplan vorsieht. Nach dieser Rechnung sind die Fahrplanzeiten also nur einzuhalten,
wenn ein Teil der Bahnhaltestellen ohne Halt durchfahren wird. Über den Regelzuschlag hinaus bleibt
keine nennenswerte Fahrzeitreserve; **eine kürzere Fahrzeit erfordert höhere Geschwindigkeiten**, auf
der freien Strecke oder in den Bahnhöfen.

## Maßnahmen zur Fahrzeitverkürzung

### Geschwindigkeit in den Bahnhöfen

In den Bahnhöfen gilt Fahren auf Sicht mit 20 km/h, über die Weichen 15 km/h. Nach den Annahmen der
Rechnung fährt jede Fahrt damit auf rund 3,3 km der 18,2 km langen Strecke höchstens 20 km/h.
Gerechnet wurde, was höhere Bahnhofsgeschwindigkeiten brächten:

| Bahnhofsbereich / Weichenbereich | Bergfahrt | Talfahrt | Fahrzeitgewinn je Richtung |
| -------------------------------- | --------- | -------- | -------------------------- |
| 20 / 15 km/h (heute)             | 47,2 min  | 47,3 min | –                          |
| 30 / 20 km/h                     | 44,3 min  | 44,3 min | 2,9 min                    |
| 40 / 30 km/h                     | 42,8 min  | 42,9 min | 4,4 min                    |

30/20 km/h in den Bahnhöfen bringen mehr Fahrzeitgewinn als 2,3 km V_zul-Erhöhung auf der freien
Strecke (5,9 gegenüber 5,2 Minuten je Umlauf).

Die Weichen sind mit einer Endlagenüberwachung ausgestattet, angezeigt durch ein blaues Licht
(mündlicher Hinweis; in den genannten Quellen nicht belegt). Welche Voraussetzungen eine höhere
Bahnhofsgeschwindigkeit darüber hinaus hat (Betriebsvorschrift, Signalisierung, Weichenradius im
abzweigenden Strang, Eisenbahnkreuzungen im Bahnhofsbereich), ist hier nicht untersucht.

### V_zul-Erhöhung auf der ganzen freien Strecke

Auf vielen Abschnitten liegt die zulässige Geschwindigkeit V_zul unter der bogenzulässigen
Geschwindigkeit V_Bo = √(r · a_q) (r = Bogenhalbmesser, a_q = freie Seitenbeschleunigung, abgerundet
auf 5 km/h; Überhöhungen sind in den Daten nicht enthalten), zum Beispiel Hölltal – Natters
(20 km/h), Kreith – Telfer Wiesen (25–30 km/h) und Nockhofweg – Raitis (20–30 km/h). Die
Bahnhofsbereiche bleiben bei 20/15 km/h. Regelfahrzeit Stubaitalbahnhof – Fulpmes, wenn V_zul auf
der ganzen freien Strecke auf V_Bo erhöht wird, höchstens auf V_max (Erhöhungslänge = Gleislänge mit
erhöhter V_zul):

| Fall                                                         | Bergfahrt | Talfahrt | Fahrzeitgewinn je Richtung | Erhöhungslänge |
| ------------------------------------------------------------ | --------- | -------- | -------------------------- | -------------- |
| Ist-Zustand (V_zul heute)                                    | 47,2 min  | 47,3 min | –                          | –              |
| a_q = 0,65 m/s², V_max = 40 km/h                             | 41,2 min  | 41,3 min | 6,0 min                    | 10,4 km        |
| a_q = 0,65 m/s², V_max = 50 km/h                             | 39,6 min  | 39,7 min | 7,6 min                    | 13,0 km        |
| a_q = 0,65 m/s², V_max = 60 km/h                             | 39,2 min  | 39,2 min | 8,0 min                    | 13,0 km        |
| a_q = 1,0 m/s², V_max = 70 km/h (angenommene Fahrzeuggrenze) | 36,3 min  | 36,3 min | 10,9 min                   | 14,5 km        |

- **a_q:** 0,65 m/s² und 1,0 m/s² sind zwei Rechenannahmen, keine geprüften Grenzwerte dieser
  Strecke. Physikalisch entspricht der Unterschied von 0,35 m/s² bei Meterspur (Stützweite
  ≈ 1,06 m) rund 40 mm Überhöhung: Mit 40 mm Überhöhung bleibt die freie Seitenbeschleunigung bei
  einer Bogenfahrt mit a = 1,0 m/s² auf 0,65 m/s².
- **Über 40–50 km/h hinaus** bringt eine V_zul-Erhöhung kaum Fahrzeitgewinn (50 → 60 km/h:
  0,4 Minuten je Richtung): Zwischen den Bahnhöfen mit 20/15 km/h und den Bahnhaltestellen mit
  25 km/h sind die Abschnitte zu kurz, um höhere Geschwindigkeiten zu erreichen.
- **Nicht jede Beschränkung liegt in einem engen Bogen.** 20 km/h bei km 1,00–1,15 gelten im
  Innsbrucker Tunnel. Viele der langsamsten Abschnitte liegen an Eisenbahnkreuzungen (Tabelle
  unten), zum Beispiel 15 km/h bei km 7,05–7,17 an der Eisenbahnkreuzung Dorfstraße (L 304,
  Wikipedia-km 7,050). Ob V_zul dort erhöht werden darf, beantwortet die Rechnung nicht; sie
  beziffert nur den Fahrzeitgewinn.

### Maßvolle V_zul-Erhöhung auf 40–50 km/h

Abschnitte mit dem größten Fahrzeitgewinn je Meter zuerst (Fahrzeitgewinn als Summe von Berg- und
Talfahrt):

| Erhöhungslänge | V_max 40 km/h      | V_max 50 km/h      |
| -------------- | ------------------ | ------------------ |
| 0,3 km         | 1,2 min            | 1,2 min            |
| 0,7 km         | 2,3 min            | 2,3 min            |
| 1,0 km         | 3,1 min            | 3,1 min            |
| 2,1–2,3 km     | 5,2 min            | 5,1 min            |
| 3,0–3,2 km     | 6,6 min            | 6,5 min            |
| 6,3–6,5 km     | 9,9 min            | 10,9 min           |
| ganze Länge    | 12,1 min (10,4 km) | 15,3 min (13,0 km) |

Die ersten 2,3 km bringen 5,2 Minuten, die folgenden 4 km noch 4,7 Minuten. Es sind ausschließlich
Abschnitte mit heute 15–25 km/h; acht davon liegen an Eisenbahnkreuzungen:

| km          | Länge | V_zul heute | V_zul neu | zwischen                           | Eisenbahnkreuzung (Wikipedia-km)          |
| ----------- | ----- | ----------- | --------- | ---------------------------------- | ----------------------------------------- |
| 0,91–1,15   | 240 m | 20–25 km/h  | 40 km/h   | Stubaitalbahnhof – Sonnenburgerhof | – (km 1,01–1,15 im Innsbrucker Tunnel)    |
| 2,80–2,87   | 70 m  | 25 km/h     | 40 km/h   | Sonnenburgerhof – Gärberbach       | –                                         |
| 3,70–3,88   | 180 m | 20 km/h     | 40 km/h   | Hölltal – Natters                  | Natterer Landesstraße (3,707)             |
| 5,21–5,42   | 210 m | 25 km/h     | 40 km/h   | Natters – Burgstall                | Innsbrucker Straße (5,387)                |
| 5,47–5,82   | 355 m | 25 km/h     | 40 km/h   | Burgstall – Mutters                | Innsbrucker Straße (5,387)                |
| 6,10–6,24   | 140 m | 25 km/h     | 40 km/h   | Mutters – Birchfeld                | Innsbrucker Straße (6,082)                |
| 6,66–6,71   | 50 m  | 25 km/h     | 40 km/h   | Mutters – Birchfeld                | –                                         |
| 7,03–7,27   | 240 m | 15–25 km/h  | 40 km/h   | Birchfeld – Nockhofweg             | Dorfstraße (7,050), Zufahrt (7,285)       |
| 7,80–8,01   | 210 m | 20 km/h     | 40 km/h   | Nockhofweg – Raitis                | Schulgasse (7,791)                        |
| 8,73–8,99   | 255 m | 25 km/h     | 40 km/h   | Raitis – Feldeler                  | Zufahrt (8,667)                           |
| 10,03–10,11 | 80 m  | 20–25 km/h  | 40 km/h   | Außerkreith – Kreith               | Mutterer Straße (9,952), Zufahrt (10,060) |
| 17,51–17,77 | 260 m | 25 km/h     | 40 km/h   | StuBay – Fulpmes                   | –                                         |

(beide Fahrtrichtungen; Erhöhungslänge zusammen 2,3 km, Fahrzeitgewinn 5,2 Minuten je Umlauf.
Zugeordnet sind Eisenbahnkreuzungen innerhalb von 0,1 km, wegen der abweichenden Kilometrierung.)

## Variante A: 30-Minuten-Takt bis Fulpmes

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
- **Kreuzungen:** Hölltal und Feldeler bleiben unverändert. Die zusätzlichen Kreuzungen südlich von
  Kreith liegen in Luimes (:11 zusätzlich zu :41). Eine neue Ausweiche ist nicht nötig.
- **Umlauf:** Hbf :17 → Fulpmes :20 (63 min) → 12 min Wendezeit → Fulpmes :32 → Hbf :38 (66 min) →
  9 min Wendezeit → Hbf :47 → … Umlaufzeit 63 + 12 + 66 + 9 = **150 Minuten**, bei 30 Minuten
  Taktzeit **5 Kurse**, wie heute.
- **Fahrpersonal:** Gleich viele Kurse sind gleich lange im Einsatz; die Dienststunden bleiben
  gleich. Die heutigen Wendezeiten in Kreith (19 Minuten) und Fulpmes (42 Minuten) entfallen; wo sie
  heute für Pausen genutzt werden, sind Pausen anders zu legen, etwa über Ablösen.
- **Mehrleistung:** Kreith – Fulpmes ist 7,5 km lang (Wikipedia: km 10,650 bis 18,164). Verlängert
  werden die 14 Fahrten je Richtung im Stundentakt (ab Hbf 07:17 bis 20:18, ab Kreith 07:20 bis
  20:20); das sind **rund 210 Zug-km je Tag** mehr.
- **Anschlüsse am Hbf:** Ankunft :08/:38 und Abfahrt :17/:47 bleiben unverändert, damit auch alle
  heutigen Übergänge.
- **Nutzen:** Telfer Wiesen, Luimes, Telfes, StuBay und Fulpmes erhalten den 30-Minuten-Takt statt
  des 60-Minuten-Takts, ab Fulpmes :02/:32, ab Hbf :17/:47.

**Mit Maßnahmen:** Die Umlaufzeit bleibt bei 150 Minuten (5 Kurse × 30 Minuten); jeder
Fahrzeitgewinn verlängert die Wendezeiten in Fulpmes und am Hbf (ohne Maßnahmen zusammen 21 Minuten):

| Maßnahme                          | Fahrzeitgewinn je Umlauf | Hbf → Fulpmes | Wendezeiten zusammen |
| --------------------------------- | ------------------------ | ------------- | -------------------- |
| keine                             | –                        | 63 min        | 21 min               |
| 2,3 km V_zul-Erhöhung auf 40 km/h | 5,2 min                  | rund 60 min   | rund 26 min          |
| 30/20 km/h in den Bahnhöfen       | 6,0 min                  | rund 60 min   | rund 27 min          |
| beides                            | rund 11 min              | rund 58 min   | rund 32 min          |

**4 statt 5 Kurse:** Nur V_zul-Erhöhung auf der freien Strecke genügt nicht; auch auf der ganzen
freien Strecke mit 40 oder 50 km/h sinkt die Umlaufzeit nur auf 131 bzw. 130 Minuten, für 4 Kurse
dürfte sie höchstens 120 Minuten betragen. Mit 30/20 km/h in den Bahnhöfen und **5,9 km
Erhöhungslänge auf 40 km/h** sinkt sie auf 120 Minuten: **4 Kurse**. Kreuzungsstellen sind dann
Mutters und Telfer Wiesen statt Hölltal, Feldeler und Luimes. Mit 40/30 km/h in den Bahnhöfen
genügen 3,5 km. Die 120 Minuten enthalten nur die Mindestwendezeiten (5 Minuten am Hbf, 4 Minuten in
Fulpmes) und keine weitere Pufferzeit.

**Offene Punkte:**

- **Pünktlichkeit:** Mit 12 Minuten Wendezeit in Fulpmes und 9 Minuten am Hbf bleibt weniger Zeit,
  Verspätungen abzubauen, als mit heute 42 Minuten in Fulpmes und 19 Minuten in Kreith. Auf der
  eingleisigen Strecke überträgt sich eine Verspätung über die Kreuzung auf die Gegenfahrt.
- **Bahnstromversorgung:** Südlich von Kreith verkehren zwei statt einer Fahrt je Stunde und
  Richtung; ob die Unterwerke das ohne Änderung leisten, ist zu prüfen.
- **Betriebsbeginn und -schluss:**
  - Die Fahrt ab Stubaitalbahnhof 05:48 (heute bis Kreith, an 06:17) könnte bis Fulpmes verlängert
    werden (an etwa 06:36) und dort die erste Fahrt zur Minute :02 übernehmen.
  - Der Übergang zum Abendverkehr ist im Einzelnen zu planen. Heute enden die letzten Fahrten in
    Fulpmes um 20:50 und 21:50, und laut Wikipedia sind dort über Nacht zwei Fahrzeuge
    untergebracht. Ob mehr Abstellplatz vorhanden ist, ist nicht bekannt; ohne ihn dürfen abends
    nicht mehr Fahrten in Fulpmes enden als heute.

## Variante B: 20-Minuten-Takt bis Fulpmes

- **Geschwindigkeiten heute:** Kreuzungsstellen Hölltal, Mutters, Feldeler, Telfer Wiesen und
  Telfes. Die Kreuzungsaufenthalte betragen zusammen 12 Minuten je Umlauf, weil die Ausweichen nicht
  im Fahrzeitabstand von 10 Minuten liegen. Umlaufzeit 147 Minuten, also **8 Kurse**, 3 mehr als
  heute. (Die erste Fassung dieser Analyse ging von je einer Minute Kreuzungsaufenthalt in Hölltal,
  Nockhofweg, Kreith und Luimes aus; mit den heutigen Fahrzeiten ist das nicht möglich.)
- **Mit 290 m Erhöhungslänge** (Innsbrucker Tunnel km 1,01–1,15 auf 40 km/h, Ausfahrt Hölltal
  km 3,73–3,88 auf 50 km/h) werden Sonnenburgerhof, Mutters, Feldeler, Telfer Wiesen und Telfes
  Kreuzungsstellen. Umlaufzeit 140 Minuten, also **7 Kurse**. Dasselbe ergibt die Rechnung mit
  30/20 km/h in den Bahnhöfen ohne V_zul-Erhöhung.
- **Fahrzeuge:** Mit Zugleitsystem ausgerüstet sind laut Wikipedia 8 Fahrzeuge (351–356 und zwei
  Stadtfahrzeuge). 8 Kurse brauchen alle 8 ohne Reserve, 7 Kurse lassen eines als Reserve.
  Gegenüber heute sind 2–3 Kurse mehr mit Fahrpersonal zu besetzen.
- **Anschlüsse:** Die S-Bahn- und REX-Linien am Hbf verkehren im 30-Minuten-Takt (zwischen 10 und
  11 Uhr je zwei Abfahrten von S3, S4, REX1 und REX2). Bei einem 20-Minuten-Takt der STB wiederholen
  sich die Übergangszeiten erst nach einer Stunde; höchstens eine der drei Fahrten je Stunde hätte
  eine heutige Fahrplanlage.

## Variante C: 15-Minuten-Takt bis Fulpmes

- **Geschwindigkeiten heute:** fahrbar, aber mit Kreuzungen in allen Ausweichen und 43 Minuten
  Kreuzungsaufenthalt je Umlauf, weil die Ausweichen nicht im Fahrzeitabstand von 7,5 Minuten
  liegen. Das ergibt **12 Kurse**, mehr als Fahrzeuge mit Zugleitsystem vorhanden sind (8).
- **Mit 3,0 km Erhöhungslänge** auf 40–50 km/h, vor allem Nockhofweg – Feldeler (km 7,80–8,99),
  Feldeler – Kreith (km 9,59–10,11) und Telfer Wiesen – Telfes (km 13,23–15,74), oder mit 1,1 km auf
  40 km/h zusammen mit 30/20 km/h in den Bahnhöfen: **10 Kurse**, Kreuzungsstellen Sonnenburgerhof,
  Hölltal, Mutters, Nockhofweg, Kreith, Telfer Wiesen und Telfes, Umlaufzeit 149 Minuten. Das ist
  der doppelte Kursbedarf von heute.
- **Weniger als 10 Kurse** sind mit 20/15 km/h in den Bahnhöfen nicht erreichbar.
- **Zusätzliche Ausweiche** (gerechnet als Bahnhof mit 20/15 km/h, V_max 50 km/h): In Raitis sinkt
  die Erhöhungslänge für 10 Kurse von 3,0 auf 2,2 km. In Brandeck hat sie keine Wirkung auf
  Kursbedarf oder Erhöhungslänge; die Fahrzeit steigt sogar, weil Brandeck in der Rechnung heute als
  Bahnhaltestelle mit 25 km/h durchfahren wird.

## Variante D: 20 Minuten bis Kreith, 40 Minuten bis Fulpmes

Jede zweite Fahrt des 20-Minuten-Takts fährt über Kreith hinaus nach Fulpmes. Das verdichtet das
Angebot zwischen Innsbruck und Kreith, wo der Bus nach Fulpmes nicht hält (3 statt 2 Fahrten je
Stunde), und erhöht es in Fulpmes nur wenig (1,5 statt 1 Fahrt je Stunde).

**Rechnung** (`pattern.py`): periodische Simulation über 40 Minuten mit den Fahrzeiten aus der
Fahrzeitrechnung. Ein Abschnitt zwischen zwei Ausweichen nimmt nur einen Zug auf, 0,5 Minuten
Sperrzeit je Kreuzung; die Bergfahrten verlassen den Stubaitalbahnhof im Abstand von genau 20
Minuten, die Abfahrten der Talfahrten werden in Schritten von 0,5 Minuten gesucht, die Talfahrten
erreichen den Stubaitalbahnhof im 20-Minuten-Abstand ±2 Minuten. Mindestwendezeiten: Hbf 5, Fulpmes
4, Kreith 3 Minuten (Annahme). Zur Kontrolle ergibt dieselbe Rechnung für den 30-Minuten-Takt bis
Fulpmes 5 Kurse wie Variante A.

| Annahme                                         | Kurse | Fahrzeit + Mindestwendezeiten je 40 min | Kreuzungsaufenthalte je 40 min |
| ----------------------------------------------- | ----- | --------------------------------------- | ------------------------------ |
| Geschwindigkeiten heute (Bahnhöfe 20/15 km/h)   | 7     | 232 min                                 | 10 min                         |
| Bahnhöfe 30/20 km/h                             | 7     | 223 min                                 | 10 min                         |
| Bahnhöfe 40/30 km/h                             | 6     | 218 min                                 | 10 min                         |
| freie Strecke 40 km/h (10,4 km), Bahnhöfe 20/15 | 6     | 212 min                                 | 10 min                         |
| freie Strecke 40 km/h, Bahnhöfe 30/20 km/h      | 6     | 201 min                                 | 10 min                         |

- **Kursbedarf:** Schon Fahrzeit und Mindestwendezeiten ergeben in allen Fällen mehr als 200
  Minuten je 40 Minuten, also mindestens 6 Kurse; 5 Kurse wie heute sind mit diesem Muster nicht
  erreichbar. Mit den heutigen Geschwindigkeiten liegen die Ausweichen so, dass die Kreuzungen
  7 Kurse erfordern.
- **Kreuzungsstellen** (Geschwindigkeiten heute): Sonnenburgerhof, Mutters, Feldeler und Telfer
  Wiesen; keine Ausweiche ist mit mehr als zwei Zügen gleichzeitig belegt, auch Kreith nicht, wo
  jede zweite Fahrt wendet.
- **Vergleich:** Ein reiner 20-Minuten-Takt bis Kreith ohne Fulpmes ergibt in derselben Rechnung
  6 Kurse; die Verlängerung jeder zweiten Fahrt nach Fulpmes kostet also einen Kurs.
- **Anschlüsse:** Am Hbf wiederholen sich die Übergangszeiten wie in Variante B erst nach einer
  Stunde, in Fulpmes erst nach zwei Stunden (40-Minuten-Takt).

## Freie Taktzeiten und Endstellen

Statt fester Taktzeiten: Für jede Taktzeit von 15 bis 60 Minuten (ganze Minuten) und jede Endstelle
mit Ausweiche rechnet `scan.py` mit der Kreuzungsbedingung den Kursbedarf und die **Pufferzeit**:
Kurse × Taktzeit minus Fahrzeit, Mindestwendezeiten und Kreuzungsaufenthalte. Sie steht je Umlauf
zusätzlich zur Verfügung, um Verspätungen abzubauen (Mindestwendezeit Hbf 5, Fulpmes 4, andere
Endstellen 3 Minuten, Annahme). Gezeigt ist die kürzeste Taktzeit je Kurszahl mit mindestens
2 Minuten Puffer, in Klammern der Puffer:

| Kurse | Mutters        | Kreith        | Telfer Wiesen | Luimes        | Telfes        | Fulpmes       |
| ----- | -------------- | ------------- | ------------- | ------------- | ------------- | ------------- |
| 3     | 25 min (3,9)   | 33 min (2,5)  | 38 min (6,0)  | 41 min (4,5)  | 44 min (2,2)  | 46 min (2,1)  |
| 4     | 19 min (4,9)   | 26 min (4,1)  | 30 min (11,5) | 32 min (8,9)  | 33 min (2,7)  | 36 min (3,7)  |
| **5** | 17 min (4,3)   | 21 min (5,3)  | 24 min (3,3)  | 26 min (5,8)  | 29 min (13,2) | 29 min (2,2)  |
| 6     | 15 min (11,3)¹ | 19 min (11,3) | 20 min (3,8)  | 21 min (2,7)  | 23 min (6,2)  | 26 min (11,1) |
| 7     | 15 min¹        | 17 min (2,0)  | 19 min (7,8)  | 20 min (12,8) | 20 min (6,7)  | 21 min (2,7)  |

Geschwindigkeiten heute. ¹ untere Grenze der Rechnung (15 Minuten).

Mit 30/20 km/h in den Bahnhöfen:

| Kurse | Mutters        | Kreith       | Telfer Wiesen | Luimes        | Telfes        | Fulpmes       |
| ----- | -------------- | ------------ | ------------- | ------------- | ------------- | ------------- |
| 3     | 24 min (3,0)   | 32 min (3,0) | 36 min (4,1)  | 39 min (3,3)  | 43 min (9,7)  | 45 min (3,3)  |
| 4     | 18 min (3,0)   | 25 min (3,3) | 28 min (7,8)  | 30 min (5,9)  | 32 min (2,5)  | 35 min (3,7)  |
| **5** | 17 min (6,0)   | 20 min (3,6) | 23 min (2,1)  | 25 min (4,7)  | 27 min (9,6)  | 28 min (8,8)  |
| 6     | 15 min (13,0)¹ | 18 min (9,2) | 19 min (8,7)  | 21 min (4,1)  | 22 min (5,0)  | 25 min (10,1) |
| 7     | 15 min¹        | 17 min (3,8) | 18 min (5,6)  | 19 min (17,1) | 19 min (11,6) | 21 min (4,2)  |

- **Die Taktzeit ist nicht stetig:** Eine längere Taktzeit braucht nicht immer weniger Kurse, weil
  sich mit ihr die Kreuzungsstellen verschieben. Beispiel Fulpmes, Geschwindigkeiten heute: 25
  Minuten mit 6 Kursen lassen nur 1,1 Minuten Puffer, 26 Minuten 11,1 Minuten; 30 Minuten mit 5
  Kursen 12,1 Minuten (Variante A), 29 Minuten nur 2,2.
- **Mit den heutigen 5 Kursen** ist bei Wende in Kreith ein 21-Minuten-Takt möglich, bei Wende in
  Fulpmes ein 29- bzw. 30-Minuten-Takt. Mit 4 Kursen fährt ein 30-Minuten-Takt nur bis Kreith mit
  23 Minuten Puffer; den fünften Kurs braucht heute also die Stundenverbindung nach Fulpmes.
- **Mit 6 Kursen** sind 26 Minuten bis Fulpmes möglich (mit 30/20 km/h in den Bahnhöfen 25 Minuten
  mit 10 Minuten Puffer), mit 7 Kursen 21 Minuten.
- **Taktzeit und Anschlüsse:** Nur Taktzeiten, die in 60 Minuten aufgehen (15, 20, 30, 60), geben
  jede Stunde dieselben Abfahrtsminuten und dieselben Übergänge am Hbf zu den S-Bahn- und
  REX-Linien im 30-Minuten-Takt. Bei 24 Minuten wiederholt sich der Fahrplan alle 2 Stunden, bei 25
  alle 5 und bei 21 alle 7 Stunden.

### Gemischte Muster

Takt h bis Kreith, jede zweite oder dritte Fahrt weiter bis Fulpmes; periodische Simulation wie in
Variante D (`pattern.py`), h von 18 bis 30 Minuten. Gezeigt ist das kürzeste h je Kurszahl, in
Klammern der Puffer je Periode (2h bzw. 3h):

| Kurse | jede 2. Fahrt bis Fulpmes, heute | mit Bahnhöfen 30/20 km/h | jede 3. Fahrt bis Fulpmes, heute | mit Bahnhöfen 30/20 km/h |
| ----- | -------------------------------- | ------------------------ | -------------------------------- | ------------------------ |
| 5     | 25/50 min (3)                    | 26/52 min (25)           | 25/75 min (18)                   | 26/78 min (63)           |
| 6     | 22/44 min (22)                   | 21/42 min (20)           | 21/63 min (36)                   | 21/63 min (52)           |
| 7     | 19/38 min (16)                   | 19/38 min (33)           | 18/54 min (35)                   | 18/54 min (39)           |

- **Mit den heutigen 5 Kursen** passen 25 Minuten bis Kreith mit jeder zweiten Fahrt bis Fulpmes
  (2,4 bzw. 1,2 Fahrten je Stunde statt 2 und 1), allerdings mit nur 3 Minuten Puffer je
  50 Minuten; mit 30/20 km/h in den Bahnhöfen 26/52 Minuten mit 25 Minuten Puffer.
- **Mit 6 Kursen** 21–22 Minuten bis Kreith und jede zweite Fahrt bis Fulpmes.
- Wie bei den einfachen Taktzeiten ist der Verlauf nicht stetig: Heute braucht 25/50 Minuten
  5 Kurse, 26/52 und 27/54 Minuten aber 6.

## Variante E: 20 Minuten bis Kreith, 60 Minuten bis Fulpmes

Jede dritte Fahrt des 20-Minuten-Takts fährt bis Fulpmes (Rechnung wie Variante D, 60 Minuten
Periode). Die Rechnung ergibt **7 Kurse** mit den heutigen Geschwindigkeiten und mit 30/20 km/h in
den Bahnhöfen, **6 Kurse** mit 40/30 km/h in den Bahnhöfen oder 40 km/h auf der ganzen freien
Strecke; Fahrzeit und Mindestwendezeiten allein ergeben mindestens 6 Kurse. Variante D
(jede zweite Fahrt bis Fulpmes) braucht ebenso viele Kurse und bietet Fulpmes 1,5 statt 1 Fahrt je
Stunde; E hat dafür den Vorteil gleicher Abfahrtsminuten in jeder Stunde bis Fulpmes.

## Variante F: je eine Fahrt bis Mutters, Kreith und Fulpmes

Drei Fahrten je Stunde im 20-Minuten-Abstand: eine wendet in Mutters, eine in Kreith, eine fährt bis
Fulpmes (Rechnung wie Variante D, 60 Minuten Periode; Mindestwendezeit in Mutters 3 Minuten,
Annahme). Mutters erhält einen 20-Minuten-Takt, Kreith zwei Fahrten je Stunde im Abstand von 20 und
40 Minuten statt 30 und 30, Fulpmes eine.

| Annahme                         | Kurse | Fahrzeit + Mindestwendezeiten je Stunde | Puffer je Stunde |
| ------------------------------- | ----- | --------------------------------------- | ---------------- |
| Geschwindigkeiten heute         | 6     | 303 min                                 | 47–51 min        |
| Bahnhöfe 30/20 km/h             | 6     | 292 min                                 | 60–64 min        |
| Bahnhöfe 40/30 km/h             | 6     | 286 min                                 | –                |
| freie Strecke 40 km/h (10,4 km) | 6     | 279 min                                 | –                |

- **Kursbedarf:** 6 Kurse, einer mehr als heute, unabhängig von den Maßnahmen und von der
  Reihenfolge (Mutters vor oder nach Kreith). Mit den Geschwindigkeiten von heute ergeben schon
  Fahrzeit und Mindestwendezeiten mehr als 300 Minuten je Stunde. Mit den Maßnahmen wären es weniger,
  aber die in Mutters und Kreith wendenden Fahrten kommen fast gleichzeitig zurück; damit die
  Talfahrten im 20-Minuten-Abstand fahren, muss eine davon lange wenden. Auch wenn die Talfahrten bis
  zu 10 Minuten vom gleichmäßigen Abstand abweichen dürfen, bleibt es bei 6 Kursen.
- **Puffer:** Der sechste Kurs ist nicht ausgelastet; rund 50 Minuten je Stunde bleiben als
  Wendezeit über.
- **Kürzer:** Mit 6 Kursen gehen auch 19 Minuten (57 Minuten Periode), mit 18 Minuten 7 Kurse.
- **Zum Vergleich, heutiger Fahrplan mit Verstärkern bis Mutters:** eine zusätzliche Fahrt je Stunde
  bis Mutters (ab Stubaitalbahnhof :15) braucht 7 Kurse, mit 30/20 km/h in den Bahnhöfen 6; zwei
  (Mutters im 15-Minuten-Takt) 8 bzw. 7 Kurse.

## Kursbedarf je Taktzeit und Maßnahme

Gleicher Takt bis Fulpmes (Varianten A–C und 60-Minuten-Takt zum Vergleich). Kursbedarf bei
V_zul-Erhöhung auf der ganzen freien Strecke (Bahnhöfe 20/15 km/h), in Klammern die Summe der
Kreuzungsaufenthalte je Umlauf:

| Taktzeit | Geschwindigkeiten heute | a_q 0,65 m/s², 40 km/h | a_q 0,65 m/s², 50 km/h | a_q 0,65 m/s², 60 km/h | a_q 1,0 m/s², 70 km/h |
| -------- | ----------------------- | ---------------------- | ---------------------- | ---------------------- | --------------------- |
| 60 min   | 3                       | 3                      | 3                      | 2                      | 2                     |
| 30 min   | 5 (2 min)               | 5 (8 min)              | 5 (10 min)             | 5 (6 min)              | 4 (0 min)             |
| 20 min   | 8 (12 min)              | 7 (7 min)              | 7 (9 min)              | 7 (10 min)             | 7 (8 min)             |
| 15 min   | 12 (43 min)             | 11 (38 min)            | 10 (27 min)            | 10 (28 min)            | 10 (31 min)           |

Eine V_zul-Erhöhung verkürzt die Fahrzeit und kann andere Ausweichen als Kreuzungsstellen passend
machen. Beim 15-Minuten-Takt mit V_max 50 km/h sinkt die Fahrzeit um 15,3 Minuten je Umlauf und der
Kreuzungsaufenthalt um 16 Minuten.

**Erhöhungslänge je eingespartem Kurs:** Die Rechnung erhöht V_zul zuerst auf den Abschnitten mit dem
größten Fahrzeitgewinn je Meter, bis die Kreuzungsbedingung für die Taktzeit erfüllt ist (Bahnhöfe
20/15 km/h; a_q = 0,65 m/s² mit V_max 40 bzw. 50 km/h, dazu a_q = 1,0 m/s² mit V_max 70 km/h):

| Taktzeit | Kurse heute | Kurse | 40 km/h | 50 km/h | a_q 1,0 m/s², 70 km/h | Kreuzungsstellen                                                                     |
| -------- | ----------- | ----- | ------- | ------- | --------------------- | ------------------------------------------------------------------------------------ |
| 60 min   | 3           | 2     | –       | –       | 7,9 km                | Kreith                                                                               |
| 30 min   | 5           | 4     | –       | –       | 8,2 km                | Mutters, Telfer Wiesen                                                               |
| 20 min   | 8           | 7     | 0,3 km  | 0,3 km  | 0,2 km                | Sonnenburgerhof, Mutters, Feldeler, Telfer Wiesen, Telfes                            |
| 15 min   | 12          | 11    | 1,2 km  | 1,3 km  | 1,1 km                | Sonnenburgerhof, Hölltal, Mutters, Nockhofweg, Kreith, Telfer Wiesen, Luimes, Telfes |
| 15 min   | 12          | 10    | –       | 3,0 km  | 2,3 km                | Sonnenburgerhof, Hölltal, Mutters, Nockhofweg, Kreith, Telfer Wiesen, Telfes         |

„–“: auch bei V_zul-Erhöhung auf der ganzen freien Strecke nicht erreichbar. Mit 20/15 km/h in den
Bahnhöfen ist in keinem Fall ein geringerer Kursbedarf als angegeben erreichbar. Für einen
60-Minuten-Takt bis Fulpmes genügen mit 30/20 km/h in den Bahnhöfen und 5,7 km Erhöhungslänge 2
statt 3 Kurse, ohne weitere Pufferzeit.

## Abendverkehr

Ab 21:18 (ab Hbf) verkehrt stündlich eine Fahrt bis Kreith (Bergfahrt 42 Minuten, Talfahrt 43–46
Minuten, Wendezeit in Kreith 19–22 Minuten); das sind 2 Kurse. Bis Fulpmes (heute 61 bzw.
64 Minuten bei den letzten Fulpmes-Fahrten) beträgt die Umlaufzeit mit den Mindestwendezeiten
134 Minuten, also 3 Kurse, einer mehr.

## Ergebnis

**Variante A**, der 30-Minuten-Takt bis Fulpmes:

- gleicher Kursbedarf (5) und gleiche Dienststunden, unveränderter Fahrplan Innsbruck – Kreith;
- nur Kreuzungsstellen, die schon heute genutzt werden (Hölltal, Feldeler, Luimes);
- doppeltes Angebot in Telfer Wiesen, Luimes, Telfes, StuBay und Fulpmes.

Dem stehen rund 210 Zug-km je Tag, kürzere Wendezeiten und weniger Zeit zum Abbau von Verspätungen
gegenüber.

**Variante D** (20 Minuten bis Kreith, 40 Minuten bis Fulpmes) verdichtet das Angebot zwischen
Innsbruck und Kreith, wo die Buslinien nach Fulpmes nicht halten; Fulpmes erreicht der Bus in etwa
der halben Fahrzeit. Sie braucht 7 Kurse, mit 40/30 km/h in den Bahnhöfen 6, also 1–2 mehr als
heute.

**Freie Taktzeiten** zeigen, wo die Ausweichen günstig liegen: Mit den heutigen 5 Kursen sind
21 Minuten bis Kreith oder 29–30 Minuten bis Fulpmes möglich, mit 6 Kursen 25–26 Minuten bis
Fulpmes. Taktzeiten, die nicht in 60 Minuten aufgehen, kosten dafür die gleichbleibenden
Abfahrtsminuten und Übergänge am Hbf.

**Variante E** (20/60 Minuten) braucht ebenso viele Kurse wie D und bietet Fulpmes weniger.

**Variante F** (je eine Fahrt bis Mutters, Kreith und Fulpmes) gibt Mutters einen 20-Minuten-Takt
für einen Kurs mehr als heute, mit viel Puffer; Kreith verliert dafür den gleichmäßigen
30-Minuten-Abstand.

**Varianten B und C** (20- und 15-Minuten-Takt bis Fulpmes) bleiben auch mit V_zul-Erhöhung
aufwendig (7 bzw. 10 Kurse). Eine Ausweiche Brandeck senkt den Kursbedarf nicht.

**Maßnahmen:** Höhere Geschwindigkeiten verkürzen die Fahrzeit; in Variante A verlängern sie die
Wendezeiten:

1. **Bahnhofsgeschwindigkeit 30/20 km/h:** rund 6 Minuten je Umlauf. Voraussetzungen und Aufwand
   sind nicht untersucht.
2. **V_zul-Erhöhung auf 40 km/h** an den langsamsten Abschnitten der freien Strecke: 2,3 km in
   zwölf Abschnitten mit heute 15–25 km/h, davon 140 m im Innsbrucker Tunnel und acht Abschnitte an
   Eisenbahnkreuzungen; rund 5 Minuten je Umlauf.
3. **4 statt 5 Kurse** im 30-Minuten-Takt ergibt die Rechnung erst mit beidem und rund 6 km
   Erhöhungslänge, und dann ohne Pufferzeit über die Mindestwendezeiten hinaus.

Ob und mit welchem Aufwand V_zul an Eisenbahnkreuzungen, im Tunnel und in den Bahnhöfen erhöht werden
darf, ist örtlich und betrieblich zu prüfen; die Rechnung beziffert nur den Fahrzeitgewinn.
