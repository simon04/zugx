# Weißer Fahrplan: erste Experimente

Erste Rechnungen zum Gedankenexperiment aus [weisser-fahrplan.md](weisser-fahrplan.md): Wie sähe der
österreichische Taktfahrplan aus, wenn man die Minuten aller Linien neu legen dürfte – und was lernt
man daraus über den heutigen? Alles hier ist ohne Nachfragedaten und ohne externen Solver gerechnet,
mit dem Rust-Programm `weiss` (`crates/weiss`, Befehle in
[scripts/weisser-fahrplan/README.md](../scripts/weisser-fahrplan/README.md)). Die Zahlen sind
Modellzahlen: gut für Vergleiche und Richtungen, nicht für Fahrplanentwürfe.

**Stand:** Referenztag Dienstag 2027-11-16 (Netzgrafik-Modelle mit
`scripts/weisser-fahrplan/netz-tag.sh`), nicht der Standardtag der Netzgrafik: Am 9. März 2027 sind
Korridor, Tauernbahn und Wiener Stammstrecke gesperrt (§ 14). Alle Zahlen gelten für den 16. November. Neu rechnen:
`NETZ_DIR=.cache/netz-2027-11-16 scripts/weisser-fahrplan/run.sh` (ebenso `run-more.sh`,
`run-full.sh`).

## Inhalt

1. [Auf einen Blick](#1-auf-einen-blick)
2. [Modell und Werkzeug](#2-modell-und-werkzeug)
3. [Ausgangslage ohne Optimierung](#3-ausgangslage-ohne-optimierung)
4. [Umsteigemodell: der klassische PESP-Ansatz](#4-umsteigemodell-der-klassische-pesp-ansatz)
5. [Reisezeit als Ziel](#5-reisezeit-als-ziel)
6. [Wo bringt schnellere Fahrzeit am meisten?](#6-wo-bringt-schnellere-fahrzeit-am-meisten)
7. [Wie viel Reisezeit kostet ein Vollknoten?](#7-wie-viel-reisezeit-kostet-ein-vollknoten)
8. [Fahrzeuge, Symmetrie, Systemzeiten](#8-fahrzeuge-symmetrie-systemzeiten)
9. [Durchbindungen](#9-durchbindungen)
10. [Umsteigewiderstand](#10-umsteigewiderstand)
11. [Das ganze Netz](#11-das-ganze-netz)
12. [Mindestangebot](#12-mindestangebot)
13. [Regionen](#13-regionen)
14. [Grenzen des Modells und Datengrundlage](#14-grenzen-des-modells-und-datengrundlage)
15. [Zwischenfazit](#15-zwischenfazit)
16. [Wie weiter](#16-wie-weiter)

## 1. Auf einen Blick

Gleiche Linien, gleiche Fahrzeiten, nur die Minuten neu gelegt – was bringt das, und was lernt man
für ein echtes weißes Blatt?

1. **Mit denselben Linien und Fahrzeiten ginge es national 3,5′ (1,7 %) schneller und mit 5
   Fahrzeugen weniger** (mittlere Reisezeit zwischen allen Knoten 201,8′ → 198,3′, 122 → 117
   Fahrzeuge im Grundtakt). In den Ländern 1–9 % (§ 13), im ganzen Netz mit S-Bahnen und
   Regionalzügen −4,1′ (−1,9 %) und 23 Fahrzeuge weniger (§ 11).
2. **Das Gerüst ist gut, die Ränder nicht.** Kein RJX, RJ oder CJX bewegt sich um mehr als 2′;
   was wandert, sind die REX-Zubringer (Selzthal–Linz −45′) und die zweistündlichen Fernzüge
   abseits der Westbahn (IR Klagenfurt–Graz ±27′). Kein Knoten verliert; am meisten gewinnen
   Krems (−14,8′) und Selzthal (−9,2′) (§ 5).
3. **Das Lehrbuch-Ziel führt in die Irre.** Das Umsteigemodell senkt die gewichtete Wartezeit um
   12 %, macht die Reisezeit aber 0,8′ länger und erzeugt Verlierer (Bregenz +9,4′). Ein weißer
   Fahrplan sollte auf Reisezeit optimieren (§ 4, § 5).
4. **Vollknoten sind je Knoten eine eigene Frage.** Attnang wird für +0,28′ ein vollständiger
   :00/:30-Knoten, Bischofshofen kostet +3,26′, Linz und Innsbruck lassen sich gar nicht dazu
   zwingen (Innsbruck ist ein :15/:45-Knoten). Im ganzen Netz kostet kein Knoten mehr als +0,22′
   (§ 7, § 11).
5. **Fahrzeitgewinn wirkt nur, wenn man die Abfahrtsminuten neu legt.** 3′ schneller zwischen
   St. Pölten und Amstetten bringen mit neu gelegten Minuten +1,03′ fürs ganze Netz, ohne nur
   +0,29′; auf 19 von 39 Abschnitten schadet der Fahrzeitgewinn ohne Neulegen. Züge auf
   ITF-Systemzeiten zu verlangsamen kostet +3,8′ (§ 6, § 8.3).
6. **Fahrzeuge sind billig zu sparen, Symmetrie ist billig zu halten.** Neun Fahrzeuge weniger
   als heute kosten 1,5′ gegenüber dem Reisezeitoptimum; Symmetrie kostet 0,5′. Die Wende-Luft
   heute: 14 % der Fahrzeuge im Grundtakt (§ 3.4, § 8.1).
7. **Ein Stundentakt auf allen regionalen 2-Stunden-Linien kostet 34 Fahrzeuge und +3,6 %
   Zug-km**; teuer sind die zweistündlichen Fernzüge und der Halbstundentakt auf allen S-Bahnen
   (+105 Fahrzeuge) (§ 12).

Die nächsten Schritte stehen in § 16: echte Nachfrage, exakter Solver als Gegenprobe, dann
Linienplanung.

## 2. Modell und Werkzeug

**Netzgrafik** heißt hier, wie in der Schweizer Planung, der Taktfahrplan selbst, nicht seine
Zeichnung: welche Linie in welcher Minute an welchem Knoten ankommt und abfährt, und damit welche
Anschlüsse es gibt. Die Grafik (Knoten als Kreise, Linien mit Minuten, etwa im Netzgrafik-Editor)
ist nur die übliche Darstellung davon. „Netzgrafik neu legen“ heißt: die Abfahrtsminuten der Linien
neu festlegen.

**Netz.** Zwei Modelle:

- **national:** `packages/netz/data/netz.toml`, Fernverkehr und REX/CJX, 42 Knoten, 59 Linien, 86
  Linienrichtungen (58 verschiebbar);
- **ganzes Netz** (`weiss … full`): das nationale Modell plus alle S-, R- und Privatbahnlinien der
  neun Länder-Modelle (`regions/at-*/netz.toml`), 292 Knoten, 287 Linien, 452 Linienrichtungen.
  Knoten werden über ihre Id vereinigt; eine Linie, die in zwei Ländern steht, zählt einmal.

Linien ohne Takt in den Daten zählen als 120′-Takt, wenn sie den ganzen Tag fahren (≥ 4 Fahrten
über ≥ 8 Stunden), sonst übernehmen sie den Takt der Gegenrichtung; Verstärker und Einzelzüge
bleiben draußen. Das betrifft vor allem zweistündliche Achsen, die der Netz-Build in Teilstücke
zerlegt (§ 14).

**Was frei ist.** Nur die **Minute jeder Linienrichtung** (bei 120′-Linien die Minute in zwei
Stunden). Fahrzeiten, Halte, Haltezeiten und Linienwege bleiben wie heute; Linien an der Grenze
(Brenner, Passau, Buchs, Břeclav …) bleiben fest. Mit `--sym` liegen Hin- und Rückrichtung
symmetrisch wie heute.

**Ziele.** Zwei, bewusst verschieden:

| Ziel                      | was zählt                                                                                                                                                                                                                                      |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Umsteigemodell** (PESP) | gewichtete Wartezeit an allen Umstiegen (Fernverkehr × Fernverkehr zählt 9, × REX 6, … S × S 1), Mindestumsteigezeit 4′; Zugfolge 3′ auf gemeinsamen Kanten; Fahrzeuge nach Umlaufformel mit Mindestwende 10/6/4′                              |
| **Reisezeit** (J)         | mittlere Reisezeit von Tür zu Tür zwischen allen Knotenpaaren, gemittelt über die Startminute (also inklusive Warten auf den ersten Zug), gewichtet mit Größe × Größe der Knoten (Zahl der Linien); + 0,2′ je Fahrzeug, + 1′ je Konfliktminute |

Das Umsteigemodell ist die Lehrbuch-Formulierung (Periodic Event Scheduling Problem, § 4); die
Reisezeit ist das, was Fahrgäste merken. Beide brauchen keine Nachfrage; die Knotengröße steht für
sie.

**Was „kostet“ heißt.** Das Wort kommt in zwei Bedeutungen vor, beide ohne Euro:

- **„Kosten“ des Umsteigemodells** (Tabellen in § 4): eine dimensionslose Punktzahl je Stunde
  Grundtakt, kleiner ist besser. Sie zählt jede Umsteigebeziehung an jedem Knoten mit
  _Gewicht × (Wartezeit − 4′)_, dazu 60 Punkte je Fahrzeug und 1 000 Punkte je Minute
  Zugfolgekonflikt. Das Gewicht ist das Produkt der Gattungsgewichte (Fernverkehr 3, REX/CJX 2,
  S/R 1): ein Umstieg FV → FV zählt 9, FV → REX 6, S → S 1. 60 Punkte je Fahrzeug heißt: ein
  Fahrzeug ist so viel wert wie 20 Minuten Warten bei einem FV-Umstieg (60 / 3) oder 60 Minuten bei
  einem S-Bahn-Umstieg. Die Zahl taugt nur zum Vergleich zweier Fahrpläne im selben Modell.
- **„kostet x′“ überall sonst**: so viel Minuten steigt die mittlere Reisezeit zwischen allen
  Knotenpaaren (J, Tabelle oben), wenn man eine Bedingung erzwingt – etwa einen Vollknoten (§ 7),
  ein Fahrzeug weniger (§ 8.1) oder feste Grenzzeiten (§ 8.2). „Graz kostet +0,86′“ heißt: Mit Graz
  als Vollknoten braucht die durchschnittliche Reise im Netz 0,86 Minuten länger als im besten
  Fahrplan ohne diese Vorgabe. Der **Fahrzeugpreis** (§ 8.1) ist der Kurs, zu dem die Suche
  Fahrzeuge gegen Reisezeit tauscht: Bei 0,2′ ist ein Fahrzeug weniger so viel wert wie 0,2′
  kürzere mittlere Reisezeit.

**Verfahren.** Simulated Annealing auf dem Umsteigemodell (16 Läufe parallel), iterierte lokale Suche
auf der Reisezeit (je Linie die beste Minute, dann drei Linien zufällig umlegen und wiederholen).
Die Reisezeit rechnet ein Connection Scan, der alle Startminuten in einem Durchlauf mitführt: 3 ms
für das nationale, 100–200 ms für das ganze Netz.

**Zugfolge.** Zwei Linienrichtungen auf derselben Kante brauchen 3′ Abstand an beiden Enden und
dürfen sich nicht überholen – aber nur, wo das heute schon so ist. Was heute dichter fährt, hat
offenbar eigene Gleise oder einen Überholbahnhof, den das Knotenmodell nicht sieht: Was heute fährt,
muss möglich bleiben.

## 3. Ausgangslage ohne Optimierung

### 3.1 Grundtakt je Streckenkilometer

![Grundtakt je Streckenkilometer](weisser-fahrplan/takt-km.svg)

### 3.2 Wo ist die Bahn langsam?

Luftlinie durch Reisezeit von Tür zu Tür, gemittelt über die Startminute – also inklusive Warten auf
den nächsten Zug. Das ist die ehrlichste Kennzahl für „wie gut ist ein Ort angebunden“, und sie
braucht keine Optimierung.

![Luftlinien-Reisegeschwindigkeit je Knoten, ganzes Netz](weisser-fahrplan/voll/tempo.svg)

Am schnellsten angebunden sind die Arlbergachse und Wien (Landeck-Zams 62 km/h, Wien Meidling,
Feldkirch, Bludenz 61, Wien Hbf und Innsbruck 60 km/h im Mittel zu allen Knoten ≥ 30 km), am
langsamsten die Stichstrecken und Nebenbahnen: Tamsweg und Mariazell 25, Emmersdorf/Donau 26,
Gesäuse (Weißenbach-St. Gallen 27), Weiz 27–28, Hartberg 28 km/h. Die langsamste Relation ist
Selzthal – Kastenreith: 41 km Luftlinie, 268′ (9 km/h).

Tabellen: [voll/tempo.md](weisser-fahrplan/voll/tempo.md), national:
[at/tempo.md](weisser-fahrplan/at/tempo.md).

### 3.3 ITF-Kantencheck

Zwischen zwei Vollknoten muss die Fahrzeit plus Umsteigezeit ein Vielfaches von 30′ sein. Für jede
Kante zwischen zwei Knoten (≥ 10′, schnellster haltender FV- oder REX-Zug):

![ITF-Kantencheck](weisser-fahrplan/at/itf-kanten.svg)

Von **56 Kanten passen 10 auf ±2′**, 22 sind 3–15′ zu lang (rot: hier fehlen Minuten, Kandidaten
für Ausbau oder für einen Knoten an anderer Stelle), 24 haben 3–14′ Luft (blau: Zeit, die heute im
Knoten verloren geht oder für Reserve da ist). Die großen roten Kanten: Wien Meidling – Bruck/Mur
(101′, +15′), Graz – Klagenfurt (41′ über die Koralmbahn, +15′), Salzburg – Kufstein (70′ über
Rosenheim, +14′), Leoben – Selzthal (+14′), Salzburg – Bischofshofen (+13′), Linz – Salzburg (67′,
+11′), Wien Westbahnhof – St. Pölten (CJX, +10′). Im ganzen Netz passen 22 von 151 Kanten
([voll/check.md](weisser-fahrplan/voll/check.md)).

Details und alle Kanten: [at/check.md](weisser-fahrplan/at/check.md).

### 3.4 Wende-Luft, Durchbindungen, Taktlücken

- **Wende-Luft:** 32 Linien mit Wende an beiden Enden brauchen im Grundtakt nach Umlaufformel
  **122 Fahrzeuge, mit Mindestwendezeiten 105 – 17 weniger (14 %)**. Im ganzen Netz 174 Linien,
  **645 → 575 Fahrzeuge (−70, 11 %)**. Die Luft ist das Potenzial eines Fahrplans, der Wenden
  mitplant; sie ist eine Obergrenze, weil Wendezeiten auch Pufferzeiten sind.
- **Durchbindungen:** 15 Paare national (76 im ganzen Netz), bei denen eine Linie endet und eine
  andere gleicher Gattungsgruppe und gleichen Takts 4–15′ später am selben Knoten beginnt. Was sie
  wirklich bringen, rechnet § 9.
- **Taktlücken:** 22 Abschnitte, auf denen Fernverkehr und REX zusammen ungleichmäßig fahren (größte
  Lücke ≥ 1,5 × gleichmäßiger Abstand), z. B. Graz → Bruck/Mur 3 Züge/h mit 45′ Lücke, Salzburg →
  Attnang 2 Züge/h im Abstand von 4′ (:07 RJX, :11 IC) und dann 56′ nichts.

## 4. Umsteigemodell: der klassische PESP-Ansatz

**Was PESP ist.** Das _Periodic Event Scheduling Problem_ (Serafini und Ukovich, 1989) ist das
Standardmodell der Forschung für Taktfahrpläne; die niederländische NS hat damit den Fahrplan 2007
berechnet (CADANS). Jeder Zug erzeugt in jedem Knoten **Ereignisse** (Ankunft, Abfahrt), jedes kommt einmal je
Takt vor; gesucht ist für jedes Ereignis eine Minute modulo Takt (0–59 bei 60′). Zwischen
Ereignissen stehen **Aktivitäten** mit einem erlaubten Zeitfenster, ebenfalls modulo Takt:

| Aktivität | von → nach                    | Fenster, Beispiel                        |
| --------- | ----------------------------- | ---------------------------------------- |
| Fahrt     | Abfahrt A → Ankunft B         | Fahrzeit 41′, mit Reserve bis 44′        |
| Halt      | Ankunft → Abfahrt im Knoten   | 1–3′                                     |
| Umstieg   | Ankunft Zug 1 → Abfahrt Zug 2 | ≥ 4′ (Mindestumsteigezeit), Warten zählt |
| Zugfolge  | Abfahrt Zug 1 → Abfahrt Zug 2 | ≥ 3′ auf derselben Strecke               |
| Wende     | Ankunft → Abfahrt am Endpunkt | ≥ 10′ (FV), 6′ (REX), 4′ (S)             |

Ziel ist meist, die gewichtete Länge der Umstiege (Wartezeit) und die Fahrzeuge klein zu halten,
ohne ein Fenster zu verletzen. Das „modulo Takt“ macht das Problem schwer (NP-schwer): Ein Umstieg
mit 2′ Abstand ist im Takt einer mit 62′ – der Anschluss ist dann eben eine Stunde später.

**Hier vereinfacht:** Fahr- und Haltezeiten sind fest wie heute, frei ist nur die Minute jeder
Linienrichtung (alle Ereignisse einer Linie verschieben sich gemeinsam). Damit wird PESP zu einer
Suche über 58 verschiebbare Linienrichtungen statt Tausender Ereignisse, und Simulated Annealing reicht. Die „Kosten“ in der Tabelle
sind die Punktzahl aus § 2.

| national                                 |  Kosten | Ø Umsteigewartezeit | Anschlüsse ≤ 9′ | Fahrzeuge | Konfliktminuten |
| ---------------------------------------- | ------: | ------------------: | --------------: | --------: | --------------: |
| heute                                    | 198 255 |               39,6′ |            14 % |       122 |               0 |
| Optimum ab heute (beste von 16)          | 175 229 |               35,2′ |            21 % |       118 |               1 |
| Optimum ab Zufallsminuten (beste von 16) | 175 351 |               35,2′ |            21 % |       118 |               1 |

Das Umsteigemodell drückt die gewichtete Wartezeit um 12 % (39,6′ → 35,2′) und spart 4
Fahrzeuge. Die Knoten werden dabei **nicht** deutlicher: Der Knotenanteil (Halte mit Ankunft ≤ 10′
vor und Abfahrt ≤ 10′ nach einer Knotenminute) bleibt im Mittel der 15 größten Knoten bei 62 % →
61 % ([at/pesp.md](weisser-fahrplan/at/pesp.md)).

![Knotenuhren heute und Umsteigeoptimum](weisser-fahrplan/at/knotenuhren.svg)

### 4.1 Pfadabhängigkeit: wie viel ist Geschichte?

Ein weißes Blatt heißt: kein Startfahrplan. Die Suche ab 48 zufälligen Minutenvektoren landet im
Median bei 182 597, die beste bei 175 229 – genau so gut wie ab heute (175 229). Der heutige
Fahrplan ist also **kein besonderer Startpunkt**: Seine Minuten sind nicht „historisch
eingeklemmt“, das Modell findet ab Zufall gleich gute Lösungen
([at/explore.md](weisser-fahrplan/at/explore.md)).

Der schrittweise Aufbau („Linie für Linie zur jeweils besten Minute“) zeigt dagegen starke
Pfadabhängigkeit:

![Anschlussquote beim schrittweisen Aufbau](weisser-fahrplan/at/aufbau.svg)

| Aufbau                     | nach dem Aufbau | nach Suche |
| -------------------------- | --------------: | ---------: |
| Fernverkehr zuerst         |         204 802 |    180 941 |
| Regionalverkehr zuerst     |         218 269 |    178 970 |
| Zufallsreihenfolge, Median |         211 843 |    182 427 |

Fernverkehr zuerst ist als Konstruktion klar besser (die Planerregel stimmt), aber nach der Suche
liegt Regionalverkehr zuerst sogar leicht vorn, und alle drei bleiben 2–4 % über der besten
Lösung. Für ein weißes Blatt heißt das: **Reihenfolge ist für die Startlösung wichtig, für das
Ergebnis kaum** – wenn man danach sucht, und besser mehrfach.

![Streuung der Ergebnisse je Startart](weisser-fahrplan/at/pfadabhaengigkeit.svg)

## 5. Reisezeit als Ziel

Dieselbe Freiheit (nur Minuten), aber das Ziel ist die mittlere Reisezeit aller Knotenpaare
(§ 2), nicht die Umsteigewartezeit.

| national, symmetrisch              | mittlere Reisezeit | Fahrzeuge | Konfliktminuten | Kosten Umsteigemodell |
| ---------------------------------- | -----------------: | --------: | --------------: | --------------------: |
| heute                              |             201,8′ |       122 |               0 |               198 255 |
| Umsteigeoptimum (§ 4)              |             202,6′ |       118 |               1 |               175 163 |
| Reisezeitsuche ab heute            |         **198,3′** |   **117** |               0 |               203 092 |
| Reisezeitsuche ab Umsteigeoptimum  |             198,7′ |       116 |               1 |               204 718 |
| Reisezeitsuche ab Zufall (6 Läufe) |       198,8–201,5′ |   116–119 |            1–22 |     202 344 – 239 529 |

Drei Beobachtungen:

1. **Das Umsteigemodell verfehlt das Fahrgastziel.** Sein Optimum spart 12 % gewichtete
   Wartezeit, macht die Reisezeit aber um 0,8′ _länger_; die Reisezeitsuche spart 3,5′ (−1,7 %)
   und 5 Fahrzeuge, obwohl sie im Umsteigemodell schlechter ist als heute (203 092 statt
   198 255). Die Gewichte „Fernverkehr × Fernverkehr zählt neunfach“ und „jeder Umstieg zählt,
   egal wie viele Fahrgäste“ ziehen in eine andere Richtung als die Reisezeit zwischen Orten.
   **Für den weißen Fahrplan ist das Ziel die Reisezeit, nicht das Umsteigemodell** – auch wenn
   das Umsteigemodell 1000-mal schneller rechnet.
2. **Das Grundgerüst bleibt, die Ränder bewegen sich.** 47 von 86 Richtungen verschieben sich,
   aber kein RJX, RJ oder CJX um mehr als 2′. Was wandert, sind die REX-Zubringer (Selzthal–Linz
   −45′, Wels–Linz −28′, St. Pölten–Krems −28′, Mürzzuschlag–Graz −27′) und die zweistündlichen
   Fernzüge abseits der Westbahn (IR Klagenfurt–Graz ±27′, IR Graz–Linz ±17′, ICE Graz–Salzburg
   ±15′, IC Villach–Salzburg ±11′). Die heutige Netzgrafik ist also im Kern gut; Reserven liegen
   in der Abstimmung der Zubringer und der 2-Stunden-Takte auf das Gerüst.
3. **Knoten entstehen dabei nicht.** Der Knotenanteil bleibt praktisch gleich (59 % → 60 %). Die
   Reisezeit belohnt gute Anschlüsse für viele Relationen, nicht Symmetrie um eine Knotenminute.
   Auch im ganzen Netz nicht (50 % → 47 %, § 11), dort sind Knoten aber fast gratis zu haben.

![Gewinner und Verlierer: Reisezeitoptimum gegen heute](weisser-fahrplan/at/reisezeit-reisezeitoptimum.svg)

Kein Knoten verliert. Am meisten gewinnen Krems (−14,8′, durch den REX nach St. Pölten), Selzthal
(−9,2′), Schwarzach-St. Veit (−7,6′), Attnang-Puchheim (−7,2′), Bischofshofen (−7,0′) und
Bruck/Mur (−6,9′) – also die Ennstal- und Salzachachse, deren REX und zweistündliche Fernzüge
neu zum Gerüst liegen. Je Relation: Linz–Leoben 210′ → 170′; aber Leoben–Hegyeshalom 214′ → 248′
und St. Valentin–Krems 112′ → 140′ ([at/reisezeit.md](weisser-fahrplan/at/reisezeit.md)).

Zum Vergleich das Umsteigeoptimum: weniger Gewinn und deutliche Verlierer im Westen und Osten
(Bregenz +9,4′, Bruck/Leitha +6,9′, Bludenz +5,7′, Landeck +4,9′, Feldkirch +4,7′, Hegyeshalom
+4,3′, Zell am See +4,1′):

![Gewinner und Verlierer: Umsteigeoptimum gegen heute](weisser-fahrplan/at/reisezeit-umsteigeoptimum.svg)

![Knotenuhren heute und Reisezeitoptimum](weisser-fahrplan/at/knotenuhren-reisezeit.svg)

Alle Tabellen (größte Gewinne und Verluste je Relation, Verschiebung jeder Linie):
[at/travel.md](weisser-fahrplan/at/travel.md).

**Im Netzgrafik-Editor ansehen:**

- [heute](https://openrailassociation.github.io/netzgrafik-editor-frontend/#netzgrafik=7X1dbxxXluRfIbgvM1ipuzLz3swq75Mly221Lbcgue1eNxqNEpkSa0UVNcWi3VbDf2OBBRaYl_4N89Rvxv6vrSJFFpkRpzJu5Ukq5eYMBhiXmF-VUeeeGyfOib_vz08O69P9T_789_3Z4f4no3v7L-rlYla_OH17Nn-9_Hr6pt7_ZP-7Lx7s39t_eXZ8fPnBrJ7vffHi5erTtyens-XsZP6n_U-KKoTNB_9z_5P75fl_L5brK_zl3v5yMZ1f_OP7Dw5O5vP64NoHi_r05GxxUD9e3Uy2OrZeLE7mr6fzZT1ffTC6fsQ3s_WtxPOzzuaLs_nD6bJ-dbL46Yvp8bJ-V8_Oj_n7_tV_Pn767fq_jy7_e3XD91bP_9f1B_ufvJwen9Y_39v8-aeNP863_fGDlD9-2PjjbNsff5byx3-cH1x8CbN39WHjwNG1A5eLs_rn1YGnP715s3rfP336t9nqBcxXL_je_o_TxXw2f3X138fTF_Xx48PzF_TzvQucZAZOnjwiOHlSzw6PV2dsgCUvckew5HdgGSpYcgMs37Gg8l19umzGlTyWoxtQCeNRB6gUd1AZKlQKDpVvHzfiyufHZ6-Opi_XeFmB5iZawmhSOgaWcIeWoaIlcLQ8_-bpTbQ8X_5m7-kv_7W6B5K0QHDpBpd4B5ehwiVyuHz65PlNuHz65nRZL5fNuJLnlWfCUt4BZahAKY248u2nGFe-nR7X8-WsgZVsMvbcCVV3WBkqViqOla--vwmVr2bzd7j2ZKVrqjK-g8lQYTI29kCPvmrsgerjU4KTMBo74mRyh5Oh4mRi5CjffNPIUZbL-XT-6v7Ts4Ojo3r2poGXLPfMadfwuAPMMAGTGZTt8we_ayQr0-N3L84WrzC6VCNX1vaOth0uWAze9sHjxhbowez04Ojk5enq_5rboCZaJvm4C1rueNvhosUgbp8__7YRWg6OVud7Nz04un--JVrfyVbMZNm4U4i5Y3CHCxqDwv3-00aI-b4-Pt6bvtl7XtcN_jYrXcFyR-AOFywWg_v0cSPCvJ0tl9Pj-09mx8eny1_-sVzWC0QOhJlqkndBzh2XO1zkGGTud7_872eNHfUv_7V4dYxZ78g1yNyxucOFikHnfvnHz28i5cuzl6fLuknlum6k74jc4cLEYHJ__-jrmzD5fT1_sUp1b6Lkfj4euwaUOy53uEgxyNzHD768iZTH8_npi8XZwWtcfe7HyjfLveN0h4sXg9R98KwRWR4s6tX7Wpz89v3_0waZspti7o7VHSxkcoPV_erTBmS-ms4P64PX97-fvjltwGVcupIu-R2vO1y4WLzuV39sRJjjs8N6_q6BlCyLuStU7kjd4ULFIHU_b1aiP6-PD1_PFpDoZqHyBcsdmTtcsBhk7oNnjyBzeUXiShMqRRc6Lr8jcocLFIPIffDHhw2gnB0cne49_10TKVXpysfld9TtcLFiUbfN7dBa2l8v9r6uz06X08Ml6TdrthB1q0XndyTucEFjkLhPfvm_Db7_yS__XLx7d3Z6cHQ8bbSc5ZPgqV3I79jc4eLFYHMfPHvSzFzODl7_9slZg2zJi6L0hModnTtcqBh07leP_tDgWuqTF7SDaBTGnli5o3KHixWDyn3e3D0_r4_fLVfXbNH7d0NKccfgDhYphcHg_u5ZozPkd4sp6QyB9ScLoVPP8x17O1yoGOzt86cNgcLzt7P6-GV9fHj_-eo1_fKfLdltV8jcsbjDhYw1U-F5o09kPU5hLWqpF2-mi9dtMaabXq64Y3KHCxiDyf2yWSH6crVrrucvzxaEb4FEtytg7hjd4QLGYHS_fdzIdL-dHR9PD45I0-Io-oaXO053uGgxON0vm4WiLxd1U6iAAzjeC112xckdjTtcnFijFf7YoOWen60usJietfbLV51Cyh2DO1yomAxuo_vswf_7P_XB8fSHtlmE41Gn3dAdgztcqBgM7oNnXzGy_6vVDRxNG01nefScxFHccbjDRYvB4X79qLEVWheeZ_Wh0aXYBMz7tsVdp8zdUbmDBUwwqNwvHjVGLHxRv_qpPl1d9KQxjyNE18G44Y7MHS5YDDL3abP_-en09HR6Js366ZTjhjsad3hg-cvm636-eXNXM7gv3t7XJ4eXIyUvPni6wsDji79YThev6uXlX4TLDy7_Irs85Pn7O7u418s_a3568bef1W-ni-XZol4_8fIcFu-hclofnC1nP9QXWMnj6tPjk4PXm2_u4gSfLhazH6bHm8MjO7zAwy_uilw_Z8ePcn48Xn7M7n4yhsMX0x_q44t_vjw2sGPD1aHnb371S58evF696MNvdj7D_OzNi3rxh5fPlydvT8_nhF0C4_2bvv5bXkPjbX0wezk7-OYmfD5f1P9xVs8Pflr_WROAN-Z238RWaGIrb2Irb2KrcMJWSd9tqUIr0HcbZGhlFBwRwcGxFSg0A0KTIKOgj14mYEs7QwNbeb_YypvYypvYCq1xK3rFLfZyM3i3Brbou81KI-yI0M5ygLYVthi0IyJ7sMjKnJFVtEatsoms2ERW5YSsgmFjAtAwkJUzXI6NmEOuHtiCGoz1FK_Ojs7I4YNdD72RFZrIWseIm9AaN6G1HhRwE1sTJ2zRuBMw7hjgokEvkHTHQlecsBNUExFeGX2_mYKujF05mySgSzvD9riVO6MrArqqJroyyOUzCF2ZnM2ff8VbAEbxNVbxRdPpUCVEr0jxHVV8sXUxkJSPwYMu6XkKwAp2hmI7wEb9AqwEgMFeMYOEPisBYCSlfw-lVIRlLH0IEzWrVyOgCbGCvaUQC3WFZLcfcVNCIUZX11ECxFgIa4lgWb8Aq5oAGwG-IKnPAF4kq98RXjmLIDkEEANdFBx5ZYCDXZ7uGUt1z1hQOkRKv9hzxwRoKcdvh1bhDK0xxC6AFmT1Oa6NJK83sNWW2LPVpYDFxUrsK4qMqhPTlRM6IYHpIlwGQUZOiZSQgK2WH-UHQdekiS4gIzJM7AFcJLHfMXDRn36WZSqTyg4vRzqRWlCAWLkb4ovl9llWSMl9zg7OsxSE0V9HM3vbnnsFbyoVeHoIYDkk96MmxHKS2-8IsUgT1KyA5c1aHWnuUxmslYrxWKnsBI1hq_uXoljX9ZE9ewvp1Te-gKuH3CuH3L4YA8D8cnv-foLKqtKFJpY6Yx_ZGhsLY43Vsr8sI-nfzmvc1hhGM4Tqw2IMOPsC-K8cWXuMYn4ZvvyWLJIiCSTsBugJMhVlxko50Wiw7WULBWW0YNvchN4yyoC_L4AHyyHXR5B5UfiRLhaFuotkR5cjg8RiFAlDSIwIEKPwyFiCOEaSlq2S2ytLyj5SOsN2fEVvfAGLjytle7Kfe7H4YqqekOhHq8LDwE1fEO5jDXTRPEjjv5QUqt8UzB1YSOA3gVVAio96CS8xDlscypGafkW2h4pFArVKoYk72BTyq9TYL23_1_cO0h1eQN8HCFyFkOIXfik-rW6XCBIrxacrq1XgIdenuVeQcy9691HS5GiJ09YCkZS8bYdY6Q0xIPAxwS8gwYfUq_DL79V3ZCAsCSBqiT3mKs9KUVKOtSBGiwdJyf0uRGvfCAMeH2MY5PaQfBU6jb8T01pO1PyLvqWIq6xN5LMNbBypFUjKwpVYQO0jA9uhSNQ3uoDHxwwMUnvMwHQev61IRHMwlNhY4KJbv5Gx9RP3FoGEH44tdnSV31YGJlUBbhdeOXD4mIEFyPAxAwt-LD7NwIK8PtIlYtwxAxt3y8DOp0B_LBlY5Q0xoPExAwuQ5EMGFvxyfPUdJWRgJkDUDGzcLQOLpBI62AzMHWFA4mMMaxfpBEcKXyQKkjTSXTOwcbcMLGYfSQbmji4g7yEDC6jTAXT5yXRofi63dtAsZNwxA6s6ZWCM3R1sBuYOL-DuoTQUIMEvQMEavMh7Sp-HTJWBqfS5hS4Kbqyw95B9tSjIlNglnaEBr3ATXmNveCGDD4tjRAk-rI7Ri8Nn2VOVQ_Zkcfh0ZZvoAlYqYh_L8uhAb5-oHFn7z_bWJaWBSDrDdp3hxBtgKMGH9TGiBB8WyOjVVUvLw1UJ5WEDYbQ4PbaK06pIZ6yLdOjyKkl0aHtIllLc1s5wywADBn8j2rkCD6b32Fnr1VrLUtRqLIsnKD-B2gsbXxQhloZ_590ry-1p5SIlAdPOsL1HzR1fqMOH7toICX6B-PJS57D4NQ5q_KLyq6rS4xfdfVZyCkbpu7FIgNH2lGaH2dYMXzrD9gzfHWBA4WMG1q7OiW4JPm0Qk-WFXdkvCo9ubR6sA3MYHUQNZGXeEyeKdgl-ifoc6CEqvZJ7sTqToPwaJyi_Cpq6ZaquMKe6wpGkK6TH5int29oZbhtfwN1v9pNX4MGBOcBOlF7JvfqOrA6PJISwzQXjN6pSHWxC8-uoTTbhveMpAUw7w21DDKfmlAAxSO9zGEFRuk3OEd-RAbE0hLDr0_1roc6gCLTCrg2h0Do0-u7x8IcYMPg5cKwlZvhQgiy9MvxAFTK4ybcoCkpCJXR4UIxUVg0Ar88QWmbSQvmB5jP1DjFg8QtI8kuk8SHLL-Usv60GSbdxZa6WibgOFsc8pdEUpUy00rsncwZ64VkLBvCiJRcLfUMMmHxsIqra-20rr1yfq1VKNdmnbykSLZaZ7fNsRp2lQ4UMBU7SoEQY7YBK6raVztASxNynzAGVDzGsQiYfAOaV69NCd4Hd0Fahm9YCLaaBJWJsmQ0ykU8X-SJITP4AqAp3cCGND-BqH49ZeWX5dC9UBJXFz2jwSWDxaSExjFRw0TJmIXZydxeBSWe4bYABjw80fiVMyfTK8SlCikoFGN-rpzTZ0jTZGmaB16cykJHEVAyEDHMHGPD4wIVVkOIDFVa5zcoU35AVwZLwwRJ8ujzL46Pp6kxEsL0MCfDQSbvja6O8vwaem_gaQ34PPNjYLb_XXpBVhkxCh7pAFrIOny6QAUcBUXzxCRYp-JLOcNv4AjIf9o9jSO-h02Psld6rKVTKAkkSOHv_SFMoghAjftEEThNSOMxilc5w2wADKh9nSUOKPwGAeaX46huyGLAkfKhEfkFo0gQiP5TaGJ0PowTrHWBA5E8AYNhqCxTYuFceP5SdePzCGrSk9pnk8rw5eZ4FI1npjyulVKSd4bYRJvD4Y-y3xSzMLcunE-m7qVnLhII3HwZWqWmY3AvOWPjt82gVHl86QwvEvCdKB-DxsRo5QdEOJGITv6H44kuyFsokiLDr034zWVRBF-qYaak-C4FJI8tdUn13jAGTn0MqNkHdDuRiE73pdpfh0lFuK-o8V4euNhH7TlK2k5FUM3euJm6NY3QznUhXuGMMCP0csrEJpPtoHeOm26EQwXpgyn4yknqgiTDKl6hj5yJtnIui7wKNQaMkxkI8R7P3I-sbZajOh4RsAjk_BjI55W9bLGm8L1Bfb8GMamdQ3Z_UfmvOQUeY0XRSk-44GGDRq6dZFGXeg_ID0PoYxiDjx2zMbcIO3fbnKr54D2qCBRbVL8ZxJ4VrINM3dzYY6p0W8wZYBF4fcrFs1E7sn8din5WSWhQV8IqtEEZTubE-xrzjmHx6eCCeusMlxtwh1k7tZyPI99EGa-Sm3ek4xIlGMctmqEMyaHGvqk9bP1HMwWjNH2JA7kN1MhtBuo92RSO3NlwaBjCKWMwYDUIJztzqEHUrE6PJlIYwdmyWog_TznDbCAN2H738RpDqo_P7yIvep8skZkJWJpY0h1xtZ4u30842iEZcf4QBuw8SsWwkuGKNvNj9joPC0gaSq5yFlclpnEXEPJIijB2bp_SBaGfYPqvCH2HtA_MzdLyFCmWmO962rZI0k9JF1BQgCV0gvMjXZRhK_Ggk1O7gatfnZ-h2WyC4HN1uRV7c2kpSSikhz6dlhUAaahNEPFEb5_Rr3UriwHxcJInnLeZhzPV2N86V7iZjdmu7SRoLLKnZ7olgPzMPPRIxb0OsKMzcydD9FqeGZQn2t20o6-iKxX2h9HSf8r6kb9sAmcr7smY02qqZku1rZ2hpmHQHGY7ORw9cYoKL-b6jDS4twMSJqucRB6wkth1ZLs1ImtCuYAzEA-LFmhm_N8pKHMGDKT_64KIqMUtwwm0j-OnPERUxViSjxEfCCAsKMllrIXeOD6f3u3eQ4Qx9XC-JGS7m_swNdzdhIp2ljOuVRb_SKScYB-1IRscgovbWimSq9nY4MyzKBsi83dhK9MItEGQ4igdq4Rlzw91RbSG-JiuSJYFEvX4pe-FSq4dQauslLUJlSROfMhrKzz_dhrRx30jDgTxYEkdDXJRZZ8wSd8fMjPdToju3FdDoRIdM14_RVU_2bKBcbCDtnMNtR3JHGbD9KLTO0BcXp9dlzBl31_xffE8W458CErXpLcrDg7lSW3PHpcWKIik1k85w2yhDOT8WxolJLlbGmU3ujihT35OFsiSUyAPOcjk5o7eviWGpLCCmwEw7w23DDBX9WB1Hr1zkMhy9cmkXfcQebys5o_VtVDrayRnNrqwZZZqXQxxLW4CBjLhwR1n7kJ5McMvNHO1yqWY4juUGOEoIoBlqEvfPdDop3P9E4v4HUMF0x1e7V24mmOVmzC13tx5x2iGIXRvWQkm3VwVZqZJEPqszdFL5FLmk8hkAwLz9TEvk_BFgmPKTZMxN4kP7RQqVJ6PvdxWDdaKMsghs0KERweicDaKkZWsc-3XlKSVy7Qy3DLIKKH-Si6FrLtlYMtvc3YgyKrQpojzsgoNEz_hpIMzlHl5uSqH18HIZWpLpJO9gTuP83VGGs_dxY4nGuYQkS7DObVOTdTMHpHqXHCk2e7VkLyrL5ZmcVAwRNEGZQ8q_y3D03mGG8_eRJUP7XJyOnjED3d2SMppzy7M56WDgFUh0KpYOBcjlJku1SM8oLr7appBk0hlue8UEwh_HqmToolug3ifBR7dVVUZrcGqRnOZF2QgHfNrBjKZ2o6gOiKL0S6F5ITm0kNAVP3EMv7eZboXje1DyQ-x0sU7O_HR3JWMpbS27ItHhDyuYJNiB0xPIhvNcwy2WymlamjImaqdSeXPRdMcZzuLHUjna6qJpYMZ8dXfMzcTW_gRl2QokOlFGX9Rkou4A6E4vEP0kS6xYNMtTotlO-8zeUQacP1H9EG9dgjJZ9dMazKhiH90hrWDGYtEkwVaEgXyC49CsUCb2jA5Yiu0OMqT8CchQ74-pGTPY3bVKLvq4Gyhji87EErmKlNnEmr2ucRlRGz1c8nl9KVJsB4tdf5Ch3h_zMjTZJVJs5rL7YfT-7C1PEqQYtLA1xsKWgTJaFiO08HA6l3pfLpH7R_KfOO0ik8G8dndUYtMaN1Z3LMKMuu2SEnWKEtt06xUj2URTYvP58Qkg07TctwyyMXD_AUGGnruokXXz3KW8ZIkVQCuMUYQm-IX3MVmx1JxsuGQzJZBpZ2hJycbeGAPmH9Wx6LqLvL-b6676jlKimImQDsNDU1SLJRlpNpyupd4hBqw_kv7ouosFTDfXXW5XOe60ryQdwjZHpg6q5hCjPFc5kTgyuqVNAJhy_G3DC_h-LF2i4y6qMNwcd9X3Y6kwktAh0hZBzvUj9eslk4CGk-z3jjBg-lGCgYa7yIzphrtt9Kv4jgyEJQFEHdtp9mxqYzsrcUbBMIZFuSMMOH7kxdBvFxkL3XC3VW9NreW7ze0kDU72Gkk3ZMEoEWh670oztPlADH_vGAOGHzeTaLmLhAXz3N1Vby22TFp6a1ofwHlTtqhfNW4zQMauX2nG4QPQw7oDDKf5oPACfXeJiGzQzrtVgriH1tNLa0K2ZitdkJFo_VTDpTO0gGziDTJg94mEDL13SeO4m_su3Q8WWGe08n1xN2pHMXoCos0xohglT0da3ziv5Kck_NIZbhtkwO6TnnH030VPm0x34N1prQyycRIfLpBgnES1fqU8griL5IK7E6YUKrUCQUuh0htlE5T2gxtEhi68pFDJfHh3FZDRzSHW-ixujP2cy8JI28XJZDEYFQJxMhnJCAlGxrRGmkKOaWdombTijjIg-EmlEr14ieaCufHuVqmkTc-4t7PUsLQcXXTkL2Leib-IZA5oPwyZx2Ayd5ABxU80F-jHm6EWVnfkbWUwPrBHF_ecnsi2EKrzSS_tIy7jL9xRBkz_ZrrwBkCo7EGun7ny7hbKOEywZ9tKy2haRHq2TfkYz43UBZPW84nEka127NbHKaFszELZuC2U9Z6WAdufId2PvrwZ0hhuxrx83hO2f6SEsmBpDDvscK3cX93hDrcm7g4ynN2PNAY682ZIY-jWvLv4Q5Q4vSIl8y8Shl_QCSsF6nCTyNiRBjLa9pLiNqid4bZBhpp-JGSJNS9GMubN60fIklCUQsiaVlvqJFFzDpA2STSQrcdwLMYbqf-6ruYLMrTmJZFMmeTp584rviVruew6KyrNKsfXc1ByCO_bY9wfZMj6IyGL1ryEkGXmvLtl_lTMGmS5NTeKIOuVGcqS_Ey08epsoFk_hKyD3tofZUj7IyGL_rxkuXRL_MXtoRXJug5XpwuOpeIQPbtIlyatCxmdxEm1Je0cLTtMd5ydO_C2JWY52vQWwPznbj69dF5Igd0fVvZPBxxYSgrGY1BZFmn_4FBTXQB6GeO_UzBr8P7r9MIZZDjHH9iyHI16MTHLdafeVk62B0P7SAbQJekxCl2PQTPDkaaNpWldljSUODMm-LVkZ1ljxvpaVuKMNRzsA_lZjo69uNPMmWXvbvkZFc9E1DVYEY0GRKKyNxWMFGuWrmP3LoNeZBnddf49gAwn-cNOM0fTXpwelbu59tJ4EjN4x9YeQNV3mfmZqG-z9gAqnTJYfVkPKBPo_5wY90IpM9ede1u7x-myKW81aZGHmDMnocwshYo1Lk3vr5WIthaZpDJV2xbA2_nymjW9XcvM0b0XZRk5s-_dsYGckrO6KSGtWON840Q5trwHkP3mWCyikThls8ln77ZkZv3DDEX_IMzI0ccXNWY5M_LdrQQg8lZWCSBpEL88u6qSJ-Gxo4l15nBqmU3azB9kONYHJGY5sfHFxEy38W0DGX1LKm8mGxyZkYyiBAdxW5FM3ecyMoIG8ZTWEu0MDZDF3kGGJQACMiwBkAXTLfunJW8Uu_ZWMafZvzUVVJOFsM1DPzM9pTO0rJfe3pfZCEsAZL1E5T9m_8zHd7dQRrdJOFfHWi8pM5vir0RTo2AsuK6TY7Wcyj0ra8Yyd5RlyP8jk4E-vrheJtj47iT8z1EKaFEZYt-ATZfRUpM8N5ZObtVcvMZ0cFUKk6GdoZmWNWHmbYCTZVABwCoTGvli6s98fHdEGU2-CxxDbaCMrpilvmJST4GCSPeNFVMsh_bQ70vHCqVRZf74QtU_4gtJf5Bj58zDd0eA0cUSOQAr8adRKOqbS17gkuXYfG-siRgdRBnSGVrqmP4oQ9ofmTJi4IuJv6OBb9dCpvqeTZxx7rybV7TW8zuQpMzbNiLLgPgnqT-x8CXrpd88fz5HZdTJKNrcIYqdeuaCq3XqkTHxA95h-sMMx_kDytDCF1N_RwffFnuNnbpLdIi1DGRqK5Nvt2zY2iXHwL0xIVDm_Ehj2lsQ5j01NsuQ84eJeDmx78W8zNO_l35VmFlZgSxpvRPHrBelPL2AYhQHFfUkyd7F8b4JM-9pP1mGrD8WytHAF_vkckcHXz55C7doVixL0bv66zHojI98rMGMOjyl9PxqZ2jALPQOMxznj1wZ8fFFGSMz8vVMy3K5vkQPL8gwFDP9p6Qq6o4sTlbdpe5sLLh11WRLdt5CZjTTf3-cIfOPbBna-TKcuU305w1fsvxfnrljpmZJ-jTNTSwQMzHGd7F7L5uyHXdzknMZ13WcefdkZjlw_xjO0M8XUabb-bbVlyjxr5veJ5W6O_i8GiCj-f9I6zGhDq8poUw7w3Y9RuHeXpID749ibDTzhV65nHn5-s30L9Bx2VouqbBrlCDFpiAhQ_mNOEbDsDiwmP088pTsXztDA2NF7xgD7h9a5XJ08iWSHzcnX25GK6sX6dTfAge52DkZLW0RssvI_Wkc1XpLSlodSnEl187QDGT9RzLg_sliCbk_WSy9JD-qmsGKZLSpI0HwTyNZlEevqwklXS0lE153G98mxtz75HLg_clqCXk_WS29BD88kOHgsJRAFi2qS23FZJ6C7q2YDips6QzbOYweIAacPy6W6OCL0wty5uC7E8bozixXwxgtk8cioUzesXxJESryZNxMPaZVlrRzNCnZvHegAfWPEwxydPElQHNL_amUGmcApDBlFdY_baTRWSxkmIpRwaRDscRZLHRnm8UUEkM9RxNpzVXTvU0uB_afAA3yf8zMmJHvTkCjq1YZ1T0mtY2zzCtVR_KIRVSrwETpLm3a5wcSZDRXTX-IAfOPiRn6-GJ5idn47jYjg45hlGd90rwuZh13mGHSaYdZidMLhpH8-2MMWX-slaOPLxlcwHx8dwtkdIuJrLmV_tPMLmGH2QPnzyZsDGcSy6QBMvfWpQIofzK4AH18yeACNyPfPtwkUuQYNBYV8pz_TnMYtyuGlOVSOsN2NXYPKMN5P1jARCtfEsrcvHzpNmksMxns6EkCkUFD2cSKhVoom2hmEvz3ldLqq51hu-incO9cKnDQDwllqPkHN9_czc2XhpIJhhIrlNFRNxZtr4bSMSEjjFDGQumEhNLhhLKqd5QB7V_g7hI9fQvcXrqZ-lL5IjZBWpFMzOlskNH3FDpZluSiZYmkPnTXLzZTf_e-kgJ4_wL3l2jrS5KyXsf8590cS0zxob-qjBa3cs2t0EFVJp2hZb30Bxka-2KPHDr7YiDTnX13Gb9Shk7jV6oU6p8yqlUnQrYis7V3VoS5a8qa-0v3lpICWH8MZOjsi3k_c_b142IrWe9DrQrJHCezgKmS9sZiSSFGPOyGKynzhxiK_bE5Dr19yRwp5u27qwq7m3KRzh8MMUFWRrdoQc38KdEm-q52nyQlGdG1wMy9dakAyp9MkkJ3XyIrY-6-u8KMvidZhE0pScvIXvUZKCadZkkVZDBHP7OkeMkiSevfA8yEQf858fclaVmvop9ctvjqLPqhA9wjLtlWLKOEsKb64WqSlLRMO0MDZY2h2IV7R0lA2h_zMvT3JYSsp78v3ePJyh-q5rCE1GpmGKxpVLhk02Cm8f4OfZgO0xd7gBnw_oSSRYNfUl1KMPhtg5n6oiy-LAkmartxsLapuAWgdBsZANnLYOyd5rA0qQx_nCH1j4smevySaObm8yWymhZfRoMZaR0ySVktMbSYjA4jywbkjlO4d8gFZP9xE4A2vyygubH_tIEJh1Sk7DSLIoHRYKt2rvuW0CKPNu2HBvIkK2npDNunSgX3zpKA7D9Wy9Hll1gwubn88i41tKW3QKb2diTlZgUqKBN0_2Ty2oBGlzX2mcFdjh2A_d8MmbrCD7r8boZmbP7IzeWXxgJMjKx9Jm0cwOqBvc-k8jQVY5GCjFB2rEDEq2spJSbpDNvz_-AuYQzo8ktAhvk_jixmLr875v8d53zyAeyWmlpesGVRhuzdxFBCWemkFZOb6SXJsXvAGZQACMwg_S9wqpSbzy_NLCbyJpM2Vk-IlYOZ_1PpjtU0oE3mnpBN7nDMpJsgcxcxBigAbCroGwBB7k8WTK_Un-4Sc6S8rHo5_Zqt6RaqxVhO5qcbkYw3RGq5_4eRlzVB5i4vC0D_k0iG7D9izG_O59bxzm1xjEIswXdJnm6nJ_5a3l-yCFym5P3aGVoojOAu-4lA_UNXSYH-vkCVFX72vrSIiJ721t5S5d1NiInX74P3ZwF0I2pTmDLpDC15v7skIwLvD9WlAu19CcZ6Vf2ETqofNjcgSfUTiDIsQfUTPibVT3Cvk0eg_KGyVKCrL1TJC2bquxvExHdsJWP08ATHpY7lyw6jMQYCMfeqUgSyn0QxzPeBhi3cPH3VQGBRF_RwS98q-yNa3gC7-yMOViDbA8iQ7Af1YoGevlhRKnRP313mYoyx-mfVLlnOP0kY7UkJ87FFfuzeNcUwQic1pIgXtTO0TCsL7oXLCHQ_lJQKtPTFrqWCWfruRl5QxlqeWMDtIxImFqgKXQtlXeYUS1OG3ecUN7aW0b1wGYHuDwRlSPcTlLk5-jKYVCg-TEFZhV3CdlZGB1ugGY-BMobRimCUQYQqUFJoWO0M2xmy6F64jMD1Y29cgY6-uF66GfrS7LWaqMZetEm3sigutTevwumilgqbdsLneDiDCGWAUwgM7QzbU_8eQAZcPwlkQpNv4WboS8XqaLtsZf5Ug2CFIXVeQZCdVruMW-9etNTO0LJauhctI1D9LJBB5h9IJHNT-lOUyaVxyqQGa3IKWy2TauuSRQpxVh-QAqO5WrqDrAS2H_SKheDmWzA3Xz-2Py87sf3nrS5qzVJsZrFqlvRw0szChGAMnilCMuH4loXSvSheAtOPCyX6-IK-p2A-vrvhi_bayy6rVN-Sp6j7xUEJKckY2RUPqJrUXCj9Mdbu5Vugly-JYW7iHrr3R18Ra5mkFUPM5RIVZLovoSr53tHruV-v6OiuuSiB50cGFk18QddTMA9fv2ErE-S2rA0lPTxh2AqtE4ytWpRWypqQMgNrl6TNoil5mHaG7Q2X0V11UaKDL4jHCnTwxVqSo4Ev3ZRF2TCC8uxj3CzYqRiLQ-NM1SjSLWmpyce4d3FSMsaHmSa1jkR34cVmcp29VAoOvoWjgy8fH40SsJTWkXGCSJGutuORyvMXdGCLpr3ouljSSJaW8PsjDCX9KLxAB18CMUdFP50FIQ8o6OqsSte7Qlb30EJUJOkgQwi796Qp_toZWlIyd3VPCST_huPaIAhn-iABywx8d9P3sNWywgl0VtLPYgGZqGOGMbpYl6r0gvZWVehxPSBBfxNk7tKLEif6IAFL7HtRp8jse3crV9LXhO2wVkpGQZIwy5M6klgDgeDydDjZWJMpfhjuon-MAcmPFtEFse6F1qSCWfe6jYutcBSmVUmiECOTp03dBXUjwVZia3NJXXdEm7gPMy62d5BVSPLj5hKNezcFzM0fedH8VENWdfNWigl9I3143ozJ_AyCEfYDSQlkyvG3jjCg-TPk-dG3F2csFm7GvWJPvxXGqOgiheenJ5CdCGXf4OF4kTS3lu4axQp5fmQviHEvdL8Vbsa9fEYgkgdWPkbVXykG5FRaJFNk6kSDnYdw9j3GsweQAdmP02IL9O3NkO53M-6l7AXqr6xIRtVfCUJY1Z0upXFkrBWTPoymv1mw9McYkP04W6VA316crVK4GffSOCaPI6bysTImyMfoZHcc7ZjCXsRMYi94B3GKpF87Q0tK5g8yoPpxtkqBzr04W6Vwc-5Vk26LIhMrBUnsRTnqwl4w7mM4Wuv-F0sk-wvEGMp7MCNzM-2lkaCb2U20htWpOthI5tUl6GBJyXVAIy_6BxkK-jEjQ79e0gHnZthL90cRmUwrkNHDy4S56hTknSaRRexHGFAvb_-rJQ7vQQIDHXtx4HXhZtkrrlYGxpKYetUwOI5UnSKV0Zak54SFIdq6l6Lx0c5w6xjD0f3I9RPDXqRh3Qx7qcSmRKmfFchoIEIr1kRBPxlWrQv6S1KZH45rV--r5Rgn9-P8HjTszbGg5GbYS2UupZr1UwFCqBJmw1IGohNHVmkcGV9oUzCmneG2A9kY2H4iVkS7XiT7_dx66UvqRJGFBIqso88NlaBVms_NB9pa9o8xQdSPZr2Y87t59dJ3XCHHlSTqt8YJqDrJgnSvGWGMFly1kf2KztBZp9g_voDnx3yf2PQivtykPVQdg5vClD1lQcQ1KXvKQh6kyAtRmhX0r3VPOcbRPQixdpPews2kl0rSuyl7iMDRVvbQVMraLWhu40GkLVgIylJimHaG7RAr3SeqjIHkxyiGFr2YiLlZ9NJVKsqOg3SVKlEWlJaJld0ysUiaAQa5SvaALyD4MQtDe16ymXTz56UvOOJcpZQ0rExIwyivZZkVajuNqNFiw8j0e8AY8PtkN4n-vIQWY_68u20n6bZbpsWoYCJhYA8l5Yj2y8AYJeUmGmNBK7RJPUnSGbazYj1gDOh9woqhOS-h95k5724YoyslCpUNjNGFMsEAjjK_kSTsxkJJMa7RYh9oYE__IFP4fbTmJYVKN2teWsUpZWKM1lGiNQzlVvpFSlImHWwNyR9jE6D3SZ0SjXmJ4oIZ8-6WkWmrnbWrFJdae1fJDZRlu1SqPNMUF7_WXeUE-H2iuCC2vMiOMVve3QIZjQWy4oILNvJu7FiQPblkmXYvnrzaGW57tZwAwU-0Y-jJS0Swbqa81PmtwsnQlpqfYkQXwVLyIxCKPqEnqSJztYcz3q5_kAksP9rxIj_m58bLB4t04sfGCeaClD4Zk7HUCfxY0CqVA-DH3OfATlDJj_hCRQ_yY25OvPQFh25lSnMailqJJ_PpEvgxMqljwPyYP8aA4yf8GDrxEn7MzYmXS2qQPEjgxyormRL5scqyWxL5MdKZORx-rH-MAc9P-DE04iX8GDPideTHii78WGVNEZCVkaTamMCPRcIBD5cf8wcZEv3IjxEbXuTH3Gx4ucpZtn_gKucE-weV4Urgx0g_03D5MX-MKTp-NOEl_JibCy_lx1D1kMKPlcQ2PokfK-XJ_JwfI6qP4fJj_iDDyfzIj6ELL-HHmA2vIz-GBFcKP1YmtIuIIE_hxxjIh8uPeYMsHyHTD_xYQCNe5MeCmxMv5cdK2f6BSnNGHfmxKDeL8PbhQds_9A8yZPqhSTygEy9OuwhuVrx8FMBYnaPIRwFU-iBFOq0zRjUno7OxKzLsk2GE3XvenFaxFWXSGW55vcxHqOUnKBMG9wQ_N1465Q4nRhgoo23aQZfCqkNREhgMNpxqOL71ee8YE-b2BHTjxQlkwc2Nl0_ekccOUyrUYlJVa0HT08vTWnAYs6F6wBiy_UD3B_TizYDACH5evLQrCfXOVt5P6zmlTvertuAJgWysUbHagH33Ef39gwzpfsz70Yo3x8XSzYpXNdWyakoUoym2b2pOZVAYtDVKS8l4Z2fKcqmdoWW59PZ9y0dI-ONyiVa8OS6Xbla8tL-nQJGMFcqSuosYyilRRtznje0lywkLMsKMLXcMI1kKyrQztCT-_ihDxh8XTPTizXHBdDPjpX4dBfp1WNtLSpRZ1keqvyAbjGKgjLLumv_bB_JOaq6Y_ihDcT9w_gHdeNEMIri58dLZIAVu8CyUUTrVGh7MSH-6QUUSxVoxaWZUaNZJdN-SgjLtDLeOMpzUD24QAe140Q0iuNnx8o5YuU2JrpgxQYfBuyWt3QOiXJQqDWiL2fuKmQHrj34QAQ150Q8iuDny9qEoM0HCUE5PYPnIIcrp7aOhMEUZW-03GwcFZdIZbh1lOK4fJGUBbXnRECK4-fLSYBTkNhIaCmNCmZyCjAhbDSJD5doG6QfRA8CQ8Qc9WUBPXsKUuZnyqq_IAFgSPlR7sED6jIy8n15eSsgqSr-kbC61M9w6xpDxx7QffXknCDGvrJ_GoNDJciR0tRYP8taSpt1R21rSucVFShTTznDrGAPGH2wGA7ry4saSufLutkyKL8laJpMgokpAArZIWRtLUQLCMimm_shSpNfaGW4dYsD347YSLXlxV8kseXfbVWrvyIpiSQBR_d-CNdlA838riR8wAwiLwFmKFYR2hluHGJD9uKdES15M9pklrx9xUXaj-kMK1U9nKRKTQCMZo8M3SHMBQQj7eaRI-5Xjbx1fQPNjso9mvEhZuHnxqi_Iol-T4MGuT2t-ViswXp_qLAtNe_FrjWFA8iNjgV68qFN0s-JVX1JKUdyEiJqJFTItRld5jRUbiEzRH2LA8KNKkVjxIsTcennpO-rUOVIkUGK8w6dbqbLU9pO_VojlSO8DxNCIF1kxNx9eWqgsuxUqi4RCpayaMFZKVbMxzHkE_vgCYh8pMbThhb6k4ObCyw3rR50M64uEmcMUn936ksS5PQNpfvOHGM7tQYi1D-YPbh68XMXZaar1OMWvnmpYySREIw8Ta_gDhljhDrH2qT2BWPAixNzkPLR4g_0e1irJIDom9qTmKslAMpYnwtJVOhAH32Gukv74ap_aE9B-F_eSbu67NNMOUWX1aaY9trzaxFXSHMiirZJkGsyAE31_iAGrj3tJNN9FSszNe5fz8rKGn1aAU2bb0XYima2gbEnUCke_WogBq4-MGHrvIqvvZ70rviRrlUyCiMr6VkGtHFHWN35UlSN_jAnMPlrvYnHSzXlXfUnWSpkEEbVyVVnjikXJrTY2fQCVI398AauPlUl03UV9hZvpLq0-R7lyRKvPFQ4ts_HFjs_VwhFd5ONHVTjyhxiw-qivQNNdVIm5ee6qLyklE7MQoiqIKtnYmTIGEbcqA5bwuEOsAFYfVWJouUvErm6Wu-pbsgQWSRhRHWzK23CwGYgS0R9jKNlHUox47mK-72e6S9dKNGuzQEYxkuDrrKKEg0yF6HAV1f4YU1T7aLpLmo_cXHepyAKbhyxyn-5ILTdAldw3W-Q0cr_UmLEBtIX4Awwl-8hZoOsu6aF0s92l3WWlzIvR7rKYQozRE8hTemQ_w-F2t_mjDOl93FWi8S7pB_dz3hVfk0WNJYGEoZwu1bK1SKDbWnR1_VcqUhbA8JN-cPTeJbMt3Mx3KXlRoXQ-hbyIMUH2qrrnGgQsTYq0fvCBTB3wRxnO6cG0nzjwYjHcz4GXVguxmmxRsLRLzqpld-hHT1kxmcPJcOwf-keZMqeHWPDizDE3C17VqMhCmWpUZK6YVPJh6YJwxaSSD-JKONxpUP4owzk9WBQnJrwEZXL2f_49b-MwqB9XdVsuI3ROTzVSUUZBLib_3dMydu9Z4hYzuIMMTXhxsB2a8LIFkyT_7-GUijIu8kMzGWuTKYpo05bM0uJBtNF2kaB0uMHMHWcBOH-yZKIRL0n_mRHvjjij0-kiTrpMWTQZmWDiLGlumaZjI248NDXrPtzOIzXzxxnw_mQDgF68hMxgXrw74ozn8Eiep9AZZaHTGbxKP5Z7xGnXCNHjDnej6Y8z5P6RzkA7XkLNutnxUtKqRLNTa9WkdAbx-0ijM7qNt2MoHy5p5o8yLAAgNUsMebHC5ObIq76mlDXzQ4-3K8lw7eEWAPxRhgUALDOhLS-plbvZ8tJCYhk-5vF2pcbMDqCO6Q8w5P6xUI6WvETxo1vytjIZFGEyLSvOLrPVGHRsj2zORTllTRdbUXeAlCjmosbwBxlQ_0Txg568qFx0s-QVfZctMcYQ59tV2u5yIKoyf4wB8Y_KRXTkxb2lmyGv-pKsdXKA8-1Ym9RwxbH-EAPWH_eVaMiL20o3P17xHVlRbIjz7Soym2q4En9_iAHnj5tKtOPFbN_NjZd3Cel8_xDn240JRIfZpeSOrwhcP2T7EZ14gbOIbka86guy-Nchzrcbkxj6LxTDIvD8QFlENOKFmQTRzYdXfUkWLzbA-XZjjRYbSMO4P8SA4gf5RSQuvAgxN40PfUcf9Xy7sbaf_NVCDPl9hBgk-0CLRTcPXj45R69UDnG-3Zi4mQ9zco8_vpDZB04sogMvcGLRzYBXNMBN4cSYk3cSJ1Z148TCR8WJRXeMAbkPnFhE_13gxKKb_a76klI4MRMiaiZWdeLEwkfFiflDDKh94MQimu8CJxb9vHe1d5TCiZkA6dC4ksKJhY-KE_OHGDD7wIlFdN4FTiy6Ge921cB2tnem_ebdOLH40XBi_vgCWh85MfTcRU7Mz3JXfEEpnJgJD5UTK7txYvGj4sT8MQa8PnJi6LiLnJib4a76klI4MRMiaiZWduLE4kfFiblDrARqHzkxYrcLEPNz26XvqBMnVnblxDra04sK_l8txHByD0IMkn3kxNysdruq97ua01NOrOzGicWPhhPzxxfQ-kiJodVugYSFbrXbpkUMtA9pLPchscPLHA6310kKEWILwhFGgyjpUGchiB27oQOVIMZ-HfmHJsVKIPYLpCzQbDeQMEYS_h3bkMT3ZK2VSSBha6UaiIy1kt4-UscUZuwXsvmBKDCTznDrMAN-vyD5GKT8BTjYRN1xt7WpUqwBWcFMdFiygxk7nqRUhnSfaj3IUBeGEbZhyJu66N4zstIdZcDwbwaTXQEIPXc3FqmbP_Lr3aUC-gJHNFlZGUVJV3rMmlysJf6FaPbGdrV5CkGmneHWYQYs_2bA4gZB6MaFayYz3jVg1pb7i-8piSVLmG9NA0JJ5qIYuT-tGE60SQTdWTJ289kHj2bA9Be4AUD73RzLSW7-u7QpMchOEHwmY0o9qYexnaInV0HDeErJUjvDraMMh_dgQQkNeHOsKLk58FKYBHmQeufRnWnz8vD6tBGglCpKDttM6Qy3jjKc3oNlJfTgzbGu5GbCq74mK5YNcahixDlqA5p10TvKKpzdg4UltOFF1t_Nhld9S9YeMwkj5PqMDAjI1xkYo2xfwKP_hXL_SiD90YgXM383I17KVYVOLqnnY9RUEiOp-Xfn7vRhUv7-6BIof_TgLTDjdzPhpYNAYlQZ_0gDUGUEIHn8AM4KsnIxyiRLJBkl2Dbru4Iw6Qy3jrF2E94omPDGfk14i_FHbcJbaKY2A4hhlTu-2k14o2DCG_s14S0mH7UJr2ZVPxDlhT_E2k14o2DCG3s24ZX1Y0M04Q0flX7MH2LtJrxRMOGN_ZrwkpdkrZJDNOENWrlyIDJYf4y1m_BGwYQ39mvCS16StVIO0YQ3kFrpMKX8_vhqN-GNgglv7NeEtyPl-oFNeAM6iv1LhbB2E94omPDGfk14yUtKycQ-sAlvwK3KgHsq3SE2BlIf23YVE97YrwkveUtWfXKIJrxE5j3c1nB_jAkmvFEx4Y09m_AW6lrZ2YQ3yWFVMrApNS-uivIlKUuldoZbx5hgwhsVE97YrwkvviWL2x-kCa_GjA1geLU_wAQT3qiY8MaeTXhlXmyYJry5lvEPYwa_P8oEE96omPDGnk148TVZ1FhnE96kIf4abUEsBCjK2DqfpRQptTPcOsoEE96omPDGfk14S2S3Pia9GLOKG45erOmN5I8ywYQ3Kia8sV8T3hKryRYFO0QT3or4kQzXhNcfZYIJb1RMeGO_JrzEkTtFlvihTXir8mMy4fVHGer4sSmJmPBih6Vuwtu2YtJyjjyPgDLeIWEeAYVJsOxV8frUw1frSaI_sCIFZdoZGijL-0LZXzYnXn9wgbnV6ebT9W3t76_udbqsX50sfnpfZnp5_YTF5uj1czy89qfr7cz0RX38-HB93vHqOoezxcU9rc57Mq__-uP0p_1LlGfqFXOvK-bqFeOuV1ycnM0P_7pczN5eXbTo_THJRYN10ai_zfzGRcv2i0brokXjokF90tDyQsver0ges1IvKqNIuOhYvaj8QoWLTnq_KMQEMwz1-ZyZGYrCrleNbQ9qxiK3S7IHNYNRwlVHyVc1o1HzqvLPVLmqGY56_YbNkNTrVc2YlO_6DRfCVc2g1OtVzahU7hp_q_ar5mZgal5VflblqmZgal5V_r0qVzVjU69XNWNTr-_VjE3jXa86actCzcDUvKT89TYvyR7UDEy9XtUMTM2rytmvclUzMPV6VTMw9fkNF2ZgSrhqngTgwoxKbg8KlzRDUvOScvhtvaQZj_r7YuVg5PfFysHI86dSyMHI73XKkWjn18keVI5Erlf1iETJVw0ekSjtpQaPSJT2Gw1yJHL9bj2CUeJ36xGMEr_bDxKMgkdmlPigcjByi3_BIxIlXrL_hKh5yXj7MSjKMcjtXcb-YxBc8vazodh_NsRI7P53Z_CgcgDaeQ_KHtSMQdmuV82Fq5phqNermpGoeVX5pTavCqUJMxI1LymHhdZLmpEo4SnztEuakWi06xebtV3SjETNS8oIar2kGYkSnjLfekkC2tKMRG4Pyq5qBqNer2oGo-ZV5V-L-VL_sqmjb8rf6wL99O30YLb8afWqrhWMyacF_TTQTyP9tKSfVvTTMf10Qj89VxmTj_nTZfzxMv58GX_AjD9hxh8x48-Y8YfM-FPm_Clz4x3yp8z5U-b8KXP-lDl_ypw_Zc6fMudPWfCnLPhTFgZU-VMW_CkL_pQFf8qCP2XBn7LgTxn4Uwb-lKHxlKuf8pt6OT2cLqdrsc10Pj3-aTk7OH1eL5cXcpe_758sZq9m88_q09Un03UsuP6PByfz-UWEeFqvDl6fNf788ybEvA8vs2uRYnXDJ4vDenGhwDk6WSy_vghcz37_p_2rKPZsOjv-X_Vy709vV7HmdB3TTo5PFs_ql6t_e_Rw9d8vpwdHl8Fr9dkXq4vX7-rZ8vHTb1f_-mY2n72ZHn9ztphPz8Ple73T6vwnh_UX9fRwFcrWOqELUcvms69Xz3f58enFk73_l-u_q6tHyJqPAE8wsFvPr249v3nrjx8-2tz74_myXjxcgeTR34b4_RdXD1HcfIjzO3v_DI_OFifrR7h574-33funvd95uLrz0Pz6ybc_qFuPV7ceb976Z5s7f35wNK-Pj9-dvWrc-rMtt_6g91svr269bHzrzxrf-rP61exkUPdeXd17dfPeH14Pl2u0WOHy2aMtD_Cw9wcYXz3AuBEsH12P9-svfrWC1CzgfKgnuCb0vNSEmivZVZJ9kdKdvHx5ugr-zTUui5tH_qFevK6PFsu9H2b1Ylkfny5_-ef88Hh2cLT6m-PZvH46Xa4gOb_4DlZH4vJz87rrvM64bj4i15292ctHe09m87NlPd_7Zvp6yS68OhQXj5sXLuwLF-zCR9PjF9uftthctDAuWtoXLdlFt1-w3FwwWK91y_eb0S_43Y_1bHPZvX97VS-mh_W_09d77WuOyg2UeAf_XbiFs3nbTfyFbhClDK76bR7IPZzN61W-WJ8eHC1--cf8HGWH05_WJz-Puec68z-vLvtjXb8-XP_y_pzdy-8V98K9eK-8txahwJ2eX4n-Hq7fzxfffs--krPF3hfTs7fL95-crqMIvae_r779kzfrBH7dsXCyzp9H64tefDq5_DTLwujntPtf3xn9VV2__fV9rV9fzR7i2r-1fJns-t8_evzNd48eP390_r7n9fLdq8X05ez1w3XQ3bzp_EYY_voPz558-tVlaF598N-qcv2_l598fnJwdrr-eHT-P5cfP1mFl8P1x589XP_vJrQfT9__w83TfDZdvH6yCtH2v1xd6OYZL__56oI37-Pyn_HC6-_g_BWsYPrp8Rrty6M3l20qL1_ODp7Pzm_nuH65_GI6P1y9uvXvsv78-GS63gp9U_9teYMK-dv-J_ezao2P1Qu4P1nbrf04O1weramw1YdH9ezV0XKNoNUVZsvj9bm_q2e__Ge92Pt8erR4ezydf7J3VK-eY3Xzy9XZ1_ns396ubvBNPV_uTc9O9w5PDk5_u0bAab24__L9Qffrxav6xXz94W_eHH5yfrL7q9_f4d7VcrmK9D_O6ouT7_3b11dvfrUU5NX9LLuflf9-b2---o0crv7scnFYfTd7X60W2dX_u4Lg6pd88qKe_2bvy9UPu7665R9O1v9yPH31P_a-XG0y382Wv_xjeX6qV4uTF3uv6reLX_75cvmb_Ytmj1fnK_XDSyx9fv4_75_36tOrV3iNmTrvwDj_7xtf-vknV_vI8__63eoSb6-ThxdAvuz3uP4T3BydenCxOfhiE5V0dNgcfb57STo4Xr906sHl5uDPUo-trl34WerB483BD9Pf1eTau3qkH_2X6394AzeXe5fl6pc9XRzu3zjBujWM9L98ebkq7tuXezlb_eRWUeeCW7n4rw13skLxz_8f)
- [Umsteigeoptimum](https://openrailassociation.github.io/netzgrafik-editor-frontend/#netzgrafik=7X1dbxxXluRfIbgvM1ipuzJv3swq75Mly221Lbcgue1eN4xGiUyJtaKKmmLRbqvhv7HAAgvMS_-Geeo3Yf_XVpEii8yIw4xbeZJM2ZzBAOMS86sy6txz45wT8Y_d-dF-fbz7yV__sTvb3_1kdG_3Rb1czOoXx29P5q-XX0_f1Luf7H73xYPde7svTw4Pzz-Y1fOdL168XH369uh4tpwdzf-y-0moimLzwf_c_eR-efrfi-X6Cj_c210upvOzf_zwwd7RfF7vXfpgUR8fnSz26serm8lWx9aLxdH89XS-rOerD0aXj_hmtr6VeHrW2XxxMn84XdavjhY_fzE9XNbv6tnpMf_YvfjPx0-_Xf_3wfl_r2743ur5_7b-YPeTl9PD4_qXe5s__7Txx_l1f_wg5Y8fNv44u-6PP0v54z_P986-hNm7er9x4OjSgcvFSf3L6sDjn9-8Wb3vnz_9-2z1AuarF3xv96fpYj6bv7r478Ppi_rw8f7pC_rl3hlOMgMnTx4RnDypZ_uHqzM2wJKH3BEs-R1YhgqW3ADLdyyofFcfL5txJY_l6ApUivGoA1TCHVSGCpXAofLt40Zc-fzw5NXB9OUaLyvQXEVLMZqUjoGluEPLUNFScLQ8_-bpVbQ8X_5u5-n7_1rdA0laILh0g0u8g8tQ4RI5XD598vwqXD59c7ysl8tmXMnzyjNhKe-AMlSglEZc-fZTjCvfTg_r-XLWwEo2GXvuhKo7rAwVKxXHylffX4XKV7P5O1x7stI1VRnfwWSoMBkbe6BHXzX2QPXhMcFJMRo74mRyh5Oh4mRi5CjffNPIUZbL-XT-6v7Tk72Dg3r2poGXLPfMadfwuAPMMAGTGZTt8wd_aCQr08N3L04WrzC6VCNX1vaOth0uWAze9sHjxhbowex47-Do5fHq_5rboCZaJvm4C1rueNvhosUgbp8__7YRWvYOVud7N907uH-6JVrfybWYybJxpxBzx-AOFzQGhfv9p40Q8319eLgzfbPzvK4b_G1WuoLljsAdLlgsBvfp40aEeTtbLqeH95_MDg-Pl-__uVzWC0QOhJlqkndBzh2XO1zkGGTud-__97PGjvr9fy1eHWLWO3INMnds7nChYtC5X_7586tI-fLk5fGyblK5rhvpOyJ3uDAxmNw_Pvr6Kkz-WM9frFLdqyi5n4_HrgHljssdLlIMMvfxgy-vIuXxfH78YnGy9xpXn_ux8s1y7zjd4eLFIHUfPGtElgeLevW-Fke___D_tEGm7NYxd8fqDhYyucHqfvVpAzJfTef79d7r-99P3xw34DIuXUmX_I7XHS5cLF73qz83IszhyX49f9dASpbF3BUqd6TucKFikLqfNyvRn9eH-69nC0h0s6LyBcsdmTtcsBhk7oNnjyBzeUXiShMqoQsdl98RucMFikHkPvjzwwZQTvYOjnee_6GJlKp05ePyO-p2uFixqNvmdmjd2l8vdr6uT46X0_0lmTdrjhB1q0XndyTucEFjkLhP3v_fBt__5P2_Fu_enRzvHRxOGyNn-aTw7F3I79jc4eLFYHMfPHvSzFxO9l7__slJg2zJQyg9oXJH5w4XKgad-9WjPzW4lvroBZ0gGhVjT6zcUbnDxYpB5T5v7p6f14fvlqtrtvT7d0NKuGNwB4uUYDC4f3jWmAz5w2JKJkNg_cmKotPM8x17O1yoGOzt86eNBoXnb2f14cv6cP_-89Vrev-fLdltV8jcsbjDhYylqfC8MSeyllNYN7XUizfTxeu2GNOtXy7cMbnDBYzB5H7ZrBB9udo11_OXJwvCt0Ci2xUwd4zucAFjMLrfPm5kut_ODg-newdkaHEUfcPLHac7XLQYnO6XzULRl4u62aiAAhwfGl22xckdjTtcnFjSCn9u0HLPT1YXWExPWuflq04h5Y7BHS5UTAa3MX324P_9n3rvcPpjmxbheNRpN3TH4A4XKgaD--DZV4zs_2p1AwfTxtBZHj2VOMIdhztctBgc7tePGluhdeF5Vu8bU4pNwHwYW9xWZe6Oyh0sYAqDyv3iUUNi4Yv61c_18eqiRw09jiK6CuMWd2TucMFikLlPm_PPT6fHx9MTSeunU45b3NG4wwPLD5uv-_nmzV1ocJ-9va-P9s8lJc8-eLrCwOOzv1hOF6_q5flfFOcfnP9Fdn7I8w93dnav53_W_PTsbz-r304Xy5NFvX7i5SksJqdIOa73TpazH-szqOTF6tPDo73Xmy_u7PhPF4vZj9PDzdExI4eH9adXDz-7KXL5wI4fBX48Xr5idz-p4PDF9Mf68Oyfz49dE51w7PrDs0NPX_zqhz7de716z_vfbH2G-cmbF_XiTy-fL4_eHp_KhJ3j4sOLvvxTXiPjbb03eznb--Yqej5f1P9xUs_3fl7_WRN_V2S7r0KraEIrb0Irb0IrOEEr0ncbVWixw_MJHG5CK6PQjgBtA1sFhXaB0CbIWJMgeGyZgC3tDA1s5f1iK29iK29iq2gNW9EJW_mIvdyRiK2CHZ2VcLiJrYIdv26R1sIWe7mx_HiQlTkjK7RGrbKJrNhEVuWErMDe7QRerYGsnH27Y3y15nrI1pQwFoG1Hv1BXK7zw49lPfRGVtFE1nq0-yq0xk1orXUCrmJr4oStgq1pRakuiRk9PGFJpIGnqAx4Ytik7xejHsEGXYyzSQK6tDNcH7dyZ3RFQFfVRFcGqXwGoSuTk_nTrzgx5SrGnVKuotLxVbD4U5QYfzi-MpbOF1o6n9HQl6cAjO1FsnA9wEb9AqwEgMFWMYOEPisBYCSl_wClVITRn2ExUTeMgR5uJeVsgWSpWxGN1A1XSHb9OMLrM4DQrHGUADF28ZYIlvULsKoJsBHgC5L6DOBFsvot4ZWzNQYTawtd9OjKyMvZ5emesVT3jPxwCVws9MYEaCnHXw-t4AytMcQugBZk9TmujSSvN7DVlthTrgmoJiuxZ8ltXhqZuch05UUnpitKK2PLT0rAVk6pmNtF16SJLiAjMkzsAVwksd8ycNF1KcsylZJgh5cjnZGgG8dYqTtHSuRmWZDorpwdnGcpCGPZW97M3q7PvQpvKhVoeghgOST3oybEcpLbbwmxSBPUTA5hlPmJ1u5PxXis1NwrMoiu7h8x2sP6yJ69hfTqG1_A1UPulUNuH8YAML_cnr-fAt6PtUSyhSaWevbFF7mAqxzHF13gs6zCNXbrNe7aGEaLUdXtYgw4-wD8V46sPUYxvwxffksWSZEEEnYD9ASZijJjpZxIK2VGf2IpJGtL4eN2UAb8fQAeLIdcH0HmReFTHisGmQajqVhC4ZEhJFpFcWRZKUUx1naRNASn5PraGa7HV_TGF7D4uFK2J_u5F4svpuoJiX4s9ESfv6Cg1h5pHjSSao9KCtVvCuYOLCTwm8AKkOJjv4RXLw5bHMqRmn5FtoeKwSDf5fQed7BW-kV_FwEP33r_1_cO0h1eQN8XELiCkOIHvxQ_sK-pRJBYKT5dWbGAaWKM5l6FnHvRu49SfVtLnK4tEEnJ2_UQK70hBgQ-JvgBEnxIvYJffq--IwNhSQBRS5AxV0uQFCXlWAtilCJOSu63IVr7Rhjw-BjDILeH5CvoNP5WTGs5UfMv-pYirrJ2jYhtYKPcs0pZuNOpx_4zsC2KRH2jC3h8zMAgtccMTOfx24pENAebyBQY3fqN9H5oWt0m4Ydjix1dYVdkTxmYVAW4WXjlwOFjBlZAho8ZWOHH4tMMrJDXR7pEjDtmYONuGdipCPTHkoFV3hADGh8zsAKSfMjACr8cX31HCRmYCRA1Axt3y8AiqYQONgNzRxiQ-BjD2pt0CkcKXyQKUjKwcdcMbNwtA4vZR5KBuaMLyHvIwArs0wF0-bXp0Pw865SBjTtmYFWnDIyxu4PNwNzhBdw9lIYKSPADdLAWXuQ9pc-LTO0wVOlzC10U3Fhh7yH7ot0XMWVt1M7QgFdxFV5jb3ghgw-LY8QWfFgdoxeHz7KnKofsyeLw6co2MVY2VnukJ4jq0ljQ2y-1gVq6d01J77UzXN9nOPEGGLbgw_oYsQUfFsjoNVVLy8MVtigbCKPF6XHCxDbtvxjrTTp0eZVadDI6dZlS3NbOcMMAAwZ_07RzAR5M73Gy1mu0lqWoVbcZojH2Xtj4ogghTVwcX-ruleX2tHKRkoBpZ7h-Rs0dX9iHD9O1ERL8gPjy6s5h8WvcTXGiqvT4RXeflZyCUfpuLBJgdAagOWF2bYYvneH6DN8dYEDhYwbW3p0T3RJ89hUVcnthV_aLwoNMYCe0SBeki38YE0QNZGXeihOhvQW_xP4cmCEqvZJ7sTqT0Pk1Tuj8CjR1y9S-wi6jjy2DbUrkks5w0_gC7n6zn7wADwrmADtReiX36juyJjySEMI2F4zfqEpVIIDm1zFibyLb_NHh85QApp3hpiGGqjklQAzS-xwkKEqv9F59RwbE0hCiDpBXoZMsUxxrc2rShEbfMx7-EAMGPweOtcQMH0qQpVeGX9AOGdzkWxQFJaESJjwoRiqrBoDXZwgtM2mhvCV9pt4hBix-gCS_RBofsvxSzvLbapB0G1fmapmI98FO9GZpus0oZaKV3j2ZJu-FZ6UiHKElFyv6hhgw-ThEVLXP21ZeuT7vVkGNOGudpJVA0otlZvs8mzGINK1PKOR4OKOx6ARU0rStdIaWIOauMgdUPsSwCpl8AJhXrs-l3nAa2ip001qgxTSwRIyqLclEPl3kAxG0GCZV4Q4upPEBXO3ymJVXlk_3QqFQWXyuNJfA4tNCYjFSwUXLmEGc5O7eBCad4aYBBjw-0PiVoJLpleNThATUirOWRwqwlCFbmibrUoa0DWQkMRUDIcPcAQY8PnBhFaT4QIVVblqZ4huyIlgSPliCT5fnqNaJ6OpMmmB7EQnw6JN2x9em8_4SeK7iawz5PfBgY7f8XntBVhkyCR3qAhnkPny6QBYoBUTxxRUsUvAlneGm8QVkPuwfx5Dew6TH2Cu9V1OolAWSJHD2_pHL3akEBWU6C62RwkGLVTrDTQMMqHzUkoYUfwIAc5PAF9-QxYAl4UMl8gOhSROI_KLUZHRupxOsd4ABkT8BgOGoLVBg4155_KLsxOMHS2hJnTPJZb05Wc-Ckaz0x5VSKtLOcNMIE3j8Mc7bYhbmluVTPehu3axlQsGbi4FVahomz4IzFp6FoJASxLQztEDMW1G6AB4fq5ETbNqBRGziJoqvviRroUyCCLs-t3tRqQq6UMdMS_VZCEySLHdJ9d0xBkx-DqnYBPt2IBeb6EO3bWQ-7aqQx4o66-rQ1Sbi3EnKdjKSaubW1cRr49j1pje3hDEg9HPIxiaQ7qN1jFvfDoUI1gNT9pOR1ANNhFG-pJPlVal5XmUjGoNGSYyFeI7m7EfWN8qwOx8Ssgnk_BjI5JS_bbGk8T5gf70FM9o7g939SeO3pg46woymk1rrjoMBFvdGSRr_yLyF8gug9TGMQcaP2Zibwg7d9ucqvvgMKurzpHW4RsuhTetwLYj65tYGQ73TYt4Ai8DrQy6WjdqJ_dNY7LNSUpezAK_YCmE0lSM2Z0m0hS6TLzscDZcYc4dYO7WfjSDfRxuskVvvTkcRJxrFEsxk1GTQ4l5FH8KeopiD0Zo_xIDch-pkNoJ0H-2KRm5juDQMYBSxmDEahCyftA4i6lYmRpMpDWHs2CylP0w7w00jDNh99PIbQaqPxu8jL3qfLpOYCVmZWJIOuTrOFm9mnG0Qg7j-CAN2H1rEspHgijXyYvc7CoWlCZKrnIWVyYk23ZhHUoSxY_OUORDtDNdrVfgjrF0wP0PHW6hQZrrjbdsqSTMpvYmaAiRhCoQX-bqIocSPpoXaHVzt_fkZut0GBJej263Ii1tbSUoppZhG0ghGBmoTmniiJuf0a91KomA-LpLE8xbzsATX27YiuKhZb6X66ryiGcXoQkckyY3dJI1iWit1d81Dj0TM2xArCpo7GbrfompYxuxv3VSdojwPwjeDkwRVpyRzGm1ckijGslE0OqiZkutrZ2gZl3SHGArnowMuscDFbJ-Z4LoJO5WydgUVdorEgNZcK0XhWGut5NpdWsf-7XBizWzfG2Mlyu9guo8euNiRmDEXXMdmnjJXM7I080d1w8EUmvSMv8SOygHNffcOMtTPx7WSGOFi3s-ccLdrSqQ6yqgxkpKPVRM9H6N9txVBiVGjVPtuh6NfUTZA5u3EVqIPbkCQoQwP1MEz5oS7ZaeF-JqsvWUSSNTrl7IPLt20FKW2XtICVJak9pTRSv7pp9chbdw30lCMB8vhaIaLLdYZs8Pdksbgs5TozG0FNKrmkOnZP131ZL8Guj0tyCjncEeR3FEGTD82WWfoiYvKdRlzxd0SZep7slKzFJCoA29RFg7mXdqaMy4tVISk1Ew6w02jDFv5sShODHKxKs4scrdEmfqeLJQloUQWN8MNiJWc0dvXGmFpS0BMgZl2hpuGGXbzY2UcfXKRyXD0yaUT9BHnu63kjJIZ2OVoJ2c0u7L0yTQfhziWtgADkbdwR1m7QE8mOOVmjla5tF84juXhN0oIoBGqzWWIPTpGWkZ5_4nE-w-geumOr3af3Ewwys2YU-528-F0OhAnNqyFkm6vAlmpkhp8Vmfo1OETcqnDZwAA8_YyLZHxR4Bhyk-SMbf2HjorgpS91XzB3u8qBicULukJrKEmraoVSBctW-PYrytPKY9rZ7hhkFVA-ZNcDB1zycaSWeZuR5TRJpsQZaELDhI946eBMJfnd7khhTa_yyvzSYaTfHo5jfN3Rxnq7uPGEk1zCUmWYJvbViDvZgxIe11ypNjs1ZK9qCyX9ThpYazQmskcUv5thNF7hxlq7yNLhta5qIyeMfPc7ZIymnPLfRhUFHgFEp2KpYIAuTxgSbccxB2VUVx8tU0hyaQz3PSKCYQ_Sqpk6KAbsNcnwUO3lSSjNThZ3I6GolGC5AXlP7IRUXdKKWGSG-hnfISu-IkS_N5GuhVK92DDD7HSxTo589LdcpaX7tAqlcCgHQ0rlHRr8M9G3VQJCs0JnK7XobniuVfKm2umO8xQhh8r5eioi36BmW6p27oBoD03uiU4B4ne5U87yybW0LlvZsaCWZ4SzLbaZvaOMqD8SdMPsdUlKHPbAHTVU2Tf84TQoSblz9bMieVsqSlvECW1Abdhu6MMKX-CMuz1x9RMN9dtjWVU_0LWV2EveUJesgUyhvGJLMsvd3GzLmou1ZfSh-3gruuPMWz1x7QM_XVJHzYz2N22E0OczbXyfwqShGZ_akM4USMZLb0Sg97hDC31vlwi9Y_cPzHZRSKD2exuWyIXFQas5J_6QGPx00SZ6COdFMpIgZ11YnPt-ASUab3cN4yyMXD_BaIM_XaxR9bNb5fykiVWAK2UjHZhJHiF96GqWGouNrxlMyWSaWdoScnG3hgD5h-7Y9FxF3l_N8dd9R1ZUSwJIR2EQ1O6FksiZzacqaXeIQasP5L-6LiLBUw3x11uVTnuZFUZM52-kEWqjZElOicwkbhYul1JAJhy_E3DC_h-LF2i2y52Ybi57arvx2LHktAh5mGFlcdpY58VUQEaTrbfO8KA6ccWDDTbRWpMN9ttK42L7yiBszABokp2Ft1M6StNsnMgQlHuCAOSH3kx9NpFykI3223dTFJb-W6anWTAyV4j6YasMCpRWr93pZnZ3BLF3zvGgOLHzSTa7SJjwfx2t-23FkcmrX5rWoZCrSmb4VdN2wyQsetXmmn4APph3QGGSj7YeIGeu6SJzM11ly6UpOE5YaGsSL-zuZdMMrXXVGkD7lN6qoZLZ2jB2MQbY8Dukw4ytN0lc-NuxrvcLAOL0Va6TzGSIHlHJ5PKSp5MokFUk_JxcLORznDTIAN2n4yMo_Uu2tlkuvnuVqNJhSzmw325EphXlfm1OIsOGurcmDClUKnVB1oKld4om2BnPxhBZGjASwqVzIJ3y4yMdnQWsqkNTXxLq_3LX-S6g_LdmJavUrgx7QwtQivuKAN-n1Qq0YaXtFwwI97tGnvoDEWhbi3p-EZM8Emltb6Yq1tLujONpEeyH4LMQ5fMHWTA8JOeC7TizbAVVjfjbe24prVGZAAskp-OAidoeHZkYSnIyChxL8MjLuIX7iADnn-jK7zBDzb2INPP_Hi3nFGiIMPGGgNk3OAqwTuJrtZWY5AoI1RJ45ZjFsnGKZFszCLZuC2S9Z6VAdefIdmPjrwZkhhulrw0kpWy-p0hMqhHMlrSDrJDFy2ol5oswUAq4u4gQ9V-ZDHQkzdDFkM35W1jMWjfAkpOpyT-IcGji49eyCO9tKREmjYYQlgU3swyKBiTznDTGMOOfmRjiScvBjJmyuvX2hM6tvYQDZ0kup-Z6hqbSzqPQHq1h-Mt3kj811sXX5ChJy8JZIqMp5str_qWLKIsCSPipGcsVDZWnayigUxyBu_bW9wfY0j5IxuLlryEjWWmvFvm_aKtrQEyurmzattqcTzKM-O82VljMBzIWIdWa3-QIeWPZCza8pLF0ivrV-V8k2rjCb68fBhW9iChCWEkDSC0KGRMiCYVlrRztOwv3YF26rzblpflaM8bgPbP3fx56aBlwMTK2mDStC6BkKWMbj5R8zK64JOO714k_LeKZg3Sf73BdwYZavgDV5ajQS_mZbnu0NtGyNIyOTbLWKx_kl-NqoBRjGQBDDWeUg6CVrmT9IgzQ7yvJTnLGvLq624DZ6ihpg-kZzka9eI-M2dOvdulZ1QGo0DKy9po8t-0np9xHT553rKLk2r3lozuLf49gAxF_GGfmaNXLwpH5W5mvbRSHlGD3yLMqHSSpfXK4hmNp2Qq14hnNJ6iYfpwe8t6QJnA_efErxfKmLlu2Ns6OU5LcfJQLw0HZYpjLy3W53Kvv9phu3WB6NoSk1SkatsCeDteXrKktyuZObr2Yk9Gzmx7t1wyacO-rFBAK5HREn6Vr2-pteD11ZEUFoyoOFvKZpOv9y2pWf8ww4Z_6MrI0b8XG8xyZuDrSM6i_20KOVtYG0VRbJGpJXKQddBaHIYhYQ8YQ0UfaC_LiXsvJmbMvXe7xIy-JbXIlGYgLhtFyMaqNK2LubTP5O0gKVMl2hkaIIu9gwwrAARkWAEg66Wbey9lR1GL31ouKWWlV8vVbnArK6PrFekG70fNUzpDy2rp7XqZjbACQFZLbPrH5N_Nv7ePejmrV5uhjIKc-LwZoYyifCSVALSMyj0na4Yyd5RlyP4jkYEOvrhcMgPfLXv-eb8oathZTAaNRQmmEaI2slUxFyMx3WGyX8g4hcjQztDMypow87a-yTLg_7HGhBa-mPgzB98tUUZL5iF2KZmHBGFi2iEWory_pJe_EWsl2piXxpT54wsb_hFfyPlDK3bO3Hu3BBilFOWtJa0vBcKHmoslX29ktdgOY5gOPRnSGVqqmP4oQ9YfeTJi3Yt5P7Pu3Solo0FMXiq51qyFEbXxJ8gEhlzYGm5G5u0WkWVA-pO8nzj3ksWy39afEcSilNafUCW0_lCQy-7QdNuhud0PZHPpDzIU8QeMoW8vZv3MtndLfZ_rJxHbtpacbtfj2PUCOdtMlIj6USwCbkY_FW0fSZq9BWDeSrFZhlw_qODlxLIXMzJPz176VWFOZcUx0czERJmYEVpdGLQrjYTBflqxt3G5b8LMW-Eny5Duxwo5mvbidFzu6NrLgwluzgyYJU0eqTWtgDYVVk5GYYb1CgozatiZMumrnaEBs6J3mKGGP7JkxLsX2xeZee-WMKN0Zo4jbilLZkhZM2nuL8sWyPvTrc0Er1012dPnLTRGM_f3xxly_siToYUvw5mbhRdPbrARwmJjuch4gvAiJUIsPSrMzSiPESUeo6STwilDcls5kpz2b13GmfcoZpYD64_hDD18EWW6hW_bDpNS_rrRPeUx0Gc6jY0l3q4GyGgoHWka69RKMSWUaWe4vhEjuI-V5MD4Yxc2GvjCjFzO_Hsdi5fostxX8bIP1YIgbjLZzyNPyf61MzQwFnrHGLD-MCOXo3sv6fVxc-_lBrQoF9ZXEzbfoloqQZpKMZtJYUsdrQulOJFrZ2gGsv4jGbD-ZLGE3J8sll6cv1h6TChcpsz60m1HlLkyuYdja9tdd-PeJsLcp-NyoPzJWglZP1kr3Rp9RHdla62kmgW53hbL8zl5XknuRuun-Vo6w_UURg8YA8Yf10p07UXRglx37W1rWaTFPxwFSZkkKYginVlVEtdqi46lfRSlJFaWUVnRLKYVlrRzNCnZvHekAfWP0gU5WvcSpHml_qqFlpWVUeuJBKZMthLkSKPuUJqqf0Y3tllM4TDUczSB1lw23cfjciD_Cc4g_cfETPfubVs2RVFra9mkY7YJPji00B4J12UsmwymFZb5B9SN0Vw2_TEGzD-mZmjei-Ul5t27HVNGLUrQjctaNalmWUzowabbBzUzo02XFdmfDjf794cYkv5YKkfvXiJYwLx7t1swRQUVa8EU9Vv6KmGqcwoDUmCZNFDmPrMUgPInigXo3UsUC9zMe9W-MGu5pPssS9lOlfgkrL0RytSSAVvreI0_ZbWUznB9G3YPIEOZH6xfonsvCWV-9r1sHgLXK6tBllsoJKRk7D2NyTRIwsjSmMjYsjjEpQ5SIpl0hut7foL7yFJAgR8SybDZHwx8czcDX7pejWXBMrpejRM0Pql8yZi0uCZ0lk0IXzecUFb1jjJg_QPuLtHGN-D2kvn4bttZxrtWukz5sqGhJB7DnEnRWjFy0ge-dfuhewNjM_l3HykJQP0H3GCily_JyvSGnzaUUYH-HPtcU4ZKiMdhWjN2kCtMHZoxHPrKpDO0LJn-KEM7X5yPQz9fjGW6n2_biklJTVQLs1ZMSlUlqC9yHapKbV6ktYuKyFht3RPm3lXW3GG6z5QE4P0xkqGfL6b-zM93uwITpcrkjh_2Sy6tbn21vlUSi0GDxKAQCxLEBtJU5g8xbPfH2Th09CUKUszRd7v-WEr35DgCaXFltNRtEariUAlTGzYCmSp13I-GlGQ_14Iy99mlgN3-ZLXEbn9Mypin77ZyBdQEfqJ2lnUV-KFjjIFYcyUM-gbSddSPihSX301q9u8BZoLEf05cfUlW5sb7U5DhW05pX2QtESaPQRuHcMW2eAxaNtCU13mNPiUr087QQFlDDju4j5QUyPtjWoauvoSSdXT15UbyKCpn4IwO-1qd1GpiWJD6kMFj0CbboBUxuw9iOugu9gAzYP4JKYu2vqS8lGDruxWRQV6URWQkwcRferFLq2x3SeytJFiaTIY_zpD8x0UTnX1JNHNr-aejEXLTT2e1sluslQ_IFye4z8gVWADAXQDa-7KI5tX7Q-s0Aes0BtR4TAgJjAYl8C0PJ4Q6LT9o7WXcMzalyiSd4XpFqcJ9tqRA-h8L5ujuS8yX_Nx96aqDAvsWyMRx4bTkLMimmKrGxnBkyxobzcK9IbsA9n-jMXWBH3T33chmbP7Izd2XxgLMjKxFkw51W14jqia3NaCiKUoF0kTJCkR0i53CZmhnuH4DULh3MRZo70tAhhsAlCtm9r7bkmbdND6plGuR6RtNvmATLRVjwaTb5LFUMOciukkrJm8CTWrI7gFnUAIgMIP8P6CulJvBLwPJBOvNFsbYejmxdGBVGZaJLMNCmdmJxszekol0E2PubYwFFAA2BfQNfiD1J-ulV-ZPW2VznOxIaZXNLQ0VEeO5NQGlYTwnOeFw-suaGHPvLyuA_SdxDMl_hJhf38-1RnvblDFDntD0Q8uolqC2WC3X-jHo1FZK2q-doYXBKNy7fiJQ_zBXEtDYF6iy4OfrK4LE2lqqvLuJsSSQ-vL-LIBn4wSQaWdoSfvdOzIi8P5QXQro60sw5tbvTyvNGAmsdEwcSk8rYQbZO1oenRps10_hXiiPwPlDaSmgoS-UyQPz8_0olQs61i87-JMPBGLuZaUIZD8JY5jwAw0b3Ox8OUiw_S8pjln9rWqDLvN_MPIxWvokkgeDbZDtAWRI9kP3YkA7X6woBd3Ot615kY7HjdWMjMqNTSy5sRsaj5sQcVGGERZEyya9dS3KpDO06JUV7oXLCHQ_lJQCmvni4FJgZr5-eX9edsr7yTyKjTLa5CqXlGiFPddyMk1n2F2puLG3jO6Fywh0f0FQhnQ_QZmbly-ri1TYfWjFMno4NtjaWRlDeUVMLDnKqDIGEX9hELnevUIBmXSG6zmy6F64jMD143BcQDNfXC_dvHxp9lpNOgnjVZaTjdqGXcmaZfQnMiau6AwilIJOYTC0M1yf-vcAMiD7SSAT5nyDm5cv7QjL5aIl7UGwwpAquF5Yuhquguvdi5baGVpWS_eiZQSynwUyyPwLEsncWv0pyuTSeOexpbTaujbPouli3FIHRnO1dAdZCXQ_9CsGwck3MCffjzLtV6dZLCqWHq4JfFJ4pjSSCce3LJTuVfESqH5cKNHDF_p7AvPw3Q5fdF8mO6xSpj5Pae_nYaBTMpYTsffhlJOaC6U_xtp9fAP6-JIY5kb1i2IWBsZoxZAIUaf0KQYUe-yhT1Fxee7XJTq691yUwPIj_4r2vdDWE9zce2l_4kROwugs2Sih6YK2rllWc1pbTzbSJPDoPHOSALZ2huvnLaN700WJ9r3QOxbQvhcrScy9dzuFAppIRVnPh5L8YwSpHcR6UCcrNXUyWiAokjIxuhtuKSU15kaie9tFCRw_rpOCf29g_r3bgYxmyyVSSyljI2PLgItdn6LUWmrx-rSFiziI9bBU0jiWluz7Awzb-bHpAv17CcIcu_mpEISsTtBV_Y53FlmtQaK6O9J6dLGkBgYpYUw7Q0tC5t7ZUwLBv-G3NghCPR8kX5l973YpGdsXVRnQlxYvxmIBkdA3wxiV8CdmD0YYo7poRKFxON38TZC5t12UKOeD5Csx78UmRWbeu12pkr4mHIW1MrIknwfRQcz0AJMcxCoUvBoQb9E_xoDgR4PoQIx7YSwpMOPe7dgx-pZUiNEwGIMOMWovHXGM2OofY6Gk0kZGbkkrtneQVUjw49YSbXs3xcvNH7lJ-FNrpIksSJzkJci2lhRlchWJtj2MRxLK2A8kJZApx984woDiz5DjR9de1FcMbra9dAQW8yErjNEoWCXoxCYJzSLA1S7a4TiRNLeW7v2JFXL8SF4Q216YfQtutr19NPQzqdakYnjVrRhOoujWCpx9a3j2ADKg-lEpNqBrb4Zkv5ttL214kHVV6Aa-SiDIaCgsZfF-Gsg0KYJb6udvFiv9MQZUP-qqBPTtRV2V4GfcK44WpUyNmJLVakm-lNWIZf1P1pRDy_kp_fzaGVpyMn-UAdWPwioBnXtRWCW4OffSgk7Ego7FkakFHTOUUSrVcmWSyqbMwnA4ndb9L5dI9wcEGTb3YE7mZ9pL35KqdUdbHyI2atuRjKIEm9esSCbWXAckedE_yLCdH3MyNOwl829ujr10_i12m3-LCaVxKhktt1pzko7oMQ5nkrf_5RK1e5DCQMde1LsObpa9tLQ86mRBGFNULyjJRkguI5LR8nbAvSmLQ9Q1IKXJRzvDjYMMpfuR7ieWvcjE-ln2UkMlJOytnIxGooTCpVqct0IZu3ut1_qWTLt6Xy7HqNyP-j3o2JtjTcnNsVe0RLIiWVc99R5mRiqNJuPpZArGtDPcdCAbA-FPuhXRsBf5fje_XsqEdmPJmCmzWVCiTT6WNgsulpQJJgTKcPaW_WNM6OlHu15M-t3cetUmGWupVFVZzYSsmyosZV8qratfaTV0blXsH19A9WPCT4x6EV9u3T1UCECee6ObypAw96bq7CdsKivRpfdXuqkco3IPQqzdpDcwk163LWUh0xZ0S1klyPbQvo1K3lLSrpECu0YoxFgIylJimHaG6yFWuguqjIHmxyiGDr2YiLk59NJVKuLsmdXQT_cKCQQsXaVLoiBmtPZQbkzrvLj9VbIHfAHDj1kYuvOSzaSbPS_NlaPcdEEPLxNUFCmv1W34LQZpNzmMTL8HjAHBT3aTaM9LaDFmz7tdZw9tEET2MmFmpEyYGaGknCyiyB0lNRFF_uBJY0nSGa5nxXrAGPD7hBVDc17C7zNz3u0wRldKlPw1MEYXylHCQklXOpKwGwsl762RQHZLej39g0zh99Gal1Qq3ax5acQvkb20Vkv6YyZekmYjrNg0YUQy9ppLUigdbBHJH2QT4PdJpRKdeUnPBXPmdZsZKeWxpO4zIzSQyrZclDsoK03Y-le6rZwAwU96LogvL9JjzJd3O-6CxgJZjoC3bCSIXqjSYUYkU1u1ezHl1c5w08vlBBh-0j2GprykEdbNlbeHMd4iwS-JvqeCcPRGTkZ1QrH5jeZkgzAY7AFkAs2PdrxIkPXrxlvIHYppqigqQTbOOhFkzENzmASZuw7sBLv5EV_Y0oMEmZsTL2W4CiwmpxBk4wQrG7rSjTsRZEX1MRFk_hgDkp8QZOjESwgyNyde3lODG8MEgqyykimRIKvybgQZmc4cDkHWP8aA6CcEGRrxEoKMGfE6EmShC0FWWTNFcmukbltPQab51g-EIPMHGTL9SJARG14kyNxseHmbM3L1KQRZSWrSKQRZKc-LyCNNwyXI_EGmtPKjDS8hyNx8eEV5pxSCrEzQ7aEEWUn2hSkEGdlyDJcg8wcZSvMjQYZGvIQgY068jgQZtuekEGRlgjQ_rTTIzT00KyqJpddwCTJvkOUjpPqBICvQihcJssLNi1eNRQkEWYrOHR8hJlx9AkFWkhba4RJk_iBDqh8GxQv04kXJi8LNjJfLAaBzmpWT0X1DikI_rRWgers1MEL7JImmLMMI-4VsquoKyqQz3PB6mY-wm5-gTFDvKfzseGm_ddZFoz8WejOsqoySQGEwharhONfnvWNMEO8p0I4XZcgKNzteLr-DbKaBMUqyWVSqKt5TWDpmknhPpYn3DEMgqgeMId0PfH-BZrwZMBiFmxkvlxHrJt6TYvlMA1k3LnascbGayL67TH__IEO-H_N-9OLNcbF08-KlmoA5qvdaeT_FqCUdzK6v5lQGhUH9eHCtp7tLfmzK7lI6Q8ty6W38lo-Q8cflEr14c1wu3bx4qUpzkNsvuD52yvaS5jUTNfGnpHvQtPopQrMUlGlnaEn8_VGGlD8umGjGm-OC6ebGy3-OaNphxTLKsxHLZRNllCkjMyAGyqhKE8kKh2Of1Fwx_VGG7f3A-Rdox4uOEIWbHa86722RGJQqsxSE2YpJqTJiP2-smLRNCYuvNC-joi4pKNPOcOMoQ7l-sIQo0I8XLSEKNz9eumIWsn4PXTFjQsdiH8YjhWY8cktbzN5XzAxYfzSFKNCRF00hCjdLXvU1WStmEkhUlJvOJRrKC60Vg-6uN91wCsqkM9w4ylCzH3rKCvTlRVeIws2Yl7vuya0YVB4gkgpiCpERSWdrApHBuLZBmkL0ADBk_KGhrEBTXsKU-bnyiq_IAFgSPtjlaXe_XLwUlW0Zvipe6khAmHaGG8cYMv6Y9qM17wQh5pX1ixixuNgkvp4tlDSEyltL7r6kbS1pu2RIiWLaGW4cY8D4g9dggca8uLFkxrzbLZPiS7KWySSIqC0gBZJ0Fn0htoCwTIo9eZbSe62d4cYhBnw_bivRlhd3lcyWdyj9iiZAGMLp7n-kisLSjsEyw8MZQNgqu3GSUCAmneHGIQZkP-4p0ZcXk33my-tHXJTdqP4iheqnaoqovmFFMdWxhCCE8ccpvf3K8TeOL6D5MdlHR16kLNwMedUXlNJDZsKDXZ8qwhK7UyMTozJVpGD6W4phQPIjY4GGvNin6OfHK76klKK4CRE1EwsyLSbKdgy4TdEfYsDwY5ci8eNFiLkl-_QdqZQYbaoPCZQYt-buVqostf3krxVim8KkOTBeoBsvsmJuZryUnS-7FSpDQqGSrtShm_lbSVbqYQoS-OMLiH2kxNCLF-aSCjcrXjp9VsmKsHT6LCQIXlB8WjsFUdeabGaHO_zmDzEU7kGItUvzF25GvLyLsxNfMe4qQDbuJkBWhI9pvjK4Q6xdtqcgPrwIsV7beYjuTcoqaaruqKvk2NL71FbJIn4sq6Q_vtplewr04MW9pJsFL52lLyKQltZekh0-tihT0Tezks1F5NLmcBN9f4gBq497STTgRUrMzX-XikUUsoIirQCjeYSNMNrCb7leIsLpUCb6If6mIAasPjJiaL-LrL6b-676kqxVMgki7PpUfKxQxcco3RGJD9hwWVd_jAnMPrrvYnHSzXxXfUnWSpkEEVa5osJSJF03mH1VrXiYlSN_fAGrj5VJNN7F_go3313eXyF7CdL-iiqhv4Kus5ZQ8fa-v7-lEAasPvZXoO0udom5ue6qLyklE0uRsmabhapbf0XErcqAW3jcIRaA1ccuMTTdJc2ubqa76luyGiySMLK96a8VxkRzlAF3IvpjDFv2kRQjrruY77vZ7nItU5Q_tECmVTftAriKEg4yFaLD7aj2x5jStY-2u2T4yM13l47blupaSVV-ojXSLbuLyMxYF3eRAYyF-AMMW_aRs0DfXTJD6Wa824uzSAoxRk9QqRm_PI8-3Ok2f5QhvY-7SrTeJfPgbt676muyqLEkkDCUJ43HIcpV797fUJEyAMNP5sHRfZdoW7jZ71Lyohp1Ii9i1DMyivIo6_RQlFdEeXG4qgP-KEOdHkz7iQcvFsP9PHhptRCryRYFS6UpUrwrqZG5LNBJQTrWBDoHYpDqjzJFp4eY8KLmmJsJL33LY1mgk77lIkGhU9XWsFZM2vKhOaQORA3KH2Wo04NFcWLDS1AmZ_-n3_N1HIboOGTAjC64WC2w95e0wVA2e6YgF5P_7mkZu_cscYtZuIMMbXhR2A5teNmCSZL_D3BKRRlv8puo80i3Lm1HB9sJSocbzNxxVgDnT5ZMdOIl6T9z4t0SZ9S-LaJ9W8qimSRuR9vxiW6YgTNatSil2pKDuJ1HauaPM-D9yQYAzXgJmcHMeLfEGc_hkTxPoTNK1GC0l01VqsKgZenwG-nHHe5G0x9nyP0jnYF-vISadfPjpaRVibbJ1qpJ6YwEn0FOZ2DxIYXOYCgfLmnmjzIsACA1Sxx5scLkZsmrvqaUNdMEiVqAiHJnrOzcNNwCgD_KsACAZSb05SW1cjdfXtWFzaJm6YJreYOLdVTTsESro5YaMzuAOqY_wJD7x0I5evKSjh_dk7eVyaAIk2lZCrBCB5jqCWwtlpRI0fTtqL1AShRz6cbwBxlQ_6TjB015sXPRzZNXNNW1mjHoFFqKMxdNnANuD42Vkja1abvLgXSV-WMMiH_sXERLXtxbujnyqi_JWieTICKPSaGPprWzZHdPukGG2xzrDzFg_XFfiYa8uK108-MV35EVxZIAonIXBRbpLYTRVozJxzSl5A8x4PxxU4l2vJjt-7nx0pVS5_vpSomiGTYPS5V7CEgMHpZBdEwgOswpJXd8ReD6IduP6MQLnEV0M-JVX5DFvybBQ530DFbXozbpOSYx9DcUwyLw_EBZRDTiBU2C6ObDq74kixdLgoiaiQWZF6PtIxotNpCBcX-IAcUP7ReRuPAixNx6fOg7UhkLKjsREjgxqroR5P0kV93Q9pO_Woghv48Qg2QfaLHo5sHLlXP0SiVVgrUK2rIRmGyQypWDNF-RASj3-OMLmX3gxCI68AInFt0MeGlnTzdOrOrKiVXdOLHio-LEojvGgNwHTiyi_y5wYtHPfld8SSmcmAkRNROrOnFixUfFiflDDKh94MQimu8CJxb9vHe1d5TCiZkA6TC4ksKJFR8VJ-YPMWD2gROL6LwLnFh0M97t2gMrCsmmcWJlN04sfjScmD--gNZHTgw9d5ET87PcFV9QCidmwkPlxMpunFj8qDgxf4wBr4-cGDruIifmZrirvqQUTsyEiJqJlZ04sfhRcWLuECuB2kdOjNjtAsT83HbpO-rEiZVdObGyGycmdvD_aiGGyj0IMUj2kRNzs9rt2r2fNOQhe05048TiR8OJ-eMLaH2kxNBqNyBhoVvttvUiUm-kiOZG1jrJDi9zONxeJylEJqrtAw2iZEKdhSB27IYOVIIY-3Xkt02KlUDsB6Qs0Gy3IGGMJPxbjiGJ78laK5NAwtZKNRAZa2UHF0H6C9n8QBSYSWe4cZgBvx9IPgYpfwAHm6g77rYOVYo1ICuY0dc8TuisZseTlMpo3ae9HkTUhWGEbRjyZl907xlZ6Y4yYPg3wmQXAELP3Y1F6uaP_GZ3Vbs2KyujKOlKj-lmb7SWPtYSf7arzVMIMu0MNw4zYPk3AosbBKEbF66ZzHjXgFlb7i--pySWLEHfmgaEkuiiGLk_rRhONCWC7iwZu_ns1qMZMP0BNwBov5tjOcnNf5cOJRayEwTXZEypJ_Ug2yl6cgUaxlNKltoZbhxlKN6DBSU04M2xouTmwEthUshC6p2lO9P08vD6dBCg1PxRu28zpTPcOMpQvQfLSujBm2Ndyc-EV3xNViwboqhiRB21AWld9I6yCrV7sLCENrzI-rvZ8KpvydpjJmGEXJ-RAYXsV0_ZPs2u_tea-1cC6Y9GvJj5uxnxUq6q6OSSeiqjppIYScO_W0-nD5Py90eXQPmjB2_AjN_NhJcKgcSoMv6RBqDKCECy_ABqBVm5GGWSJZKMEmyb9V1BmHSGG8dYuwlvFEx4o58JL533QCI1pWw5zjqWLceyVietFgRSbhhmDKvc8dVuwhsFE97oZ8IrTkVaOZg6NGuSFqzB0ZIrwwiqBsDhdl74Q6zdhDcKJrzRz4SXplEZhBALYhQhesGSluWrUk3zacmwEPP8XyvE2k14o2DCG_1MeMWXZJFiSRBRV-nKEpJytaofSBusP8baTXijYMIb_Ux4xZeUUhE3IaJq81fdtPlPvfM-ilZ-f3y1m_BGwYQ3-pnw3vLAG11n5RqlzJX8lkJYuwlvFEx4o58Jr_iSUjIxCyEDG3gbxkylO8TGQOrj2K5iwhv9THjFt2SlYkkYIdenbdalukry9sggrZIDGQ33x5hgwhsVE97oZ8JLuR1c7CziNaW50L_TmkJUMxap6EBoylKpneHGMSaY8EbFhDe6mfCKb6mvPus0IX9cLEUbAQayAYhX-wNMMOGNiglv9DPhpQiTeTG6oYsJxFjXTn51oGm4Gvz-KBNMeKNiwhv9THjF12QVkJJAoqL8dNuzPW1RYgmfooyF0CylSKmd4cZRJpjwRsWEN_qZ8NKUquhEXsSoZ2SqB5hFwNLZu4lE8g_EG8kfZYIJb1RMeKOfCS8NBphUWfyF6uiXtGIWsdOKWRXSijkQE15_lAkmvFEx4Y1-Jry0GiR39dDDCzzcXjHFDm9rxaRS76UmPTYM30p_lGEfPw4lERNenLDUTXi36bCuunVYFwkzSWly69q0CBF7p0QZVUlOQZl2hgbK8r5Q9sPmxOsPzjC3Ot18ur6t3d3VvU6X9aujxc8fykwvL58wbI5eP8fDS3-6jhnTF_Xh4_31ecer6-zPFmf3tDrv0bz-20_Tn3fPUZ6pV8y9rpirV4zbXnFxdDLf_9tyMXt7cdHQ-2OSixbWRaP-NvMrFy3bLxqti4bGRQv1SYuWF1r2fkXymJV6URlFwkXH6kXlFypcdNL7RSEmmGGoz-fMzFBUbHvV2PagZixyuyR7UDMYJVx1lHxVMxo1ryr_TJWrmuGo12_YDEm9XtWMSfm233AQrmoGpV6vakalctv4W7VfNTcDU_Oq8rMqVzUDU_Oq8u9VuaoZm3q9qhmben2vZmwab3vVSVsWagam5iXlr7d5SfagZmDq9apmYGpeVc5-lauaganXq5qBqc9vOJiBKeGqeRKAgxmV3B4ULmmGpOYl5fDbekkzHvX3xcrByO-LlYOR508lyMHI73XKkWjr18keVI5Erlf1iETJVy08IlHaSy08IlHab7SQI5Hrd-sRjBK_W49glPjd3kowKjwyo8QHlYORW_wrPCJR4iX7T4ial4w3H4OiHIPc3mXsPwbBJW8-G4r9Z0OMxO5_dwYPKgegrfeg7EHNGJRte9VcuKoZhnq9qhmJmleVX2rzqlCaMCNR85JyWGi9pBmJEp4yT7ukGYlG236xWdslzUjUvKSMoNZLmpEo4Snzay9JQFuakcjtQdlVzWDU61XNYNS8qvxrMV_qD5s6-qb8vS7QT99O92bLn1ev6lLBmHwa6KcF_TTST0v6aUU_HdNPJ_TT0y5j8jF_uow_XsafL-MPmPEnzPgjZvwZM_6QGX_KnD9lbrxD_pQ5f8qcP2XOnzLnT5nzp8z5U-b8KQN_ysCfMhhQ5U8Z-FMG_pSBP2XgTxn4Uwb-lAV_yoI_ZdF4ytVP-U29nO5Pl9N1s810Pj38eTnbO35eL5dn7S7_2D1azF7N5p_Vx6tPputYcPkf947m87MI8bReHbw-a_zll02I-RBeZpcixeqGjxb79eKsA-fgaLH8-ixwPfvjX3Yvotiz6ezwf9XLnb-8XcWa43VMOzo8WjyrX67-7dHD1X-_nO4dnAev1WdfrC5ev6tny8dPv13965vZfPZmevjNyWI-PQ2XH_qdVuc_2q-_qKf7q1C27hM6a2rZfPb16vnOPz4-e7IP_3L5d3XxCFnzEeAJBnbr-cWt51dv_fHDR5t7fzxf1ouHK5A8-vsQv_9w8RDh6kOc3tmHZ3h0sjhaP8LVe3983b1_2vudFxd3XjS_fvLtD-rW48Wtx6u3_tnmzp_vHczrw8N3J68at_7smlt_0Putlxe3Xja-9WeNb_1Z_Wp2NKh7ry7uvbp67w8vh8s1Wqxw-ezRNQ_wsPcHGF88wLgRLB9djvfrL361gtQs4NzWE1xq9DzvCTVXsosk-yylO3r58ngV_JtrXBY3j_xjvXhdHyyWOz_O6sWyPjxevv_XfP9wtnew-pvD2bx-Ol2uIDk_-w5WR-Lyc_W667zOuG4-ItedvdnJRztPZvOTZT3f-Wb6eskuvDoUF4-rFw72hQO78MH08MX1Txs2Fw3GRUv7oiW76PUXLDcXLKzXes33m9Ev-N1P9Wxz2Z1_e1Uvpvv1v9PXe-lrjsoNlHgH_124hZN52038QDeIUgZX_T4vyD2czOtVvlgf7x0s3v9zfoqy_enP65OfxtzTPvO_ri77U12_3l__8v6a3cvvhXvFvXivvLduQoE7Pb0S_T1cvp8vvv2efSUni50vpidvlx8-OV5HEXpP_1h9-0dv1gn8emLhaJ0_j9YXPft0cv5plhWjX9Luf31n9Fd1-fbX97V-fTV7iEv_1vJlsut__-jxN989evz80en7ntfLd68W05ez1w_XQXfzpvMrYfjrPz178ulX56F59cF_q8r1_55_8vnR3snx-uPR6f-cf_xkFV721x9_9nD9v5vQfjj98A9XT_PZdPH6ySpE2_9ycaGrZzz_54sLXr2P83_GC6-_g9NXsILpp4drtC8P3pyPqbx8Odt7Pju9ncP65fKL6Xx_9erWv8v688Oj6Xor9E399-UVKuTvu5_cz04F5VYv4P5kPbH202x_ebCmwlYfHtSzVwfLNYJWV5gtD9fn_q6evf_PerHz-fRg8fZwOv9k56f1J6ubX67Ovs5n__52dYNv6vlyZ3pyvLN_tHf8-zUCjuvF_ZcfDrpfL17VL-brD3_3Zv-T05PdX_3-9nculstVpP9pVu8c1Ksvaeffvr5486ulIK_uZ9n9rPz3ezvz1W9kf_Vn54vD6rvZ-Wq1yK7-3xUEV7_koxf1_Hc7X65-2PXFLf94tP6Xw-mr_7Hz5WqT-W62fP_P5empXi2OXuy8qt8u3v_r5fJ3u2fDHq9OV-qH51j6_PR_PjzvxacXr_ASM3U6gXH631e-9NNPLvaRp__1h9Ul3l4mD8-AfD7vcfknuDk69eCwOfhsE5V0dLE5-nT3knRwvHzp1IPLzcGfpR5bXbrws9SDx5uDH6a_q8mld_VIP_qHy394BTfne5fl6pc9XezvXjnBejSMzL98eb4q7tqXezlb_eRWUeeMWzn7rw13skLxL_8f)
- [Reisezeitoptimum](https://openrailassociation.github.io/netzgrafik-editor-frontend/#netzgrafik=7X1dbxxXluRfIbgvM1ipuzLz3swq75Mly221Lbcgue1eN4xGiUxJtaKKmmLRbqvhv7HAAgvMS_-Geeo3Yf_XVpEii8yIw4xbebKUsjmDAcYl5ldl1Lnnxjkn4h_78-PD-mT_k7_-Y392uP_J6M7-s3q5mNXPTt6czl8tv56-rvc_2f_ui3v7d_afnx4dXXwwq-d7Xzx7vvr0zfHJbDk7nv9l_5OiCmHzwf_c_-Ruefbfi-X6Cj_c2V8upvPzf3z_wcHxfF4fXPlgUZ8cny4O6oerm8lWx9aLxfH81XS-rOerD0ZXj_hmtr6VeHbW2XxxOr8_XdYvjhc_fzE9WtZv69nZMf_Yv_zPh4-_Xf_3y4v_Xt3wndXz_239wf4nz6dHJ_UvdzZ__mnjj_Ob_vheyh_fb_xxdtMff5byx3-eH5x_CbO39WHjwNGVA5eL0_qX1YEnP79-vXrfP3_699nqBcxXL_jO_k_TxXw2f3H530fTZ_XRw8OzF_TLnXOcZAZOHj0gOHlUzw6PVmdsgCUvckew5LdgGSpYcgMs37Gg8l19smzGlTyWo2tQCeNRB6gUt1AZKlQKDpVvHzbiyudHpy9eTp-v8bICzXW0hNGkdAws4RYtQ0VL4Gh5-s3j62h5uvzd3uN3_7W6B5K0QHDpBpd4C5ehwiVyuHz66Ol1uHz6-mRZL5fNuJLnlWfCUt4CZahAKY248u2nGFe-nR7V8-WsgZVsMvbcCVW3WBkqViqOla--vw6Vr2bzt7j2ZKVrqjK-hclQYTI29kAPvmrsgeqjE4KTMBo74mRyi5Oh4mRi5CjffNPIUZbL-XT-4u7j04OXL-vZ6wZestwzp13D4xYwwwRMZlC2T-_9oZGsTI_ePjtdvMDoUo1cWdtb2na4YDF423sPG1uge7OTg5fHz09W_9fcBjXRMsnHXdByy9sOFy0Gcfv06beN0HLwcnW-t9ODl3fPtkTrO7kRM1k27hRibhnc4YLGoHC__7QRYr6vj472pq_3ntZ1g7_NSlew3BK4wwWLxeA-ftiIMG9my-X06O6j2dHRyfLdP5fLeoHIgTBTTfIuyLnlcoeLHIPM_e7d_37S2FG_-6_FiyPMekeuQeaWzR0uVAw698s_f34dKV-ePj9Z1k0q13UjfUvkDhcmBpP7xwdfX4fJH-v5s1Wqex0ld_Px2DWg3HK5w0WKQeY-vPfldaQ8nM9Pni1OD17h6nM3Vr5Z7i2nO1y8GKTuvSeNyHJvUa_e1-L49-__nzbIlN065m5Z3cFCJjdY3a8-bUDmq-n8sD54dff76euTBlzGpSvpkt_yusOFi8XrfvXnRoQ5Oj2s528bSMmymLtC5ZbUHS5UDFL382Yl-vP66PDVbAGJbhYqX7DckrnDBYtB5t578gAylxckrjShUnSh4_JbIne4QDGI3Ht_vt8AyunBy5O9p39oIqUqXfm4_Ja6HS5WLOq2uR1at_bXi72v69OT5fRwSebNmiNE3WrR-S2JO1zQGCTuo3f_t8H3P3r3r8Xbt6cnBy-Ppo2Rs3wSPHsX8ls2d7h4Mdjce08eNTOX04NXv3902iBb8qIoPaFyS-cOFyoGnfvVgz81uJb6-BmdIBqFsSdWbqnc4WLFoHKfNnfPT-ujt8vVNVv6_bshpbhlcAeLlMJgcP_wpDEZ8ofFlEyGwPqThdBp5vmWvR0uVAz29unjRoPC0zez-uh5fXR49-nqNb37z5bstitkblnc4ULG0lR42pgTWcsprJta6sXr6eJVW4zp1i9X3DK5wwWMweR-2awQfbnaNdfz56cLwrdAotsVMLeM7nABYzC63z5sZLrfzo6OpgcvydDiKPqGl1tOd7hoMTjdL5uFoi8XdbNRAQU43je6bIuTWxp3uDixpBX-3KDlnp6uLrCYnrbOy1edQsotgztcqJgMbmP67N7_-z_1wdH0xzYtwvGo027olsEdLlQMBvfek68Y2f_V6gZeThtDZ3n0VOIobjnc4aLF4HC_ftDYCq0Lz7P60JhSbALm_djitipzt1TuYAETDCr3iwcNiYUv6hc_1yerix439DhCdBXGDbdk7nDBYpC5j5vzz4-nJyfTU0nrp1OOG25p3OGB5YfN1_108-YuNbjP397Xx4cXkpLnHzxeYeDh-V8sp4sX9fLiL8LFBxd_kV0c8vT9nZ3f68WfNT89_9vP6jfTxfJ0Ua-feHkGi_dQOakPTpezH-tzrORx9enR8cGrzTd3foJPF4vZj9OjzeGRHV7g4ed3Ra6fs-NHOT8eLz9mdz8Zw-GL6Y_10fk_Xxwb2LHh8tCzN7_6pU8PXq1e9OE3W59hfvr6Wb340_Ony-M3J2c6YRfAeP-mr_6W19B4Ux_Mns8OvrkOn88X9X-c1vODn9d_1gTgNd3u69gKTWzlTWzlTWwVTtgq6bstVWgF-m6DDK2MgiMiODi2AoVmQGgSZBT00csEbGlnaGAr7xdbeRNbeRNboTVuRa-4VZHvZ_2hhK1QsKPLQsYWvXoOl7fCFrt8xKsPFlmZM7KK1qhVNpEVm8iqnJC1LtbD9zPJRGSt-4fg6PFEBlZgVw9wdQNYGbt6VuDlB7seeiMrNJG1XhWuQ2vchNY6jFzH1sQJW_ztliq46OsNEx1dLFs7s1qQ0KUeTaDBgTlJAJd2hpvDVu4MrgjgqprgyiCVzyByZXIyf_YV37Qq0jekwitSeFUJwYstLaGEjM-KXmxZDBNpXcxYtpblKQCjOUFxM8BG_QKsBIDBVjGDfD4rAWAko38PpWSERfqOYpfEKyQkXgXbFYRo7ApweWa3H0dw-xRiLP5lowSIsd9XSwTL-gVY1QTYCPAFOX0G8CJJ_ZbwyummD96ugS4KjrzSt4w0e8tLIwJqyV8uZV8UlwnQUo6_GVqFM7TGELsAWpDU57g2krTewFZbXs9CTwGRx8rrKZlQGmQCuzwFthH4cGlmG86I-02CjJaflIAtGjTzD4uuSRNdwEVkmNcDuEhev2XgKujikGUqkcoOL0c6j1owfMZKJbsiyxyzrMCNJ8MHOzjPUhDGsre8mb3dnHsFbyYVaHoIYDkk96MmxHKS228JMcoard6RGsIo8XPWiadijIE0Vur2kZL1q_uX2Pqu6yN79hbOq298AVUPuVcOuX0xBoD55fb8_QR4P9YSyRaaWOrZF1_kCpVVpQt8llXS_lFb426MYezuN5Twh8EYUPYF0F85kvYYxfwyfPktWSRFEkjYDdATYOkgbaVEgphuIelPLIVjzWm9trkJ3THKgL4vgAfLIddHkHkx-JEuFoXKUbCjS0IRmHVHhpAYVQ4_sE1kJCUEtkrSEJyS62tnuBlf0RtfQOLjStme7OdeJL6Yqick-jHoiT5_QYVKgNE8CGvyDFxKCtVvCuYOLCTwm8AqIMXHdgmvXhy2OJQjNf2KbA8VC6OVRk7vcQdrpV_0d1FI5SFt_9f3DtIdXkDfBwhchZDiF34pfsG-phJBYqX4dGUt9bWR5l5Bzr3o3UepJUdLnG4sEEnJ280QK70hBgQ-JvgFJPiQehV--b36jgyEJQGElSBpFMyNKIgAp0FMq3Fzijgpud-GaO0bYcDjYwyD3B6Sr0Kn8bdiWsuJmn_RtxRxlbVrRLR5a6Qy-ZSFO5t67D8D26JI1De6gMfHDAxSe8zAdB6_rUhEczBsKLbARbd-I2Prt5MGnSrfVQYmVQF2C68cOHzMwAJk-JiBBT8Wn2ZgQV4f6RIx7piBjbtlYGci0B9LBlZ5QwxofMzAAiT5kIEFvxxffUcJGZgJEDUDG3fLwCKphA42A3NHGJD4GMPam3SCI4UvEgUpGdi4awY27paBxewjycDc0QXkPWRgAft0AF1-bTo0P886ZWDjjhlY1SkDY-zuYDMwd3gBdw-loQAJfgEdrMGLvKf0ecjUDkOVPrfQRcGNFfYesi_afRFT1kbtDA14hevwGnvDCxl8WBwjtuDD6hi9OHyWPVU4GGZx-HRlIx3wZu2RnoCMlhm1R3r7pdRnGOjeNSW9185wc5_hxBtg2IIP62PEFnxYIKPXUC0tD1fYomwgjBanx1ZxWm3SGetNOnR51UY8WOjOUorb2hl2DDBg8DdNO5fgwfQeB2u9JmtZilqN5eYJyk9g74WNL4oQ0sTF8aXuXlluTysXKQmYdoabZ9Tc8YV9-DBcGyHBLxBfXt05dEA2qPGLtl9VlR6_6O6zklMwSt-NRQKMzgA0J8xuzPClM9yc4bsDDCh8zMDau3OiW4JPJ8zk9sKu7BeFBxGNSGiRDqSLfxgTRA1kZd6CE0V7C36J_TkwQ1R6JfdidSah82uc0PlFhQnGmdpXSIfT4kjqK2wZbFMil3SGXeMLuPvNfvISPKiXA-xE6ZXcq-_ImvBIQog6wF3pA9y0N5EM57LNHx0sTglg2hl2DTEUzSkBYpDe56BAUboJ54jvyIBYGkLY9en-lUiUGAwFrbCjxAGNYtKERt8zHv4QAwY_B461xAwfSpClV4ZPh_wjbvItioKSUAkTHhQjlVUD0FRWykxaKD-QPFPvEAMWv4Akv0QaH7L8Us7y22qQdBtX5mqZiPfBTvRmabrNKGWild49mSbvhWctGMCLllws9A0xYPJxiKhqn7etvHJ93q1Sqsk-fUuR9GKZ2T7PZgwiTesTKnI8nNFYdAIqadpWOkNLEHMXmQMqH2JYhUw-AMwr16eF7gKnoa1CN60FWkyDqqAYZCKfLvIFEbQYJlXhDi6k8QFc7eqYlVeWT_dCRVBZfK7ylMDi00JiGKngomXMQpzk7t4EJp1h1wADHh9o_EoQyfTK8SlCikrWAaMASxmypWmyJWaB16dtICOJqRgIGeYOMODxgQurIMUHKqxyk8oU35AVwZLwwRJ8ujzL6tF0dSZNsL2IBHj0Sbvja9N5fwU81_E1hvweeLCxW36vvSCrDJmEDnWBLOQ-fC6ViVJAFF9cwSIFX9IZdo0vIPNh_ziG9B4mPcZe6b2aQqUskCSBs_ePXO5OJSgo0xm0RgoHLVbpDLsGGFD5KCUNKf4EAOaV4qtvyGLAkvChEvkFoUkTiHwihT2gTrDeAQZE_gQAhqO2QIGNe-XxiVhvCo9fWEJL6pxJLuvNyXoWjGSlP66UUpF2hl0jTODxxzhvi1mYW5ZPJce7dbOWCQVvLgZWqWmYPAvOWHgWgoqUIKadoQVi3orSAXh8rEZOsGkHErGJmyi--pKshTIJIuz6dN5MbqqgC3XMtFSfhcAkyXKXVN8dY8Dk55CKTbBvB3KxiT5020bm064Keayos64OXW2ibEhEt5NRdCSSqok3xjG6mU6kK9wxBoR-DtnYBNJ9dI5x69uhEMF6YMp-MpJ6oIkwypeosnORDs5FaeY2G9EYNEpiLMRzNGc_sr5Rht35kJBNIOfHQCan_G2LJY33BfbXWzCjvTPY3Z80fmvqoIsONlrrjoP_FbdnShr_yLyF8gPQ-hjGIOPHbMxNYYdu-3MVX3wGlRh-JnW4xnGnDtdA1De3NhjqnRbzBlgEXh9ysWzUTuyfxWKflZK6UBXwiq0QRlO5sS5j3lEmnx4eiKXucIkxd4i1U_vZCPJ9tMEaufXudBRxolEswUxGTQYt7pXWJsh2o58o5mC05g8xIPehOpmNIN1Hu6KR2xguDQMYRSxmjAahBGNuVUTdysRoMqUhjB2bpfSHaWfYNcKA3UcvvxGk-mj8PvKi9-kyiZmQlYkl6ZCr42xxN-NsgxjE9UcYsPvQIpaNBFeskRe731EoLE2QXOUsrExO4ywi5pEUYezYPGUORDvDzVoV_ghrF8zP0PEWKpSZ7njbtkrSTEpvoqYASZgC4UW-LmIo8aNpoXYHV3t_foZutwWCy9HtVuTFra0kpZRSTCM7ut3SqoAm5_Rr3UqiYD4uksTzFvOwBNfbreYlcxVltNuzRMXExFQfPZ0TUv1IOtX60Tz0SMS8DbGioLmTofstqoZlzP7WLdmPoVuyP0mw9qPJPrEX5RCjVQUt1y_poGZKrq-doWVc0h1iKJyPDrjEAhezfWaCux3vSms3crZPCY9I_IPSenlkYz8aSUqMwgMixZrpvjfIStTfwXwfTXCxJTFjNrhbdvOwUFTqFvGq-HNPKT-9e-KROpzB795BhgL6uFgSJ1xM_JkV7nZdiVRIGUVGrISMSpxM9CI4TQgrbLy1ipRq4-1wBCzKBsi8rdhKNMItEGSowwOF8IxZ4W7ZaiG-JmtzmQQS9fqlvF5Sn4dQaiNutAKVJck9ZbSUn4UWpI37Rhqq8WA9HN1wscc6Y364W_IYfJgSlx0roFE5h0xvHqOplWzYQInYQGY5hzuL5I4yoPqxyzpDU1yUrsuYLe6WKFPfk5WapYBEnXiLsnIwb9PWrHFppaJISs2kM-waZdjLj1Vx4pCLZXHmkbslytT3ZKEsCSUd2DorOaO3r3XC8i1yCsy0M-waZtjOj6VxNMpFKsPRKJeSqhEHvK3kjPJd2OZoJ2c0u7IEyjQjhziWtgAD0bdwR1m7Qk8mWOVmjl65tGE4juXpN0oIoBOqzWWITTpGWqaSwsMsX7rjq90oNxOccjNmlbvdgDgdD-zGlK3Qr1NltMNndYZOLT5FLtH-AwCYt5lpiZQ_AgxTfpKMufX30GERrOpY3Rfs_a5isE6UURaBqRwaEYyKbJA2WrbGsV9XnlIf186wY5BVQPmTXAwtc8nGknnmbkeUUcq9iLLSBQeJnvHTQJjLA7zckUIb4OU9aEmOk3x8OY3zd0cZCu_jxhJdcwlJluCb29ZK1s0ZkDa75KSyk1S-zHJZkJPWL4PWTeaQ8m-jjN47zFB8H1ky9M5FafSMuedul5TRnFsW5qSqwCuQ6FQsVQTI5QlLuuUg9qiM4uKrbQpJJp1h1ysmEP6oqZKhhW6BzT4JJrpb0RcFGgml0BdZlsBfUJxnmaXwKcpTESfMfgZI6JKfKMLvbaVboXgPtvwQM10slDM33e0WTf6LxNZBawdAV82M6LCabCyVuhxZPbbIoVCerZCqmHTFLpprnnutvLlquuMMlfixVo6mumgZmOmuuq3xTJy7tuIZ_T2PEmxraKfqCqgqIUtbb0LUxpXYjyxPiWdbbTV7xxnQ_qTxh3jrEpy5bQK6St7xaITzKGm92NnIqrV7zl0OpBnbHWbI-xOYYcc_5me6xW5bOKM9hFidsTplKaMxIoxCUjv2RCZmVRd71kzNFftS2rEdTHb9QYYd_5iboc0uacdmPrvbbgLEGXBr0WRL1iSBnaXJ4UQeIaeLVtR6ZYfhFe4PMywBYA2AuO0iocH8dl0bMjC3SmnImCQIEdNwOCZbRT2YlSPNiouLyCegTOvp3jHKxlADCIgyNN7FXlk3413KT5ZYCbQgRrsxEkzD-5BXLDU7G966mRLJtDO0ZGVjb4xBBQC7ZNF6F_l_N-td9R1Zi2USQjooiKZ0L5ZE12w400u9QwzYfyT_0XoXC5lu1rvcs3LcybMyZgYD0UEI2aIw6LzAROopo6lkAsCU43cNL-D9sYSJtrvYjeFmu6u-H4uLTUIHuT5luLCZzSIuqGkvkQMaTrbfO8KA8MdWDHTdRXpMd91tK5GL78hAWBJAVO3O0M2dvtK0OweiGOWOMKD6kRpD010kLXTX3VbOgvrLdxPvJINO9hpJN2QBOBOr75r-QjRXmw9E8_eOMaD5cTOJvrvIWDDj3W37rsXRyRSWPySQ_LJ7mwEydv1Kcw8fQF-sO8BQ0gcbMNB8lzSTDdp-t0po8qGOCqUlk615SxdEF62forh0hhaQTbxBBgQ_aSVDA14yQO5mwUv3gwWOCFn5vrgbtaMYPQH2GFlRjJKnI21-nHaxpQzCaWfYNciA3iez42jCi8Y2mW7Du9VaGWT3JC4ykOCeRItIZbciUghS0s8tClNqlVqBoKVW6Y2yCbb4gyVEhla8pFbJzHi3LSLRzSEWGy1ujGpPJYhH0QpBUAviqgwpQ9mYPfk4hRzTztCiuOKOMiD4SakSDXlJ2wWz5N2uu4fWw3FvZ7Vd0GnNoiN_EfNO_EUkYqD9MGQeAmXuIAOKn7RdoClvhi2xui1vK4PxgY26uPG0rOYp25_0MkbiIoPhjjJg-jcSwxsAYXMPcv3MmnfLRkUKE2z0s9IymhZ1FfQMsno_reej7StdL9mtj1NC2Zg2jLSFst7TMmD7M6T70Zw3QxrDzZ2X6z5VnUJZsEZAOuxwrdxf3eEOtybuDjIU8EcaA-15M6QxdH_ebUwiSlSxSMn8iwQRDDoBUlSy0golY7X-Md4unmI5qJ1h1yDDxn4kZIk_L0YyZtDr13pRdGy9sDDSwafCimSURtD42A9jM97I_NdlNV-MoT0vCWSKoKebQ6_4kqzdZRJCdtSjyGpSW5uE920z7o8x5PyRjkV3XkLHMn_e7fL-roNwXXeXHSWj6OGYUPbExjo0W_uDDDl_ZGPRoZeslW5dPqLCubVWUoTobWQ5FRVC8e2UQctYSVvLMxNRUhVKkosVz9GyvXTH2ZkHb1tWlqNRbwG0f-7m1EtFQwp5Do5rBHSdHMnlyRH6OyELbi9a_lsFswbpv_6pOYMMxfyBKsvRqhfTslz36m2tYNIlEzUGLKqMdh1OEhwjGEqJ2a6xZKo-m5SCoFXuJGHizFDxa8nNsobO-joPdoYaivtAdpajZS_uMnPm2btddqaa5lrZGUVKAimr6tkZUKPlMc2zt3NDRvcO_x4ghlr-sMnM0bMX9aNyN9NeulGKOLltIYxKaibM9HK2zBpC0diyqFGyw-gs6wFlAvGfE99eKGLmunFv65op4sRaM_mU_-4GLjuo-mjVoRvrS1KFqm0D4O18ecWa3i5j5ujeix0ZObPv3ZLOEFknK5wldVT0UCynh5PcjgUjGklTtppcfrclMesfZtjvDz0ZOfr4YntZzox8t2vHFgeH-iqWU-ZKZjRo31EQGY1BGBP2ADIU9YHuspzY-GJmxmx8_eh_7JlPof-D1Uzdw0yJuuAyKoJGwZSpEu0MDZDF3kGG_D8BGfL_ZMF00_QXJfEtxoyuGJMEWxIqWEisuBKaywqtG9tB1VM6Q8t66W1_mY2wAEDWS2z6x_TfzcmXrpeF7BZN18uiShD1pMQukbI2sn--zdP8L6Wcyj0ra8Yyd5RlyP4jlYFWvrheMidfz57_HLsADZipIwN2pYnSbSqVQaX5mT0K2yEyhI5TqAztDM20rAkzbw-cLAP-H2tM6OWLqT-z8t0SZTR9LlB51UAZbS8r9fYyyt8XpGvfWDFFSriHUV-qKJTGlfnjCxv-EV_I-UMnds5sfLcEGF1tSlnMk0ahqLeWUa6tkDuxKSMbRP277i0Z0hlaqpj-KEPeH5ky4uGLiT_z8N0qJesIMtWCxlwq1YlwoymDtl-SefThZmTethFZBrQ_yfuJhS9ZLN3yft5ToLZiU-2UgpiD9FQppyQCUc4e7ubSH2So5Q8YQwNfzPqZf--W43E3d6y3Ef43D1S3xzEG0VxV9-FhTIpiLRdWxH0kefYWgHlLxWYZsv0gg5cT717MyDzNe-lXhTmVxV-o_EE_cYwrhaE6UU-d2NvY3Tdh5i3xk2XI92ONHN17cTgud7Tv5XJbuDnrqdtHFRmyEn8KM9Koy0BCnTtTBn21MzRgFnqHGcr4I0tGTHyxfZG5-G4JM0qa5ziRbcFM5dzNDSZd9XDJtthYdX-6tavgjasmYzHyFhqjmfv74ww5f-TJ0MuX4czNyqtj8t9dFK-H0hJTfmRMFzu2bDbsuJuSnHVwXcWZ9yBmlgPrj-EMzXwRZbqXbxvIKOWvO95TuggNp9PYWGLyaoCMQnSkiaxTe9eUUKad4eZOjMJ9rCQHxh-7sNHJF0bkcmbku12HLC0eItdlLZd0qmOkJ_90xSmIEr-xx6TLtahSzH4eeUr2r52hgbGid4wB6w8jcjna-JJmHzcbX-57KTf6U6nfwhqjZCCnRa3MqH1qMsVhJOVkJa0LpViSa2doBrL-Ixmw_mSxhNyfLJZenL9KaFqkP_uWE9RX6FodZUF_ea3e2n_X3cG3CTH38bgcOH-yWELaTxZLN4UfsVHeWizVcY6kpD-SJgr_pN-h_1o6w80cRg8YA8ofF0t070XRglx3791Gq4x0yVtJvyioZwcycWdr8bFUoIgUDWhViJeF0ipL2jmanGzeO9KA-0fpghwNfAnSem30J_MgKY2LzCEkCWnRqoCKSCOHU5RQic-YwmKo52girbluuo_I5UD_E6DBBgBTM93Bt60Pm7rFIXlu9WHTbvuEChPFOTboWpVyinPCggynHaO5bPpDDKh_TM3QwBfrS8y_1y_7rzpl_2yYOy37x0mDlOy_-qiyf3-IIeuPtXJ07yWKBcy9dzseg_4W8TWltGAXKZZeSfPoYm2JGLsOR4Jl0kCZ-9RSAZw_ES1A914iWuBm36uWdvqqYNICJmlxNVZLukcmkgdsraNPnhLKtDPc3IfdA8hQ5wcLmOjfS0KZm4EvHdvHmSFruaTzFMTc1GQy6NC_3ufPXvNY8-_lFi0pQ77aGW5u-incZ5YKVPghkQy7_cHCN3ez8KXr1bhb_XKM6i0mymjdYUx6XI0NJjt8QuQfhxPKqt5RBrR_gZtLNPItcHfp5uRLjSBl97g0FagdjV-e7YuE1F_qPnTvX2ym_u4TJQUQ_wVuL9HLl-Rkbsw_S4rOdh_bN2IXCZ3YlNUt5EhGOeWcVFD76SqTztCyXvqDDN18cToO7XwxkOl2vm3LJXVgCCrI6G-5IjJOJsgooVqpfGxkh1eZxMdqHWHuPWXN7aX7REkBpD8GMrTzxbyf2flut1hSM1-534f6E-Jgnd1RRiEWVYhRhFbEuG64LWX-EMNmf5yMQ0NfoiDFDH23646lSqo5RhKL8KfNEAmJP31ToTBw6tvs311DSnKfa4GZ--hSgc3-ZLnEZn9Mypil77bN_mJek1LBJPYAdvdiUmea6MajhTMHGSmqCNIyVBJ7x5mg8J8TV1-Sl7nR_hRlsrEXBUm0BtzY9VlIidY8Ol6fDuhpYmWUzY0peZl2hgbKGnLYhftISUDaHxMzdPUljKynqy9l3nM1_6eyjVYntZoahkqFGbWSKIjhaz-DmA7Ciz3ADIh_wsmirS-pLiXY-rbBTH1RFmGWBJMOXZTWHkCdfOpFFHsrCZYml-GPM-T-cdFEZ18SzdxafrqplXXeAXzAUvmAfHEK9xm5gPw_bgPQ3ZdFNDeVT0rA5526ywprr6i6FeZErsdIz2iZR6uXU5AnOUhLZ7hZUSq4z5YE5P-xXo7mvsR8yc3cl8-pyb2yfE4txUGagjx2MV8iglgDki1rbDSDez92AP5_ozF1iR80993IZmz-yM3cl8YCeb6E7h8C1g_sjSY7HgOpxf9TkGmVTLpHzlPYDO0MN28AgnsTY0BzXwIy3ACgXDEz991yA9BR45NKuYZM32jyBdsyPdRgTtyJKc5oWpq0YnIbvaR-7B5wBkUAAjPI_wvUlXLz92UgmeDwv4Uxtl5OrP4wVbpsImuX0WbVSZCY2Q_kId3EmHsXY4AKwKaEvsEPpP5kvXSz9-qhKyO3ZDpFjOfd5kpykhMOp72siTH39rIA7D-JY0j-I8R0oZ9Wuox9T2pGplLvZhjjgkzyxC9tKJEaMrgnWUpDhnSGFgIjuLf9RGD-YaqkQF9fYMoKP1tfSjXlQDVZO0uVdjchJl6_D9r_ZnVThSeTztCS9bu3ZESg_aG4VKCtL8GYV9ePWqe2MEYPt3zfZFE8y69J1LEdSRzZMNp-gnudPALlD5WlAv18oUpeMDvf7TrL6HwXtv9ZvRj08EmCHHa38mUHe_KBQMy9qhSB6ydhDPN9YGELPz9fChJsmLF2lfRwq8FV7dBl9g9GVYnGsYkUx4bRIdsDyJDrh_bFAv18saBU6H6-2wxgjlFmx9pWUu4iYQCT8uVj2QGTqp1NiNoZwwhVakjpXtTO0CJXFtzrlhHYfqgoFejmi2NLBXPz3Y7sp1s7ecyXymkXeUJFqYeypZaSaSrD7jrFja1ldC9bRiD7AwEZkv0EZG4SP1QWo5uYVJWQ-EcqbEH6KDjIWCSriGACgwhl11JYWO0MNzNk0b1sGYHpx9m4Ar18cbl0s_KlyWuFw-DWckknUoiBQ9JsXIXqoimzcWNtypeWovIUAkM7w82Zfw8gA6qfBDJhyLdws_Klveqyky8NQ8EKQ6qjV7AGODUrnICFin5KltoZWlZL95JlBKqfBTJI_AOJZG6N_hRlcmGcMqkh6ChLq6xLbH9A54sB9V80V0t3kJXA9kO3YiH4-BbMx9eP7c_LTmz_2aSL2uIjzrJYWT89nMyysDYwBs-UNjLh-JaF0r0mXgLTjwslOvhCd0_BHHy3wxedtZetL2l3S57S3M_DwC6ECj5QNam5UPpjrN3Ft0AXXxLD3Jh-uvXfneBKH639msOSYvLcr0l0dG-5KIHlR_4V3Xuhq6dwM-9VW7es_SQ7PBtZAtYqaTKRreJoCJyQJZZNS3L17gSIaWe4ed4yunddlGjfC71jBdr3YimJufduqVFAJVsxlbKoMapthnsFOxOjGnqZ0Ruk-V6WpFmbZVI0lUrKxW52lpXmRqJ738VGuM5eKQX_3oL5924HMpovl0gupYyNjC0DLnUMbzxS10o6hldqusRd10oax9LSfX-AYTs_dl2gfy9BmGM3PxWCkNUJuvqq0pJ8QVSfjIRfFc5mCGH3niThr52hJSNzb-0pgeLfMFwbBKGiD9KvzL53u5Sf7Ywq2Yicdh6QYqEZxqhzTqnWKulcVYUO1wPq5m-CzL3vokQ9H6RfiXkvdiky897tipX0NeEorJWRUZAQkt1CGbUjITMfHGRUmkx0I_kwzEX_GAOKHw2iC2LcC2NJBTPu3W5zSd-SCjEaBmOCba9quWNtLakViTYy8oHEYnsHWYUUP24t0bZ3U77c_FGvCv7VpFMDWUxo7aGtRVGuI9HGh_FIQhn7gaQEMuX4nSMMSP4MWX507UWFxcLNtpf202M-ZIUxGgWrBKXYJKlZzQiRtdEOx4ikubV0b1CskOVH8oLY9sLsW-Fm29tHRz8Ta00qh1fdyuEkim4twdm3iGcPIAOuH7ViC3TtzZDtd7PtpS0Psq6K7M1mYoxuTcnWkGOMBjJNiuADNfQ3y5X-GAOqH3VVCrTtRV2Vws-3V5wtShkbMUWr1aJ8aY0Ba0V5pv_J2nJoQT-loV87Q0tO5o8yoPpRWKVA414UVincjHu5TSUWdCyOTC3omKGMUqkTuS5O2Q-J6v9Avdb9L5dI9xcIMmzvwZzMzbOXhoJuvl0xwbeLtq9FbF-zIplYcx2Q5EX_IMOGfszJ0K6XDMC5-fXSAbSIA2gppfGYUBqnktFyszUn6chg03BGeftfLlG7BykMNOxFvevCzbGXlpZHKsb4Ypcie0FJNkJyGZGMlrcL3JuyOMQ74FIimXSGnYMMpfuR7ieOvcjE-jn2UkslJOytnIxGooTCpVqct0IZu3ut2_oD2Xb1vlyOUbkfBXzQsDfHmpKbYa9oimRFsq566j1MjVQaTcbTyRSMaWfYdSAbA-FPuhXRrxf5fje7XsqEdmPJQgJLxo1qLHEWzeemIgTKcPaW_WNM6OpHt15M-t3MetUmGWupVFVZzYSsmyosZV8qTX1YaTV0blXsH19A9WPCT3x6EV9u3T1UCkCefKObyiJh8k3V2U_YVFZEwew3tKkco3QPQqzdpbdwc-mlND-2YBkIo4uUpRgsa23gXFTK2EggWhsMH-zYLCWEaWe4GWGlu6LKGFh-DGJo0Yt5mJtFr7ohtPr56XbU0txRreDKSScruDj6SBbJHvAFBD8mYWjPS_aSbv68dGAj4sCGBTDKqk10CYIkg19tLxsLrVI5iES_B4wBv082k-jPS1gx5s-7XWMP_S2iYo61nRRZKQtjDOKlPJNEtVwigTiLQbQxMmkqSTrDzaRYDxgDep-QYmjOS-h9Zs67HcboSolalwbG6EJpCW12mO60FkoaR4ko9nAEe_oHmULvozMvKVS6OfOqPRPWasnZx4RyuH-hstRUoYZRQ_IH2QTofVKoRGNe0nLBjHn9CpUyb9G5UJk2DaDZpZaaXeqvdVs5AX6ftFwQW15kx5gt73Ygo7EA-SVrZIS7bCcUKil1ItcpKfWRSdxFd09e7Qy7Xi4nQPCT5jH05CV9sG6mvLTaVskdirRQaRH0ajGeqSAaORktUJDVdjj6dv2DTGD50Y0XCTI_M15RKDOFIBvjnHkaQTYmvdIJBFkIHwtB5i4EO8FmfsQXdvQgQeZnxEs1OlH9K4UgGxP1rxSCrBp3IshYs8dwCTJ_jAHJTwgyNOIlBJmbEW9HTRWaDVnJlEiQVUQTJYUg00R7PhBB1j_GgOgnBBn68BKCjPnwOhJkstkzrUfnHQmyUp4WkQcBhkuQ-YMMmX4kyIgLLxJkbi68lCCLKK6fQpCVKfMilDvZRSf_QAgyf5ApnfzowksIMj8bXv9O_jJhWoQSZKXltyQSZKR9drgEmT_IUJsfCTL04SUEGTPidSTIZAUySpCVFlUvEmSl3NxDE8qSiB4PlyDzBlk-QqofCLKAVrxIkAU3L15KkJXYRJpAkJWjjgRZlG1SKfdSEj_z4RJk_iBDqh_mxAN68aLiRfAz46ULzlht5qdygrFKUOykGw9Z8oKK91SaeA9F6KZKoaBMOsOO18t8hM38BGWCeE_o14636ibeExM0LyhNR6zbEjgM5hs3HOv6vHeQCeI9Af14UYYsuPnxUjqzQjrTABkl2y0udTeWz4zKHaxAVA8YQ74fCP-AbrwZUBjBzY1X9IC0dpddnd9E47mUODbWuFhNY99dpb9_jCHfj3k_evHmuFi6efFSScBcnhyhjiWVpRysWtpUcktsF0sbWhArUlZL7Qwtq6W381s-QsYfV0s0481xtXQz46UURtGNwqgSxAjShgMQ5XQCT5PqpwjNUlCmnaEl8fdHGVL-uF6iG2-O66WbHS__OeKSY8UySsdaiTu7PqVjC5WOpbvjAnfHtHr5YdyTmiumP8qwvR84_4B-vGgIEdz8eNVxb4vEoFSVJSDMVkzaui33YWR056ANKtE5z5CCMu0MO0cZqvWDI0RAQ150hAhuhrx0xQyyfA_viiWEqFm-7MF3JGi-Ix9oh9n7ipkB64-eEAEtedETIrh58qqvyVoxk0Ciotw0LtFQHkiRnWGE7Vw2JKGCMukMO0cZSvZDT1lAY140hQhuzrzcdA-dtixClvZVRcyLLJRRkAUVZLRbKRDLgEF6QvQAMGT8oaEsoCsvIcr8bHnFV5TQUGbiQ62dBmuYTqqdEmFbhq-KFgtSNpfaGXaOMST8Me1Ha94JQswr6xcxYnGxagwxF0oaQuWtJTdf0raWtDRfpEQx7Qw7xxgQ_mA1GNCXFzeWzJd3u2VSfEnWMpkEEdXpMFgTKFs7HbJMij15ltJ7rZ1h5xADvh-3lejKi7tK5sq7HXehvSMriiUBRNWJCt10okpt1pLSHpvhKAVi0hl2DjEg-3FPiba8mOwzW97BdCuGFKqfiil204lihiUEIYw_TuntV47fOb6A5sdkHw15kbJw8-NVX5BFvybBg12fCsISt1MjE2OHl6Rg-luKYUDyI2OBfrzYp-hnxyu-pJSiuAkRNRMr9HFxcfRkuG2K_hADhh-7FIkdL0LMLdmn70ilxOioYZFAiXFn7m6lStLI-1uC2KYwaQ6MBzTjRVbMzYuXsvNlt0JlkVCopCt10c37jQl-DlOQwB9fQOwjJYZWvDCXFNyceANtgcWhD4uvoPBASZakCcvC2imIstZkMzvc4Td_iKFwD0KsXZk_uPnw8i7OTnzFOMWznkqqWMaEGsJDobVZDwNihTvE2mV7ArHhRYj12s4TZGafrpLjrOMqOSbC1AmrZIgfyyrpj6922Z6AFry4l3Rz4KWz9AHnX629JDt8bFGmom1mJXuLyKXN4Sb6_hADVh_3kui_i5SYm_0u1REIqPhrJWIUIfqcCNVTqSwZA1FPBUUUflMQA1YfGTF030VW3818V31J1iqZBBF1crgKqtMbnxwmNmDDZV39MSYw-2i-i8VJN-9d9SVZK2USRFjlik5FknTdYPZpHw_ZLAyzcuSPL2D1sTKJvrvYX-Fmu8v7K2QrQdpfUSX0V9B1lgjrG5mYqqb9WwphwOpjfwW67mKXmJvprvqSUjIxCyE78uGKmlTPQFp43CFWAKuPXWLouUuaXd08d9W3ZDVYJGFkRz5JGqs_kE5Ef4xhyz6SYsR0F_N9N9ddrmU6UddKsbppF8BVlHCQqRAdbke1P8aUrn103SXDR262u3Tctuwkb8HMsJLI_SgzY3S3UGrM2ADGQvwBhi37yFmg7S6ZoXTz3aXGuaXMi1Hb3phCjNETWAos28-jD3e6zR9lSO_jrhKdd8k8uJv1rvqaLGosCSQM5UnjcYhyuq0dadTYr7RIWQDDT-bB0X2XaFu42e9S8qIadSIvYtQzMtWd1SJgaVIUNTWoYagO-KMMdXow7ScevFgMd_PgpdXkCqvJFgWrmiwnrZiBwCRhxRwTkA7H_6F_lCk6PcSEFzXH3Ex4VScaC2WiD469YoraGtaKSVs-iOPccNWg_FGGOj1YFCc2vARlcvZ_9j3fxGHQgUiUCzZgRhdcrBbY-0tVLZijTFWR7SctY_eeJW4xgzvI0IYXhe3QhpctmCT5fw-nVJTxJj80CrE2mR9a2o4Otmua1gMJZu44C8D5kyUTnXhJ-s-ceLfEWUFlqWVV6-7idrQdn-iGGTijVYtSqi05iNt5pGb-OAPen2wA0IyXkBnMjHdLnPEcHsnzFDqjJLK_5rKpSlUYtCwdfiP9uMPdaPrjDLl_pDPQj5dQs25-vKr1kLVqUjpj3JXOwOJDCp3BUD5c0swfZVgAQGqWOPJihcnNkld9TSlrpgkStQAR5c5YWoAog4ayYRQA_FGGBQAsM6EvL6mVu_ny0kJiiQJeFjVLF1x0XjJRRkFm0SFaHbXUmNkB1DH9AYbcPxbK0ZOXdPzonrytTAZFmEzLUoARZ2-zG4Mt1mdsjrZYUiJF07ej9gIpUcylG8MfZED9k44fNOXFzkU3T17a-yyrqqTZ0ahNbaHA7aGxUtKmNm13OZCuMn-MAfGPnYtoyYt7SzdHXvUlWetkEkTkMalMthphd0-6QYbbHOsPMWD9cV-Jhry4rezVj5e8IyuKJQFE5S4CFukthNFWjMnHNKXkDzHg_HFTiXa8mO37ufHSlVLn--lKmeKUSpV7CEgMHpZBdEwgOswpJXd8ReD6IduP6MQLnEV0M-JVX5DFvybBQ530LKyuR23Sc0xi6G8ohkXg-YGyiGjEC5oE0c2HV31JFi-WBBE1EytkXoy2j2i02EAGxv0hBhQ_tF9E4sKLEHPr8aHvSGUsqOxEkcCJUdWNQt5PctUNbT_5q4UY8vsIMUj2gRaLbha8XDlHr1RSJViroC0bgeWdLJLGmq_IAJR7_PGFzD5wYhENeIETi27-u7SzpxsnRhyi0zixqhsnFj4qTiy6YwzIfeDEIvrvAicW_ex3xZeUwomZEFEzsaoTJxY-Kk7MH2JA7QMnFtF8Fzix6Oe9q72jFE7MBEiHwZUUTix8VJyYP8SA2QdOLKLzLnBi0c14t2sPrCgkm8aJld04sfjRcGL--AJaHzkx9NxFTszPcld8QSmcmAkPlRMru3Fi8aPixPwxBrw-cmLouIucmJvhrvqSUjgxEyJqJlZ24sTiR8WJuUOsBGofOTFitwsQ83Pbpe-oEydWduXEym6cmNjB_6uFGCr3IMQg2UdOzM1qt2v3ftKQh-w50Y0Tix8NJ-aPL6D1kRJDq90CCQvdaretF5F6I0U0N7LWSXZ4mcPh9jpJITJRbR9oECUT6iwEsWM3dKASxNivI__QpFgJxH6BlAWa7QYSxkjCv-UYkvierLUyCSRsrVQDkbFWdnARpL-QzQ9EgZl0hp3DDPj9guRjkPIX4GATdcfd1qFKsQZkBTP6mscJndXseJJSGa37tNeDiLowjLANQ97si-49IyvdUQYM_0aY7BJA6Lm7sUjd_JHf7K5q12ZlZRQlXekx3eyN1tLHWuLPdrV5CkGmnWHnMAOWfyOwuEEQunHhmsmMdw2YteX-4ntKYskS9K1pQCiJLoqR-9OK4URTIujOkrGbzz54NAOmv8ANANrv5lhOcvPfpUOJQXaC4JqMKfWkHmQ7RU-ugobxlJKldoadowzFe7CghAa8OVaU3Bx4KUyCLKTeWbozTS8Pr08HAUrNH7X7NlM6w85Rhuo9WFZCD94c60p-Jrzia7Ji2RBFFSPqqA1I66J3lFWo3YOFJbThRdbfzYZXfUvWHjMJI-T6jAwIsl89Zfs0u_pfa-5fCaQ_GvFi5u9mxEu5qtDJJfVMRk0lMZKGf7eeTh8m5e-PLoHyRw_eAjN-NxNeKgQSo8r4RxqAKiMAyfIDqBVk5WKUSZZIMkqwbdZ3BWHSGXaOsXYT3iiY8EY_E14674FEakrZcpx1LFuOZa1OWi0oSLlhmDGscsdXuwlvFEx4o58JrzgVaeVg6tCsSVqwBkdLrgwjqBoAh9t54Q-xdhPeKJjwRj8TXppGZRBCLIhRhOgFS1qWr0o1zaclwyDm-b9WiLWb8EbBhDf6mfCKL8kixZIgoq7SlSUk5WpVP5A2WH-MtZvwRsGEN_qZ8IovKaUibkJE1eavumnzn3nnfRSt_P74ajfhjYIJb_Qz4f3AA290nZVrlDJX8lsKYe0mvFEw4Y1-JrziS0rJxCyEDGzgbRgzle4QGwOpj2O7iglv9DPhFd-SlYolYYRcn7ZZl-oqydsjC2mVHMhouD_GBBPeqJjwRj8TXsrt4GJnEa8pzYX-ndYUopqxSEUHQlOWSu0MO8eYYMIbFRPe6GbCK76lvvqs04T8cbEUbQQYyAYgXu0PMMGENyomvNHPhJciTObF6IYuJhBjXTv51YGm4Wrw-6NMMOGNiglv9DPhFV-TVUBKAomK8rNtz_a0RYklfIoyFkKzlCKldoado0ww4Y2KCW_0M-GlKVXoRF7EqGdkqgeYRcDS2buJRPIPxBvJH2WCCW9UTHijnwkvDQaYVFn8herol7RihthpxayCtGIOxITXH2WCCW9UTHijnwkvrQbJXT308ICH2yum2OFtrZhU6r3UpMeG4VvpjzLs48ehJGLCixOWugnvNh3WVbcO65Awk5Qmt65NixCxd0qUUZXkFJRpZ2igLO8LZT9sTrz-4Bxzq9PNp-vb2t9f3et0Wb84Xvz8vsz0_OoJi83R6-e4f-VP1zFj-qw-eni4Pu94dZ3D2eL8nlbnPZ7Xf_tp-vP-Bcoz9Yq51xVz9Ypx2ysujk_nh39bLmZvLi9a9P6Y5KLBumjU32Z-7aJl-0WjddGicdGgPmloeaFl71ckj1mpF5VRJFx0rF5UfqHCRSe9XxRighmG-nzOzAxFYdurxrYHNWOR2yXZg5rBKOGqo-SrmtGoeVX5Z6pc1QxHvX7DZkjq9apmTMq3_YYL4apmUOr1qmZUKreNv1X7VXMzMDWvKj-rclUzMDWvKv9elauasanXq5qxqdf3asam8bZXnbRloWZgal5S_nqbl2QPagamXq9qBqbmVeXsV7mqGZh6vaoZmPr8hgszMCVcNU8CcGFGJbcHhUuaIal5STn8tl7SjEf9fbFyMPL7YuVg5PlTKeRg5Pc65Ui09etkDypHIterekSi5KsGj0iU9lKDRyRK-40GORK5frcewSjxu_UIRonf7QcJRsEjM0p8UDkYucW_4BGJEi_Zf0LUvGTcfQyKcgxye5ex_xgEl9x9NhT7z4YYid3_7gweVA5AW-9B2YOaMSjb9qq5cFUzDPV6VTMSNa8qv9TmVaE0YUai5iXlsNB6STMSJTxlnnZJMxKNtv1is7ZLmpGoeUkZQa2XNCNRwlPmN16SgLY0I5Hbg7KrmsGo16uawah5VfnXYr7UHzZ19E35e12gn76ZHsyWP69e1ZWCMfm0oJ8G-mmkn5b004p-OqafTuinZ13G5GP-dBl_vIw_X8YfMONPmPFHzPgzZvwhM_6UOX_K3HiH_Clz_pQ5f8qcP2XOnzLnT5nzp8z5Uxb8KQv-lIUBVf6UBX_Kgj9lwZ-y4E9Z8Kcs-FMG_pSBP2VoPOXqp_y6Xk4Pp8vputlmOp8e_bycHZw8rZfL83aXf-wfL2YvZvPP6pPVJ9N1LLj6jwfH8_l5hHhcrw5enzX-8ssmxLwPL7MrkWJ1w8eLw3px3oHz8nix_Po8cD3541_2L6PYk-ns6H_Vy72_vFnFmpN1TDs-Ol48qZ-v_u3B_dV_P58evLwIXqvPvlhdvH5bz5YPH3-7-tfXs_ns9fTom9PFfHoWLt_3O63Of3xYf1FPD1ehbN0ndN7Usvns69XzXXx8cv5k7__l6u_q8hGy5iPAEwzs1vPLW8-v3_rD-w829_5wvqwX91cgefD3IX7_xeVDFNcf4uzO3j_Dg9PF8foRrt_7w5vu_dPe7zxc3nlofv3k2x_UrcfLW4_Xb_2zzZ0_PXg5r4-O3p6-aNz6kxtu_V7vt15e3nrZ-NafNL71J_WL2fGg7r26vPfq-r3fvxou12ixwuWTBzc8wP3eH2B8-QDjRrB8cDXer7_41QpSs4DzoZ7gSqPnRU-ouZJdJtnnKd3x8-cnq-DfXOOyuHnkH-vFq_rlYrn346xeLOujk-W7f80Pj2YHL1d_czSb14-nyxUk5-ffwepIXH6uX3ed1xnXzUfkurPXe_lo79Fsfrqs53vfTF8t2YVXh-Licf3ChX3hgl345fTo2c1PW2wuWhgXLe2LluyiN1-w3FwwWK_1hu83o1_w25_q2eaye__2ol5MD-t_p6_3ytcclRso8Q7-u3ALp_O2m_iBbhClDK76fR7IPZzO61W-WJ8cvFy8--f8DGWH05_XJz-LuWd95n9dXfanun51uP7l_TW7k98p7oQ78U55Z92EAnd6diX6e7h6P198-z37Sk4Xe19MT98s339yso4i9J7-sfr2j1-vE_j1xMLxOn8erS96_unk4tMsC6Nf0u5_fWf0V3X19tf3tX59NXuIK__W8mWy63__4OE33z14-PTB2fue18u3LxbT57NX99dBd_Om82th-Os_PXn06VcXoXn1wX-ryvX_Xnzy-fHB6cn649HZ_1x8_GgVXg7XH392f_2_m9B-NH3_D9dP89l08erRKkTb_3J5oetnvPjnywtev4-Lf8YLr7-Ds1ewgumnR2u0L1--vhhTef58dvB0dnY7R_Xz5RfT-eHq1a1_l_XnR8fT9Vbom_rvy2tUyN_3P7mbnQnKrV7A3cl6Yu2n2eHy5ZoKW334sp69eLlcI2h1hdnyaH3u7-rZu_-sF3ufT18u3hxN55_sPVm_3vV7Pn6znL0-fb16juXqQuvU9u9vVvf6up4v96anJ3uHxwcnv1-D4aRe3H3-_vi79eJF_Wy-_vB3rw8_OTvv3dVP8XDvcuVcBf2fZvXey3r1fe3929eXIFitCnl1N8vuZuW_39mbr34uh6s_u1gnVl_T3ler9Xb1_67QuPpRHz-r57_b-3L1G68v7_7H4_W_HE1f_I-9L1f7zbez5bt_Ls9O9WJx_GzvRf1m8e5fz5e_2z-f-3hxtmjfv4DV52f_8_55Lz-9fJtXSKqzYYyz_772_Z99crmlPPuvP6wu8eYqj3iO6YvRj6u_xs3RqQcXm4PP91NJR4fN0WcbmaSD49VLpx5cbg7-LPXY6sqFn6QePN4cfD_9XU2uvKsH-tE_XP3Da7i52MYsVz_y6eJw_9oJ1lNiZBTmy4sFct--3PPZ6ie3CkDnNMv5f21olBWKf_n_)
- [Tirol, Reisezeitoptimum](https://openrailassociation.github.io/netzgrafik-editor-frontend/#netzgrafik=7V1Nk9tGkv0rDO5lJrbbZhU-qT1JsjRqy5IV6l7La4fCgSaL3VixwR4QlKx26G_sdS_zG_bkm_7YFsjmF_IVmQUWJEwMrYsbZKEKrIesVy-zMv_oZpOhmnYf_PpHNx12H_ROupeqyFN1Ob2dZe-Kl8mN6j7ovvj8Z_ase9IdzcbjjUuDa5V1nl2O9Ce3k2lapJPs5-4DEYb--sJ_dR-cevH8Ql6UHb096RZ5ki0-vb8wmGSZGmxcyNV0MssH6kyPSei2Ks8n2bskK1SmL_Q2W1yk5XiC-V3TLJ9lj5NCXU3yj8-ScaHuVDpv80d39efZq5_Kv6-Xf3cfeCf6Z_itvNB9MErGU_XpZP31h5Uvy11ffmTz5ceVL4tdX_7O5sv_mQ0WP0J6p4aVhr2NhkU-U590w-nHmxs97R8f_p7qCcj0LJ90PyR5lmZXq7_HyaUanw3nE_TpZAEXgeHytyR_tY0WfeUmnQ6uT18luZ6Pd2leYmcPboSMD4CNPMKmrbCRGDavRvn5Nmz0lUk5eafnhUqzZHC9jZhTjZCeQ8h4R8i0FTIehsxrNbvYhoy-UhSqk2adizSfjCuA6felQ7z4R7y0FS8-xst5drcNl_PBdXm34q4KlHALJzI-BCfBESdtxUlgwIkqKjhRaqTGQ6Nd2YZLHB5CeMMjXNoKlxDD5eGkgpbim87DrJhkneSm8zAfX6r8qkpd_F7sEDPRETNtxUyEMfOD2sbMD0k2VIN3p78kN9MqVoTsOcRKfMRKW7ESY6yc3Wxj5exmWpy-0qylSKorUexJh1DpH6HSVqj0MVR-rBDcz_-DUBL4vkOUlKA4wqSdMBEGSfdiuo2TCzUeTU9fjZLRSGXXk1FVnTuVgUuOK46qbnshY5B131T2RGdZNr3MZ4N3nTdqWlwm1yVuKppu3-VqJI6abntBYxB1z0yYoX6jClYO01zEUcxtL1YMam7FxajHNTYILnGv5xIrRyG3vVgxKLlPP2yD5Wmut0Mqm56-SQo9HZUttOjFsUvAHBXd9gLGIOl-f7kNmO9Vdkk8isKLXAr_4ijlthcnBi33zTZM3nz-v_xqzIhyORApRwG3vUgxKLjPt5HyfDaalmEKe6Oh5CE4OYq37cWJQb09r6w858n47nKWX1GjIkPpFCxH-ba9YDHot-dFWvUlLkKfSlfio1zpucu3QRP6LvdC8qjlthYz0qDlalg82gbNPVAm37IQEyxIb13EHKXc9iLGIOU-v6usSc_17vny85_XqiK0yJ7vcuMsjwpue7FiUHCfzTfJm7rcZHA9Ssd3VReR9DyXm2d5VHDbixWDgnv-ISHxlfp-d5q_nJZBUT-VI9lNeQ8EzVHKbS9oTFLubFzRcmfj2xtVlXCrodueOGRvJI8SbnuBYpBwXyQfK4fQko85iFUgKu69u6guVI4qbvug8nb9c5-vZ251inExey8nw5W6urjySoPgbPGVIsmvVLH6Sri8svyKWLY5vx_b_WMuv7e-XD7E8svfqdskL2a5Kh-6mCPD68_RMlWDWZG-Vwu4-IG-Op4M3q1_vMUNHuZ5-j4Zr5uXvIw0D8ur280XowL9C3gDYbgB6b_cANDhhzFpnifv1Xjx8bItevLVc8_nXr_pyeCdnurhBWh__6Jt36C8uHWHbHZzqfIfR-fF5HY6n7glNO6nevNtLsFxqwbpKB1cbAPoaa7-PlPZ4GP5tSoEtw49VtAVVtElCbqCKro8V-gKBJqeSDDRhSY37NHJNYGrjAojNwjK8xA8cKHBl8eF92OrjCKg2PBs0IVejPV7gdHVaxZdkqArqKLLJ-jyq-gKKLoWMLIFF5yegImtADUP-qS5EVw-vAHt3wAuAYcP-q9teZzbrobR5RF0-VV0hQRdXhVdkSN0cefHAC87dCB4IdMZxMR0muAF1_U-WdcRvKDdswAXp_2XhZZPoOVVoRUTaMkqtPquoMWcGxO0rJCBOB9cFiPusijR_AY91roI3woLaHHaV6Alm4VWQKAlq9ASlNATsyUAo68FLoQtL-RiCxK2oM_Hlg-xFXOxJRC2vKit2KqYLeEYW-F-syUonSeESwA-X89wMWfHZLissIHAhVh1EHtccEVw-BEHXKhnGzrPaf9lwRXtp1uCsnmyVxSu6Dx3dkzgssIGWhXhDSIuuCQcfswCVzv4vGuAxft3i4ISeip1uWL0Ei6NMXdp9ODSSLUMs9SF5IwgMMgZFOBIEPB7VClrRo5g3eHLAqxPAEbELkFofRl1UAEYm9ffi2BGhGE1kgpWBoRByScI-GKqh2xQIKgNMpgwqNb5FOFofYMLnNUKifiXt4eABc0iTBC1XooqxCRh95LsHCVfr9-HMai4-z4BicmKQQ4m-ByMrVsZrBgUB0IWwYePLquS6C6MQYRLsRtjsmGMEc1ekh2kJCxfkh2kdKbac-fIZMZg8z6dYquF0vcOWigD4JNCe0C4RscWEMM-h3A3xPyGIUaFe-oWIlyfrpSSzfX3rpTQ2PtcdRUaoVBYqKuILwdxjwkxiFAvYrkd27FSStcQI-o9WCkJ2wcrJWD7NVdKKLN6EZvvo-YBbd4Y34dsrMdiY-1YKZ1jjMj4YKWkhJ-ulIDw11wpmXsykxmDfD0w8PUDPAlWEAtZEAvg62ETP8FbaysQCxuGGJHzJZFcPSrnx1WIea7kfIywkI0wSKX6_BAKCFHf424psSonqagG8BEidIZVE7QLYbw7VBAWNYwwKuoTWcyjdJ_G6PDpfq2Fku-PFOhX9iyEMYnImCe5ZAwaIp_l6Q4gDbQRXrHDbA_ERMWKea4xRrR9ulB6DL7vOdP20RxJdpQhXKc8IExZrZOeOGidlMDj3gwVY91hNxXzXSOMiPuU7nsMcd9zJe7DdVLGB62TnuCvk9z-rTaUoH-0HUSKg1dVHHZuKFl32M3EnCOMqvskUNqjQTsUYXyyv3edRGRGBoTMWGEMiAYmjOFZOihsR_KUV7jECxsqViuctWLEAtfhrDQWn8hiPiX7hIr5DtV9JO3IkB3UChFiIYtBiPnsgGkIMWbENFqihVU8PusOu5VX5xCjAfk0ZJoRwuO7Y_tQepXsuGmucmsXZ-F53DgLqK9LENPfHjMmGsYYVfdJJI9PI3mILOYDtl8TYwFSDWSfG8vjoV_Z8_iOcAmXWsmVXmH3vEiLQ4MQD4-ddg4vGpdPJDGfUn2i7PvulH1oQXpcHoYjteSBqit_NwltiAeOvDVwZg29F3sU16ZJGBH1Cc33Cc0neqvvKjYfLo5svyQ8VOTb-CW5Th-LUx9AZ4GLIzI9wubcB-8Ou-EVuoYXEfTjKrwCQvH7VXgFruR8KHXKkEidJvKFmvs9g1KKLCdU0kzx_dR0QnzR0wVNmC5O-93Eyzm2iJTfJ9ii3L5HwOWO23sQXhEXXlCHp-C0i8_3fC619yFrZIZQo7bryEeO9WLdYXdUhXOE0SD9HoEYpfZEyA_cUXsY4zrPi8OzYJD80PBFM7WHEoXkShSwdY-3e0RPLmxiwwTqXezRWZs2YjRMnyj5AYPeB-7oPXOOTPQeChSSz8EktGLAZ813R3o91hJ56CEj6IOw2jw6RxdR8SU1YFTFpwTMGb9HL3FEHS0mcKHWFulOfISOCKDDwO8RfYs8liOyHWdAItdJA6iGT0hYSDV8Yr5CVwyfO0Wm9dEKIFzpK6TrswFhUHqLwBmU2jGDzqMOm0YYlfBJMEVIaT6RV0NXp3AhhYoOCwkLLdyQ0AyE7IOSkOVHIYvlf_0j3s7RRcV7oq6GjKQ6oatQHe70mNBlBQ6ELrQJDekW1uQeQs0j0LyVZ7ydo4uTU4eSe-LhDl2F6XCnx4QuK3CA_mF7k8LB0kcicGiktUe8neOLJtYh7u2QEaQTuqL3cGlkR4HBzUFoOrHBjZ8I2fETUECPwMm52p7ppjPOOQcYTa9DQnQiSu-jKsAiZ_QezXBEww9M9B7NcOjzz0bCUL3QOygILOblbuL4Dh37HptGF43FJ87HiFB7IuBHbGa_N_yLOT2muAkrcCB0waOzETeKFXrWYx61DyFxtKFfIX63rNyPzhFGBXzif4wovaf2y9nJWxia49EzZyaIIQekRZadAN5AcDeP8DgTiOsB8IigMGOjTkSQ_9kxsNg1wKh8T00YIxA_cnjuFjqpPS7HxzmDhcFFzfVC-jQ8yCYUH2UfaOUS6RxfjCQ7EWX4ZAcZuQvDhzEUvs-OobAKsXEfQwF99H7wT7SLdI0xn2r4ZBcZU5JPNLDYXRw-d5JMq6QVRNg-SHamQw_aMLCR_ZewYT5V8IkKFjMU_NhhoA5zgkxuSCt4sI_csvOfHJI44OurrM7xxdDwY0ryiQ8ydhilw5wgE76s4MGVSTx2iml4yMQHB5lamb3cOb6oik88kDHl-CQKLHbH8aGXyOd7iWAUmEln4HrZjTkHnJaNgWeIbBgYo_0XxhdV8UkIWEw5PtHBYnccnztBJnwdmpICegI8du4maH15-QLaEabjHGJUxydxYP39cfh9dwyfOUU2niIjPrgA93w2wODwwQbjX2cTuT8Yv084PjlH1HeYVQfKUH3uKTW7o9jcym6exw01hBQwAEdNkFCKdFIboZXR_guji-j4RMbvE4ZPVPy-O4LPnR6TQGEFDtS_1SFKXphhwDsD2Q5Pt3OEESGf6Ph9wvGJjN93eMgWlvkRXF_kwWH4zEO-pjgwmIYXuELbk7KpaYDRUHyyi-wz0uX33aXLhyIr-zAkNIEWGgV0RdJsPhYHiXxQywahA6awsEnYBK2v3LNEVs6q9V0XwiIqPk0JJnpUxqcFP3ruWD6UKeiJQhPLx5nE-SoFsoGm0-C8QOkALLFIxMIHhW1kVlyOZzfE-g1DjBGKL3pUySf7SNFzFrLDTQbRlDeSm-XaBDKo9FJnakPnPeqsk5UDkeW-0y3KqJxPtpKiR9NnEj1M9Ph8f19UPnOaTHqYFUi4ZCxkkzFmzFFDB7vrnLqtFv1wDjKGpi96jHq3oueQ8u8uLLBvtYROm8gi-Qm3NoyN0-hLFVRmpRargMyrgMx13Y-AUfdW9KiyTytI9hxK-7xpMq2XUFUzWSJujSzflHOfWSCVpbvC4Fyb-FZG-z1LpXOAUVmfFpEE5W9pFUlU_7YmwJis3SaG2g_4uis3PM0iwpXpmGStc85XymrtIucYYyTMF6AMLt1Xojq4NTGG-BS7yDLOt28hvsLaGz47AR2MTuP5jhxIYzBF0R7fUeMYo2H6tJQkqIZLFH6ByuHWZWPot-4fdJbNt8loDhfK3kGVPwTQb5vJ01qHjlU5v3OUcSrigpK4lI7xa-LuXSzh69g_6ECuZ3EgF4qw3kEqLDed0-HLZZ2MYVVT5rq-TEAD9gElo5yfbizd1cWF239qSUyWzAoi7rOaQ0e-B44sNcD5a3jCq5zfNcBCGq1PN5W0KC4NdxUWVXH3ncplTlFjsRbwBoedyvXklyrNUCeapypdOEcZR-qnZXFp0KtAdXHr5RZgJhU3bSwPTmoORVx5EOv3eLnDvn7MvnuAUZWfuitpUVwa9SpQVdx6Zow7RSaHuFXWe7RQwnWaq7_CkAsPKCdoVwjzbtukdsLlbfYE7kdNg4yq_JTx07K4gPGjurg1cwwcWEAeVu202FdCr2HATnF-yNG2llB-1-X-QirzU8pPC-MCyo8q49ZDGQww9NkV_-xAghihVRF6pweQWsD5nSOM6vyU84O6uJTzo8K4NV3izCkyKRdWAGEulj6odWWxWPrggFx7Kb9zkFGhn1J-WhoXUH6HtXEhyNjFstizbCWP-excm3CtBLlg20n5nQOMqvyU8tO6uIDyOyuMy5wgm_hE3-IYJYwj9X12FD-MoOUpYw4YP-sOexi_c4wRjZ-ccxOgMC5FmMOoHuZZCxMVg5H0prKj9WNwTQslzNnbZzGxGOEztrFiEUzHva_sTNWQua6NG1KNn4KM8H26qbSojVsj72ZIK-YZIAYjJiwi-aHw4bMPU8IXJATKHFrmoAPMKtAa6oJ7YmCrXMw1wiIi8tMdJS2NS8N6UGncWgslXGpCWjXUZMSsFjpuKL9PYyNt9pMhMzjx65x3q-4pnUOMKPxUGgOlcelSiWrj1jyQxEzfa7Wl9Cy2lJDPgcKjBkcljEoCUd7ICuGqvE3bsbBpkHFUflAclwoXqDquwxMjYJqaOjECFVSvzy6OCy0xyD3VQG4eB5tK5wgjEj8l_KA8LsVXw4TfZ0fAtpLwg5W2xYTfdZHciCr8FGSE8FN9H5XJrRvGj2aJJjI3KRcQI5EFH0PtJdeJhEh7yMttgQ-W2-j7vDtUIBY3jTCi8FOBnxbKpcuku0q5B-0oD45-xRE9NM-_TURPyIvo-UrpB6peSucII_I-3VLScrl0S4nK5dbbUu4iE03bL7aD0UD1mSfL27uddF1pMiLiPt1OckrlClQrtybR3x1usI_nW52GRN1DGmgKOONVIvT_mTaTziHGKJUrOLVyBSqWW1Oy4M2SSbGANArEBJowxq3HYKD6zAws7dxJOocXVfWp_xsUywUmzB3NhwFPHl3oDACDUgM4zmj0f-MT6dxlEhcL52XpQS9WdR_oPA1nlYS5rkcT0-B9asJovVxJfUeoYG5NjHFnycTFrDDC3Gp4bNWVfd4XbQXxLtpmM7nbhBq4WL9pmBFtnx6npDVz6WlKVDO3JsiYK5WJjEFZiJ74tXNRRnwXJbMeRUP7SQdlmYXrfHYxkfZJwkRBK-eSjK8CVc6tK7xCOkWzQ9g4KaNDnZQR30nJza3Rnl1l4yAj6j7J-ypoAV2abwwV0K0rvDL3hTZOysjCSQktIfsUEjxv7PPqMx8aWH149W_3-CLCPk01Bgro0ohEVEG3bsgrc4oMALPCBzf1fmSSbp2m3v86aQcaxxgj974ARXTpvhJV0a27r-RNk428b8QI14hG7KNucFfs93kJ7Q4_hIQGL6q7hi-NMhq9T3eWtJguEMdQOd26KIOsn4Y6mFg_IkSRKQc1N21jBByNhq0l9xRUO-P3nUOMxu9TgQxU06V-cFRO16V4EdAUJAaIwZSLIQhvNjoqEUbCw6pRBoLFx75-pS33EKMSP_WDg3q6VB-zKKi7z0_JnCITwqwAwj0kErLjeQ45JHKoEWsjwjj5eTgVdQUqqVvzsC5zimx0CyNAuMt0GHEpP4yIDEAwUAPVTjlegi-MsD7V-KkrHNTTpQkTHRbUhaHNgeTG80DCHVrEW8BwopCr8cOEiwHI2NhMAuvdwR5fCWU0QQ_V-EFVXSryOyyrCw2Bz91VwqhAWo7ErFxAkJnqRbCEk4AXcPH1aza7xxeN3Kf6PqiqSwV-h2V14bn5gF0WHCaPDkH2aKv9ZMAu2wz3kyFvoYxQ28hGHOPd4UvB7O36xuWFBej07bKkHFa3q8eaFOpqks9voE3UaPOGG7V0yud4vPHVcjKSSzU-G5b39XU_wzRfjEnfN5_MsuFvRZ7edpdIF6ZOZaVTn9upt79Tye2U_aSMTj1Tp0GlU8ntNNzfqW_q1K906pk7lVudBpVOJ5n67UPycdVjwO2R_ZjVHsFjhl-j08jUqaiLIrm_09jUaY8_odudiv2d9k2dhnU7jRiWwWiPqr2yJ5XTq9EgWTyrtO7VaJEa_YWNJqnRXo02qdor2-RzejXapUaf1WiYGu3VaJmium9OzOjVaJriuvawv6PXt2sutKYwJclKbpNBWmg-KzeWe3DVg1d9eDWAV0N4NYJXY3i1D6_OiTa4jJ9O4McT-PkEfkCBn1DgRxT4GQV-SIGfUuKnlIY5xE8p8VNK_JQSP6WsPKWGlt4SJcOkSEoCn2TJ-GORDqbnqigWFPqP7iRPr9LsOzXVV5ISnpsfaqKfLUD7SunG5V2DT5_WqL9HfKq2yPckH6p8weqv9fbt5eJdev39z93Vi_U6Scf_rYrOz7ca-9PyNZuMJ_lrNdKfPXms_x4lg-vl-6SvPdOdqzuVFmevftKf3qRZepOML2Z5lszfpZUonOkd5DOVDDWTK_ceC4q8vvZSP9_y8nTxZPefbM7z6hFE9RHIE7Rs6HI1dLk99LPX66GfZYXSA75KJ9ujn3_HNPpHjY_dW43d2x77403kPNbYNiHn9ZMdD_C48QfwVw_gV3DzZBP65Q-vXyb1e_ueIFg9QVB5Ajr-u9nV9tjPdwz9u8aHHq6GHm4P_Xw99PPTR8l11qZRR6tRR5VRXzzaGPf8j9YMOl4NOt4e9JuNMb9px5A3BKKllmRcrVbcbkEjJqPRVBv46jomgvVDvlf5O3WdF533qcoLNZ4Wn__MhuN0cK2_M04z9SoptK3NFj-BbkmXmO1-Sy5h6Ff2QL_pTUf2Oi_SbFaorHORvCtQx7opXSC2O_bMHXuo4-tkfLn7ab1el1r27U5Dc6ch6nR3h2GvSy1xZVp3_L4C_sB3H1S67rbzlyuVJ0P1Vzi9Gz9zwBlASEfw74whzLJ9g3gL9yUslhZ9K30whlmmNCdU08F1_vkf2Rxlw-RjefM5mZjr07_qbj8o9W5Yvnm_ihN54p34J8FJeFJu9chI5z3B92FzPM9--gX9JLO88yyZ3Rb3V6alFYFj-kP_-pOb8rhaqUFPShdmr-x0cbW_vCqE3_tkN_5yZPCt2hx-Oa5y-hR6iI3P9vyYqP9fnpxdvHlydv5kPt-ZKu6u8mSUvntc2tz1TMstK_zyx9cvHv6wtMz6wr9FYflveeXpZDCblpd78_-Wl19o8zIsL3_3uPy3tuzj5P6D7dt8l-TvXmgTbf5k1dH2HZcfrzrcHsfyY9px-RvMp0DD9OG4RHtxfbN0PIxG6eA8nQ9nrEbFsyQb6qkr30v1dDxJyu3Ohfq92Np-_959cKpBoVc4PQGnQRkt9CEdFtdlKjF912uVXl0XJYJ0D2kxni95Kv38vyrvPE2u89txkj3ovC6nt5znyW2R3sxu9HMUuqNyp_D7rR7rjcqKTjKbdoaTwfTbEgxTlZ-O7tufqvxKXWblxW9uhg_m9z3Vr-Kws1o5tdH_kKrOtdK_V-cvL1cg0KuCjE6FOBXhX086mX5dhvpry3VC_0ydH_R6q_9Xo1G_1JNLlX3Tea7fcbUa_ftJ-ck4ufqPznO9p7xLi8__KOa3usonl50rdZt__nNUfNNd-Iuu5ov24yWsns7_u3_e1dXVbG5oI3Mnzvzvrd9_fmW1bZz_9Tfdxe2mLLnA9NJltPk2rlvbNvbWjef7IavG_rrxY_txBxvjfmLdOtxobds2Wrc9t20bb7Sd81Sr1v116zf8xm83v7gFmyVjLvQ7nuTD7tYNSvcy8J09X66PXXN3o1S_cdr-LJSUxV9rpUSD-NP_Aw)

Das ganze Netz ist für einen Link zu groß (≈ 115 000 Zeichen); die Links stehen in
`docs/weisser-fahrplan/voll/model-*.link.txt` (in die Adresszeile kopieren).

## 6. Wo bringt schnellere Fahrzeit am meisten?

**Frage.** Ausbau macht die Züge auf einem Abschnitt schneller. Auf welchem Abschnitt bringen ein
paar Minuten Fahrzeitgewinn den Fahrgästen im ganzen Netz am meisten? Und bringt der Gewinn
allein schon etwas, oder erst, wenn man danach den Fahrplan neu abstimmt?

**Rechnung.** Für jeden Abschnitt zwischen zwei Knoten (≥ 10′ Fahrzeit) einzeln: Alle Fahrten über
diesen Abschnitt werden 3′ schneller. Dann wird die mittlere Reisezeit zwischen allen Knotenpaaren
(§ 2) zweimal gemessen:

- **ohne neue Lage:** Die Linien fahren zur selben Minute ab wie vorher, die Züge kommen nur früher
  an. Das ist ein Ausbau ohne neues Fahrplankonzept.
- **mit neuer Lage:** Die Abfahrtsminuten aller Linien werden für die neuen Fahrzeiten neu gelegt
  (Reisezeitsuche wie in § 5).

**Lesart.** Die Zahlen sind die Verkürzung der mittleren Reisezeit im Netz gegenüber dem
Reisezeitoptimum ohne Ausbau. „St. Pölten – Amstetten +1,03′“ heißt: 3′ schneller auf diesem einen
Abschnitt machen die durchschnittliche Reise zwischen zwei beliebigen Knoten um gut 1 Minute
kürzer – vorausgesetzt, die Minuten werden neu gelegt. Ein negativer Wert heißt: Das Netz wird
langsamer, weil Anschlüsse verloren gehen.

![Wert von 3′ je Abschnitt](weisser-fahrplan/at/minuten-reisezeit.svg)

| Abschnitt                  | Fahrten | ohne neue Lage | mit neuer Lage |
| -------------------------- | ------: | -------------: | -------------: |
| St. Pölten – Amstetten     |      13 |         +0,29′ |         +1,03′ |
| Wien Meidling – St. Pölten |      11 |         +0,20′ |         +1,00′ |
| Amstetten – St. Valentin   |      11 |         +0,19′ |         +0,94′ |
| Linz – Wels                |      16 |         +0,34′ |         +0,90′ |
| Attnang – Salzburg         |       9 |         −0,07′ |         +0,66′ |
| Wörgl – Kufstein           |      11 |         −0,22′ |         +0,49′ |
| Salzburg – Kufstein        |       5 |         −0,25′ |         +0,49′ |
| Wien Hbf – Flughafen       |       8 |         −0,55′ |         +0,31′ |
| Innsbruck – Landeck-Zams   |       7 |         −0,64′ |         +0,16′ |
| Landeck-Zams – Bludenz     |       5 |         −0,74′ |         +0,12′ |

(positiv = Netz wird schneller; Basis Reisezeitoptimum; alle 39 Abschnitte:
[at/minuten-reisezeit.md](weisser-fahrplan/at/minuten-reisezeit.md))

- **Ohne neu gelegte Minuten bringt Fahrzeitgewinn wenig oder schadet.** Auf 19 von 39
  Abschnitten wird das Netz mit 3′ schnelleren Zügen langsamer, am stärksten am Arlberg (Landeck
  – Bludenz −0,74′) und am Flughafenast (−0,55′): Die Züge kommen früher an und fahren an den
  folgenden Knoten früher ab, die Zubringer, die genau auf sie abgestimmt waren, verpassen sie.
  Auch auf der Westbahn bleiben ohne Neulegen nur +0,2–0,3′.
- **Mit neu gelegten Minuten wird jeder Abschnitt nützlich,** auf der Westbahn ≈ +1′ je
  Abschnitt für das ganze Netz – drei Viertel davon entstehen erst durch das Neulegen (St. Pölten
  – Amstetten: +0,29′ ohne, +1,03′ mit). Das ist die ITF-Grundregel in Zahlen: Ausbau ohne
  Fahrplankonzept bringt wenig oder schadet, Ausbau mit Konzept wirkt im ganzen Netz.
- Am meisten wert sind Minuten auf der Westbahn zwischen Wien und Salzburg (viele Fahrten, viele
  Relationen), danach Südbahn/Semmering (+0,6′) und das Inntal mit dem Korridor (Wörgl –
  Kufstein, Salzburg – Kufstein je +0,49′).

Das Umsteigemodell beantwortet dieselbe Frage anders ([at/minuten.md](weisser-fahrplan/at/minuten.md)):
Dort sind Wiener Neustadt – Mürzzuschlag – Bruck/Mur und die Koralmbahn (Graz – Weststeiermark –
Klagenfurt) am meisten wert, die Westbahn erscheint gar nicht unter den ersten sechs. Die beiden
Modelle sind sich hier wieder nicht einig (§ 5); für Ausbau-Fragen ist die Reisezeit das richtige
Maß.

## 7. Wie viel Reisezeit kostet ein Vollknoten?

**Frage.** Im klassischen Taktfahrplan (ITF) kommen an einem Knotenbahnhof alle Züge kurz vor :00
(oder :30) an und fahren kurz danach wieder ab; so hat jeder Zug Anschluss an jeden anderen. Das
heißt **Vollknoten**. Die Reisezeitsuche baut solche Knoten nicht von selbst (§ 5). Wenn man an
einem Bahnhof trotzdem einen Vollknoten vorschreibt: Um wie viel wird die Reise im übrigen Netz
im Mittel länger, weil die Linien dafür anders liegen müssen?

**Rechnung.** Je Bahnhof einzeln: Die Suche bekommt eine Strafe für jeden Halt dort, der nicht in
das Knotenfenster fällt (Ankunft ≤ 10′ vor, Abfahrt ≤ 10′ nach :00 oder :30). Sie startet beim
Reisezeitoptimum (§ 5) und sucht neu. Danach wird die mittlere Reisezeit ohne Strafe gemessen und
mit dem Reisezeitoptimum verglichen.

**Lesart.** Der **Preis** ist die Differenz in Minuten mittlerer Reisezeit. „Graz +0,86′“ heißt:
Mit Graz als Vollknoten dauert die durchschnittliche Reise zwischen zwei beliebigen Knoten 0,86
Minuten länger als im besten Fahrplan ohne diese Vorgabe. Der **Knotenanteil** zeigt, wie weit
die Suche den Knoten erreicht (100 % = alle Halte im Knotenfenster). Werte um 0 oder leicht
negativ heißen: kein messbarer Preis (die Suche ist nicht exakt, ±0,1′ ist Rauschen).

![Preis eines Vollknotens :00/:30](weisser-fahrplan/at/knotenpreis.svg)

| Knoten           | Knotenanteil heute | Reisezeitoptimum | erzwungen |  Preis |
| ---------------- | -----------------: | ---------------: | --------: | -----: |
| Attnang-Puchheim |               75 % |             62 % |     100 % | +0,28′ |
| Wels             |               31 % |             31 % |      54 % | +0,37′ |
| Klagenfurt       |               56 % |             50 % |      75 % | +0,52′ |
| Villach          |               69 % |             38 % |      85 % | +0,60′ |
| Salzburg         |               58 % |             42 % |      71 % | +0,63′ |
| Wien Hbf         |               28 % |             32 % |      48 % | +0,74′ |
| Graz             |               32 % |             32 % |      64 % | +0,86′ |
| Bruck/Mur        |               41 % |             41 % |      73 % | +1,31′ |
| Bischofshofen    |               33 % |             58 % |      83 % | +3,26′ |
| Linz             |               30 % |             24 % |      39 % | −0,03′ |
| Innsbruck        |                0 % |              0 % |      25 % | −0,11′ |

(Knotenanteil: Anteil der Halte, deren Ankunft ≤ 10′ vor und Abfahrt ≤ 10′ nach :00 oder :30 liegt;
zufällige Minuten ergäben ≈ 37 %. Alle 15 Knoten: [at/knoten.md](weisser-fahrplan/at/knoten.md).)

- **Attnang wird für +0,28′ ein vollständiger Knoten (62 % → 100 %).** Wels, Klagenfurt,
  Villach und Salzburg kosten 0,4–0,6′ und kommen auf 54–85 %.
- **Bischofshofen ist am teuersten (+3,26′ für 58 % → 83 %),** danach Bruck/Mur (+1,31′). In
  Bischofshofen treffen Tauern- und Ennstal-Linien mit Zweistundentakten aufeinander, die der
  Westbahn-Takt festhält.
- **Linz und Innsbruck lassen sich gar nicht zum :00/:30-Knoten zwingen:** Der Strafterm hebt
  den Anteil nur auf 39 % bzw. 25 %, die Reisezeit ändert sich kaum (±0,1′, im Rauschen der
  Suche). Innsbruck ist ein natürlicher :15/:45-Knoten (Fahrzeiten aus Wörgl, Brenner, Landeck);
  ein :00/:30-Knoten widerspricht den Kantenzeiten. Für einen weißen Fahrplan heißt das: Die
  Knotenminute ist je Knoten zu wählen, nicht landesweit.
- **Diese Preise hängen stark am Modell:** Am 9. März (Korridor und Tauernbahn gesperrt) kostete
  Salzburg +0,16′ und Bischofshofen +0,44′, Linz +1,03′ und Innsbruck +1,77′. Im ganzen Netz
  kostet kein Knoten mehr als +0,22′ (§ 11). Ein Knotenpreis ist also eine Frage an das ganze
  Netz, nicht an den Knoten allein.

## 8. Fahrzeuge, Symmetrie, Systemzeiten

### 8.1 Wie viel Reisezeit kostet es, Fahrzeuge zu sparen?

**Frage.** Wie viele Fahrzeuge (Zuggarnituren) ein Fahrplan braucht, hängt auch an den Minuten: Kommt
ein Zug kurz vor der nächsten Abfahrt in Gegenrichtung an, wendet er gleich; kommt er kurz danach
an, steht er fast einen ganzen Takt herum, und ein weiteres Fahrzeug muss einspringen. Legt man
die Minuten so, dass die Wenden kurz sind, spart man Fahrzeuge – aber vielleicht passen dann
Anschlüsse schlechter. Wie viele Fahrzeuge lassen sich sparen, und wie viel längere Reisezeit
kostet das?

**Rechnung.** Die Reisezeitsuche (§ 5) bekommt einen **Preis je Fahrzeug**: Ein Fahrzeug mehr
zählt so viel wie x Minuten längere mittlere Reisezeit. Bei x = 0 sind Fahrzeuge gratis und die
Suche achtet nur auf Reisezeit; bei x = 4 spart sie Fahrzeuge fast um jeden Preis. Jede Zeile der
Tabelle ist eine eigene Suche mit einem anderen x. Dazu einmal **symmetrisch** (Hin- und
Rückrichtung liegen spiegelbildlich um dieselbe Minute, wie in Österreich üblich) und einmal ohne
diese Vorgabe.

**Lesart.** Man liest die Tabelle als Tauschkurs: Von Zeile zu Zeile sieht man, wie viele
Fahrzeuge weniger es gibt und wie viel länger die durchschnittliche Reise dafür wird.

![Fahrzeuge gegen Reisezeit](weisser-fahrplan/at/fahrzeuge-reisezeit.svg)

| Preis je Fahrzeug | symmetrisch: Reisezeit | Fahrzeuge | asymmetrisch: Reisezeit | Fahrzeuge |
| ----------------: | ---------------------: | --------: | ----------------------: | --------: |
|             heute |                 201,8′ |       122 |                       – |         – |
|                0′ |                 198,5′ |       121 |                  198,0′ |       120 |
|              0,2′ |                 198,3′ |       118 |                  198,3′ |       114 |
|                1′ |                 199,7′ |       115 |                  199,5′ |       113 |
|                4′ |                 199,8′ |       113 |                       – |         – |

- **Das Optimum ist flach.** Zwischen 113 und 121 Fahrzeugen ändert sich die mittlere Reisezeit
  um 1,6′. Neun Fahrzeuge weniger als heute (113) kosten 1,5′ gegenüber dem Reisezeitoptimum –
  und sind immer noch 2′ schneller als heute. Wer Fahrzeuge sparen will, verliert durch eine neue
  Lage der Linien wenig.
- **Symmetrie kostet wenig Reisezeit, aber Fahrzeuge.** Bei Fahrzeugpreis 0 ist asymmetrisch nur
  0,5′ schneller (198,0′ gegen 198,5′); bei 0,2′ gleich schnell (198,3′), aber mit 4 Fahrzeugen
  weniger (114 gegen 118).
- Der Punkt „0′ symmetrisch“ liegt über „0,2′“ – Suchrauschen von ≈ 0,3′ (§ 14).

### 8.2 Wie viel kostet es, dass Züge über die Grenze ihre Minuten behalten müssen?

**Frage.** Züge aus dem Ausland (Brenner, Passau, Buchs, Břeclav, Hegyeshalom …) sind mit den
Nachbarbahnen abgestimmt; ihre Minuten kann Österreich nicht allein verschieben. In allen
bisherigen Rechnungen bleiben diese Linien deshalb fest. Wie viel besser könnte der Fahrplan in
Österreich sein, wenn man auch sie frei legen dürfte?

**Rechnung.** Dieselbe Reisezeitsuche wie in § 5, aber auch die Linien an der Grenze dürfen ihre
Minute ändern (`--free-border`). Verglichen wird mit der Suche, in der sie fest bleiben.

**Ergebnis.** Die Reisezeitsuche ab heute erreicht 197,3′ mit 115 Fahrzeugen statt 198,3′ mit 117. Die festen Grenzminuten kosten im Modell also ≈ 1′ mittlere Reisezeit und 2 Fahrzeuge – wenig
im Vergleich zum Gewinn der Suche selbst (−3,5′, § 5)
([at/grenze-frei/travel.md](weisser-fahrplan/at/grenze-frei/travel.md)). Das Umsteigemodell nutzt
die Freiheit dagegen schlecht: Seine Kosten sinken auf 140 665, die Reisezeit steigt aber auf
209,6′ (+7,8′ gegen heute), mit 5 Konfliktminuten.

### 8.3 Lohnt es, Fahrzeiten auf ein ITF-Raster zu bringen?

**Frage.** Damit an zwei Knoten Vollknoten (§ 7) möglich sind, muss die Fahrzeit zwischen ihnen
plus Umsteigezeit ein Vielfaches von 30′ sein, die **Systemzeit** (etwa 26′ Fahrzeit + 4′
Umsteigen = 30′). Die klassische ITF-Regel: Wo eine Kante etwas zu schnell ist, streckt man die
Fahrzeit auf die Systemzeit (Zug fährt langsamer, kostet nichts außer Fahrzeit); wo sie etwas zu
langsam ist, baut man aus, bis sie passt. Bringt das den Fahrgästen etwas, wenn der Fahrplan
danach auf Reisezeit optimiert wird?

**Rechnung.** Für jede Fernverkehrs- und REX-Fahrt zwischen zwei Knoten (≥ 10′): Fehlen bis zur
nächsten Systemzeit höchstens 4′ (bzw. 8′), wird die Fahrzeit auf die Systemzeit **gestreckt**; ist
sie höchstens 4′ zu lang, wird sie auf die Systemzeit **gekürzt** (das entspricht Ausbau). Danach
werden die Minuten aller Linien für Reisezeit neu gelegt (§ 5) und mit unveränderten Fahrzeiten
verglichen.

**Lesart.** „Minuten mehr / weniger“ ist die Summe über alle Linienrichtungen, um wie viel ihre
Fahrten länger bzw. kürzer wurden. Der Knotenanteil zeigt, ob dadurch mehr Halte in die
Knotenfenster :00/:30 fallen (§ 7).

| Fahrzeiten                      | Minuten mehr | weniger | mittlere Reisezeit | Fahrzeuge | Knotenanteil |
| ------------------------------- | -----------: | ------: | -----------------: | --------: | -----------: |
| wie heute                       |            0 |       0 |             198,2′ |       118 |         59 % |
| strecken bis 4′                 |          125 |       0 |             202,0′ |       117 |         56 % |
| strecken bis 8′                 |          288 |       0 |             202,8′ |       121 |         53 % |
| kürzen bis 4′ (Ausbau)          |            0 |      37 |             198,3′ |       116 |         57 % |
| strecken bis 4′ + kürzen bis 4′ |          125 |      37 |             201,3′ |       117 |         55 % |

(Minuten summiert über alle Linienrichtungen, je eine Fahrt; Knotenanteil im Mittel der 12 größten
Knoten.)

**Strecken schadet (+3,8′ bei bis zu 4′ je Kante), und die Knoten werden dadurch nicht einmal
deutlicher (59 % → 56 %).** Mit Systemzeiten werden die Kanten zwar „ITF-gerecht“, aber die
Minuten sitzen nicht dort, wo die Reisezeitsuche sie braucht: Sie legt ohnehin keine Vollknoten
(§ 5), also hilft die Systemzeit nicht. **Kürzen auf die Systemzeit bringt hier nichts** (198,3′
gegen 198,2′, 37 Minuten Ausbau verteilt über viele Kanten), spart aber 2 Fahrzeuge – weniger als
3′ auf einem einzigen Westbahn-Abschnitt (+1,0′, § 6). Für ein weißes Blatt heißt das:
**Systemzeiten sind kein Selbstzweck**; Ausbau gehört dorthin, wo viele Relationen fahren, nicht
dorthin, wo eine Kante knapp an k · 30′ vorbeigeht.

## 9. Durchbindungen

`weiss durch` nimmt jedes Paar von Linien, die am selben Knoten enden und beginnen (gleiche
Gattungsgruppe, gleicher Takt, keine Grenzlinie), macht daraus eine Linie mit 2′ Aufenthalt, legt
die Netzgrafik ab dem Reisezeitoptimum neu und vergleicht mit einer gleich langen Nachsuche ohne
Durchbindung. Zugfolgen gelten wie vorher; eine Durchbindung kann also keinen Konflikt verstecken.

| Knoten  | Durchbindung                                      | Δ Reisezeit | Δ Fahrzeuge | Konflikte | mit 10′ Umsteigewiderstand |
| ------- | ------------------------------------------------- | ----------: | ----------: | --------: | -------------------------: |
| Graz    | ICE Salzburg – Graz + IR Graz – Innsbruck         |      −0,34′ |          −1 |     1 min |              −0,19′, −1 Fz |
| Wien    | REX Flughafen – Wien + REX Wien – Neusiedl        |      −0,04′ |          −1 |     1 min |              −0,39′, ±0 Fz |
| Graz    | ICE Salzburg – Graz + IR Graz – Linz              |      +0,15′ |          ±0 |     1 min |              −0,25′, ±0 Fz |
| Wien    | CJX Wiener Neustadt – Wien + REX Wien – Neusiedl  |      +0,15′ |          −2 |     4 min |              +0,06′, −2 Fz |
| Villach | RJX Břeclav – Villach + IC Villach – Salzburg     |      −0,15′ |          −4 |     9 min |              −0,44′, −4 Fz |
| Wien    | CJX Wiener Neustadt – Wien + REX Wien – Flughafen |      +1,03′ |          −1 |    10 min |              +0,56′, ±0 Fz |

(Bezug: Reisezeitoptimum mit gleich langer Nachsuche, 198,3′ und 118 Fahrzeuge;
[at/durchbindung.md](weisser-fahrplan/at/durchbindung.md).)

**Keine der sechs Durchbindungen im nationalen Modell lohnt ohne Weiteres.** Jede erzeugt
mindestens eine Konfliktminute, weil die durchgebundene Linie die Lagen beider Teile erben muss.
Die Reisezeitänderungen liegen im Suchrauschen (±0,3′). Interessant ist **Villach: RJX Břeclav –
Villach und IC Villach – Salzburg durchgebunden sparen 4 Fahrzeuge** bei gleicher Reisezeit, aber
mit 9 Konfliktminuten – ein Fall für eine Prüfung mit echten Trassen. Durchbindung ist in diesem
Modell eine Umlauf- und Betriebsfrage, keine Reisezeitfrage – die Rechnung im ganzen Netz (76
Kandidaten nach dem einfachen Check in § 3.4) steht noch aus (§ 16).

## 10. Umsteigewiderstand

Fahrgäste meiden Umstiege mehr, als die Wartezeit allein sagt; Verkehrsmodelle rechnen 5–10′ je
Umstieg dazu. Mit `--penalty 10` zählt jede Reisezeit 10′ je Umstieg mehr (der Connection Scan
führt die Strafminuten je Startminute mit). Dieselben Rechnungen, national:

| mit 10′ je Umstieg         | wahrgenommene Reisezeit | Fahrzeuge |
| -------------------------- | ----------------------: | --------: |
| heute                      |                  208,5′ |       122 |
| Umsteigeoptimum            |                  209,1′ |       118 |
| Reisezeitsuche ab heute    |                  205,7′ |       117 |
| Reisezeitsuche ab Zufall 1 |              **205,1′** |       119 |

Der Gewinn gegenüber heute (−3,4′) ist so groß wie ohne Umsteigewiderstand (−3,5′), der
Knotenanteil bleibt (59 % → 58 %), die Knotenpreise ändern sich wenig (Attnang +0,16′, Graz
+0,75′, Bruck/Mur +1,06′, Bischofshofen +2,90′; Linz und Innsbruck wieder ohne Wirkung), und die
Durchbindungen bleiben im Rauschen (§ 9). Neu oben auf der Gewinnerliste: Selzthal – Summerau
287′ → 226′. **Die Ergebnisse hängen also nicht an der Annahme „Umsteigen kostet nur
Wartezeit“.** Tabellen: [at/umsteigen-10/](weisser-fahrplan/at/umsteigen-10/travel.md).

## 11. Das ganze Netz

Das nationale Modell kennt keine S-Bahnen und Regionalzüge – genau die Linien, für die
Knoten im Fernverkehr da sind. Im ganzen Netz (292 Knoten, 452 Linienrichtungen, davon 390
verschiebbar; 84 391 verbundene Ortspaare) dieselben Rechnungen. Eine Auswertung dauert hier
137 ms statt ≈ 1 ms; die Reisezeitsuche lief deshalb nur ab heute, mit grober Minutenwahl (jede 5. Minute und ±5′ um die aktuelle), auf dem zweiten Rechner 27 Minuten. Die Zahlen sind also
eher zu vorsichtig.

| ganzes Netz, symmetrisch | mittlere Reisezeit | Fahrzeuge | Ø Umsteigewartezeit | Anschlüsse ≤ 9′ | Konfliktminuten |
| ------------------------ | -----------------: | --------: | ------------------: | --------------: | --------------: |
| heute                    |             220,6′ |       645 |               33,5′ |            16 % |               0 |
| Umsteigeoptimum          |             221,5′ |       641 |               30,6′ |            21 % |              59 |
| Reisezeitsuche ab heute  |         **216,5′** |   **622** |                   – |               – |               0 |

- **Reisezeit −4,1′ (−1,9 %) und 23 Fahrzeuge weniger (−3,6 %)**, ohne einen Fernzug um mehr
  als 3′ zu verschieben. National waren es −3,5′ und −5 Fahrzeuge (§ 5).
- **Das Umsteigemodell scheitert im ganzen Netz.** Die beste von 16 Läufen senkt die
  Umsteigewartezeit von 33,5′ auf 30,6′, hat aber 59 Konfliktminuten auf gemeinsamen Gleisen und
  verlängert die Reisezeit (+0,9′). Bei 12 793 Termen reichen 4 Mio. Schritte nicht; heute ist
  hier ein besserer Startpunkt als jede Zufallslösung.
- **Verschoben wird fast nur der Regionalverkehr:** 242 von 390 Richtungen bewegen sich. Um 5′
  oder mehr: 53 R-, 38 S-, 26 REX-, 5 SLB-, 2 CJX-Richtungen, dazu WB Semmering–Wien und WHB
  Krems–Emmersdorf; im Fernverkehr nur IR Ljubljana–Villach (±27′). Kein RJX, RJ, EC, ICE oder IC.
  Beispiel: R Kleinreifling–Weißenbach-St. Gallen −51′.
- **Gewinner sind Nebenbahnen, deren Zubringer heute knapp am Anschluss vorbeifahren:**
  Zeltweg–Kitzbühel 422′ → 319′, Scheibbs–Kleinreifling 272′ → 173′, Traiskirchen
  Aspangbahn–Weißenbach-St. Gallen 336′ → 238′. **Verlierer gibt es auch:** Die
  Zweistundenlinie über Kitzbühel ist um eine Stunde versetzt; von Westen dauert es nun länger
  (München–Kitzbühel 310′ → 370′, Garmisch–Kitzbühel +60′), ebenso Waidhofen/Ybbs–Wels Messe
  112′ → 162′.
- **Die Reisezeitsuche baut keine Knoten.** Der mittlere Knotenanteil (Anteil der Anschlüsse
  um :00/:30) sinkt von 50 % auf 47 %; Anschlüsse werden auf viele Minuten verteilt.

![Knotenuhren ganzes Netz: heute und Umsteigeoptimum](weisser-fahrplan/voll/knotenuhren.svg)

![Gewinner und Verlierer im ganzen Netz](weisser-fahrplan/voll/reisezeit-reisezeitoptimum.svg)

Alle Tabellen: [voll/travel.md](weisser-fahrplan/voll/travel.md),
[voll/reisezeit.md](weisser-fahrplan/voll/reisezeit.md),
[voll/pesp.md](weisser-fahrplan/voll/pesp.md).

**Knotenpreise im ganzen Netz** ([voll/knoten.md](weisser-fahrplan/voll/knoten.md); Basis
Reisezeitoptimum ohne Knotenvorgabe): Wien Hbf 31 % → 34 % für +0,01′, Linz 41 % → 51 % für
+0,22′, Salzburg 39 % → 64 % für −0,08′, Graz 46 % → 52 % für +0,12′, Innsbruck 25 % → 48 % für
−0,08′, Klagenfurt 56 % → 69 % für +0,18′. Kein Knoten kostet mehr als ¼ Minute; in Salzburg
und Innsbruck findet die Suche mit Knotenvorgabe sogar eine leicht bessere Lösung (die Suche ist
nicht exakt). National kostete der Vollknoten Bischofshofen +3,26′ (§ 7). Mit Regionalverkehr
sind Knoten also fast gratis – das stützt die Vermutung, dass das nationale Modell Knoten
unterschätzt.

## 12. Mindestangebot

Der Gegenpol zur Minutensuche: Was kostet es, das Angebot anzuheben? Rechnung mit der Umlaufformel
(Fahrzeuge = ⌈(Fahrzeit hin + zurück + 2 Mindestwenden) / Takt⌉) und 18 Betriebsstunden, im ganzen
Netz ([voll/angebot.md](weisser-fahrplan/voll/angebot.md), jede Linie einzeln):

| Anhebung                                | Linien | Fahrzeuge im Grundtakt | Zug-km je Tag |
| --------------------------------------- | -----: | ---------------------: | ------------: |
| alle 120′-Linien auf 60′                |     47 |        111 → 197 (+86) |       +42 100 |
| – davon Fernverkehr                     |     19 |                    +52 |       +25 400 |
| – davon REX/CJX                         |      7 |                    +10 |        +5 100 |
| – davon S/R/Privatbahn                  |     21 |                    +24 |       +11 600 |
| alle S-Bahnen mit 60′ oder mehr auf 30′ |     39 |       113 → 218 (+105) |       +55 900 |
| alle REX/CJX auf 30′                    |     31 |         73 → 154 (+81) |       +39 700 |

Zum Maßstab: Heute fahren an einem Werktag ≈ 463 000 Zug-km (§ 2.1 der Planung), und das ganze
Netz braucht im Grundtaktmodell 645 Fahrzeuge. **Ein Stundentakt auf allen heutigen
Regionallinien mit 2-Stunden-Takt kostet 34 Fahrzeuge und ≈ 16 700 Zug-km (+3,6 %)** – der
große Posten beim „Stundentakt überall“ sind die zweistündlichen Fernzüge (z. B. RJX Buchs–Wien
7 → 14, IR Graz–Innsbruck 7 → 13 Fahrzeuge). Halbstundentakt auf allen S-Bahnen ist mit +105
Fahrzeugen der teuerste Schritt. Für 17 der 47 Linien fehlen km (Kanten ohne km im Modell); die
km-Zahlen sind daher zu niedrig. Fahrzeuge zählen je Linie, ein gemeinsamer Umlauf über Linien
hinweg spart davon etwas.

## 13. Regionen

Jedes Land für sich (Länder-Modell mit allen Gattungen, Linien an der Landesgrenze geschnitten),
Reisezeitsuche mit 4 Runden und 2 Zufallsstarts; gezeigt ist je Land die beste Suche mit den
wenigsten Konfliktminuten ([regionen.md](weisser-fahrplan/regionen.md)):

| Land             | mittlere Reisezeit heute | Reisezeitoptimum |        Änderung | Fahrzeuge heute → Optimum | Knotenanteil heute → Optimum | Konfliktminuten |
| ---------------- | -----------------------: | ---------------: | --------------: | ------------------------: | ---------------------------: | --------------: |
| Burgenland       |                    84.0′ |            77.7′ |  -6.3′ (-7.5 %) |                   26 → 25 |                  66 % → 59 % |               0 |
| Kärnten          |                    89.2′ |            84.0′ |  -5.2′ (-5.8 %) |                   43 → 43 |                  60 % → 58 % |               0 |
| Niederösterreich |                    97.6′ |            93.9′ |  -3.7′ (-3.8 %) |                 259 → 252 |                  53 % → 51 % |               0 |
| Oberösterreich   |                   125.7′ |           114.0′ | -11.7′ (-9.3 %) |                   96 → 94 |                  56 % → 59 % |               0 |
| Salzburg         |                    82.4′ |            78.7′ |  -3.7′ (-4.5 %) |                   51 → 51 |                  54 % → 54 % |               0 |
| Steiermark       |                   116.8′ |           110.5′ |  -6.3′ (-5.4 %) |                   90 → 85 |                  57 % → 54 % |               0 |
| Tirol            |                    91.2′ |            90.3′ |  -0.9′ (-1.0 %) |                   71 → 70 |                  60 % → 57 % |               0 |
| Vorarlberg       |                    50.9′ |            50.0′ |  -0.9′ (-1.8 %) |                   25 → 25 |                  71 % → 68 % |               0 |
| Wien             |                    54.0′ |            50.1′ |  -3.9′ (-7.2 %) |                  100 → 95 |                  49 % → 46 % |               1 |

- **Oberösterreich gewinnt am meisten (−11,7′, −9,3 %).** Beispiel: Attersee–Selzthal 300′ →
  224′; dafür wird der REX Linz–Weißenbach-St. Gallen um eine Stunde versetzt (−58′/+57′) und die
  S Linz–Summerau um −52′.
- **Burgenland (−7,5 %) und Wien (−7,2 %) folgen.** In Wien findet keine Suche eine
  konfliktfreie Lösung; die beste hat 1 Konfliktminute.
- **Tirol und Vorarlberg sind schon nahe am Modelloptimum** (je −0,9′).
- **Fahrzeuge sinken leicht** (Niederösterreich 259 → 252, Wien 100 → 95, Steiermark 90 → 85).
- **Knoten entstehen nicht von selbst:** Der Knotenanteil fällt in 7 von 9 Ländern, nur
  Oberösterreich steigt (56 % → 59 %).

## 14. Grenzen des Modells und Datengrundlage

Was die Zahlen **nicht** sind:

- **Feste Linien, feste Fahrzeiten.** Verschoben werden nur Minuten. Ein echtes weißes Blatt würde
  Linienwege, Takte, Halte und Fahrzeitreserven mitplanen (§ 6.2 der Planung); hier ist es die
  erste, billigste Stufe: „gleiches Angebot, andere Netzgrafik“.
- **Nachfrage = Knotengröße.** Gewicht eines Knotenpaars ist das Produkt der Linienzahlen. Das
  überschätzt Umsteigeknoten und unterschätzt große Städte mit wenig Linien (Wien zählt über viele
  Knoten). Kleine Knoten verlieren in fast jedem Optimum – sie zählen wenig. Eine Nachfrage aus
  Einwohnern oder Pendlerdaten ändert das (Lizenz vorher klären).
- **Suchrauschen.** Die Suche ist heuristisch; zwei Läufe mit anderem Zufallsstart unterscheiden sich
  um bis zu ≈ 1′ mittlere Reisezeit (z. B. Preis 0′ in § 8 liegt über 0,1′). Unterschiede unter
  0,5′ sind nicht belastbar; die Vergleiche hier starten deshalb, wo möglich, vom selben Optimum und
  vergleichen mit einer gleich langen Nachsuche ohne Änderung.
- **Zugfolge nur an Knotenkanten.** Blockabschnitte, Überholgleise, eingleisige Kreuzungen und
  Bahnsteiggleise sieht das Modell nicht. Dass nur Zugfolgen zählen, die heute schon eingehalten
  sind, ist großzügig für das Bestehende und streng für Neues.
- **Grundtakt statt Tagesfahrplan.** Ein Stundenbild, keine Betriebszeiten, keine Verstärker, keine
  Nachtzüge.

**Datengrundlage.** Alles ist gegen das ÖBB-GTFS (Fahrplan 2027) geprüft:

- **Referenztag 2027-11-16 statt 2027-03-09.** Am Standardtag der Netzgrafik laufen drei lange
  Sperren: der Korridor Kufstein – Rosenheim – Salzburg und die Tauernbahn (9. Februar bis 9. Juli 2027; die RJX Innsbruck – Salzburg fahren dann über Zell am See, Tauernzüge gar nicht) und
  die Wiener Stammstrecke (bis Oktober). Am 16. November fahren alle drei; allein das senkt die
  mittlere Reisezeit national von 252,7′ auf 201,8′.
- **Linienbildung im Netz-Build.** Der Build fasst Züge nach Gattung, Endbahnhof und Zugnummer zu
  Linien zusammen. Saubere 2-Stunden-Takte (Arlberg, Innsbruck – Graz, Wien – Spittal) zerfallen
  so in Teilstücke mit Lücken, etwa weil EC 163/164 einzelne Trassen im RJX- bzw. IR-Takt belegen;
  dünne Regionallinien (Attnang – Bad Aussee, Hartberg – Fehring) zerfallen in Stücke mit 2–3
  Fahrten. `weiss` fängt das mit der 120′-Regel auf (§ 2); richtig wäre, im Build Linien über die
  Trasse (gleiche Minuten, gleicher Laufweg) zu bilden.
- **Ganzes Netz über Zugnummern zusammengeführt.** Das nationale Modell hält nur an seinen 42
  Knoten. `weiss … full` holt die Zwischenhalte derselben Züge aus den Länder-Modellen, fügt an
  Landesgrenzen geschnittene Stücke zusammen und nimmt regionale Linien dazu, deren Züge national
  fehlen (REX Wien – Bratislava, Krems, Laa, Retz, Eisenstadt, Badner Bahn, WestBahn Wien – Linz).
  Damit sind fast alle Ortspaare verbunden (`weiss bench full --unreached`); nur Schrambach (5
  Fahrten, kein Takt) bleibt abgeschnitten. Wo sich Züge nur teilweise decken (RJX Flughafen Wien –
  Linz, CJX Payerbach), können einzelne Fahrten doppelt zählen.
- **WestBahn fehlt im nationalen Modell.** Die nationalen Rechnungen sind ohne den zweiten Anbieter
  auf der Westbahn; im ganzen Netz ist er zwischen Wien und Linz dabei.
- **Linz Hbf – Urfahr.** Die Mühlkreisbahn hat kein Gleis zum ÖBB-Netz; `weiss` kennt einen
  Übergang mit 15′ (Straßenbahn 3/4, 11′ Fahrt plus Warten, zählt als Umstieg).

## 15. Zwischenfazit

Stand 16. November 2027, nationales Modell (Fernverkehr + REX/CJX, 42 Knoten, 86
Linienrichtungen), wenn nicht anders angegeben. Quelle jeder Zahl in Klammern.

**Ergebnisse**

1. **Neu gelegte Minuten bringen national 3,5′ (−1,7 %) und 5 Fahrzeuge.** Mittlere Reisezeit
   201,8′ → 198,3′, Fahrzeuge im Grundtakt 122 → 117. _Beispiel:_ Linz – Leoben 210′ → 170′
   (−40′), weil der zweistündliche REX Selzthal – Linz 45′ früher fährt. Verlierer gibt es auch:
   Leoben – Hegyeshalom 214′ → 248′ (+34′). ([at/travel.md](weisser-fahrplan/at/travel.md))
2. **Das Umsteigemodell (PESP) optimiert am Fahrgast vorbei.** Sein Optimum senkt die Punktzahl um
   12 % (198 255 → 175 163), die mittlere Reisezeit steigt dabei um 0,8′ (201,8′ → 202,6′). Das
   Reisezeitoptimum ist umgekehrt im Umsteigemodell 2 % schlechter als heute (203 092).
   ([at/travel.md](weisser-fahrplan/at/travel.md))
3. **Das Gerüst bleibt, die Ränder wandern.** 47 von 86 Richtungen verschieben sich, aber kein RJX,
   RJ oder CJX um mehr als 2′. Die größten Verschiebungen sind REX und IR: REX Selzthal – Linz −45′,
   REX Wels – Linz −28′, IR Klagenfurt – Graz ±27′. ([at/travel.md](weisser-fahrplan/at/travel.md))
4. **Vollknoten kosten je Knoten 0 bis 3,3′.** Attnang-Puchheim wird für +0,28′ ein reiner
   :00/:30-Knoten (62 % → 100 % der Halte), Graz kostet +0,86′ (32 % → 64 %), Bruck/Mur +1,31′,
   Bischofshofen +3,26′. Innsbruck hat heute 0 % Halte um :00/:30 (es ist ein :15/:45-Knoten) und
   kommt auch erzwungen nur auf 25 %. ([at/knoten.md](weisser-fahrplan/at/knoten.md))
5. **Schneller fahren bringt wenig, solange die anderen Linien ihre Minuten behalten.** Fährt jeder
   Zug zwischen St. Pölten und Amstetten 3′ schneller und alles andere bleibt, wie es ist, sinkt die
   mittlere Reisezeit um 0,29′: Die Züge kommen früher an und warten dann auf dieselben
   Anschlüsse wie vorher. Legt man danach die Abfahrtsminuten aller Linien neu, sind es 1,03′ –
   72 % des Gewinns kommen aus dem Neulegen. Auf Wien Hbf – Flughafen wird es ohne neue Lage sogar
   0,55′ schlechter, mit neuer Lage 0,31′ besser.
   ([at/minuten-reisezeit.md](weisser-fahrplan/at/minuten-reisezeit.md))
6. **Bei den Wenden liegen 17 Fahrzeuge.** Die 32 Linien mit Wende an beiden Enden brauchen heute
   122 Fahrzeuge, mit Mindestwendezeiten (10/6/4′) 105 (−14 %). _Beispiel:_ Der zweistündliche
   REX Selzthal – Linz fährt 204′ hin und zurück und wendet 68′ bzw. 88′; mit 6′ Wende reichen 2
   statt 3 Fahrzeuge. ([at/check.md](weisser-fahrplan/at/check.md), Wende-Luft)
7. **Ein weißes Blatt landet beim selben Optimum wie heute.** Die beste von 48 Suchen ab
   Zufallsminuten erreicht im Umsteigemodell genau den Wert der Suche ab heute (175 229); der
   Median liegt 4 % darüber (182 597). ([at/explore.md](weisser-fahrplan/at/explore.md))

**Daten**

8. **Der Referenztag entscheidet mehr als jede Optimierung.** Am 9. März 2027 (Korridor, Tauern,
   Stammstrecke gesperrt) liegt die mittlere Reisezeit national bei 252,7′, am 16. November bei
   201,8′ – 51′ Unterschied gegenüber 3,5′ durch Optimierung. _Beispiel:_ Die RJX Innsbruck –
   Salzburg fahren am 9. März über Zell am See, am 16. November über Rosenheim. (§ 14)
9. **Das Netzmodell zerlegt Takte.** Der IR Innsbruck – Graz fährt laut ÖBB-GTFS alle zwei
   Stunden (Selzthal :29/:35), steht im Modell aber ohne Takt, weil EC 163/164 einzelne Trassen
   belegen und eigene Linien werden. Ohne die 120′-Regel in `weiss` fehlte er. (§ 14)

**Offen**

- **Nachfrage:** Die Gewichte sind Linienzahlen, nicht Fahrgäste. _Beispiel:_ Der REX St. Pölten –
  Krems verschiebt sich um 28′; Krems gewinnt nach Westen (Innsbruck – Krems −32′, in 8 der 12
  größten Gewinnerrelationen) und verliert nach St. Valentin (+28′) und Amstetten (+24′). Ob das
  gut ist, hängt davon ab, wie viele Menschen in welche Richtung fahren – das weiß das Modell nicht.
- **Güte der Suche:** Die sechs Suchen ab Zufallsminuten enden zwischen 198,8′ und 201,5′, die
  beste ab heute bei 198,3′. Wie weit 198,3′ vom echten Optimum liegt, sagt erst eine untere
  Schranke aus einem exakten Solver (§ 16).
- **Kapazität:** Wien Hbf als Vollknoten kostet +0,74′ (28 % → 48 %); ob die Bahnsteige dafür
  reichen, prüft das Modell nicht.

## 16. Wie weiter

Was die Experimente nahelegen, in der Reihenfolge, in der es sich lohnt:

1. **Linien im Netz-Build über Trassen bilden** (§ 14): zweistündliche Achsen als ein Takt statt
   Teilstücke, Linien über Landesgrenzen hinweg; dann braucht `weiss` weder die 120′-Regel noch das
   Zusammenführen über Zugnummern.
2. **Nachfrage statt Linienzahl:** ein Gravitationsmodell aus Einwohnern (Statistik Austria,
   Gemeinden) oder Pendlerströmen. Erst prüfen, unter welcher Lizenz die Daten stehen. Mit einer
   echten Nachfrage werden die Gewinner-/Verliererkarten belastbar, und die Frage „Vollknoten
   ja/nein“ bekommt eine Antwort je Knoten.
3. **Exakter Solver als Gegenprobe:** das Umsteigemodell für Tirol oder die Weststrecke als CP-SAT-
   oder MIP-Modell exportieren. Eine untere Schranke zeigt, wie weit die Heuristik vom Optimum ist
   (heute unbekannt).
4. **Linienplanung:** der nächste Freiheitsgrad nach den Minuten. Startpool aus heutigen Linien plus
   Durchbindungen (§ 9) und Teilungen; Auswahl mit HiGHS nach Fahrzeugen und Reisezeit. Die
   Durchbindungs-Rechnung zeigt schon, wie man eine Änderung einzeln bewertet.
5. **Fahrzeitreserven als Variable:** Die Systemzeiten-Rechnung (§ 8) zeigt, dass pauschales
   Strecken schadet. Gezielt: je Kante ein Spielraum von 0–3′ Reserve, den der Solver nutzen darf,
   wenn er dafür einen Anschluss gewinnt (PESP-Spannen statt fester Fahrzeiten).
6. **Kapazität genauer:** Zugfolge aus Blockabschnitten (VzG-Signale), Kreuzungsbahnhöfe auf
   eingleisigen Strecken, Bahnsteiggleise in den Knoten. Ohne das ist jeder Vollknoten in Wien Hbf
   oder Linz eine Vermutung.
7. **Umläufe über Linien hinweg:** Fahrzeuge nicht je Linie, sondern als Umlaufplan (ein Fahrzeug
   fährt nach der Wende eine andere Linie). Das ist die Verallgemeinerung von Durchbindung und
   Wende-Luft und dürfte mehr Fahrzeuge sparen als beide.
8. **Seite in zugx (`/weiss`):** heute und weiß nebeneinander – Knotenuhren, Gewinnerkarte, Regler
   für Fahrzeugpreis und Umsteigewiderstand, Link in den Netzgrafik-Editor. Die Auswertung ist mit
   3 ms national schnell genug für den Browser (WebAssembly wie `crates/route`).
9. **Robustheit:** Verspätungen über die Anschlüsse fortpflanzen (Monte Carlo auf dem Grundtakt).
   Ein Optimum mit lauter 4′-Anschlüssen ist auf dem Papier schnell und im Betrieb fragil; die
   Frage ist, wie viel Reisezeit eine Mindestreserve von 1–2′ kostet.

### 16.1 Sofort rechenbar, ohne neue Daten

Mit `weiss` gehen ohne neue Daten noch diese Läufe (jeweils über Nacht auf dem ganzen Netz, Minuten
national):

| Frage                                                           | Befehl                                             |
| --------------------------------------------------------------- | -------------------------------------------------- |
| Welche Durchbindungen lohnen im ganzen Netz?                    | `weiss durch full --sym --coarse --rounds 1`       |
| Wo ist eine Minute im ganzen Netz am meisten wert?              | `weiss minutes full --sym --pax --coarse`          |
| Was kosten Fahrzeuge und Symmetrie im ganzen Netz?              | `weiss scenarios full --sym --coarse --rounds 1`   |
| Knotenpreise für alle 15 großen Knoten im ganzen Netz           | `weiss knots full --sym --coarse --rounds 1`       |
| Wie empfindlich sind die Ergebnisse auf den Umsteigewiderstand? | `weiss travel <netz> --sym --penalty 5` bzw. `15`  |
| Welche Region gewinnt mit asymmetrischem Fahrplan am meisten?   | `weiss travel regions/at-*/netz.toml` ohne `--sym` |
