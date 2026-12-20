# Weißer Fahrplan: erste Experimente

Erste Rechnungen zum Gedankenexperiment aus [weisser-fahrplan.md](weisser-fahrplan.md): Wie sähe der
österreichische Taktfahrplan aus, wenn man die Minuten aller Linien neu legen dürfte – und was lernt
man daraus über den heutigen? Alles hier ist ohne Nachfragedaten und ohne externen Solver gerechnet,
mit dem Rust-Programm `weiss` (`crates/weiss`, Befehle in
[scripts/weisser-fahrplan/README.md](../scripts/weisser-fahrplan/README.md)). Die Zahlen sind
Modellzahlen: gut für Vergleiche und Richtungen, nicht für Fahrplanentwürfe.

**Stand:** Referenztag Dienstag 2027-11-16 (Netzgrafik-Modelle mit
`scripts/weisser-fahrplan/netz-tag.sh`), nicht der Standardtag der Netzgrafik: Am 9. März 2027 sind
Korridor, Tauernbahn und Wiener Stammstrecke gesperrt (§ 14). **§§ 11–13 und 15 sind neu gerechnet; die
Zahlen in §§ 1–10 stammen noch vom 9. März und werden gerade neu gerechnet.** Neu rechnen:
`NETZ_DIR=.cache/netz-2027-11-16 scripts/weisser-fahrplan/run.sh` (ebenso `run-more.sh`,
`run-full.sh`).

## Inhalt

1. [Auf einen Blick](#1-auf-einen-blick)
2. [Modell und Werkzeug](#2-modell-und-werkzeug)
3. [Ausgangslage ohne Optimierung](#3-ausgangslage-ohne-optimierung)
4. [Umsteigemodell: der klassische PESP-Ansatz](#4-umsteigemodell-der-klassische-pesp-ansatz)
5. [Reisezeit als Ziel](#5-reisezeit-als-ziel)
6. [Was ist eine Minute wert?](#6-was-ist-eine-minute-wert)
7. [Was kostet ein Vollknoten?](#7-was-kostet-ein-vollknoten)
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

1. **Mit denselben Linien und Fahrzeiten ginge es national ≈ 6′ (2,3 %) schneller und mit 5
   Fahrzeugen weniger** (mittlere Reisezeit zwischen allen Knoten 252,7′ → 246,8′, 135 → 130
   Fahrzeuge im Grundtakt). In den Ländern 1–8 % (§ 13). Im ganzen Netz mit
   S-Bahnen und Regionalzügen (16. November) sind es −4,1′ (−1,9 %) und 23 Fahrzeuge weniger (§ 11).
2. **Das Gerüst ist gut, die Ränder nicht.** Westbahn-RJX, Südbahn-RJ und CJX bleiben fast auf
   ihrer Minute; was sich bewegt, sind die zweistündlichen Linien (oft um genau eine Stunde) und
   die REX-Zubringer. Die Gewinne landen in Kärnten und der Steiermark (§ 5).
3. **Das Lehrbuch-Ziel führt in die Irre.** Das Umsteigemodell (gewichtete Wartezeit) wird um 15 %
   besser, die Reisezeit fast nicht (−1,5′), und es erzeugt Verlierer. Ein weißer Fahrplan sollte
   auf Reisezeit optimieren (§ 4, § 5).
4. **Vollknoten sind je Knoten eine eigene Frage.** Salzburg, Graz, Klagenfurt, Attnang gibt es
   fast umsonst als :00/:30-Knoten; Linz, Wien Hbf und Innsbruck kosten 0,6–1,8′ Netzreisezeit
   und erreichen trotzdem keinen sauberen Knoten (Innsbruck ist ein :15/:45-Knoten) (§ 7).
5. **Fahrzeitgewinn wirkt nur, wenn man die Abfahrtsminuten neu legt.** 3′ schneller auf einem Westbahn-Abschnitt
   bringen mit neu gelegten Linien ≈ 1,2′ für das ganze Netz, ohne sie kosten sie ≈ 2′. Züge
   absichtlich auf ITF-Systemzeiten zu verlangsamen schadet (§ 6, § 8).
6. **Fahrzeuge sind billig zu sparen, Symmetrie ist billig zu halten.** Acht Fahrzeuge weniger als
   heute kosten ≈ 1′ gegenüber dem Reisezeitoptimum; Symmetrie kostet mit Fahrzeugpreis fast
   nichts. Die Wende-Luft heute: 13 % der Fahrzeuge im Grundtakt (§ 3, § 8).
7. **Ein Stundentakt auf allen regionalen 2-Stunden-Linien kostet ≈ 31 Fahrzeuge und +4 %
   Zug-km**; teuer sind die zweistündlichen Fernzüge und der Halbstundentakt auf allen S-Bahnen
   (§ 12).

Die nächsten Schritte stehen in § 16: echte Nachfrage, exakter Solver als Gegenprobe, dann
Linienplanung.

## 2. Modell und Werkzeug

**Netzgrafik** heißt hier, wie in der Schweizer Planung, der Taktfahrplan selbst, nicht seine
Zeichnung: welche Linie in welcher Minute an welchem Knoten ankommt und abfährt, und damit welche
Anschlüsse es gibt. Die Grafik (Knoten als Kreise, Linien mit Minuten, etwa im Netzgrafik-Editor)
ist nur die übliche Darstellung davon. „Netzgrafik neu legen“ heißt: die Abfahrtsminuten der Linien
neu festlegen.

**Netz.** Zwei Modelle:

- **national:** `packages/netz/data/netz.toml`, Fernverkehr und REX/CJX, 42 Knoten, 62 Linien, 90
  Linienrichtungen;
- **ganzes Netz** (`weiss … full`): das nationale Modell plus alle S-, R- und Privatbahnlinien der
  neun Länder-Modelle (`regions/at-*/netz.toml`), 279 Knoten, 239 Linien, 383 Linienrichtungen.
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
  ein Fahrzeug weniger (§ 8.1) oder feste Grenzzeiten (§ 8.2). „Linz kostet +1′“ heißt: Mit Linz
  als Vollknoten braucht die durchschnittliche Reise im Netz 1 Minute länger als im besten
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

Am schnellsten angebunden ist Wien (Meidling 57 km/h, Hbf 56 km/h im Mittel zu allen Knoten ≥ 30 km),
am langsamsten die Stichstrecken und Nebenbahnen: Mühlkreisbahn (Rottenegg 18, Aigen-Schlägl 19,
Linz Urfahr 19 km/h), Tamsweg 22, Gesäuse (Weißenbach-St. Gallen 22), Mariazell 25, Lavanttal
(Wolfsberg 25).

Tabellen: [voll/tempo.md](weisser-fahrplan/voll/tempo.md), national:
[at/tempo.md](weisser-fahrplan/at/tempo.md).

### 3.3 ITF-Kantencheck

Zwischen zwei Vollknoten muss die Fahrzeit plus Umsteigezeit ein Vielfaches von 30′ sein. Für jede
Kante zwischen zwei Knoten (≥ 10′, schnellster haltender FV- oder REX-Zug):

![ITF-Kantencheck](weisser-fahrplan/at/itf-kanten.svg)

Von **54 Kanten passen 10 auf ±2′**, 22 sind 3–15′ zu lang (rot: hier fehlen Minuten, Kandidaten
für Ausbau oder für einen Knoten an anderer Stelle), 22 haben 3–14′ Luft (blau: Zeit, die heute im
Knoten verloren geht oder für Reserve da ist). Die großen roten Kanten: Wien Meidling – Bruck/Mur
(101′, +15′), Graz – Klagenfurt (41′ über die Koralmbahn, +15′), Leoben – Selzthal, Salzburg –
Bischofshofen (+13′), Linz – Salzburg (67′, +11′), Wien Westbahnhof – St. Pölten (CJX, +10′).

Details und alle Kanten: [at/check.md](weisser-fahrplan/at/check.md).

### 3.4 Wende-Luft, Durchbindungen, Taktlücken

- **Wende-Luft:** 35 Linien mit Wende an beiden Enden brauchen im Grundtakt nach Umlaufformel
  **135 Fahrzeuge, mit Mindestwendezeiten 117 – 18 weniger (13 %)**. Im ganzen Netz 149 Linien,
  **570 → 514 Fahrzeuge (−56, 10 %)**. Die Luft ist das Potenzial eines Fahrplans, der Wenden
  mitplant; sie ist eine Obergrenze, weil Wendezeiten auch Pufferzeiten sind.
- **Durchbindungen:** 10 Paare national (57 im ganzen Netz), bei denen eine Linie endet und eine
  andere gleicher Gattungsgruppe und gleichen Takts 4–15′ später am selben Knoten beginnt. Was sie
  wirklich bringen, rechnet § 9.
- **Taktlücken:** 23 Abschnitte, auf denen Fernverkehr und REX zusammen ungleichmäßig fahren (größte
  Lücke ≥ 1,5 × gleichmäßiger Abstand), z. B. Graz → Bruck/Mur 3 Züge/h mit 45′ Lücke, Salzburg →
  Attnang 2 Züge/h im Abstand von 4′ und dann 56′ nichts.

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
Suche über ≈ 90 Zahlen statt Tausenden, und Simulated Annealing reicht. Die „Kosten“ in der Tabelle
sind die Punktzahl aus § 2.

| national                                 |  Kosten | Ø Umsteigewartezeit | Anschlüsse ≤ 9′ | Fahrzeuge |
| ---------------------------------------- | ------: | ------------------: | --------------: | --------: |
| heute                                    | 170 813 |               38,2′ |            16 % |       135 |
| Optimum ab heute (beste von 16)          | 146 093 |               33,1′ |            23 % |       131 |
| Optimum ab Zufallsminuten (beste von 16) | 146 131 |               33,1′ |            23 % |       131 |

Das Umsteigemodell drückt die gewichtete Wartezeit um 15 % und spart 4 Fahrzeuge. Die Knoten
werden dabei **nicht** deutlicher: Der Knotenanteil (Halte mit Ankunft ≤ 10′ vor und Abfahrt ≤ 10′
nach einer Knotenminute) bleibt im Mittel der 15 größten Knoten bei 60 %.

![Knotenuhren heute und Umsteigeoptimum](weisser-fahrplan/at/knotenuhren.svg)

### 4.1 Pfadabhängigkeit: wie viel ist Geschichte?

Ein weißes Blatt heißt: kein Startfahrplan. Die Suche ab 48 zufälligen Minutenvektoren landet im
Median bei 158 456, die beste bei 146 785 – praktisch so gut wie ab heute (145 808). Der heutige
Fahrplan ist also **kein besonderer Startpunkt**: Seine Minuten sind nicht „historisch eingeklemmt“,
das Modell findet ab Zufall gleich gute Lösungen.

Der schrittweise Aufbau („Linie für Linie zur jeweils besten Minute“) zeigt dagegen starke
Pfadabhängigkeit:

![Anschlussquote beim schrittweisen Aufbau](weisser-fahrplan/at/aufbau.svg)

| Aufbau                     | nach dem Aufbau | nach Suche |
| -------------------------- | --------------: | ---------: |
| Fernverkehr zuerst         |         161 204 |    146 264 |
| Regionalverkehr zuerst     |         207 061 |    147 715 |
| Zufallsreihenfolge, Median |         188 498 |    149 184 |

Fernverkehr zuerst ist als Konstruktion klar besser (die Planerregel stimmt), aber eine Suche danach
gleicht fast alles aus. Für ein weißes Blatt heißt das: **Reihenfolge ist für die Startlösung
wichtig, für das Ergebnis kaum** – wenn man danach sucht.

![Streuung der Ergebnisse je Startart](weisser-fahrplan/at/pfadabhaengigkeit.svg)

## 5. Reisezeit als Ziel

Dieselbe Freiheit (nur Minuten), aber das Ziel ist die mittlere Reisezeit aller Knotenpaare
(§ 2), nicht die Umsteigewartezeit.

| national, symmetrisch              | mittlere Reisezeit | Fahrzeuge | Kosten Umsteigemodell |
| ---------------------------------- | -----------------: | --------: | --------------------: |
| heute                              |             252,7′ |       135 |               170 813 |
| Umsteigeoptimum (§ 4)              |             251,2′ |       131 |               145 770 |
| Reisezeitsuche ab heute            |         **246,8′** |       130 |               168 763 |
| Reisezeitsuche ab Umsteigeoptimum  |             246,9′ |       129 |               170 325 |
| Reisezeitsuche ab Zufall (6 Läufe) |       247,0–250,3′ |   127–130 |     177 204 – 200 949 |

Drei Beobachtungen:

1. **Das Umsteigemodell verfehlt das Fahrgastziel.** Sein Optimum spart 15 % gewichtete
   Wartezeit, aber nur 1,5′ Reisezeit; die Reisezeitsuche spart 5,9′ (−2,3 %) und dabei 5
   Fahrzeuge, obwohl sie im Umsteigemodell kaum besser ist als heute. Die Gewichte „Fernverkehr ×
   Fernverkehr zählt neunfach“ und „jeder Umstieg zählt, egal wie viele Fahrgäste“ ziehen in eine
   andere Richtung als die Reisezeit zwischen Orten. **Für den weißen Fahrplan ist das Ziel die
   Reisezeit, nicht das Umsteigemodell** – auch wenn das Umsteigemodell 1000-mal schneller rechnet.
2. **Das Grundgerüst bleibt, die Ränder bewegen sich.** 56 von 90 Richtungen verschieben sich,
   aber die Westbahn-RJX, die stündlichen Südbahn-RJ und die CJX bewegen sich höchstens um 1′. Was wandert, sind
   die zweistündlichen Linien (oft um genau eine Stunde: IR Wörgl–Salzburg, IR Innsbruck–Graz,
   RJ nach Villach in der anderen Stunde) und die REX-Zubringer (Selzthal, Krems, Mürzzuschlag).
   Die heutige Netzgrafik ist also im Kern gut; Reserven liegen in der Abstimmung der
   2-Stunden-Takte und der Zubringer auf das Gerüst.
3. **Knoten entstehen dabei nicht.** Der Knotenanteil fällt im Mittel von 59 % auf 56 %. Die
   Reisezeit belohnt gute Anschlüsse für viele Relationen, nicht Symmetrie um eine Knotenminute.
   Auch im ganzen Netz nicht (50 % → 47 %, § 11), dort sind Knoten aber fast gratis zu haben.

![Gewinner und Verlierer: Reisezeitoptimum gegen heute](weisser-fahrplan/at/reisezeit-reisezeitoptimum.svg)

Fast alle Knoten gewinnen. Am meisten Kärnten und die Steiermark (Spittal −33′, Weststeiermark
−26′, Villach −22′, Klagenfurt −21′, Graz −15′), weil dort die zweistündlichen Linien nach Wien und
nach Westen neu zueinander liegen; Krems −16′ durch den REX nach St. Pölten. Verlierer sind
Spielfeld-Straß (+8′) und Bregenz (+4′): kleine Knoten zählen im Gewicht wenig.

Zum Vergleich das Umsteigeoptimum: weniger Gewinn und mehr Verlierer (Zell am See +10′, Bruck/Leitha
und Neusiedl +7′, Hegyeshalom +5′, auch Wien Hbf und St. Pölten leicht im Minus):

![Gewinner und Verlierer: Umsteigeoptimum gegen heute](weisser-fahrplan/at/reisezeit-umsteigeoptimum.svg)

![Knotenuhren heute und Reisezeitoptimum](weisser-fahrplan/at/knotenuhren-reisezeit.svg)

Alle Tabellen (größte Gewinne und Verluste je Relation, Verschiebung jeder Linie):
[at/travel.md](weisser-fahrplan/at/travel.md).

**Im Netzgrafik-Editor ansehen:**

- [heute](https://openrailassociation.github.io/netzgrafik-editor-frontend/#netzgrafik=7X3bjhtXluWvCJqXboxUxYhz4kLPk2XLZZUvbUguV081Cg0qMyRxlGKqmUxXWQX_xgADDNAv_Q391G_G_NeQmUoxM9ba5DoRO5ihcnajgTaVcWMs7rPP2mvv9bf7i9Pj5uz-J__yt_vz4_ufTB7cf96slvPm-dnb88Xr1bezN839T-7_8ctH9x_cf3F-cnL1wbxZ3Pvy-Yv1p29Pz-ar-enin-9_Eqqq3H7wP-9_8jAvLj5YrjaX-POD-6vlbHH5r-8_ODpdLJqjax8sm7PT8-VR82R9N9n62Ga5PF28ni1WzWL9weT6Ed_PN_dSXJx1vlieLz6brZqXp8ufvpydrJp3zfzimL_d__CfT777YfPfr67-e33HD9ZfwL9uPrj_yYvZyVnz84Ptn3_a-uN81x8_Svnjz1p_nO36489T_vgPi6PLL2H-rjluHTi5duBqed78vD7w7Kc3b9Yv_KdP_zpfv4DF-g0_uP-X2XIxX7z88N8ns-fNyZPjixf084NLoGQGUL55TIDyTTM_PlmfsYWWvIyeaMnv0DJWtOQGWv7Iwsofm7NVO7LkZX4TK3ld94BKuIPKWKESOFR-eNIKLF-cnL98NXuxwcsaNDfREidT13Uo3sFlrHCJHC7Pvv_uJlyerX5z77tf_nN9DyRvgejSEy_FHV7GipeC4-XTb57dxMunb85WzWrVjix5CK6RpbxDyliRUhqR5YdPMbL8MDtpFqt5GyyTWHuCpboDy1jBUnGwfP2nm1j5er54h8tPVpUTT5zUdzgZK05qYyP0-OvWRqg5OSNAiVXuCZTpHVDGCpSpkad8_30rT1mtFrPFy4ffnR-9etXM37QAk9Wuie0GH3eIGSdiMoO7ffbod62EZXby7vn58iXGl8o3uc3u-NvxosUgcB89aW2EHs3Pjl6dvjhb_197M9SGy_v_7oqWO_52vGgxCNxnz35oxZajV-vzvZsdvXp4sS_a3MlOzGSTS-qlK2jumNzxgsagcv_0aSvE_Kk5Obk3e3PvWdO0eNzW_rkvWO543PGCxSJyv3vSijBv56vV7OThN_OTk7PVL_-xWjVLRE64uU_KirJPuSi7I3THCxyD0f3jL__7aWtP_ct_Ll-eENVC7hpk7ijd8WLF4HS_-sMXN6Hy1fmLs1XT5nNbQHl4-d9dcXLH5o4XJwad-_vH397Eye-bxfN1rnsTJle7ZreIcsfnjhcpBqH75NFXN5HyZLE4e748P3qN68_DIkZXvNzRuuPFi8HrPnraiiyPls36fS1Pf_v-_9kHmXIy6SOdu-N1RwuZ3OB1v_60BZmvZ4vj5uj1wz_N3py14FL75rj5HbE7XrhYxO7Xf2hFmJPz42bxroWULMsnrlC5Y3XHCxWD1f2iXY3-ojk5fj1fQqIL9ei-YLljc8cLFoPNffT0MWQuL0lcaUOl1-Y5v2NyxwsUg8l99IfPWkA5P3p1du_Z79pIaauh-gaVO_J2vFixyNv2dmij8W-W975tzs9Ws-MVI3FbzUT9itH5HYs7XtAYLO43v_zfFuP_zS__tXz37vzs6NXJrNV8lk8rT_FCfsfmjhcvBpv76Ok37czl_Oj1b785b5EteShrT6jc0bnjhYpB5379-J9aXEtz-px2Ek3qiSdW7qjc8WLFoHKftXfPz5qTd6v1NfeI_vshJdwxuKNFSjAY3N89bbWH_G45I-0hsP5keezV_HzH3o4XKgZ7--y7lkLh2dt5c_KiOTl--Gz9mn759z3ZbV_I3LG444WMNVzhWatVZDNXYaNqaZZvZsvX-2JMP8VcuGNyxwsYg8n9ql0h-mq9a24WL86XhG-BRLcvYO4Y3fECxmB0f3jSynR_mJ-czI5eMXbOFyx3lO54wWJQul-160RfLZu2TgHncBRVr03RHYs7XpxY8xX-0GLlnp2vL7Ccne_rmS-rPhXFcEfgjhcqJoHb6j579P_-T3N0Mvtx31TCupdYLtwRuOOFikHgPnr6NeP6v17fwKtZq-msLd_u2QUd7jjc8cLF4HC_fdzaCm0Kz_Pm2GhTbCMm7yVYiHdU7mgBEw0q98vHrSELXzYvf2rO1hc9bY3kiG3pdt_ZhHds7njRYrC537U7oL-bnZ3NzpWBP_2y3HjH444PLH_eft3Ptm_uwzzuy7f37enx1WjJyw--W2PgyeVfrGbLl83q6i_i1QdXf5FdHfLs_Z1d3uvVn7U_vfzbz5u3s-XqfNlsnnh1AYv3UDlrjs5X8x-bS6zkxfrTk9Oj19tv7vIEny6X8x9nJ9vDC3Z4wMMv74pcP2fHT3J-PF6-Znc_reHw5ezH5uTyn6-OjezY-OHQize__qXPjl6vX_Tx953PsDh_87xZ_tOLZ6vTt2cXw8KugPH-TV__LW-g8bY5mr-YH31_Ez5fLJt_O28WRz9t_qwNwBsjvG9iK7axlbexlbexFZywVdJ3W6rQivTdRhlaGQVHgeDg2IoUmhGhSZAR6KOXCdjSztDCVj4stvI2tvI2tuLeuFV4xS32cjN4twa26LvNSiPsiNDOcoC2FbYYtAtE9miRlTkjK-yNWmUbWUUbWZUTsgLDxhSgYSArZ7isjZhDrh7ZghqN9RSvzo7OyOGjXQ-9kRXbyNrEiJvQqtvQ2kwKuImtqRO2aNyJGHcMcNGgF0m6Y6GrmLITVFMRXhl9v5mCroxdOZsmoEs7w-64lTujqwB0VW10ZZDLZxC6Mjmbv_iKdwCM4qtW8UXT6VglRK-C4rtQ8cXWxUhSPgYPuqTnKQAL7AxhN8AmwwKsBIDBXjGDhD4rAWAkpX8PpVSEZSx9iFM1q1cjoAmxwN5SLIK6QrLbL3BTQiFGV9dJAsRYCNsTwbJhAVa1ATYBfEFSnwG8SFbfEV45iyA5BBADXRQceWWAg12e7hlLdc8YKB0ipV_suYsEaCnH74ZWcIZWDbELoAVZfY5rI8nrDWztS-zZ6hJgcbES-4oio-rFdOWETkhgugiXQZCRUyIlJmBrz4_yVtA1BXSVAC_M7BFeJLXvGLrY11zlKr4oJ1BlOt0V2cpWkZXNyL0YPqsg0V10z5uAL-X43XlX9KZRgaPHxCvHzB42jjnJ7LsmXhQgcvyK9PCJji_Ki5RIjKQkXlXUEq_-ub10hgNjDLh63D3mmNzXgDG_5J4uclWERc5KvxhBUE6RIDApewbSsjJAKmK81PaP7NGzKgVj0hkOjDHg7JH_yiHB30a2D3_jl-HzdapUN5D0l3xRQFfzMPaaytxI5DSM15lEgnF6JCXL186wOxNzxxiw9zlsInPM9GEXmeuZ_j6M0X1gncE-0Mr12bdc4i7UXivZPrCoZBqf8QR1iTQt2wdSgiOlQFTQreQtYwx4_Bx2kzmk-9vV88Pf-KX7PBBUEAhSCkWFxTSwtZLFsaJQ4xgl4mqkiulayR59GwKVtVI6w4HXSmDzcyhwB8j5N9lXSz7hl_NH9o7rWs3HKGFZJKhzAgtERabWi3IWhqc50nHDFLoZxsIejOUDYwwI_QCl7oA5P8gogqzR2RvGKEYywIiV8rPDy6kOMZqNWbQasiYsihUaa5FTRi5lV0nxnadVjApvhAGjj0FsP6Mf_PJ9ipAskxFGATZJiGF0obWKmogwvlIFKeHP2cF5ykKpgXQ3xEpviO1n9gPk-7ClDH7pfkErt1lQ83261lx0qR4m36fk_vr-JXq_b-GIPfseNdjQ-AJuH_aTAXL9ALxY8Mv1-fuJ8H6sXJ_q_QgvZep2aK4fZM6C_z5IXbRz8WdnDKOlszRizBtjW4riOoBaalaU4UMUi37JvvyWrApSEkjYDdATZHIuxldKQv-yDeFuPa-CMtrJ0FZnHBhlQPEHoPgjpPsIMi9FPqd2giqvoLTYRKfF6K6_KIz6AFIWdDdaa7TYbsm1QotJZ9iNr8obX0Dvw0oZ9yf70UuUL6bqCYl-YUmfGbjpC8ICqYEumgdpwjAlhRo2BXMHFnD6kOJHpPQBWF6afLY4lBM1_ZJJgrT0HnewKaqwUpOFOZAUDjtId3gBnR8wcCGdD_KK6Kje4eowVV5Bl7baWtrU5KuWky_KNARNm08vHVJK33ukdRLGam-MIZ0PuVeBdD5sIwu_DF99SRZNkQQRdn220NSyRIxuUMJU2kU6SHgcSkbuGAM6P4ddZIENt1PAmJ-Eh_8UsYcihaqoE2RisgbHkCHS_jdtrexfMtrTfXc7GENCfwoYwyQfsvxCp_T3ZGO0dB1lNozW5aqEpZKmU6WajanbDNa-sbs1VGkAYc8-3RPE4sAAQzofkv0Ckv0Msv3CK9un6Toq5a1sn24WrLZ_FsHYMldGtcNI1mWwNY4xLFkK16qdYbd4xx1gqNWHmmSBWn0QVhRyG-5eLTVlkgpgkiwtNdW5xgSdKz0BEREaRBhvBtG6Qdij5ymNuHuanG5lkdxuH6_D5ybESqETt9ST_X1UK11nUBhhQIy9pXJiCG_ky5M8KiENK0lBk3VzsGPrlDbJij19tadRcuBVMgCVjx0hpdCKW7opd2jBo6xVhNFct8gNhPizYjQQlRqbr_TR7lwlpU7eA4cw4PIjcGIl5PlY9i4dpTtUa4_EaYqMurCmAYjasAK7UVK0YWWhacOkYuJOiEkFzd0Qm3pDDFh9LHqX-5U7paNyR3xHBsKSAKLOYylyozKgjdshEZgijHaaJxW8u3TlDo0wIPYxhmGmDwBzVOmL-tQklT5WnmzKlW0mi4m6maSUVonTNoaoSnaYKDA0unDeThtdFTL6bXRVbjk-lZaWOI_JAheVQ0z6EWGRhB-dCKtI_jdMVVJSxh4YXsDmYwZWQYqPGVjlyObTcTny-kiXiLpnBlb3y8Ai6dUcbQa22RP4YgzYfEzBKsjyIQWr_JJ89SUlpGAmQtQUrO6XghWkPWC0KZg_xIDPxyiGdD4gzLEbt1-LER-p2TcHq_vlYEX2keRg_vBCNh_ghdIdgJee4ndJwgp5FDBNROqeSVjVKwkTq5HjSMLc8bXNua7AA7KdGpL8ADxr7TUhn8pKIw5mMvClykoteFF0Y619gAxsz8gxJXpJZ9jN42fuE4GRyIdqZI1EPiyQtV-WTzsnSlREGBBj33KVMHOats9V1tREDeE4z2W89e7Me6hmxKk7sEbWKNmBLL92k-xQogKHTViSCqrYwVEXSdvISh65w_GJ01wGGrlD4_8ebevgCAMmH3L8en-OX3spdugbinLnWt89JN1C9hutyaZej2Nqazv_8h6sGXFkPkAL83tQUtReM_NFktOAFtUiJDQVyeO-EorcBdFxDKLU0c5waHyhLh-EFFNk8SHBn3ol-Oo7SpGzmgjpMRDPkurQtjfNTeaWBtINDjGU5cNw4CnK8tH2w6vvVn1HllQnCSGq3rEK6hwnqncstOYirfl_6PEB_hBDVT7QFFNU60CKP_XqvaWq5aJWUzCqWq4ShgdQjFQWj4bXp2owMmlsPJ5Yg0MMeHxskpxCkh8gy5_KWf5exSHdRubqNjJtgrS6zShl7w9xE0wXSqkxaCfEGMBDmqbVH2LCFP2pMEV_OuwU_RL7zyymgi60CaaRdKkt6l5T9MtM4ltvf4p-5j3usEBZPvoXTVCXD5lYNhl4kH4pE_qUDyrqnoP0C2uCtTZIvyTek6MdpO8PM2GSfjYRRulnE8dZ-j0XS1oZtEbK9dhzWDk__ZXgPAQKM2qPmpKQaWc4NMyEYfrZRJimn00GHqdfoq-GlffTYERE8ib3SjXYk17j9JllxHjYiza37w4zYZ5-NhEG6meTgSfqlzj7IakVJGF0GA2H0RplrfGwVfyIJur7w0wYqZ9NhJn62WTgofpkNkCKVIxMJrAXTRbNojxok4oZK-JuOdqh-v4wE6bqZ2iSi2P1M-aS23XRpGwXTh23Fk0ajKzmWnWufpjKPsxU8UF8oDtPxR96rr4_zNApFxdNtMqFSTwZs8rtOGSAfk-yQQiddlmSJStFmGgOTkcmhVqFa4Ssg5U8vXqa2XfmPVq_AM4fBvFk6JaLm8wEu9x9dSX2LeUqwrg8L8FOvi9ZRpU1ZGBnZ7PuwZkMd4gB5487THTNRbqMueZ2q1xSu--gbi_7k2VJNIjGorBtAwMIu_ctTahATDrDoSEGnD9yZeici5byzDm3E8T69rj1NtLiuzNjb4oQpxwC6bEbJopJZzgwxEqg_dGbGd1z0ZuZued20yfSMIBRJCXfT_HRUueuW7kYTac0hN2OwnpwhAHjj3Ul9M4FG62Meed2QhhdJjETSipbWqPLVd6kOIxMUTLBGtpGyx9hOI4HEbZ_tn7GnHO7LZP9uijTpjWJhfloZXKIcLpVwDySIowdm6cQsNoZ9hCw7gjbP2M_Q99cLCYx39xuqyTNpNCFykrEKEAS1D2Ue63kShK7eTK1c5wqfndw7R_Ek6FhLpKujoa5NFUtUL1lbSUpqZSQ59PJ2FEuiPNCJ3Gq_PVsJUvg9rGVMkPLXOylzBw9cylxWSC3ntAwYs7UUUsLUTY07SMgu6XdZHud9DbRKpHax4WSmObiSslcczsSr7QcLhvMU-I0Jgj6Kcj6NVQyHe14lLCDgwzn8mC-j8a5AVdMZp3bTdFPpzPIbiG858OqMaodBVXZaw56IG4l41H0ly2QedselajohynVGVrnoidNxsxzO1YpxddkRbIkkKjXL2XfI6q4iKLiglK3WZKCLKOhPIt7kFYPjTQg-dGYJkMTXWyByxxddHknPVrDWAGN2k9mBonKNgC0IK7GM8pgRGISPV7dtTfKKuD5sQkuQxdd7OXNHG101fdk8WQpIFGFkoU8TIUyVYVmQ6kZMwxt7eCPMuD6sZs3QxddHEmQMR_drup-8T1ZKEtCidzumcvJGb39QoIZt5ZIgZl2hkPDDAh_nEuQCW66GbPT7UqZUUYWvYys5IxWhVAfZCdnNLuyOjbx-pQyq6UtwEimX7ijTCD90VkXqQxmrds1LRNttZPEsDhh3eb9xeq2kZapHZ_j5P3d8SXw_uisS4KYl7qHGkqGXE365QH4SZVx1mCUUBkPuVQZHwG8vE1qKmT8AV7EVBdTMeaq260sTlXWQWXJZBeilOhVWhPWMXqxwwPRnrH1jf2y8pSiknaGQ0MMh_dgHkZMdXFTyVx1u5FktDQd0NMxZU-ZwJElzZDV2P6ojU906H2jOWDi9B53jOH0HtxSoqkuocf8XHV7zhkW52bY6yR_T7L_PAWZJr9wSPW7jIhql5TcQQZsP2HH0FgXZ0Rlfs66NNeOsNxYcYxmJJXOwNJ9vzWNsXNpnhFbfJ1NocakMxw6jgHNjyOiMrTWDdjDy7x1u_bw0teklsZloaDJjFGQWb6WWtk0krLpeOdeeKOsBpo_oMwH3XVJbTzBXncvAcs5RFkOK7pGmDBLUjsiyulqS_rMWSSiyWjKRMVOxfGhl8saaH5SHEeH3a0mY_tHbjIfriXDuZkDacnoe4qEpTdyMkqNYb2V5mSSs5H75nJwkAHJT2Q-6LKbEZDJMp-9kUxsYLMimdg-Z6KMLniE4TIiGY3DhP4dxsHGo3XEHWT7h_NnaLOLHKyjzy7VK8bQS3tdJWiv-2rJqPYbOxNGysJ6G1XW-0f0Z2izS2KYmwkXzcYi7uxSCpVVmVCopBOyrV2D1qZOlEkD0bAeLoLuGAOmHxdKNNtFop-57XaTw4qaaatMyV5TldBiyU1w5BZLusqSOsN4OyzdEQZEP_L8aLeLND-z2-2EMPEVWcRFEj5UBrac9mJgmdP4ePuT3BEGND-y_Gi2iyQ_c9vtxr-K78hK9ZMQIs-ktazitK1GoTUnsR9XCsWvHH9oeAHBj_w-Ou2imJ9Z7XarhdMNv1xC4pOlrXFOcleUrH3lcjHS1TSe3rfBIQYEP8r40W034l6S-e12S8PEl2SlYUkQUd2aSpmu4IMyiJVhZydAdy_BoTE2RXof-Qq03CXFcDfPXT5TCccFp3SKmBOd1NY7Uzgr1pCI3RLj5qleLgVk2hl2E6-b_bwvyFDEj4sl2u6S1jfmu9tttJ34loYSV6dNZPEdbTeKWcP-IEMJPy6XaLyb4xRYP-dduuDEfhOti0kC85o0NkObR8A6ANhqRx89BWVas_mhQxnO58c5sOi-S5ZLtyGdNK1ADbwVyfpOI6ALDmFPExorCyLxZmFoQvsiJ0mtleI52jDLh8YZsPwsL0NxDyb_bl68VGcXsKHH4i9Y8h-wCmVzsJTHRBcKA2nq1IxBxl50imWtiQSb7MIXY6jnxxUT3XiJQZebHS8t5QS5f5dusWrsN7E3mGzzUFtWJZpGMky1YZ0sI81SWDLtDHvSMm-z-ikO8MHcH_140WYwY4a8XVWKFGa46lh5GYtEdUKfOG2bq6y2Oc0dIGoTO8fBlfnDDNh-YjaInrwZyhR1U969jSM8BVazfzrCJ6E5ifIolRzL1LySgaymP5AUkNU0ku_jMdpZmTvKgPTfOoZsAYTqHpRcM1_ebntMyndFXHNSlswqoXeET2ax-gK0CepFLi2Z_WdeeLSJ-6MMjXlRck2ceTH3Z9a83WIZd_tA49EUAUZZ6Shjb7os1QVTlfIOtGB2KY-3iQxvkF0477ZQBkKyHO15kS_LPe152XuK6opJZxiXODEjrb5UlHJ9iaKUWIOxBY9duk5J_7Uz7Nlj-sMMuX8gzHK050XuP0-w591Hy9IlCx0ZrPRfldYnCWIT5vdQJQjp1mREBKV0Uxgzjdjd7c41AMwE9j8n9rzAZeTMnrcbl0GjUSXP76F6m1yX9suCHUNSpsqFKKtKSdUkXlY5w4ETs2sO4XYhM0d3XuzqzZk7bzfZD31N6ONmxTIKkomOMtkByYhldJNKzHGG6YWTznBwlCH3D7vMnJjzkiXTLf8fws-ysIQ7KsyDZVeIMKeJ5URS_mQ0rcuS9pkZrQRn-4xTs9ao2E2K4Iw1dOjFdZM49OK6meDQu6_QJMakFKFs6CuUDQcRyvZfOPtLZQcAGU71wWUT_XnJsqkb9HZZNkkLeMqyGRL8buiyGXAYR8qyyURu4102_VEmlABytOjFEkDOPHodSwBBFgBRuSup8yShjJGrKSUAzaN3LCUAb6_xbCLUAHK06cUaQM58ej1rADKhwY16E8rmvMNYlmbItjksFtFInEJoeFjaDwAzoQiQo1UvFgFyN69eVU1o1QCS5gmrAzlipbKzlLdCR5URFc3bNQB3kGVKDQDNetFdKXdz6xWdJq0KgOrTYEYyihKcKJqizGD7XEas0iCeMq1AO0MLZMXgIMMKAAEZVgBwwXQz7OWFYyzUWDvMJPF-j5p9Ss2cbR7G4wndXi-93QizDAsAuF6iZ2-O2T8z7e1YzqSJTYhyv1zfFZPXaqzRGtrklYAVDJqXSVmVe17Wjmb-OIMSQEAuQ3DuzZlzb0eYcRULlq0tMoPmVVHfZtIUnNhwJbQABM2OpGY_sDqFy9DO0E7M2jDzdiTMsv2j_HO08MXk39HCl6bfoegzDy9YCh51RHKQHXzVNpUBhkjRzvo0sswfX_tn-edo3ouz_HNH8166WCILYKX-NAoljMLjJS55xg_fHZNmvWGa5bqoMtriH3-UIfGPXBm695LUP8G9d-hSpvqeTZxx9ryf6SWp2I83KfP2vckyoP5J8o8Gvjmul8zAt2vyT6kMVFZbyT_d5PWct24uuJpkNmaaZHYce0x_mKGFL6JMSP2ZgW_XYLZ7Zvi-WLabMNqf-O8eLbevUL57EvUuhNGRk9sx74ryXxo_uwdh3sNjswxZf5halqN1L3bL5Y7WvZSGyDGzsgKZyiJYKOMwkQdh07sXTaL76xi7WPe2YeY99CfLkffHUjl692Lnb-7o3cuDCY4JtvJ_ipKEsT8UZlGFGdV05-h8MUw069T6GweHGTD_2Pubo3lvhkJGR_NempblcoUpTbijTksOskUJJWG01l-Hsf5dhhUPDzOk_pEsI-a9BGZ-k38o3yRPZaEtJjHqiow0gZrmkBJJJxWju2ivX8oQs5LdfLln0bzQcV3DWfAeyZLlQP2TaLZ_5GfO7Hu71cop76-b9ybVunu41hkgowuu5nZPOZQshffXzrBbkBG8J7JkOdD-qMZGB19syXRz8KW6lYD-kdZqSZVdkwQtNgWJNZYW4xgNw5qCkfYM5ClkmXaGFsbaYcwfY0D9Y0Mm2vgSzY-fjS_NqfR-THq4ZSKuDoMMhOsyUn8aR7XmkpIWh1Jc47QztAPZ8JEMqH9cLNHIFxdL3ce3SzsmoSGsSEa7OhIU_zSSFTKNoSaUdLW8HWvCNsbcG-VyoP1xtUQjX1wtmY-vYyCTZ7HQQFYkcBh0RF5hzdjzHJHnIMOWzrB7bzkAxIDyJ4sl5PxkSIabjS_dmeVqGKNV8iLoYaxv9ZIiVKPJLvy2SVUorbCknaPNyOaDAw2YfzInA918CdDcUn-qpZaH5PUfLEVVtmTGtVHApMNYxBHZdGebFSkkhnqONtLaq6Z7n1wA8h-Bhoa-mJkxP99OQKOrVlmoe0zqSYEaWxNntAxZYA3Vqi9Rugv55BHpMdqrpj_EgPjHxAzdfLG6xMx8u80uphN_cItoCf5pYpb13GEyY_GEHWYlji8YR_LvjzFk_bFUjm6-ZHKB7ua7L5DRLSay5lb6TzO7hB3mAJw_G7ExngnZ0xbI3HuXAlD-ZHIB2vmSyQXMz7cb6U97bWUbubT8Xe0pCTijz-op6WOPI1nX71wupTPsFmMPgDJh2H-Onr4slHkl_3SbVMtMBjt6mkBk0FA2tWKhFsqmmmU0_32l9PpqZ9it-QnujUsBaH8SytDUd9vKtP0jt15fFkqm8rhPGkqmFm2vhtKakBFGKGOhdKrNYbylUFYNjjKg_QPuLtHYN-D20s3Zl-r_IoQSK5KJOd1QujI6gyUnbU-dxYfu8sV26u_eVhKA9w-4v0RvX0zK3Lx9qV49x3lMQ4nKeHELx1ml9JTkZOfAitwsCuYpUgztDHvWS3-QAfO_1bpuASTIfZjDb1ftIq31YixJ2GAWGAnt8hItEMncP2VkKzI2YRhRGaWA9vD-7Q2me0tJANqfRDLI_DHxZxa_Xft8WVZUyZIfunOICX1LsvbQWDB7TJTVmkIGl5W5oyyi3h_749DllwyTYi6_XYNZP_UiHUIYiwRpGd2mRTX7p2Sb1oY5DkuJ4N69FIH2J-Ok0OeXSMuYz29XmNH3JAuxKS0ZjSKkagEbpr0GSgUym2OYgVK8bLEbZsXgMEPmH_eYxOkXUzPm9Osn_Mlx0RtK-EPNNQtcs61YRklhTfnDFSUpa6Z2hhbKWpOxg3tXSUTqH1MzdPolpCyz-u3aI0f3ebL6hyo6LDG1mhrGSm74pcFMtGHq71ruMIJxAJgB909oWWL0S9ZMvy2A-qKsLUASTNSO42ip1HALILrIUmK293RsD4OcAXCG9D8ummj2i9HMz-uXZmbYPWRxZqIjnU3M0nJ7L-PySFRD4zYuj-5dchErALgJQMNfEtAcDX_pXi_gpIoEiRmZTJXYxWRhVdtqahMMeCRPsZXzmCwV3dtLIpQAthPztgCCPcB2BtD2j9z2APQ14aJl7QEo7RX1QhNddOVhLJTbDYROGU9jeSs3i-6a7IjzfgjIUP2DM2UT7H730rP9xjDK61YSbRbkorlsrtPZrXdn0Zze_J49QBwcZ1AEIDDDLQAO_dH9fvfFMiqtkDcAtPF1Smbtm7kZlVZYom7cALDXPCUbEAYRmpamVJq0M-wBmbtetoAawFYRdAWggH6_sGAGZvfbTf7DQlGOdIQl_xH3D2mFptwaTCV6QBGN2njkP22QuSsZC6gAQCQLxOwXMeaX-u-cvrsvjlGIJRjjqDOtEhoyNVuckkXgMoUu086wb3vpLjArgPwH1X9An1-gMYKbzS9d60KuihhlTtSEmHj9IThZFkC3oiOFxZDOsCfvd5f-FED9A_Mf0OWXYMxL888JVVmSofZ1m7Q_LYJafie4UNPD0W1lvIN-orsio0DJPygyAnr8IksWdI_fLv2-NfowWHwsWyunCSPLKNFUW5uG7mpwttbRDtQUQYZ2hj1TWKJ7qbwA1h8aSwK6-6IaOzB3325JP2V65E5MPhU7oRNTVR1ZKFNNAhh9Qfc7KUm_dobdpaXoXloqgPGPBGWC5j-42ftSlFUoqEhBWWX5c6m-rxV6DBgoYxitCEYZRGi_QAp9oZ1h986ycC8rFUD4o-Y_oLsvrpe6ue--9ZIlFhX6jFvrJZXZWltDteeACV0NZRnt8CPewAwilDlJSfy1M-zOygYAGRD-JJAh308CmVfmTwV46Cdpkf20dmeFIbUPM1otA65jZPuT_doZdq-WhXvlsgCynwUyyPwjiWSDsv1RLilRBiJaHeFstUyqSUnWXsQydkSVy_Zq6Q6yEgX_gDH09UWIudn68lGo6ESZwpLllvVzD4GuxfXTw4lAlwkoGDxTBBjC8XsWSveKZQk8Py6UaOkLdfHg5ujLewhl8zhaF85TFItiA2hKMkZ2xSNiYdsLpT_GgOknMUxI-Jmfb7dlku79cV66tUxSpp14g6cpL3S7JarwCVo5aVcRTaHHhON3T10p3AviJbD8yMCikS_Ww5mRr18T-RS5LWtDSQ9PaCKnNH897UXzTyuJ5qdNo0mDPbUz7G4iKdzr4SWq-1F0Ifj4BkcfX7opK-RB2JRnr3GzYKdi1HE5U7U9dEtaarILbsmYlIzxIW1JatjCvSi-nWBnL5Xo5otLpaOZLx-LidIJKyFjh9cJ4h662tbEKMlYLOn0WK1m2XexVPym9yT8_ghDVT-0KQV08iUQ81P2qJMGrPWSCqh6zicOclWcFqIKkg4yhLB7T5pOrJ1hT0rmLrwogeRHv-hAfHxRQObo46tyD9Z6yZbbMsH-kmphS10Lq8J0PPOJ21tLd_VFCTw_-kUHdPJFv-jgaeVL9aSZ2j9CM5MyYboPfVWlZQeGeZm6Ox2muVc6w5545o8zHOpPEjMc7EmWTb_8n9slYeEvhcYoE2gMPqtAbiLn_pn1obaZ3MUnLTtzx1kFdD86YAbi54uFS08_X3EctbUDYL_oIqF2mdYg3N0dsfPclJ37TGl2y6HXzQpo_wxrl8TQF6Wxjoa-tA8kosdfim6xSNH4Uz5loraR0J1mFH1Kbme2_-DrZoXUP-42iaMvdMSFBEffvfsASv0Uajzj_m_E7tTcb1KcEwc4Y79JDyf73fEMkh0eZ1ACyJCeRUvfrQRo-0cDD_mMaBRo7TcpTKf6PkCVU3CYcU_gSoIZC6QpdUzl-INDDCoAW9nOFj1YASCpmdtsf_Y9VTgs2ApkLP8ngw_T1stSXi_Z9SsMwyPq7W2DzF3mXyH_j3kZ8fTFvMzN05fSERUOLUlhzYqEsevUPM6a2wiXp5OKtT3mLckxhscYVABIToaOviQnc7P0pRCTN5g0DBbEJGSoDSY1SBQdfceRkPmDDMf6YEKGlr4kIXPz9KU7pKqfDWbK9nIIe8Ka2HCOMx_zRxjO9EGAQcaPhKybny9N1_sFMZLL2UGMtqGgnZgVxGhvMTbB0CDGrXhTgph0hj0Qc--Hq4D1RzIWnXyxtuTm5EtjQCHPwKYRqMQImFhZkmdg04pDQaQcHbUUzlqMwfFVC-J-NPDNMRFzc_DlXD12xSaVlKyeXLajZcdb47M1x4pCdIy4nXbL4TEGTD8RLqKFL7rFBTcPXzqhsED9shXFKEZ0hT9VYUxk7xta9JxK1XGt5jh41dIfY4KDb1AcfIOfgy9dKXFPZmCMLpQJFD-VxhaywRKVYJSaBOOW2i2HB5ng4BsUB9_g5uDLzchlAQY3I08wWPKnxspSk5NR5UlKOqad4eCLpeDfG9C_dyuX3f6RW0uvttpZu0pxqbV3ldzSQx7gr2omf0W7yho4fjIxCv17cRhxcPPvpVKsEmlyixqjgShP8Fai1EmvidcV6UMZxCVCO8PBV0uU-SM9Rux7sSvOzb6XzruucK6XVUiiGNFVZJT8iDgVLYV-rchUtPEMJxgeZMLs_oD2vQxkXnk_1evJVoRp057Uknhlzf7XSuIFKscpyGjne8roO-0Mu5fL0n2UTy3M7g9o38uWS6-8X63kWCyZGkpS8v7KWm6lvJ_tGsZDkmWDYwxH-ZDVUsn7mX2vWzWJWDwPVU3izbnESNwIZGJrMk3Jbmek-uAgm-Lcfsz70buXEBjMu7ebtofGAjnvV7cNSXm_SeWKm1uxZHk744gHXy2nQPcTBgOdewkVy5x7O4GMgmSiYkxlqcxAJnJ0ViCjh2slpXGwZANgDOl-ZGKJbS-WlPxse2lRRy4pyXy7WbekGaFVWZc62EtN0c_nZaUEMu0MB18tke7HmhJx7cXiOHPt7QQyWhSS5fxqRcrGWBKXK5VNK62kxK-cgjHtDAcPZMpQH7TsRYEPc-ztxpHRl6QWlGT9Q5K-h8g_UvQ9leZxPw79xQAYEyb6oFsv5vxubr30HVdFL4kP03CZCZmoYbPCGFXxEhp3lBqyAfAFRD_m-8SkF_HlNrGfslOYsafsKQvcLhy0lkSEG7-mPSXQ_ARiKOVHiLk5dfHpbx-1DDZqy-QIQpj7jOspMPxkiVQyfWbO67dGxn5r5C3LYMk4tRGnYf4YwwE-mOqjNS_hLNyseelSE3Gp-YhksGHMMtihMZZPcHgPUBYRjXmRe41uzrycdJBHqoxRBlsQjI9WBjsAyFDPD-RrRGderCJFZs3rJ4MtZI-uMcpgyX5jvAS_P8aA4MciUkRvXiyHRzdzXrraYXPjRyWDJeX40cpgBwAZEPxYDo9ozou6nujmzsvr2Sis-YhksGUhURfjkMEOADIU9IOwJxJ3XlAoRjd3XiqDLWWPrjHKYMtRe3QNDzIU9INCMaI5b4YgczPnpTrUslYnQ6kT8kyUyU7hRiijHLI26poq1_KUiSraGQ6-XgLRnxOUobIHkzLdnPfie07dXpIZcQnbyyxGfX8Z6YClmKt6a1EtPlBa5jAdqvQ268onQPbjRPWI9rw4UT0O689LRpNYaRlLq9Yg0akyGg6zSHT5xqKpDpYd7UT1AXCGk_uB9Y9o0YsT1aObRS8d4FvgqmMtmuzwLFo-Iqq3ZRZk80GViKGk7O0Yd7WTM3-cIfGPXAa69OLYzujm0ksFd0U_i8vsYhhfr2UzyJOu6ci5UmtT0uahu09UHxxnGc7ygcmdEZ16cXJndLPqpWMNS0yvrJ0mS-6ynEwANsuYLL_KcstiTtrrlmg1PGLWzB9mOLgf6X807MXhndHNsVd8SxY1m4YROZrlctMlj2aVFM3-XrOzDOf2Q7k8omdvhuSsm2kvDUelvNekwXCNkoRiJl13M93vhkrLiP0XQUlF1dspzb3aGQ6OM5zbj_wsevdmSGq4mfeqrykpOzNRIgozsky2iaPKjIpcnzFf7EeSpygztDMcHGY4ux9JDeLei6QGs-_1U_8QoWmC-mcNkoQ9AF13M8v-S3NVqogGkq15NLNMEZlpZzj4HgC1_shpoH1vhpwG8-_ttmrSaIDjCq1VkwejXK-cU6BO-hU1a83r3sEkWjrDwaMZDvBHSgMtfKeIMq8tAH1J8pJJV6xskrBk8r3axOp8Qpiz4-ta6_Jl24_QpvF3ls6lMxwcZVAIALubiA6-SJsxA99udIb4kiw6Iw0jMp0xwQlWCXTGdKKtmKPwhxsAZFAFQNIM7XuRM2PuvW5kBnlHSWSGiRCVs8smluZWI-2mmaTPoLlClrLJ1M5wcJBBCQApM_TuBeV_ZNa9fgXNKQ4sTCpoTiyrB5aUUZTIDoR0kzclfjkEIuwXkqLKVo4_NMBy4P5R94-mvUjJMs_ebhyG-IKszWUSPNj1aRi1VGp4ffqSg6bL-DsNYjkQ_0jIomEvSsyYX2-3arn4kgyMpUFEzcamvWpLU622NBKFmT_EgPRHgRnx6kWIDSn6n_abfT0leugkOcZU3lRSNcZU21T-3UIM-X6E2H7Trshcev3Y_mndi-2fkjZIc6Vke_-pLGCkyrQp8QgeZyu5P75Q74_4glSf4GvIMZ4R-4asEEbHeJIxmuZ2ktK_8oRFrrzU2NeRKDCCO8SA5EfylTj0AsTcDHppCIkof0jR-jMbZjOEqXVtI4TRrieiZhtnCPPHF7L7iC8h0Xcz56VpUERRqpXo05lmUadd1cF1CQUkMmVhxFmYP8SA2sdEH715ka9ws-ale7lY9emJq_KEnjjakjdVt5J0K1toxP7fLcSA2Ee6At15kXP1c-cVX5K1SiZBRKXkylrl9SklV3xUvL4_xoDXR9oV7XmxeORmz6u-JGulTIKIWlco5XErdLNQaCNiR0Dru-MrAK2PdSO058UKuJs7Ly0OFjKtrypobXyJenwjE6OTQz8qVt8fYsDqY_0bzXlRyePnzSu-pIRMzESIqvEorc2CpvEoSP_ceCUW_hADVh91POjNSzSJbt686luyyt9JGBmVAfRItGL-GENaH0kx9OYl-mo3b17xJadIEtlLNpdKegKrR1PT3ZZarwgdQ7Qdh6bIXqUz7FFX-4MMRfzIjKE5L-kVcTPnpSL6Eif5Wqsl3ZPimFm7Bu5vCcFGiI5Xwu8PMpTwY6cImvOSxjc3c14aCuRucXlQaxK9X8jLJaX3S225HEk7kj_IkOLHMiWa85ImXjdzXvU1WdRFEkjU7s6Ig2qt9ZK6QqA3z4h7K_1Rhu68yMGiOy-ZSODmzktbtatSLVXSTu2LThc1lmnVeCvzV6vxbLWjw2FSkjLtDAcHGc7uR5IM3XnJeBU3d171NVmhLAUjDOO04Civl2rD3q9JchGA6CezVdCel0Uyt8yfWsz2m61SWcudytNVvVqRwkc1WSV6gyziAB-MZGjPS5IyN3te8S1ZmX8SROTVut-UqPBRzVXxBxmO78GcDO15yfbSzZ6XhqLQb65KleIRQXce1gZV23nEj2qqij_KcHoP7i_RoJcwZW4GveprStFZmyA5DOcfP6qZKv4gQ84fmTI06CWcv5tB7xCOSgldlZQNLizbL40Njh_VRBV_kCmcP3Hoxeqlm0Uv3aDFfhNVCmw4SZLDFtbgn-5OKOOdp-IPMuT8sXqJHr2ownDz6KUvqd88lRTKn27Q4rTXNJXio5qm4o8xoPxRhYE2vciS-dn0ii_JIjCSINJD8p1AYJQf1SwVf4gB348kGdr0IkfmZtMrvqMU-sIEiErRRVITMhBG1ZIfleLaH2LA9iNFhk69qOp3M-rliud-k1RigokqVXxf9M5o5AVVfH80g1T88SUo-tGkFxlYN49e9QVZO8okeKhdKxdzYjTxBdUnfVSSa3eMFcDzAwNboEkv9FcWbh696kuy6pVJEJEzsV6lJHFI_0ia3_whBiw_9FcWaNELxFjh5tArCv2sTIzSarjI2qskdbmV95O0g7j8qAap-EMMKX6EGCT7QIsVbga9lOAv-w1SCQmCazoFIaDjobVSUhOIj2aQij--gN0HSqwg5ryIL69Mn2rSK_TptlZJdnioE7y5aC2-F-1akRDK0ig6gzvFm1c7w8EhBtx-JDEMsn3gxApmzXvxhSLI3n9s7yepBVyhoqygkwiqhEkE7Hh91gXtD51K20mDLUkh9-kcmkTitXBHGZD7wIoV6M0LrFjBrHk7gkx9TQllShMjapmymsj5PvuJlJo37y2VKYcHGbD7wIsVaM0LvFjBnHm7RjKa82dymZKirO-I4VIfMUzzMSLDHScz5o8wIPeBGSvQlReYsYKZ8nZEmPqKUrgxEyAqN1bqQ4bprpJM9xwvN-aPsv1Tewr05EVujFnydkSZ-ppS2DETJCo7VspjhmniX5IhtOPlLvxRBiw_0mPEkRdR5pf3q285hSFjbzmJIWPByFgtVZT_ilBWop4fUIZ-vMiQMTverismzcnQC2soESzlyEp52DA_nFBs4-TI_BEGND9yZGjFG5DA0K149yFsCJaszHWWrGChoCA0KkcYZcmI2RwLQuzYPIUlo_DOb5u_KIHoD0hgoBNvJIHML_UX35O1WiaBhK2W9ASksyihZUQ04qW_kO0PRIGZdIaDw0yY4FOgES9oYAs3H172kkK_AT6sYyNNA9vPUTCQIVXj1cCW7hgDwh80sAWa8JLl0q2JV3xJSRrYvoaC_ZQXahPvODSw_hAT2H404EW2389_V3tHSRrYvnaCsZ-bIOkNHTFH5g8xgetH813k-t3Md2l1N8hdb1wD25fpD_3MBAOZejxOpt8fXwLTj767yPS7-e6qLyiF5zfhofL8oZ-ZYCCT239NMUzg-dF2F3l-N9td9SWlsPwmRNRMLPQyE4zEgGK89Ks_xASSH013keR3M92lyxzKJlIY_tCX4Q_9zASjtp_8e4VYJTD8aLuLxJif7e4AQy5CX34_9DMTjMQJbJz8vj--BH4fLXdRA-tmuRvpCypVxUVG4ZHpboIUn9ZOwdWJayRDx_whhuw-LpPouRsIyOR0f6_iQgxDVi4mNgLYuRhtVlEXyoJuN0jLHVvmWB63TeMOtVBW7igDcn9LPmwBhGp-mAdVMN9dTxVsKPqoYNns8jR9ojxwmOZjQexJYpuNPIW30M5wcJih-S5MhCrQfTeQjExX9uxLycT3lCRSTJjTKetYjZSMLtlTbeRwf_KC3Xx269EMOP6AeRk68ObI8rtZ8EZKAMijLjKqPkuh-enEHxQWWfRFD5vnQMN4SiVJO8PBUQY0f448P_rw5kj0uxnxUphEuVGcgrRIIMloNaiQh13I81iGUfdIZzg4yoDsz5HtRyveHOl-Ny9e9TVZsSwJJGzFpFMU5fakQFGeSVws1QPElF2mdoaDowzo_hz5fnTjRTLWzY1XfUvWHjMJI-T6TIMVrW5guDxtEo149K8p98cR_YgwSP0x83fz4qUSwahSZdRDIhKrD5PESNKfSUJYMgBypEysO7pqYPox40cn3oAZv5sVb99GcRqAqgShNV2lM1XYQ7e1E4kkowTbdn1XECad4eAYE9h-tOLFNdLNipdWc2KEGGRRFywCTlPMklgQmhI1vpGI0QhIHDDHGcNqd3wJE3vQhxc1F242vLQiHWUbXsqsTXNd_crwMT1INWkkBXF_iAHPj8UkdOHFvaSbCa86w9XaS1KEJExTYZev5RnDtBxUaEOG_24hBhw_7iTRgxdJMTcLXvUlWatkEkRUdWQtTxmmBYbio5oy7I8xIPiRE0MLXkz23Rx41ZdkrZRJEFEV3rUlPtMU3gWZGDROhbU_vgQFP7rvYh-Sm_kupVwLecowpVzrBMqVhdBaHjJMF_nioxoy7A-x_bP4C7TexW5KN-dd9SUlZGImQtROu9raLGiddgVuVUbc6uYPMSD1sZuSGO8i5epmvKu-Jas-mYQRtSvdEp6Jrjma8e5IOnb9MYasPpJixHgXWTE3413RyM_iXelYu5S2cG74qLIW1P2r1Ih9OttjW3VSqpPSGfZ4vLmDbIoyfmTGiPEuqhPdjHfpiMwyyqslHQMbEtqR1HHBxqZS1EaOZ0Ln8CBD413UJirGu4Wb8S4NBWW_SIbzPdPofVOnLQ6j0pbLkVii-oNM8N0tiO8uMrBuvrvqaxpKzC-7aCVoxipNMzYSd2d_lOGoHuRgifEuEmRuxrvcKb5US5VUZ1xmCaVKmhSqImsq9qiI2IOtdiylylKSMu0MBwcZGu8iSUaMd5ElczPeVV-TFcpSMMIwnmTcixinsURbL0fS_eYPMjTeRZoMjXdz5DDcnHfpglP3o2JvW_1aEwOK8ahfh0_9UcmPJAZ67-ZIYriZ79KsrEYaIiUrK5AEsQvjtF-lUBl_CtJpLjH-3PwiJffXznBwlKGSH1kMtN_NkcVw89-lb3mKNESKyDoiCWLn_lTAFjCvMnJ_KmBDCS9dMdmjb-XlyoopneFQK-aftyfefHCJufXpFrPNbd2_v77X2ap5ebr86X0588X1E4bt0Zvn-Ozan27yzNnz5uTJ8ea89fo6x_Pl5T2tz3u6aP71L7Of7l-hPFOvmHtdMVevWHS94vL0fHH8r6vl_O2Hi4bBH5NcNFoXLfS3md-4aLn_ooV60ag-qXDR8jaetLIuGro-adwD3Vq9ovyY7SuSx5wO_pjkopkZidpXlX-lylXNaDTkF5yZEWnQq5ohadCrmjEpdr1qIVzVDEoJV50kX9WMSu2ryhhWrmqGpUG_YTM0DXpVMzblXb_hsP-quRmbyq4RsRKuasam9lVlDCtXNWNTwlXz5KuasWnQZzVjU_uqMpqUq5qxqe561alwVTM2ta8qf8PKVc3YNOhVzdjUvqqcfCtXNWPTkFcNZmwa8hsOZmxKuGq-86rtVDiYgcntQeGSZlRqX1KO-3svaYak4b5YOR75fbFyMHL9qcjBqPPrZFeVg1HnN8quKgcjz6tGORh5Lm1x-GDEruoRj9KvKocktx9rPHxIinJI8owP0SNFSnzQWwlJ0SMkJYLIIx6lXbKQg5Hb6l0cPi0qhg9DcMnhYxCjmT3CUOLrvJWdWmGGoazrVXPhqmYkal9VxpFyVTMSDfqsZjBqX1WODO2rtqFUmsEo4etNvKQZjNzeKFzSDEaTrpfMhFqQGY8SrjrZeVV4UDMYuT0oXNIMRu1Lyj8V5bs1g5HbVeFBzUg06IOakcj_jf55W9LfVuI3WoHZ29nRfPXT-kTXatfk00A_jfTTgn5a0k8r-mlNP53STy-UqORj_nQZf7yMP1_GHzDjT5jxR8z4M2b8ITP-lDl_ytx4h_wpc_6UOX_KnD9lzp8y50-Z86fM-VMG_pSBP2UwoMqfMvCnDPwpA3_KwJ8y8KcM_Ckjf8rInzK2nnL9U37TrGbHs9Vso_uZLWYnP63mR2fPmtXqUnnzt_uny_nL-eLz5mz9yWwTC67_49HpYnEZIb5r1gdvzlr8_PM2xLwPL_NrkWJ9w6fL42Z5KQZ6dbpcfXsZuJ7-_p_vf4hiT2fzk__VrO7989t1rDnbxLTTk9Pl0-bF-t8ef7b-7xezo1dXwWv92ZfrizfvmvnqyXc_rP_1zXwxfzM7-f58uZhdhMv30qv1-U-Pmy-b2fE6lG0kS5f6mu1n366f7-rjs8sne_8v139XHx4haz8CPMHIbj3_cOv5zVt_8tnj7b0_Waya5WdrkDz-6xi___DhIcLNh7i4s_fP8Ph8ebp5hJv3_mTXvX86-J3HD3ce218_-fZHdevFh1svbt7659s7f3b0atGcnLw7f9m69ac7bv3R4Ldefrj1svWtP21960-bl_PTUd179eHeq5v3_tn1cLlBixUunz7e8QCfDf4A9YcHqFvB8vH1eL_54tcrSMMCzm09wTXN6ZU81VzJPiTZlynd6YsXZ-vg317jsmL7yD82y9fNq-Xq3o_zZrlqTs5Wv_zX4vhkfvRq_Tcn80Xz3Wy1huTi8jtYH4nLz83rbvI647r5hFx3_uZePrn3zXxxvmoW976fvV6xC68PxcXj5oWDfeHALvxqdvJ899OG7UWDcdHSvmjJLrr7guX2gtF6rTu-34x-we_-0sy3l733Dy-b5ey4-Uf6eq99zYVyAyXewX8XbuF8se8m_kw3iFIGV_02j-QezhfNOl9szo5eLX_5j8UFyo5nP21OfhFzLyTv_7K-7F-a5vXx5pf3L9mD_EF4EB8UD8oHG00K3OnFlejv4fr9fPnDn9hXcr689-Xs_O3q_SdnmyhC7-lv62__9M0mgd_I2k83-fNkc9HLT6dXn2ZZnPycdv-bO6O_quu3v7mvzetr2ENc-7c9Xya7_p8eP_n-j4-fPHt88b4Xzerdy-Xsxfz1Z5ugu33T-Y0w_O0_Pf3m06-vQvP6g_9WlZv_vfrki9Oj87PNx5OL_7n6-Jt1eDnefPz5Z5v_3Yb2k9n7f7h5ms9ny9ffrEO0_S8fLnTzjFf__OGCN-_j6p_xwpvv4OIVrGH66ckG7atXb656GV68mB89m1_czknzYvXlbHG8fnWb32XzxcnpbLMV-r756-oGFfLX-588zKoNPtYv4OF001r1l_nx6tWGelt_-KqZv3y12iBofYX56mRz7j8281_-vVne-2L2avn2ZLb45N6rZv0c65tfrc--yWf_-nZ9g2-axere7Pzs3vHp0dlvNwg4a5YPX7w_6GGzfNk8X2w-_M2b408uTvZw_fs7vvdhuVxH-r_Mm8uT3_uHbz-8-fVSkFcPJ-HhZPqPD-4t1r-R4_WfXS0O6-_m3tfrRXb9_64huP4lnz5vFr-599X6h918uOUfTzf_cjJ7-T_ufbXeZL6br375j9XFqV4uT5_fe9m8Xf7yXy9Wv7l_2Xfy8mKl_uwKS19c_M_75_3w6YdXeI2ZumgGufjvG1_6xScf9pEX__W79SXeXqe2LoF81Xpy_Se4PTr14LA9-HITlXR03B59sXtJOri4funUg8vtwZ-nHltdu_DT1IPr7cGfpb-r6bV39Vg_-s_X__AGbq72Lqv1L3u2PL5_4wSbLjXSivPV1ap4377ci_n6J7eOOpfcyuV_bbmTNYp__v8)
- [Umsteigeoptimum](https://openrailassociation.github.io/netzgrafik-editor-frontend/#netzgrafik=7X3bjhtXluWvJDQv3RipihHnxIWeJ0uWyypfypBcdo0LRoHKDEkcpZhqJtMuq-DfGGCAAfqlvqGf6k2Y_xoyUylmxlqbXIexgxmysxsNtKmMG2Nxn33WXnuvf9yZnRw1p3c--us_7kyP7nw0unvnabOYT5unp6_PZi8XX01eNXc-uvPdZ_fv3L3z7Oz4-PKDaTM7-Ozps-Wnr09Op4vpyewvdz4KVVWuP_ifdz66lxfnH8wXq0v8cPfOYj6ZXfzruw8OT2az5vDKB_Pm9ORsftg8Wt5Ntjy2mc9PZi8ns0UzW34wunrEN9PVvRTnZ53O5mezB5NF8_xk_vNnk-NF86aZnh_zjzvv__PR19-u_vvF5X8v7_ju8gv42-qDOx89mxyfNr_cXf_5x60_zjf98f2UP37Q-uNs0x9_kvLHf54dXnwJ0zfNUevA0ZUDF_Oz5pflgac_v3q1fOE_f_z36fIFzJZv-O6dnybz2XT2_P1_H0-eNsePjs5f0C93L4CSGUD58iEBypfN9Oh4ecYWWvIyeqIlv0XLUNGSG2j5joWV75rTRTuy5GV-HSt5XXeASriFylChEjhUvn3UCiyfHp89fzF5tsLLEjTX0RJHY9d1KN7CZahwiRwuT775-jpcnix-d_D12_9a3gPJWyC6dMRLcYuXoeKl4Hj5-Msn1_Hy8avTRbNYtCNLHoJrZClvkTJUpJRGZPn2Y4ws306Om9li2gbLKNaeYKluwTJUsFQcLF98fx0rX0xnb3D5yapy5ImT-hYnQ8VJbWyEHn7R2gg1x6cEKLHKPYEyvgXKUIEyNvKUb75p5SmLxWwye37v67PDFy-a6asWYLLaNbFd4eMWMcNETGZwt0_u_6GVsEyO3zw9mz_H-FL5JrfZLX87XLQYBO79R62N0P3p6eGLk2eny_9rb4bacHn337ui5Za_HS5aDAL3yZNvW7Hl8MXyfG8mhy_une-LVneyETPZ6IJ62RU0t0zucEFjULnff9wKMd83x8cHk1cHT5qmxeO29s9dwXLL4w4XLBaR-_WjVoR5PV0sJsf3vpweH58u3v5zsWjmiJxwfZ-UFWWXclF2S-gOFzgGo_vd2__9uLWnfvtf8-fHRLWQuwaZW0p3uFgxON3P__zpdah8fvbsdNG0-dwWUO5d_PeuOLllc4eLE4PO_ePDr67j5I_N7Oky170Ok8tds1tEueVzh4sUg9B9dP_z60h5NJudPp2fHb7E9edeEaMrXm5p3eHixeB17z9uRZb782b5vuYnv3_3_2yDTDkadZHO3fK6g4VMbvC6X3zcgswXk9lRc_jy3veTV6ctuNS-OW5-S-wOFy4WsfvFn1sR5vjsqJm9aSEly_KRK1RuWd3hQsVgdT9tV6M_bY6PXk7nkOhCPborWG7Z3OGCxWBz7z9-CJnLcxJX2lDptHnOb5nc4QLFYHLv__lBCyhnhy9OD578oY2Uthqqa1C5JW-HixWLvG1vh1Ya_2Z-8FVzdrqYHC0YidtqJupWjM5vWdzhgsZgcb98-39bjP-Xb_81f_Pm7PTwxfGk1XyWjytP8UJ-y-YOFy8Gm3v_8ZftzOXs8OXvvzxrkS15KGtPqNzSucOFikHnfvHwTy2upTl5SjuJRvXIEyu3VO5wsWJQuU_au-cnzfGbxfKaW0T_3ZASbhncwSIlGAzuHx632kP-MJ-Q9hBYf7I8dmp-vmVvhwsVg7198nVLofDk9bQ5ftYcH917snxNb_9zS3bbFTK3LO5wIWMNV3jSahVZzVVYqVqa-avJ_OW2GNNNMRdumdzhAsZgcj9vV4g-X-6am9mzsznhWyDR7QqYW0Z3uIAxGN1vH7Uy3W-nx8eTwxeMnfMFyy2lO1ywGJTu5-060efzpq1TwDkcRdVpU3TL4g4XJ9Z8hT-3WLknZ8sLzCdn23rmy6pLRTHcErjDhYpJ4La6z-7_v__THB5Pftw2lbDuJJYLtwTucKFiELj3H3_BuP4vljfwYtJqOmvLtzt2QYdbDne4cDE43K8etrZCq8LztDky2hTbiMk7CRbiLZU7WMBEg8r97GFryMJnzfOfm9PlRU9aIzliW7rddTbhLZs7XLQYbO7X7Q7oryenp5MzZeBPtyw33vK4wwPLD-uv-8n6zb2fx33x9r46ObocLXnxwddLDDy6-IvFZP68WVz-Rbz84PIvsstDnry7s4t7vfyz9qcXf_tJ83oyX5zNm9UTL85hMT5HymlzeLaY_thcQCWPy0-PTw5frr-4i-M_ns-nP06O10cXGTk8rD69fvjFTZHLB3b8KPDj8fIVu_txBYfPJz82xxf_fHnsqnQCx64-vDj0_MUvf-iTw5fL93z0zc5nmJ29etrM__TsyeLk9en5rLBLXLx70Vd_yitkvG4Op8-mh99cR8-n8-Y_zprZ4c-rP2vj79oE7-vQim1o5W1o5W1oBSdoFfTdFiq02OH5GA43oZVRaBcAbQNbkUI7IrQJMlY0CB5bJmBLO0MLW3m_2Mrb2Mrb2Ipbw1bhhC36cjM1bNF3m5V62GLYzHIDmxq0Czx6sMjKnJEVtkatso2soo2syglZgS1JY1iRDGTlbEWqcUEy10OG66DGrJziWotZw1gPvZEV28ha9XZfh1bdhtZqUMB1bI29ohb77cX1j29b2IosbqxoCRFdOQ08uCQb8Ars8KgFri0BW4CXdobNgSt3hlcB8Kra8Mogl88gdmVyNn_-FW-KXhRhhYqwnCJspCMsYxEojo2VFRFOQ0hZSwjL6aKcgjAW-rOwGWGjfhFWAsJgs5hBSp-VgDCS1L_DUirEihF7R9VIhBhfJPANm6kXCwOxUpdIevM13DwFGDs2GyUAjN36lgCW9Quvqg2vEaALkvoMwEWy-h3BRQMQrnAGtgI9ukpYIOmesZTzL3o4Hk2gQVfmBGgpx2-GVnCGVg2RC6AFWX2OSyPJ6w1s7ZLYBzmxZ3ErJytTCtOVx05MVyERXVt-UgK2aNqY3yy6xoCuEuCFmT3Ci6T2O4Yu9jVXcugq6OGZHroiy_yqEWR-BsBo9lSFXEEY-2mkbByV4zdnXdGbRgWKHtOuHBN72DjmJLHfEV4ZBUhQ8UX3jlVCZh8YQMoxAsRYGik8I8Kzn8xeOsOeMQZcPW4ec0zta8CYX2pP2asqwjJjpV9s81damz8V46WVv4kYL_FwhhD26FmVgjHpDHvGGHD2yH_lkOCvI9v7v_HL8Pk6VaoMBf0ln9fP1RSfvaYyNyhaDeN1plGsnD9LoVilM2zOxNwxBux9DpvIHDN92EXmeqa_lQVjyXadybk--5ZLq7zDrs-YggIpkpRtZE12oWwfyH5eRUqBaEt16mYwBjx-DrvJHNL9HErbuV-6zwNBBYEgZT9ZJOwn6XJTkC2hsVayOFrXUr5PSd51CFTWSukMe14rgczPocAdIOdfZV8t-YRfzh9pNRHLidZaScNQYYQhtRpZYJndimO0lJoj59FPoZsKOLZgLO8ZY0DnByh1B8z5QUYRZI3OTmGswHzGCmMMIWVtIIRcn73mErNBixZjCCuQ1KO8GIuAecqukuI7T6sXFd4IA0Yfg9h2Rj_45fs0F8qyTK0XscPP52KrMYwutJWx0GoKxywLUsJP9Rh5ykKpgXQzxEpviG1n9gPk-7ClDH7pPo0Cy3ek5vt0rTlvUt1Pvl8wiC7vXyp7dy0c0QB8s_gCbh_2kwFy_QC8WPDL9fn7ifB-klQVhJcya9401w8yZ8F_H5W2TErFn40xjKq004gxb4ytKYqrAGqpWVGFD1Es-iX78luyKkhJIGE3QE-QqSgzVkpC_7INIf2JpRSRchaD87Y6Y88oA4o_AMUfId1HkLkp8uliEWRJPk3FEhT5dK9hdYsgZUF3o2SvwVZJGoJTiuDaGTbjq_LGF9D7sFLG7cl-9BLli6l6QqJfRD3R5y8IC6QGumgeRMrnO6ZQ_aZg7sACTh9S_IiUPgDLS5PPFodypKZfBdtDFUTakJbe4w7WSr_o7yJImkMHksJhB-kOL6DzAwYupPNBXhEd1TsseoSoyivo0lanNEJSqldOvijTEGqtW41dOqSUvqnuMqStjbU3xpDOh9yrQDoftpGFX4avviSLpkiCCLs-W2hqWSLGBZTYGtWThMehZOSOMaDzc9hFFthwOwaM-Ul4-E9xrMYxSlXUCTIxWYNjyBCpPl9bK7uXjCK9etoe0h1jSOiPAWOY5EOWX-iU_pZsjJauo8yG0YpTlbBU0nSqVLMxdZvB2jdYEBunBLExe_bxliAWewYY0vmQ7BeQ7GeQ7Rde2T5N1yOk61a2TzcLhS6siGyZK2WlvqzLYGsc7StP4Vq1M2wW77gDDLX6UJMsUKsPwopCbsPdqqWmTBKOhrC01FTnStqsk4iwkogIE7okC9JDx7aDm1uUlGSfRdBws4vkevt4FT7XIVYKjbilnuxvo1rpOjNWyTAqqxjpsgp-eZJHJaRhJSlosm4OdmzdxscmhFXs6astjZI9r5IBqHzsCCmFRtzSTblDCx4ltrJaQYwiJDcQ4s-KycqhHftoN66SUifvnkMYcPkROLES8nwse5eO0h2qtUfiNEVGXZR6vYhmUtiNYtUj6d0XksJVKyZuhJhU0NwMsbE3xIDVx6J3uV25Uzoqd8R3ZCAsCSAs1adbjdyoDCDAxQhMEUb7iZMK3rt05faNMCD2MYZhpg8Ac1Tp01ckp2FcpY-VJ5typQJVecAhpbTK8V6qkjtMFOgbXThup42uChn9NroqtxyfSkvLsSwLo3KIUTcijM0y0YmwiuR__VQlJWXsnuEFbD5mYBWk-JiBVY5sPvuio7w-0iWi7piB1d0ysEh6NQebga32BL4YAzYfU7AKsnxIwSq_JF99SQkpmIkQNQWru6VgBWkPGGwK5g8x4PMxiiGdDwhz7MYViYKUHKzumoPV3XKwIvtAcjB_eCGbD_BC6Q7AS0_xd0nCiqxTElZ3TMKqTkmYWI0cRhLmjq91znUJHpDt1JDkB-BZa68B-VRWGnEwk4EvVVZqwYuiG2vtPWRgtJBapCyP2hk28_iZ-0RgJPKhGlkjkQ8LZO04UZOWA1ERYUCMfctVykRNtj5WpDsoQThNOngHW-_OvIdqRpy6A2tkjZIdyPJrN8kOJSpw2IQlqaCKHRx1kbSNrOSROxyfOM2lp5E7NP5v0bb2jjBg8iHHr7fn-LWXYoe-oSh3rnXdQ9ItJAqGUrpvI2kQH8bU1nb-5T1YM-LIfIAW5vegpKi9ZuaLJKcBLapFSGgqksd9JRS5C6Lj6EWpo51h3_hCXT4IKcbI4kOCP_ZK8NV3lCJnNRHSYSCeJdWhbW8FCq6HM5Cud4ihLB-GA49Rlo-2H159t-o7sqQ6SQhR9Y6VbCtD9Y6F1lykNf_3PT7AH2KoygeaYoxqHUjxx169t1S1XNRqCkZVy1XC8ACKkcri0fD6VA1GJo0NxxOrd4gBj49NkmNI8gNk-WM5y9-qOKTbyFzdRqZNkFa3GWWhEhXiJpgulFJj0EaIbTb20rgwd4gJU_THwhT9sVeyr7ZKWwijdLo1h4khnArCSnUryQUh2hynmx-in3lPOyxQlY_mRSOU5UMilo28kn36Qy5xQ2hViyjArN6z_dD5oqR1GEP0_TEmTNHPRsIY_WzkNmWHTrGXs31abiZGCQNs_aD-hllKJqadYd8YE6boZyNhjH42cvO_FcfgWztKGocwk7N5McrKdXIzqsgkg-FwFm1G3x1jwhT9bCSM0c9Gbvk-tdqrZJdlagVJWAMLY9TKMpdHA7O3XFWSWekwhuj7Y0yYop-NhDH62chPoc9jQaXOOKfVuQRLXF66IsVFfU_Jau-DnaLvDzJhjH6Gprg4Rz9jrrg7gow6u1ayqzclYGOCiofKFAIJRgYBS6eyEJTvPAa_70H6_jBDY1xcL9EZF0bvZMwZd8epAvR7kh1B6HjLMuo93zRxtyal43pJfXU1BtbBO55ePc3cO_OepV8AyQ-TdzK0x8WdZYI_7ra0n652KsK4Hg_7ldJKlUXdqVQZyYTOnb25e6cv3CEGJD_uLNEmFwkyZpO728aSLnUBXrEVxGils06wmUyicDUGOBLLGwYQdu9ZW-m1EWLSGfYNMSD5kSBDq1x0kGdWubuR_B2b2jo7Z_G9mZyMUfqANNX1E8WkM-wZYiUQ_WjGjHa5aMbM7HJ3o2BpGMAoYjEXNAglGGepg9atXIymUxrCbkZS3TvCgObHShKa5YJvVsbMcndCGF0mMROyMrGkWeUdbLv60CVKrld9-2b5Iwzn7yDCtg_Tz5hVrl8tXG-bTBvPJPrZRyuTQ4TTrQLmkRRh7Ng8hX7VzrCFfnVH2Pah-hka5WIRiRnl7rZK0kwK5QpWIkYBkiDnYcxvRObXSvVpnVTqChmAbN8dXNsn72TokIukq6NDLk1VC5RrpdQoY0KeT0dhR6KMNtZIOl2q1Aa5_jq3kiVw-9g7maFHLjZPZswk1zGG6TN4OsYwzlsSq26DEVMHwQ5nL9leJb09s0ok9nGZJB65uE76meRytUXWSW2REskoyHIVZF1UYzckfO0dZDiGB7N99MkNuF4yp9zdlIl0GINsDsJbPMZ69Yg2EFRlp7HnQZP03JCAv2yBzNvlqEQBPwylztApFy1oMuaVu2MkE1-TFcmSQKJev5Rtjui0qEj02TSjosRWknQsoxWwLG5BWt030oDiRx-aDD1zseMtczTN5Y3z6ARjBTTqNpkZFKooUSzlqU-Uv4jEE3q4UmtvlFXA8mPPW4amudi6mzm65qrvyWLJUkCimvYW8uwUylMVmuuk5sPQt5ODP8qA6cfm3QxNc3ECQcZsc3dEmfqeLJQloUTu7szl5IzefiHBjLcTpMBMO8O-YQZ0P44hyATz3Iy55-5KmFEuA62LrOSM1oRQHWQnZzS7sho08fqUMKulLcBAhl24o0yg_NFIF6kM5qS7a1omuminlMYjDlS3WX-xtm2kZbRwivaGA2X93fElsP5opEuCmJe2hzbQBhznay2U4kT1tHysJB6lCZx_IJPKhgkvb0-aCvl-gBfx0MVUjJno-g3rCUiFWviifPtYXyIpfUFqQkb0og66ZIABW99Y5MtTSkraGfYNMZzVg3kY8dDFTSUz0d2x7412a6BA0BL3UIzoxIXodm9hjGrEtZKSQ98bzQETh_W4YwyH9eCWEj10CT3mZ6LLJ_PKJaWuY4VpVaao1JISnRwdiQNmP6n-LhOh2iUld5AB20_YMfTRxZFQmZ-RLu1tRImMtVjy33K3uZzEyNcKZB3mcgYewVO4MekM-w5kwPPjSKgMrXTX1fL1HznKfOiGrltPEhmZY1Jj3TzcaEEqjjWVzzDGXXijrAaeP6DKB910SXE8wU53J24syjqfzm6nHdWwaj8Ai0R0T5oyQXGn6njf62UNPD-pjqOjbkBNP7PU3TEpoyseTkHsSUxG2Y9oWdfj5dXhZTs7GbnvLnsHGbD8ROeDrroZAZms89mtloTTXK2sLEnVqrapx2BwIL7m890tazxaR9xRtn0af4a-usjCOhrrUmlnDJ2011WCYrGrmoxGQm2Q4gB4WG9nynr7TP4MfXVJEHNz3aKDEKM8R5FPCy4TSpV0JDZpLzKCmKhN6omI9bANdMcYcP24UqK7LlL9zF53N0EsVfbI6yRtoKgSWiy5643cYkk121hmHXCHpTvCgOpHph_9dZHoZ_66OyFMfEUWc5GED5bu02ISoR6MdF-1Fh9uf5I7woDoR54f3XWR5mf2un4MLHlHKQysiRB5YrvlDadNbC-wSMEgxn5cKSS_cvy-4QUUPzL8aK2Lcn7mrbtbizhVw8jelHQnWlrjnNRdRimrX7lgTFNbDGSSijvEgOFHIT_a60bcSzKD3d3SMPElWWlYEkRUxUcpN7_xQRnEu3Bn6z9388C-MTZGfh_5CvTYJeVwN5NdqjwNHcdZJ1igyiZaRiBT54Mycp5dOqSATDvDZuZ1tZ_3BRnK-HGxRJ9d0vzGjHYdN5SyiD8NI2JDEhtYYZSQaKFSa7Acxqhhf4yhhh9XSzTazXEIrJ_TLlctyHb0dLUiuhpztaQnkG24qCwoFtoQWC48S1ktpWbzfQcyHMyPU2DRbJcsll5ZP_-ikTy1IMZH7eqd4rwg3ZG3IKUBFoZGtDFylNRbKZ6jjbO8b6AByc_SMhT3YO7v5r3L5fDY0WPRF1TujEUom4KlNKas5qcrpra97D73Yqdg1hpJsIrmvhhDQT-umOi-Sxy53Ox32XoZdGt66v0dEjQXDGK17P-g_kJoMGOBOEvhyLQzbMnKvL3pxzjABzN_tN9FV8GM-e_u2sBLYYY7xJS-kRSTZ1rQrqzGJq1eGklaN1imzB9mwPUTc0G04M1Qpah78G7traSqC5nu5ya8CXQ_XS8rOZiJM20ZyGoaRlNAVlOPk20sRjspc0cZUP5rv5A1gFDbg4prZsO72xaTpjVyUkZXzIrUdMwtJmV0Ze833lUgDorqPPLCo0vcH2Row4uCa-LDi5m_bsS7LZRRLWoh8xhU6VcmaGFVs-aEJriCaBz7WS93qY23eQxvkJ0b7bZQBiqyHN14kS3LmRvvjnkZXbEKWadIC5goEUqjMswWJxHlpPeErXcsEtUp2b92hi07TH-YIfEPfFmOhrxI_OfMkHdHtSLVUcg1TC6DwOpUmpSMhSNdSlaSGbOMhaA9CSl0mUbrbnbm6gFlAvWfE0teIDJyP0telpwQ42QrL6MdSpZts2ptbrY4adbmZY2HU0qVMqpJpKxyhj3nZVcswe0iZo6mvNjTm-umvNskP_Q14fwdK5RRkCS4QnC_VFnyQ3e4GiXr0AcnnWHvIEPeH7aYOXHlJQumW_bfAylbJJCyMt2V0j1CyDaa_dNIlLTJzChdmG2zTM1aY2JXG21nqKE3L66axJsXV80Eb95ty6ZYjrSkP7zMogc07m5rjQRydVLqvmx2F8n2ADKc6IOLJjrzkkVTt-bdtmjSni6cJWyRGXQWhDWzjsUzGk-jymZQdVyhDfAfyKrpjzKB_s_RnBfp_5y58-7Y2UtxkqswoygtLdNAtbO3KDp19kYyeGrA_L-3zXg2EgoAOTr0YgEgZxa9uy2Z3HQG1xyrzET3AAnulnx4FLEKN5bMDsOjKBUTUvgMDzf7HmAmlABydOnFEkDuZtNLyc2I45usaCYWEOw6E120R-qkWBpNI3H5HU7JvF0CcEdZppQA0KgXvZVyN6dedeZJSp2pGOlbTZrdxEKuAHRowuRG0imjCrQztFBW9I4yrAAQlGEFAJdMN7fego6NRV1zgiqbjDiz83-xld3K_2mDRyVNK7ghP-j2guntRJhlWADABRP9enPM_90Me-lMiiBbkcgzKZK6McnMl5RuzDjSuFkpqXJPy9qhzB9lUAAIyGUInr058-zdVcpIJSxYDrRWTLp5iLr8n2bgZMqYocygPxLNiqRmCK1TuAztDO20rA0zbzfCLNs-xj9H817M_R3NezuumFSoVSaUmeiSpzdk0svvxSWCSlLSyDJ_fG2f45-jbS_O8c-Zbe-OAKOsIk7STykxBUKJJnFlQZ7u04Urc2iU20WT0Vb--KMMiX-kytC5l-T9unPvDhN-grxUyqP0zaWShkGiqTBApta2hpuReRveZBnw_iTvR-feHBdLP-deSpQhB2FtLmlxiMw5NykMCvK99JUPY3PpDzJ07kWMCVm_o2_vZknxtq0l5x_0OLZ55OE2JnbzfIpNAKMBdC1pUwT_0sjZLQDzHhibZUj3w6SyHA17sUcudzTspXWhHOtC1saSrhcJLJm4WKfoF3Oy5ehHv7iLYW8bZt6DfrIc-X4skqNjL7b75o6OvRQnuTy-QJSm2VwshZnFf2idmDlBeS_RbKeG39g7zIDwx47fHC17M1QwOlr20qwsxw4ka8lMkuyobXJBtuyl22ONjHWY5b_LgOL-YYaUP9JkxLKXwMxt3A_PbdCP1Foz-Xw4nfPnfptWn51WpGeOE4zoYvdetgU7G6ky3j61hY0N13EWvOewZDmQ_iSabR_zmTPT3t02mJTx1y17kwwfVDI24u7DABll_LXheLQjPkth_LUzbBZiBO8xLFkOhD_qsNG3Fzsx3Xx7ae0w4OQAa7VUa4dmHKMgsUbRiltMcY9JM7oUpkw7Qwtj7TDmjzEg_bEPE817idbHzbyXe-qhwLUvGTbNnoOsW-wyhKXkncopi6V0hnYg6z-SAemPiyXa9-Jiqbv3bpP6dDNWTTLfVS9fjNWEjOZjuda5dDNuhG2EuffH5cD441qJ5r24VjLvXreiUpQtyHkveIIFOY1iBZnRmRLFiPVOP-pr6Qybd5Y9QAz4frJUQsZPJmO4WffymhKqbFJqSoXlJNhhkpWlWKQDF9SiEq8JpZWVtHO0Cdm8d6QB8U-mY6CDL0GaV-ZPzUGLTFUtUgajSmAw-NwDbGi3kCZOXeBIo1W1IoXDUM_RRlp72XRvkAvA_SPQ0MQXEzPm4eu3xSROEClbzIJM2jTXTQp0ojw01k0K9JG0xbwhMUZ73fTHGBD_mJqhhS9Wl5iD727LJgv7FfYMWcsmFf-RniEzmNHcLKi5GXUUy6XUbCDZvz_EkPTHSjk6-JKRBbqD706cP5JN1oqZRHWp3STBknO4dpPc0FjscQtl7i1LASh_MrMALXzJzALm4bvbcknJqkqei0EXjAQnCUq2yd2XNP-OOHGBrpaSXb274f2od5AJA_5ztPFlocwr-Wc_xlp28WVHjxNGr9BdYi33XtI9ak0G0bIwxHulUgKZdIbNip_g3rAUgPQngQxtfNctTOs_6tXHt8b1zsrJ6FyIFNslxoXUViO61mE81mZ83lAkq3pHGZD-ATeXaOUbcHfJvHx31ZVRkSo2_Rg441-0npV17FiiLzrH5lGa-0viQ3f5Yjv3d28oCcD8B9xfop8vJmXMz3dHlNF5ATlODLbYf1pnLxLsMClOc5nFoFmdVifnT55SJ5fOsGXJ9EcZkP9rsesaQYLeh9n67ipepMVe3OJZW0zGQuDkFjuWUTmHPBabUroVGTLaj6qMjtHawvy3d5juLSUBiH8SyiD3x9Sf-fru2uIruoVYoYxu8SqdLJPFhwaPQbk-Mi5t566Q3nVl7iiLKPjH7ji09iVjpJi1724SWfpVy2OkKKMakQax2TIK01IlMijK8r2NkXJwkgju3UsRaH8yRgq9fYm0jHn77tq9RJMLJBMsvkwsuNtrJuUDdCM5mphJu0yHOVJ8Bu9mmBW9wwypf9xlEntfzMyYva-fgjHHNS9FwVhYsUh1Kyw6uhVq49e5sC1lydTO0EJZayZ2cO8qiUj9Y2aG_r6ElWUGv7tyGbT7CHWACVwGM3JLi2XykH86HzSQKmg_VuUOoxd7gBmQ_4SYJe6-ZM302wGoLyqFzDBhwtZsuuhaRgGYm4kD1yg123kutocxTg84wwIALpro8IvRzM3gl0tXsP3IWjOppMJqC2cbAEpm4KQhC2TqVL1h25VH9za5iEUA3AWgzy-JaJ4-v2LXrQE2cShVX-ysOlqPxTMaylPs5DyGSkX3_pIINYD1sLw1gGATsJ4AtP4jt00AfU24alkBjdJeCZ3lNCDJjeWU2w2k6D6czvJWchbdVdkR5_0QkKH8B4fJJrj8bqVnu01gpIM2I-q67VhGQ6ns86s6rlOcSS69G-vm9Oa3bAJi7ziDIgCBGe4BcOqP7vO7rVuOSnhUPoOWAMYJelnaOTsmiteEjeZY22humUqlYEw6wxaMuQtmCygBrDVBl_gJaPML62VgLr9-SsZcDmTyxJ0UJWMe1QIAxfh5MjFY_U8bY-5KxgIKABDHArH4RYj5Jf4bx_bu1FiOvk12GBOlRwbENnd2b6yWs99GmcKWaWfYtrl0V5gVwP2D6j-gvS-wGMHN3ZdPt8OVyoCYTIkmrZTk-n1QsiyTW-snFQ5DOsOWrN9d-FMA8w_Ef0BzX4IxN8k_HRfczUE6Jnj78qR53K26RDr0BjvoJ7oLMgrU_IMgI6C5L5JkQTf33abHZpGkxnzK0mPTnNsaoqL2Ydbd-jDHpOGYLXa0BTVFkKGdYcsUluheKi-A9YfOkoC-vqjHDszXd7eNJfuicowlKURswjyptE2DBnI2KYiRF1TJnZL0a2fYXFmK7pWlAvj-SEAmiP6Dm68vb_dFPYUVyujhZGtn7ixpw26looyBrMKxfhRkmydyKyCTzrB5Z1m4F5UKoPtR8h_Q1heXS93Vd1tSxkJRNZZ1ZVRka03nZ9dXZa7GcskOr8nelkGEpe15SuKvnWFzUtYDyIDuJ4EM2X4SyLwy_x5GSkUrDHWwerU2lx2myHan-rUzbF4tC_e6ZQFUPwtkkPhHEsncJv1QlMk8rGzbbK6WSRUpqXUp1lLeP4yJ2P4gK1HuDxhDO1-EmJubb8fZ_hSheYLYX9XnWgwGPZzoc5l8gsEzRX4hHL9loXSvV5bA8-NCiUa-UBUPbj6-vINQdo2jBFeeIlhUu0ESkrGcTLAdDgvbXij9MQZMP4lhQsLvZuNLs5kQOjmSBzIvIIkfC_oyyavSGj_GyK0Udkw4fvPUlcK9Hl4Cy48ELDr4YjmcOfjuRlpQyYU6poAmUWOLPWXwopdXKQsqShqT4bOs_4NPV0vpIJHOsLmDpHCvhpco7UfFhWDfGxLse3dJ9Qt5eBSlP2trxLA6JaEm81-NPIyy7ETiyPIobqmSkonR3fAWvXVLCFu4V8RLoPhxnUQPX1wnEyx8tyVjtNEeqSUrGaODfSxXEdUIvR6pwxZpX0JJbFF6WCgVk-ktyb4_wFDPDx1KAe17CcIcVT3ijAGLfKXiKR1hvCBvVdTx8jQKI61HF0t270mTibUzbEnH3EUXJRD8aBIdiH8viseYf69nHxzhHazlkppGJDj40halMsotSipMhzOauL2tdBdelMDxo090QA9f9IkOzMR31xkFdG8oe5PQxKRMmOsjL3kJaRmzNOynr1c6w5Z45o8zHOhP8jIc6kmWTb--XlXQalEYLByWZN1KEpIVcv849UkNtRTPHDaZdE582hxsf5xVQPWj-WUgVr5YtPS08hXdJ60dALXCSahb0jFphdxuKRsj7jwyZeM2Uxrbsu91swLKP8O6JfHyRVmso5cvHYMU5YnrlBIoLP96dRxHYbmCIc6pMBeN1em6eTNz_XtfNyuk_XG3Scx8oRcuJJj5bt0HUOanUOMZ1e0VxOnU3G9SnKObcAr1H8l-dzgzZPvHGdD_GZKz6Oa7lv-s_6jn8Z4RW36s_SaFqeUxKJYgmJTCqAHQwzUDCTqLOwFkyvF7hxjw_2vJzho9yP-T1MytrZd9TxXOPLcCGcv_yTC6tPWylNdLdv0Kw_CA2nrbIHNX-FdI_2NeRux8MS9zs_OldES1P49CahyH5hUGyOiMYm2PeUNSjP4xBhUAkpOhmS_JydzcfCnE5A0mDYMFSjl622BSzziSzw03IfMHGQ70wYQM_XxJQuZm6Et3SNVYTcc6by9VC06LLqOFVG2o_wDyMX-E4TQfBBhk_EjIupn5UppJbrikkpsqoeFSdq40ghjdrOCvgwYxbsObEsSkM2yBmHsvXAWsP5Kx6OKLtSU3F19aminQr9liYmkBEpuc7BBGtwyy7b1MsO2opXDWYvSOr1oQ9qN5b46JmJt7L-UwC6wxWwBjh5eWyzO5Pp-Roi6RXAuBBPKAWi37xxgw_US2iO69aBUX3Ox7eektyIkYxYieh1EZh8zy8_HmJATuXHPsvWrpjzHBvTco7r3Bzb2XDiYoOg0mKBMGE9DugsLSCmndBaXmRnhDrZb9g0ww7w2KeW9wM--lEb_ELaG1WtIfMxlsniLyL6xWTW3HUWoif9qBF1LyMe0Me18tBfPegOa9a73s-o_ccn663O2PG6OBVJ5DTOcqlMRj7je0rayB5CfTotC9F-cQBzf3XtoKUnazIS-ssXX-pUrK7BFmrReHCO0Me18uUeeP_Bgx78WWOGbeO5RyZcQiQVq3UpR9yCn3UkVJFjuMieo9gEwY2x_QupeBzI3lpzTsWKVhqeCvSvAhoeqgCj1draI4pTBIuxTDCO17T5l7p51h83pZug_yqYW5_QGte9l66ZX58_2dHspowTPFulcMpVYsoxsHbXt5MzxZ1jvIcJIPWS-VzJ9597q1kBfY4m9l_mpSZEYySuYS7YQhU6RUsia9uKGJ6r2DbIxT-zHzR-NewmEw414_eU8hay86N8XRXiUcJZTCYRRjbeD1zQwj7n25HAPjTzgM9O0lbCzz7fXjMFBpmMJhlAkSMnnQgJGTUQ4jSBzGMIiyHkCGlD-yscS1F8tKfq69lMOQbS7pULMygcPg1UdZ1q-WPllGRedlpUQy7Qx7Xy6R8se6EjHtxQI5M-3dCWQ0FKHk2YpkavHQxBiVMchjYumQWW1KLDWUK1Iwpp1h74FMGeuDjr0o8mGGvTtBjE4iRvduC2KUrydGpuZiSVOqbvNWqkLqthyGBqMHjAlDfdCsF5N-P7NeymUWanWcrhZFQnmc8h-F1XqiTSKutEnEN68j6wFfwPVjwk8sehFfbhP7e-gZieNum0oixU3ZVFZkPu1vaVMJTD-BGMr5EWJuTl3iMHNLe0ETuQSI0RBadnNRimQW0DBDmPuM6zFw_GSJVDJ9Zs27G8Do6Ieobif5EB6sQ5kAo6SD7GdP08BIZrMMNw3zxxgO8cFUH415CWfhZ8zbbfIdHc1IBplbGKOMiZzqU0OKQhusckNS2L4xlo9wgA9QFhF9eZF8jW7GvJx0kI3sk-TSHYbUWgslBRkpEAxWCtsDyFDTD-RrRGdeLCNFZs3r2JmEBkjWasm5oYQdpVjRNiIZLeeTbHC4DL8_yIDhxzJSRHNeLIhHN3demlLhUHNrsaSBKMGcN60DWOuwLDWV4jCksD2ADBh-LIhHdOdFaU_0s-elC54s7eH19ARjCJoREvMQI5LRlJBYlwxWCtsDyFDUD9KeSNx5QaUY3dx5aS2kRC2qtVxSjOgcv2zlltKeRKS4g5XC9gAyFPWDSDGiOW-GIHMz56VS1LJW-yypFDUWxnKnzkGOuPGwBGSU5de6xSlC10FYQZl0hr2vl8D05wRlqO3BpEx35z3_njfFMnFQnAEzOrcyWoJplpbRKUsxV6MZ5fk0f16HtMxhRFTp7daVj4Dtx7HqEf15cax67NegN3Yz6F2CJGHNpHOWIo51txbNDsMvhjFWvQec4fh-oP0jevTiWPXo5tHbxwSMLFpmIqq5ZRZk90GaHhWau-UNeXe1kzN_nCHzj1wG2vTi7M7oZtPLNRTdPC6zgBKOxGUzyIMwaHZXknC481B097HqveMsw4E-ML4zolUvju-Mbl69dLZhiemVJcVgyV2WkzHAJp_B8qsst2zm8A7EBoHhsmb-MMPp_cj_o2MvTvCMbpa94ltKoWZtjMjRLI_dolklRbNfa3aW4fB-qJdHNO3NkJx1c-2l4aiU95o0GC5Rom82-bqb6aY3VN2r6X4qqtpM6e_VzrB3nOHwfuRn0bw3Q1LDzb1XfU1J2ZmJElH9k2WyVxyV_1Si_If9SPIUaYZ2hr3DDAf4I6lBDHyR1GAOvn5lgArL3gllgCVIEvYAdN3NLA8wzVqpIiI3tubRzDJFZaadYe97ABT7I6eBFr4ZchrMw3e3VZNGA3kYHvWtXKIkYRweO8HIKlhhNKM-01oDpoNRtHSGvUcznOKPlAb6-I4RZV5bAPqS5CWTrljZKGHJ5Hu1kdwcRymFmlTeWeGbbT9Cm8bfWDqXzrB3lEEhADxvItr4Im3GXHx3ozPEl2TRGWkYkemMkTWoXaIzxqhhoivmIEziegAZVAGQNEMPX-TMmIWvG5lB3lESmWEiROXsspFlMaeRdmNtiBTNFbKUTaZ2hr2DDEoASJmhgS9I_yPz7_UraI6zbgXNEXoB2EkZRYk8r4Bu8sbENIdAhP1CUmTZyvH7BlgO3D8K_9G5FylZZtzrJ_8hLyhF_mPCg12fhlG5C5P2DYyJXPc3FMRyIP6RkEXXXpSYMdNev5kr5CUZGEuDiJqNjTvVlsZib8kwFGb-EAPSHwVmxLAXIeY21oe-I5W7oNTB2Br6qsoxxvKmkqoxxtqm8lcLMeT7EWLbnbsis-r1Y_vHdSe2f5wycoXt_ceygJEq08aiJQlToaTofYTj944v1PsjviDVJ_jqc4R_xJYQK4RRHXTCiEW6VagwhFqLJFVeauzrQBQYwR1iQPIj-UpsegFibi69NIRElD9YIUz1YjZDmFrXNkIY7WgharZhhjB_fCG7j_gSEn03h16aBkUUpVqJPp08F3XalYYweYInzQKj5kIykCzMH2JA7WOijwa9yFe4-fPSvVyUPUhoKTphfCcfH0pGCRuJPp1ToBH7v1qIAbGPdAVa9CLn6mbRq74ka5VMgkiHjjxrlexgDjEQSswfY8DrI-2KHr1YPHLz6FVfkrVSJkFErSswxy2jCq76fQ2T1nfHVwBaH-tG6NGLFXA3i15aHCxkWl9V0Nr4EvX4RiamDuH4DYWwAKw-1r_RoReVPH4GveJLSsjETISoGo_S2ixoGo9CG4ExEImFP8SA1UcdDxr0Ek2im0Gv-pas8ncSRtTxitYIY3HKNpn-OVytmD_GkNZHUgwNeom-2s2gV3zJKZJE9pLNpZKewOrR1HS3pdYrQt2X4igBZNoZtqir_UGGIn5kxtCgl_SKuBn0UhF9KQ-KpRr6ggzMN2vgtJOY8PPGppKu1lIkG4iE3x9kKOHHThE06CWNb24GveI04KRIllKhTJr4r9H7bFj2cNuR_EGGFD-WKdGglzTxuhn0qq_Joi662kLQaHCuL9fWS-p4qFkoDaS30h9l6NCLHCw69JKJBG4OvXyul-yhlDZVbPdqvJX5q9V4ttrR4TApSZl2hr2DDIf3I0mGBr1kvIqbQa_6mqxQloIRhnFacJTXS7Vh77ckuQhA9JPZKmjQyyKZW-ZPTWa7zVaprOVO5emqTq1I4YOarBK9QRZxgA9GMjToJUmZm0Gv-JaszD8JIvJq3W1KVPig5qr4gwzH92BOhga9ZHvpZtBLQ1HoNlelsvrV5J2HtUF1dVMaSObvjzKc3oP7S3ToJUyZm0Ov-ppSdNYmSPbD-auWSsMgMfxBhpw_MmXo0Es4fzeHXlXrZ4GMYqTjSJWCjBM21ktqXfhBTVTxB5nC-ROLXqxeunn00g1a7DZRpcCGkyQ5bGEN_tHksKxiMNx5Kv4gQ84fq5do0osqDDeTXvqSus1TSaH86QYtjjtNUyk-qGkq_hgDyh9VGOjTiyyZn0-v-JIsAiMJIh0k3wkEBvGDGrDQxx9iwPcjSYY-vciRufn09uDZZQJEpegiqQkZCKNqyQ9Kce0PMWD7kSJDq15U9bs59XLFc7dJKtFqj1QV36ZRjqj4_mAGqfjjS1D0o0svMrBuJr3qC7J2lF19lGjXyvmcGE18QfVJH5Tk2h1jBfD8wMAW6NIL_ZWFm0mv-pKsemUSRORMrFMpSRzSP5DmN3-IAcsP_ZUFevQCMVa4WfSKQj8rE6O0Gi6y9ipJXW7l_STtIC4_qEEq_hBDih8hBsk-0GKFm0EvJfjLboNUQoLgmk5BCHWnQSrlBzNIxR9fwO4DJVYQc17El1emTzXp1Ug158rZ4aFO8OaitfhOtGtFQihLo-gM7hRvXu0Me4cYcPuRxDDI9oETK5g17_kXiiB797G9n6QWcIWKsoJOIqgSJhGw4_VZF7Q_dCxtJw22JIXcp3NoEonXwh1lQO4DK1agNy-wYgWz5t0RZOprSihTmhhRy5TVSM732U-kJC6HwylT9g8yYPeBFyvQmhd4sYI58-4ayWjOn8llSoqyriOGS33EMM3HiAx3mMyYP8KA3AdmrEBXXmDGCmbKuyPC1FeUwo2ZAFG5sVIfMkx3lWS653C5MX-UbZ_aU6AnL3JjzJJ3R5SprymFHTNBorJjpTxmmCb-JRlCO1zuwh9lwPIjPUYceRFlfnm_-pZTGDL2lpMYMhaMjNVSRflvCGUl6vkBZejHiwwZs-PddcWkORl6YfUlgqUcWSkPG-aHE4ptmByZP8KA5keODK14AxIYuhXvNoT1wZKVuc6SFSwUFIRG5QijLBkxm2NBiB2bp7BkFN75TfMXJRD9AQkMdOKNJJD5pf7ie7JWyySQsNWSnoB0FiW0jIhGvPQXsv6BKDCTzrB3mAkTfAo04gUNbOHmw8teUug2wId1bKRpYLs5CgYypGq4GtjSHWNA-IMGtkATXrJcujXxii8pSQPb1VCwm_JCbeIdhgbWH2IC248GvMj2-_nvau8oSQPb1U4wdnMTJL2hA-bI_CEmcP1ovotcv5v5Lq3uBrnrjWtguzL9oZuZYCBTj4fJ9PvjS2D60XcXmX433131BaXw_CY8VJ4_dDMTDGRy-28phgk8P9ruIs_vZrurvqQUlt-EiJqJhU5mgpEYUAyXfvWHmEDyo-kukvxuprt0mUPZRArDH7oy_KGbmWDU9pO_VohVAsOPtrtIjPnZ7vYw5CJ05fdDNzPBSJzAhsnv--NL4PfRchc1sG6Wu5G-oFJVXGQUHpnuJkjxae0UXJ24BjJ0zB9iyO7jMomeu4GATE73tyouxDBk5WJiI4Cdi9FmFXWhLOh2g7TcsWWO5XHrNG5fC2XljjIg99fkwxpAqOaHeVAF8931VMGGoosKls0uT9MnygOHaT4WxJ4kttnIU3gL7Qx7hxma78JEqALddwPJyHRlz7aUTHxPSSLFhDmdso7VSMnokj3WRg53Jy_YzWc3Hs2A4w-Yl6EDb44sv5sFb6QEgDzqIqPqsxSan078QWGRRV90sHkONIynVJK0M-wdZUDz58jzow9vjkS_mxEvhUmUG8UpSIsEkoxWgwp52IU8j6UfdY90hr2jDMj-HNl-tOLNke538-JVX5MVy5JAwlZMOkVRbk8KFOWZxMVSPUBM2WVqZ9g7yoDuz5HvRzdeJGPd3HjVt2TtMZMwQq7PNFjR6gaGy9Mm0YhH_5ZyfxzRjwiD1B8zfzcvXioRjCpVRj0kIrH6MEmMJP2ZJIQlAyAHysS6o6sGph8zfnTiDZjxu1nxdm0UpwGoShBa01U6U4U9dFs7kkgySrCt13cFYdIZ9o4xge1HK15cI92seGk1J0aIQRZ1wSLgOMUsiQWhMVHjG4kYjYDEAXOYMax2x5cwsQd9eFFz4WbDSyvSUbbhpczaONfVrwwf471UkwZSEPeHGPD8WExCF17cS7qZ8KozXK29JEVIwjQVdvlanjFMy0GFNmT4Vwsx4PhxJ4kevEiKuVnwqi_JWiWTIKKqI2t5yjAtMBQf1JRhf4wBwY-cGFrwYrLv5sCrviRrpUyCiKrwri3xmabwLsjEoGEqrP3xJSj40X0X-5DczHcp5VrIU4Yp5VonUK4shNbykGG6yBcf1JBhf4htn8VfoPUudlO6Oe-qLykhEzMRonba1dZmQeu0K3CrMuBWN3-IAamP3ZTEeBcpVzfjXfUtWfXJJIyoXemW8Ex0zdGMdwfSseuPMWT1kRQjxrvIirkZ74pGfhbvSsfapbSFc8NHlbWg7l-lRuzT2R7rqpNSnZTOsMXjzR1kY5TxIzNGjHdRnehmvEtHZJZRXi3pGNiQ0I6kjgs2NpWiNnI4Ezr7Bxka76I2UTHeLdyMd2koKLtFMpzvmUbvmzptcRiVtlwOxBLVH2SC725BfHeRgXXz3VVfU19iftlFK0EzVmmasYG4O_ujDEf1IAdLjHeRIHMz3uVO8aVaqqQ64zJLKFXSpFAVWVOxR0XEHmy1YylVlpKUaWfYO8jQeBdJMmK8iyyZm_Gu-pqsUJaCEYbxJONexDiNJdp6OZDuN3-QofEu0mRovJsjh-HmvEsXnLobFXvT6teaGFAMR_3af-qPSn4kMdB7N0cSw818l2ZlNdIQKVlZgSSIXRin_SqFyvhTkI5zifHn5hcpub92hr2jDJX8yGKg_W6OLIab_y59y2OkIVJE1hFJEDv3pwK2gHmVkftTARtKeOmKyR59LS9XVkzpDPtaMX9Yn3j1wQXmlqebTVa3defO8l4ni-b5yfznd-XMZ1dPGNZHr57jwZU_XeWZk6fN8aOj1Xnr5XWOpvOLe1qe92TW_O2nyc93LlGeqVfMva6Yq1csdr3i_ORsdvS3xXz6-v1FQ--PSS4arYsW-tvMr1203H7RQr1oVJ9UuGh5E09aWRcNuz5p3ALdWr2i_JjtK5LHHPf-mOSimRmJ2leVf6XKVc1o1OcXnJkRqdermiGp16uaMSnuetVCuKoZlBKuOkq-qhmV2leVMaxc1QxLvX7DZmjq9apmbMp3_YbD9qvmZmwqd42IlXBVMza1rypjWLmqGZsSrponX9WMTb0-qxmb2leV0aRc1YxN9a5XHQtXNWNT-6ryN6xc1YxNvV7VjE3tq8rJt3JVMzb1edVgxqY-v-FgxqaEq-Ybr9pOhYMZmNweFC5pRqX2JeW4v_WSZkjq74uV45HfFysHI9efihyMdn6d7KpyMNr5jbKrysHI86pRDkaeS1vsPxixq3rEo_SryiHJ7cca9x-SohySPOND9EiREh_0RkJS9AhJiSDyiEdplyzkYOS2ehf7T4uK_sMQXLL_GMRoZo8wlPg6b2SnVphhKNv1qrlwVTMSta8q40i5qhmJen1WMxi1rypHhvZV21AqzWCU8PUmXtIMRm5vFC5pBqPRrpfMhFqQGY8SrjraeFV4UDMYuT0oXNIMRu1Lyj8V5bs1g5HbVeFBzUjU64Oakcj_jf6wLumvK_ErrcDk9eRwuvh5eaIrtWvyaaCfRvppQT8t6acV_bSmn47pp-dKVPIxf7qMP17Gny_jD5jxJ8z4I2b8GTP-kBl_ypw_ZW68Q_6UOX_KnD9lzp8y50-Z86fM-VPm_CkDf8rAnzIYUOVPGfhTBv6UgT9l4E8Z-FMG_pSRP2XkTxlbT7n8Kb9qFpOjyWKy0v1MZpPjnxfTw9MnzWJxobz5x52T-fT5dPZJc7r8ZLKKBVf_8fBkNruIEF83y4NXZy1--WUdYt6Fl-mVSLG84ZP5UTO_EAO9OJkvvroIXI__-Jc776PY48n0-H81i4O_vF7GmtNVTDs5Ppk_bp4t_-3hg-V_P5scvrgMXsvPPltevHnTTBePvv52-a-vprPpq8nxN2fz2eQ8XL6TXi3Pf3LUfNZMjpahbCVZutDXrD_7avl8lx-fXjzZu3-5-rt6_whZ-xHgCQZ26_n7W8-v3_qjBw_X9_5otmjmD5Ygefj3IX7_4f1DhOsPcX5n757h4dn8ZPUI1-_90aZ7_7j3O4_v7zy2v37y7Q_q1ov3t15cv_VP1nf-5PDFrDk-fnP2vHXrjzfc-v3eb718f-tl61t_3PrWHzfPpyeDuvfq_b1X1-_9wdVwuUKLFS4fP9zwAA96f4D6_QPUrWD58Gq8X33xyxWkYQHnpp7giub0Up5qrmTvk-yLlO7k2bPTZfBvr3FZsX7kH5v5y-bFfHHw47SZL5rj08Xbf82OjqeHL5Z_czydNV9PFktIzi6-g-WRuPxcv-4qrzOum4_IdaevDvLRwZfT2dmimR18M3m5YBdeHoqLx_ULB_vCgV34xeT46eanDeuLBuOipX3Rkl108wXL9QWj9Vo3fL8Z_YLf_NRM15c9-LfnzXxy1Pw7fb1XvuZCuYES7-C_C7dwNtt2Ez_QDaKUwVW_zyO5h7NZs8wXm9PDF_O3_5ydo-xo8vPq5Ocx91zy_tflZX9qmpdHq1_eX7O7-d1wN94t7pZ3V5oUuNPzK9Hfw9X7-ezb79lXcjY_-Gxy9nrx7pPTVRSh9_SP5bd_8mqVwK9k7Ser_Hm0uujFp-PLT7Msjn5Ju__VndFf1dXbX93X6vU17CGu_NuWL5Nd__uHj7757uGjJw_P3_esWbx5Pp88m758sAq66zedXwvDX_3p8Zcff3EZmpcf_LeqXP3v5Sefnhyena4-Hp3_z-XHXy7Dy9Hq408erP53HdqPJ-_-4fppPpnMX365DNH2v7y_0PUzXv7z-wtev4_Lf8YLr76D81ewhOnHxyu0L168uuxlePZsevhken47x82zxWeT2dHy1a1-l82nxyeT1Vbom-bvi2tUyN_vfHQvq1b4WL6Ae-NVa9VP06PFixX1tvzwRTN9_mKxQtDyCtPF8erc3zXTt__ZzA8-nbyYvz6ezD46-Gn1yfLmF8uzr_LZv79e3uCrZrY4mJydHhydHJ7-foWA02Z-79m7g-418-fN09nqw9-9Ovro_GT3lr-_o4P3y-Uy0v80bQ5eNMsv6eDfvnr_5pdLQV7dG4V7o_G_3z2YLX8jR8s_u1wclt_NwRfLRXb5_y4huPwlnzxtZr87-Hz5w27e3_KPJ6t_OZ48_x8Hny83mW-mi7f_XJyf6vn85OnB8-b1_O2_ni1-d-ei7-T5-Ur94BJLn57_z7vnff_p-1d4hZk6bwY5_-9rX_r5J-_3kef_9YflJV5fpbYugHzZenL1J7g-OvXgsD74YhOVdHRcH32-e0k6uLh66dSDy_XBn6QeW1258OPUg-v1wQ_S39X4yrt6qB_9w9U_vIaby73LYvnLnsyP7lw7wapLjbTifH65Kt6xL_dsuvzJLaPOBbdy8V9r7mSJ4l_-Pw)
- [Reisezeitoptimum](https://openrailassociation.github.io/netzgrafik-editor-frontend/#netzgrafik=7X1djxtXluRfKWhfZrBSNzPvzQ96nyxZbqv90Ybkdvd2w2hQVSmJqxJLw2LZbTX8NxZYYIF56d8wT_1m7P9askolVmXEKcbNPEml7JrBAGOqMi_JDJ57bpw4J_5xZ3Fy1Jze-eiv_7gzP7rz0eTunafNajlvnp6-Plu8XH01e9Xc-ejOnz67f-funWdnx8eXL8ybxcFnT5-tX319cjpfzU8Wf77zUaiqcvvC_7zz0b28OH9hudos8d3dO6vlbHHxr29fODxZLJrDKy8sm9OTs-Vh82j9brL1tc1yebJ4OVusmsX6hcnVK76Zb95LcX7X-WJ5tngwWzXPT5Y_fjY7XjVvmvn5Nf-48-4_H3397ea_X1z-9_od311_AX_bvHDno2ez49Pmp7vbP_-49cf5TX98P-WPH7T-OLvpjz9J-eM_Lg4vvoT5m-aodeHkyoWr5Vnz0_rC0x9fvVo_8B8__vt8_QAW6yd8984Ps-Vivnj-7r-PZ0-b40dH5w_op7sXQMkMoHz5kADly2Z-dLy-YwsteRk90ZLfomWsaMkNtPyJhZU_NaerdmTJy_w6VvK67gGVcAuVsUIlcKh8-6gVWD49Pnv-YvZsg5c1aK6jJU6mrvtQvIXLWOESOVyefPP1dbg8Wf3m4Ouf_2v9HkjeAtGlJ16KW7yMFS8Fx8vHXz65jpePX52umtWqHVnyEFwjS3mLlLEipTQiy7cfY2T5dnbcLFbzNlgmsfYES3ULlrGCpeJg-eIv17HyxXzxBrefrConnjipb3EyVpzUxkHo4Retg1BzfEqAEqvcEyjTW6CMFShTI0_55ptWnrJaLWaL5_e-Pjt88aKZv2oBJqtdE9sNPm4RM07EZAZ3--T-71oJy-z4zdOz5XOML5Vvcpvd8rfjRYtB4N5_1DoI3Z-fHr44eXa6_r_2YagNl7f_3RUtt_zteNFiELhPnnzbii2HL9b3ezM7fHHv_Fy0eSc3YiabXFAvXUFzy-SOFzQGlfuXj1sh5i_N8fHB7NXBk6Zp8bit83NfsNzyuOMFi0Xkfv2oFWFez1er2fG9L-fHx6ern_-5WjVLRE64fk7KirJPuSi7JXTHCxyD0f3Tz__7cetM_fN_LZ8fE9VC7hpkbind8WLF4HQ__-On16Hy-dmz01XT5nNbQLl38d9dcXLL5o4XJwad-_uHX13Hye-bxdN1rnsdJpenZreIcsvnjhcpBqH76P7n15HyaLE4fbo8O3yJ-8-9IkZXvNzSuuPFi8Hr3n_ciiz3l836eS1Pfvv2_9kFmXIy6SOdu-V1RwuZ3OB1v_i4BZkvZouj5vDlvb_MXp224FL75rj5LbE7XrhYxO4Xf2xFmOOzo2bxpoWULMsnrlC5ZXXHCxWD1f20XY3-tDk-ejlfQqIL9ei-YLllc8cLFoPNvf_4IWQuz0lcaUOl1-E5v2VyxwsUg8m9_8cHLaCcHb44PXjyuzZS2mqovkHllrwdL1Ys8rZ9HNpo_JvlwVfN2elqdrRiJG6rmahfMTq_ZXHHCxqDxf3y5__bYvy__Plfyzdvzk4PXxzPWs1n-bTyFC_kt2zuePFisLn3H3_ZzlzODl_-9suzFtmSh7L2hMotnTteqBh07hcP_9DiWpqTp7STaFJPPLFyS-WOFysGlfukfXp-0hy_Wa3X3CH674eUcMvgjhYpwWBwf_e41R7yu-WMtIfA_pPlsVfz8y17O16oGOztk69bCoUnr-fN8bPm-Ojek_Vj-vk_d2S3fSFzy-KOFzLWcIUnrVaRzVyFjaqlWb6aLV_uijH9FHPhlskdL2AMJvfzdoXo8_WpuVk8O1sSvgUS3b6AuWV0xwsYg9H99lEr0_12fnw8O3zB2DlfsNxSuuMFi0Hpft6uE32-bNo6BZzDUVS9DkW3LO54cWLNV_hji5V7crZeYDk729UzX1Z9KorhlsAdL1RMArfVfXb___2f5vB49v2uqYR1L7FcuCVwxwsVg8C9__gLxvV_sX4DL2atprO2fLtnF3S45XDHCxeDw_3qYesotCk8z5sjo02xjZi8l2Ah3lK5owVMNKjczx62hix81jz_sTldL3rSGskR29LtvrMJb9nc8aLFYHO_bndAfz07PZ2dKQN_-mW58ZbHHR9Yvtt-3U-2T-7dPO6Lp_fVydHlaMmLF75eY-DRxV-sZsvnzeryL-LlC5d_kV1e8uTtO7t4r5d_1n714m8_aV7PlquzZbP5xKtzWLyFymlzeLaaf99cYCUv1q8enxy-3H5zFzf4eLmcfz873l5esMsDXn7xrsj6Obt-kvPrcfmavftpDZcvZ983xxf_fHltZNfGd5eeP_n1L312-HL9oI--6XyHxdmrp83yD8-erE5en54PC7sExtsnffW3vIHG6-Zw_mx--M11-Hy6bP7jrFkc_rj5szYAr43wvo6t2MZW3sZW3sZWcMJWSZ9tqUIr0mcbZWhlFBwFgoNjK1JoRoQmQUagH71MwJZ2hxa28mGxlbexlbexFXfGrcIrblXk-9m8KGErBnZ1GWRs0dVzWN4KW2z5AlcfLbIyZ2SFnVGrbCOraCOrckLWploP3880E5G1ERDB1fVUBlZkq0dY3QBWxlbPAi4_2v3QG1mxjazNrnAdWnUbWpswch1bU6-oxX57MahbYmRbYpHrW-JGmo83mBQivAK7PBZ4OQEHh-Y0AV7aHW4OXLkzvAqAV9WGVwbJfAaxK5PT-fOv-KboRRFWqAjLKcImCUkXjV8YPq2ki4aQUkroM5awZXkKwmhaEG5G2GRYhJWAMDgtZpDSZyUgjCT1b7GUCjF65ouVemTkm4SRlbPlWRiIlbHFwvL0zdd4YGXwYNdmkwSAsbe-I4Blw8KrasNrAuiCpD4DcJGsviO4aADCHc7AVqBXVwkbJHtCeamCi18upV90Z06AlnL9zdAKztCqIXIBtCCrz3FrJHm9ga1diT2L7gFOXdbOSNkEsjNZ0GKr59E4cuKRkZ04CzxwEmTs-EkJ2KJpY_5-0TUFdJUAL8zsEV4kte8YutjXXMmhi9JdVaaHrsgyvwrpNuvoyLKnKkh0F_tppBwcletvzrqiN40KHD2mXTkm9nBwzEli3xFeGQVIUPFFz45VQmYfGEDKqUrV5xSeEeE5TGYv3WHPGAOuHg-POab2NWDML7XP2S5TRZVWpdRZaR3-VIyXVv4mYrzEyxlCbiaUFYxJd9gzxoCzR_4rhwR_G9ne_Y1fhs_3qVJlKOgv-byArqb47DGVMndPMV5niHFGkHL-LIVile5wcybmjjFg73M4ROaY6cMpMtcz_Z0sGEu260zO9dm3XOYGTcrWZ0xBgRRJyjGyJqdQdg5kP68ipUBU0KPke8YY8Pg5nCZzSPdzKG3nfuk-DwSVXChiSW-RcJ6k201BjoQJ5e26lvJ9SvJuQ6CyV0p32PNeCWR-DgXuADn_JvtqySf8cv7InnFdq_kYJSyLBHVOYIGoyGQ6jIXhab6vQjfDWNiBsXxgjAGdH6DUHTDnBxlFkDU6ncJYgflMSr27TCh4s8dcYjaYpqSQEJazCJinnCopvvO0elHhjTBg9DGI7Wb0g1--T3OhLMvUehG7_HwwthrD6EZbqTKwgu9UQUr4c3ZxnrJRaiC9GWKlN8R2M_sB8n04Uga_dJ9GgfUzUvN9utecd6nuJ9-nMtb1-5fK3n0LRzQAv198AbcP58kAuX4AXiz45fr8-UR4PkmqCsJLmTVvmusHmbPgv49K2yal4s-NMYy9-zyNGPPG2JaiuAqglpoVZfgQxaJfsi8_JauClAQS9gboDVBUm7ZTEvqXHQjpTyyliJTTToa2OmPPKAOKPwDFHyHdR5B5KfI5tROA2LIQRlMxnRajp_6ikMVh9DRKzhpsl6QhOKUIrt3hZnxV3vgCeh92yrg72Y9eonwxVU9I9IuoJ_r8AWGB1EAXzYNI-bxjCjVsCuYOLOD0IcWPSOkDsLw0-WxzKCdq-lWwM1RBpA1p6T2eYK30i_4ugqQ5dCApHE6Q7vACOj9g4EI6H-QV0VG9w6JHiKq8gm5ttbW1qclXLSdflGkItZR70aVDSumb6i5D2t5Ye2MM6XzIvQqk8-EYWfhl-OpDsmiKJIiw9dlGU8sSMS6gnEqnSAcJj0PJyB1jQOfncIossOF2Chjzk_DwnyK2zaZQFXWCTEzW4BgyRKrP1_bK_iWjSFdPO0O6YwwJ_SlgDJN8yPILndLfkY3R0nWU2TBacaoStkqaTpVqNqYeM1j7Bgti05QgNr25uZQDLA4MMKTzIdkvINnPINsvvLJ9mq5j472V7dPDgtX2zyIY2-ZKWakv6zLYHscYliyFa9XucLN4xx1gqNWHmmSBWn0QVhRyG-5OLTVlkgpgkiwtNdW5Wl3aKhFWEhFhQpdkQXro2HHw5hYlJdmnM1_e7ya5PT5ehc91iJVCI26pJ_u7qFa6z0xVMozKKia6rIIvT_KohDSsJAVN1s3Brq3b-LgJYRX79NWORsmBd8kAVD52hJRCI27pptyhBY8SW1mtIEYRkhsI8WfFZOVQxz7aG3dJqZN3zyEMuPwInFgJeT6WvUtH6Q7V2iNxmiKjLkq9XkQzKexGseqR9N0XksJVKybeCDGpoHkzxKbeEANWH4ve5W7lTumo3BGfkYGwJICwVJ8eNXKjMoAAFyMwRRjtJ04qeHfpyh0aYUDsYwzDTB8A5qjSp49ITsO4Sh8rTzblSgWqE_UwSSmtcrqXqmSHiQJDowvH7bTRVSGj30ZX5ZbjU2lpieMnLXBROcSkHxHGZpnoRFhF8r9hqpKSMnbP8AI2HzOwClJ8zMAqRzaffdFR3h_pFlH3zMDqfhlYJL2ao83ANmcCX4wBm48pWAVZPqRglV-Srz6khBTMRIiagtX9UrCCtAeMNgXzhxjw-RjFkM4HhDl244pEQUoOVvfNwep-OViRfSA5mD-8kM0HeKF0B-Clp_hdkrAi65WE1T2TsKpXEiZWI8eRhLnja5tzXYIHZDs1JPkBeNbaa0I-lZVGHMxk4EuVlVrwoujGWvsAGRgtpBYp26N2h5t5_Mx9IjAS-VCNrJHIhw2ydpyoScuBqIgwIMa-5SploibbHyvSHZQgnCYdvKOtd2feQzUjTt2BPbJGyQ5k-bWbZIcSFThswpJUUMUOjrpIOkZW_cblVzjNZaCROzT-79C2Do4wYPIhx6935_i1l2KHPqEod671PUPSIyRx6kjovo2kQXwcU1vb-Zf3YM2II_MBWpjfg5Ki9pqZL5KcBrSoFiGhqUge95VQ5C6IjmMQpY52h33jC3X5IKSYIosPCf7UK8FXn1GKnNVESI-BeJZUh7a9FSi4Hs9AusEhhrJ8GA48RVk-2n549d2qz8iS6iQhRNU7VsQXxtAb0kKV1lykNf8PPT7AH2KoygeaYopqHUjxp169t1S1XNRqCkZVy1XC8ACKkcri0TTnopJMGhuPJ9bgEAMeH5skp5DkB8jyp3KWv1NxSI-RuXqMTJsgrR4zSmKcxjEmHoLpRik1Bt0IMQbwkKZp9YeYMEV_KkzRn3ol-2qrtIUwSqdbc5gYwqkgrFSPklwQos1xev9D9DPvaYcFqvLRvGiCsnxIxLKJV7JPf8glHgitahEFmNV7th86X5S0jmOIvj_GhCn62UQYo59N3Kbs0Cn2crZPy83EKGGErR_U3zBLycS0O-wbY8IU_WwijNHPJm7-t-IYfOtESeMQZnI2L0ZZuV5uRhWZZDAezqLN6LtjTJiin02EMfrZxC3fp1Z7FR7KrDMlxYhOjFEry1weDcyeclVJZqXjGKLvjzFhin42EcboZxM_hT6PBZVs5U1BkjBak0YyUlzUz5Ss9j7aKfr-IBPG6Gdoiotz9DPmitsRZNTZtcLRNSkEbExQ8VCZQiDByCBg6VQWgvLOY_CHHqTvDzM0xsX9Ep1xYfROxpxxO04VoN-T7AhCx1uWUe_5pom7NSkd90vqq6sxsA7e8XT1NHPvzHuWfgEkP0zeydAeF0-WCf64u9J-utupCON6POxXSitVFnWvUmUkEzo7e3MPTl-4QwxIfjxZok0uEmTMJrfbwZJudQEesRXEaKWzTrCZTKJwNQY4EssbBhD23rO20utGiEl32DfEgORHggytctFBnlnldiP5eza19XbO4mczORmj9AFpqhsmikl32DPESiD60YwZ7XLRjJnZ5XajYGkYwChiMRc0CCUYZ6mD1q1cjKZTGsLej6R6cIQBzY-VJDTLBd-sjJnldkIY3SYxE7IysaRZ5T1su4bQJUquV0P7ZvkjDOfvIMJ2D9PPmFWuXy1cb5tMG88k-tlHK5NDhNOjAuaRFGHs2jyFftXusIN-dUfY7qH6GRrlYhGJGeV22yVpJoVyBSsRowBJkPMw5jci82ul-rROKnWFjEC27w6u3ZN3MnTIRdLV0SGXpqoFyrVSapQxIc-no7AjUUYbeySdLlVqg1x_mUfJErh97J3M0CMXmyczZpLbKYbRRAZJUysPo2kUMXc0MSZ2n1sYU_Vm4zlLtndJb8-sEol93CaJRy7uk34muXyKVyn7SyYZq6kbNWtR03fKksy_GI_wdXCQ4RgezPbRJzfgfsmccrspE-kwBtkchLd4TPXqEW0gqBDjFrdPTWQ0Sc97EvCXLZB5uxyVKOCHodQZOuWiBU3GvHI71ijFx2TlZEkgUdcvZZsjOi0qivslJW6zJOlYRitgWdyBtHpopAHFjz40GXrmYsdb5miayxvn0QnGCmjUbTIzKFRRosh2vQT-IhJP6PFKrb1RVgHLjz1vGZrmYutu5uiaqz4nKzVLAYlq2lvIs1MoT1VorpOaD8PQTg7-KAOmH5t3MzTNxQkEGbPN7Ygy9TlZKEtCidzdmcvJGX37hQQz3k6QAjPtDvuGGdD9OIYgE8xzM-ae25Uwo2QCWhdZyRklM1AdZCdnNLuyGjRxfXrMraUjwEiGXbijTKD80UgXqQzmpNs1LRNdtFNK4xEHqttchljbNtIyWjhFe8ORsv7u-BJYfzTSJUHMS9tD5fRB5vyTBoWJk6AqeZgwpdkCsY4bJ7i8HWkqZPsBXMRBFxMxZqHrNgsqYPetAS52NRt4b-b6qhmDketTZ1ZSUGebG7s2T6knaXfYN8JwUA8mYcRAF0-UzEG3I9dPqURZ2UOLjiXZoEyUUYbMmsSiVZQiGYY3TNsbTQETZ_W4owxn9eCJEi10CTvm6KFL285QvWChjJJjlr5QHQhqzVT3NXbon-l3GQjVrii5gwzIfkKOoY0uToTK3Hx0-eTqal-Tq7lE0Zoa6ypRpD-PkJKOaXfYdyADmh8nQmXopLstlm__yNFhi0oYMlnNr6psTNKCwsyyE-8-CWG84y68YVYDzx9Q5YNuuqQ4nmCn2422yFXaQpQJJfL8cps454-1Iek0IQzt7c69Oj70hlkDz0-q4-iouxVlbP9I5_l3ZWVia5GVlSWJ8sU56ZEQqEZWRjGKTe40K5OcjNwPmIODDFh-ovNBV92MgEzW-eysWNIdb6pKMJIm76gT0KI1wsx1UKeDY41H54g7yHYP48_QVhdJWEdfXarsjKGX9LpKkF73FZNRvaM2R3EERKy3MWW9eyR_hra6JIa5mW7ROYhRHqPIhwWXCZVKOhGbdBcZSb8oTRqIivVwDXTHGJD9uFGiuS5y_cxdt5selgp7MGW26pTsMVUJHZbc9EbusKTzTLDKOuIGS3eEAdmPXD_a6yLVz-x13VpHyCNKaR0x8SET_ZgHWkdK1Vl8vO1J7ggDoh95fjTXRZqfuet2Qpj6jFL6RkyEyAPbLWs4bWA7ofYYxNiPK4XkV67fN7yA4keGH511Uc3PrHW7dYhTMYxsTUlJqdKa5qSeMkpZ_Mr1YkTtMZ7mt8EhBgw_6vjRXTfiWZL563ZLw8SHZKVhSRBR3ZlK5H2tEKYWoTo7_7l7Bw6NsSnS-8hXoMUuKYe7eezSbCLIlcq0sXSq8LUgc_UTakiRVNMZN08_egrItDvcTLxuzvO-IEMVP26WaLNLet-Yz263SCY-JSuSJWFEnN1YRPU82Wc85zgmDftjDCX8uFuiz26OM2D9jHYpL4YaQ-tMScuUlk-bavQWrS5gjZeLhJdjex29NgVkWq_5vgMZzuXHIbDotUs2S6-sn3LrUR5GQDtwY8KhkktjpqqCn7KfhTg-cUL7IidJrZXiPdo4y4cGGpD8LC1DcQ_m_m7Wu1SbE7AebdEXtBcAi1A2BUtpTFLQ5kijQNeOl_3HXnQKZq2JBJvWLV-MoaIfd0w03yWGXG7uu7TlQnemp9bfQU_KKEZrXdcj_kJoMGN7dZbCkWl32JGVeVvTT3F-D2b-6L6LpoIZs9_t2r9LYYZEaIqwJ8XjmRa0K2vyupiXEXPV0TJl_jADrp94C6IDb4YiRd2Cd6dGkWZmMt3PPXgTMjO6X1ZyMBNH2jKQ1TSMpoCsphYnu1iMdlLmjjKg_Ld2IVsAobYHFdfMhbfbEVMUCabsmBWp6ZiELGV0Zes3eRbaIBMvPJrE_UGGLryotyY2vJj56z68O1X94lxDq7RE7QkTZsOqXs0GWaaOdRxmv-xSG2_zGN4gO_fZbaEMVGQ5mvEiW5YzM96OeRmXLMs6RVrAJKr6JAlGIU8g5ign7eZsv2ORqE7J_rU77Dhh-sMMiX_gy3L040XiP2d-vB3VilRHIdcwuQyCdDsmScnMKbOSlKwsNWMu2qiZQpdptO7NxlwDoEyg_nPiyAtERu7nyMuSE-KbbOVldEiS5dqs6voLa7yB5mxe1ng5pVQpo5pEyip32HNedsUR3C5i5ujJiz29ue7Ju0vyQx8Tjt-xQhkFSYIpBLdLlSU_6nyXYdrgpDvsHWTI-8MRMyemvGTDdMv-aa077NFdnD4pXRpLN-yJlJdl9CeSJZ0yM8oXZrssU7PWmNjNSdsZa-jNi9sm8ebFbTPBm3dgjSztbbWG8vQocll8htoYPMi-2V8lOwDIcKgP7prozEt2Td2ad9euSXUVspF9To19E5zsqQ4wRKMZxXV850i2TX-UCfx_jua8yP_nzJ23Y2cv3TZlY8ukmTwqygriEm6gjE5mJDOFRsz_e7uMZxOhAJCjQS8WAHLm0Nttx-xr0Zs0S3iAMbGqrxOLRfQXlsJneJjZDwAzoQSQo0kvlgByN5de7siOtJNVzKS80VTfM3t63qjmdOOpmLcrAO4gy5QKANr0orNS7ufTS58SbDkWZ0Yvr_QpeHyYsUW6defsGK9K33vKoALtDi2QFYODDPl_AjLk_3HDdLPq5WVjfExDcWY8sZIFs_Q5h6gJZt-PG3R7v_T2Icwy5P9xv0S33hyzfze7XtooF2KvRrloaV3Z-qo1kpH9U4Uc2W4751TuWVk7lvmjDPj_gEyG4NibM8ferkpGqmCR0zJ6eUwYhEcTcBlldMJw0JiMmv3A6hQmQ7tDOy1rw8zbizDLdg_xz9G6F1N_R-te2ogUChVldMO1Roypk2uD7NxLr9am-_SdHkUVKWlUmT--ds_xz9G0F-f458y0tyPA6GaJU19TRIyEaLNTMr7f9BoaKzb8OvTJdZFktIU__ihD2h-ZMvTtJYm_7tu7K_GnIFMrS9yePsG1V3USsCpLNIxpVjcjyci87W6yDFh_kvejb2-Om6Wbb69agLQSMtUVxEIZ3amJOixBKRtJIBzv4dIfZOjbixgTsn5H116238hi7B0iwN1xjKVzsrCMKsm1UZ47Flb0_tLE2R0A854Xm2XI9sOgshzterFFLne066VcaF6oLFnvGnm_OMahQo4cw8gXu9j1tmHmPecny5HvxxI5-vVit2_u6NdLcZLjiImEGjlpF7ZZMgozi__QGjFzgvJBolmnft84OMyA8ceG3xwNezMUMDoa9tI9L8f6X4qCMUQdZ1TVFmTDXno8nmhOqv0n-XeZTzw8zJDyR5qMGPYSmLlN--G5DbZ1W3smLT_iFG2bxlBJeyOaqSUDRnRRn7uUuWUl757awcaG6zgL3mNYshxIfxLNdk_5zJllr58QI9cNe-kJz2o-km3EcMqoATJ6PNYc7mlDfJbC-Gt3uFmIEbynsGQ5EP6owkbXXmzEdHPtpcXHgCJma7ekTBnZrvbKlJFZ72yzoxldClOm3aGFsXYY88cYkP7YhonmvUTr42bey-eGob7U2izp5ZZxuDobL5AJigmpvziDpeSNyimbpXSHdiAbPpIB6Y-bJfr34map2_fuEpTRlEZ2I-wrwabLF7I0lpaVRu1F2EaYe3tcDow_7pXo3Yt7JbPu7YQwKqCQfQh5K3iCLJZGsQIr80lRTJvw6SC-lu5w88lyAIgB30-2Ssj4yWAMN-de9WBmpfy0_7Load9FBllZWjI6b0Gb8ZNRUe_5qwllJe0ebUI2HxxpQPyT4Rho4EuQ5qbyp61l-d5clvjUAjJ2IIH2V6cW0INtVqRwGOo92khrb5vu7XEBuH8EGlr4YmLGHHy7zZIVx4ZZIuykST1kfYrzqJ4w6WOuCAcyHi1Ge9v0hxjw_piZoX8vFpeYfW-33J9F_SpTD5hU-kdk9kmlJeJQbW2a1E9MnFk2juTfH2LI-WOhHO17ybwC3b53F4tBU1icOGyxGOIgWhtlSZUpzcWCTPagysX3MxR72kKZe8tSAMafDCxAA18ysIA5-HYjZHnPvaqPpfl7iHoziVp_NHZLenzQZmJoXvXubveTwUEmjPfP0cSXhTK38f6sGwJ1YdZ2yQJRbY20Vtvi6sLYcLW2uJrwwSwOcXvslEgm3eFmxU9wb1gKQPqTSIYuvtsWpu0fudn4UpjIk9fpflUnKP1pNKgzNfGn8twpmakxnlBWDY4yIP0DHi7RyTfg6dLNypcqVjB3t0IZLS1ZkUjly8z9VuPLztlEIfWXpIfu4sV26u_eThKA9w94vEQzX8zJ3Mx8KauaI6uaosIOCTJsul8GPN6m7Je5tl_SGWl5ihBDu8OO_dIfZMD8b5WuWwAJYh9m6dtVuUgrvchUWQdMymIkzCqmWg55JDYdiVGRYQnDSMoYxssdtH_7fOneTxKA9SeRDDJ_TPyZp2_X_l7RKSRlw0wZvEKFk9GqUGmjyiptVJnWEjK4qMwdZRHV_tgah7a-ZIQUs_Xtpo_lSmL0-rNIfzrojEwLMHVltI5qRUOtdSnXZmKMw0YiuPcuRWD9yRApNPYlwjJm7Nt1z6StFVgGtA6ZVNORYLvKJwzhVG7rkEkzu1yjMvrPkeKesTfjrBgcZ0j94yGTmPtibsbMff0EjDnueikCRmZ8aqJMHTVsoIySutrwda5rS9k0tTu0UNYaiB3cm0oiUv-Ym6G7L2Flmb1v1xY5WuJBGaCBM9XGzTwB9BvxT2ctBxJMhzEqd5i8OADMgPwnvCzx9iWbpt8ZQH1Q1hkgCSbyGFnLu1Ubih2qPQ3F9rDFGQBnyP_jpon-vhjN3Ox9aWYWsMXN2jOpPCxhklTPg6Z8gBi3WXl075KLWAPAYwC6_JKI5unyKzbdGmATZ1IldjGhltLCGl1eghoP5Slmch4zpaJ7e0mEIsB2Vt4WQHAI2A4A2v7RmPU_MaGxnO66cl85ZXeDVml6T43lreQsuouyI477ISBD-Q_Okk3w-N1J0PYbwEjnbEar6i2HUtnlV5a5dfbovbFsTt_8jkNAHBxnUAYgMMMzAA790V1-O1TNp5NeVfNpQtWcNs5Oc1S8Jhw0p9pBk3cMp5SatDvswJi7YLaAIsBWEnSJn4Amv7BfBubx261qTn_NciCTB-6YbIamDLH2S3o5Gd0-HvlPG2PuSsYCKgAQxwIx-EWI-SX-NN6rGZlKiyal_bnlQi0NK9ZmFZfst1GmsGXaHXYdLt0FZgVw_6D6D2juCyxGcPP25cPtcKey6pgqJZq0U5L1h6Bkbx49qXAY0h12ZP3u0p8CmH8g_gNa-xKMDersS2qIFsaSSpDyDBiZ9pdnwIx2zk90l2QUqPkHSUZAa18kyYJu7duFj63lSjnlY6fWLFi1saUmBISBMgbSKRHass2OdqCmKDK0O-wYwhLdS-UFsP7QWRLQ1Bfl2IGZ-vrNxM6xNmOhjJ6tLCNL1Tsut3pTNCZWs482ksEUkky6w82VpeheWSqA748EZILmP7iZ-lLlSyWLy7iG0HLlYiCjDbuVmpSxnKzCqX4UZOz3kaewF9odbj5ZFu5FpQLoftT8B_T0xe1St_Tt0odZoRG9xV5QmS06UKRp_pnQNaVHThOWUQo3T0n8tTvcnJQNADKg-0kgQ7afBDKvzH-AiVLRCkN7EsmyCvsgVL92h5t3y8K9blkA1c8CGST-kUQyr8SfcgBR5mEpAxFjAg-bVJGSWLJIXFLGU7ds75buICtR8A8YQzdfhJibmW_P0f4UoedNL2ppXNTnpqiwSbMCVWEzeKbIL4Trd2yU7vXKEnh-3CjRyBeq4sHNx5f3EMqmcbQqnKcIFnkY2EcD5ntiYdsbpT_GgOknMUxI-N1cfKkXTMD-RSsZo5ejiY6JscjLyuqwdS6KJbtsR-vKYa0vC_d6eAksPxKwaOCL5XBm4NsthokEqnWg5FZFkwSAUdWGXBCnMXBK9ljWAkIbYFISMe0ONzeRFO4F8RLV_Si6EAx8Q4KBb5dsv8BcyuLG2OW1NWSYrU9pfss7E1MxSrQTlSNLpWgulZSM3eyXJ2lhC_ei-HaCnb1VoosvbpUJJr5duntLZJesfIw9qNryFVGt0OuJOnCRTtUstYGLffdKxWZ6R77vDzCU9EOTUkADX4IwP2GPOmjA2i6pfkpHmJoNWhm_OhGUIYS996TZxNoddmRk7rqLEjh-tIkOxMEX9WPMwdezFY5QD9Z2SW0jLBsulpTRgelR3S5lmI5nOnH7ZOmuvSiB5ken6IAuvugUHZiNb0ec8emrsjsJTUzKhOE-8paXkJYxU8NhWnulO-yIZ_44w5H-JC_DuZ5k2_Rr7VUHSlhkPwuHpTXJWp5UIGvJ6CE5aFP9HQ6ZdFR82ihsf5xVwPaj_WUgZr5Yt_Q086XxTHZZpeGoSChdqu4V1r6pWiN2nppy4zFTmtyy732zAtY_w9IlcfNFZayjmy8dhRTRZsTaN2kmnKAno0qGwvIF07S5kbDC4xntP_i-WSHzj6dNYucL7XAhwc535zmAMj84bdjaN2k4Il6n5nmT4nyqsv-c-tKaSd7THNnhcQYVgAzJWfTz3SqAtn808IzPiC1D1nmTwtRyGWTri2oKoymOXl5JMKPTwBNAply_d4gB_79V7WzRg_w_Sc3cOnvZ91RlsGFZgYzl_0QAnbZflvJ-ydavyND38XT2tkHmLvKvkP7HvIwY-mJe5mboS-mIan8uhXQ2EI4WMkBGBxWLznHvR40xPMagAkByMrTzJTmZm58vhZh8wKRhsAgJxGzPAya1jSP53HgTMn-Q4UwfTMjQ0ZckZG6WvvSEVE3VdKz38ZK2SxX9PErqyYeSj_kjDAf6IMAg40dC1s3OVw1DCdkYiYFp1aXKGmyGQYySuYXG-nMj3pQgJt1hB8Tc2-EqYP2RjEUfX6wtufn4qoMSU3RlVcqcRdqoJGtj5dnIHbUUzlqMwfFVC9p-tO_NMRHz8--lBrz9xNcVCSIWwGi7pGyuSpukiqnE9L-nbsvhMQZMP5EtooEvmsUFPwdfutVM-wzwrBIm-dB6UCl39NKSUBk1uY9UdBy8bOkPMsHBNygOvsHNwZdq9Eusxli0Bb28SlBgU5RZrXSaNrckbVLj6bccHmWCg29QHHyDm4MvbYYrcXCdtV_Sp5wwMoqOFSNnQmO_pCdirY-EpoIhJSPT7rD3_VJw8A3o4LtVzG7_yI3mp1lRJusWKUb6yi8sqwmRHcOq_q_pYFkDzU9GRqGDLw4jDm4OvpwdC_3YMavYKHqRF7I2ljvdESnaIDYR2h32vl2i0h8ZMmLgi31xfga-lD-Qhf70DG81talj0QprrpkmWKxJV954xhMMDzJhdn9AA18GskGbe6M8YpF7myZk_pRDqeRQJvt_MYzQ5veU4XfaHW7eL0v3aT61MLw_oIMv2y_dBnnSDQt7Hy22n25Ylpd4j6TQyspoKB0zU5YNDjIc50P2SyXzZxa-3UBGn5Ls30sDkdWe2-N0a0UysT2ZJmXvZ6z64CCbAuVPMn_07yUcBvPv7SbwobFA5jBkpspEGbueOCIZmT-tupIhoOOZSDz4djkFzp9wGOjeS-hY5t7bLSnTSAgrklGMJUwqoDtOaYk3NIvqEg_H4yXKBgAZcv7IxhLrXiws-Vn30g5dXYFBI1GuSzB4V5o1bFY63pZadZwPzUqJZNod9r5dIuWPhSXi3Islcubc2wlktIlbrpCrtU8bY5SNJaHIqF7S4qlExtJ0skjBmHaHvQcyZbAP2vaizIe59naCGKViUY5qQYxSsYRwN1U-lCaT52HQyyutD24cKowBMCaM9UHHXkz63Rx71eYLa6tMapVUnQeLiWw_To-2msPl-1eSDYAv4Pox4Sc-vYgvt7H9dGy-PCWWHirjtN-hMlpqWu1QWZFRL7-mQyUw_QRiKOhHiLnZdVGTXJkdoyGkxKH_9jZJjwtWf2Z3j-BxhjD3QddT4PjJFqlk-syft9seKTb0WwCjErIEry5KOsiOg336d0eShvljDMf4YKqP7ryEs_Bz56VN4rKJEuW1EmbfUcZEHnlRsBBYoE36iLSwQ2Msn-AIH6AsIprzIvka3dx5OekQ-giuS-L5Z26U9LBgDc7TaLmCFAhGK4UdAGSo6gfyNaI9L5aRIvPn7ZaOUdoBQ5G1W9IfM8ZBW9YvVrSNSEZrleTAMV6G3x9kwPBjGSmiQy8WxKOfRS8NRftrFKeBlIxGNEQXNJKSgvxopbADgAwYfiyIR7ToRWlPdPPo5RVtWW_N6-mWjbP_3B56bCi0WuUopLADgAxF_SDticSiF1SK0c2il8aiEueiWARsCr-lytei7NDLR_fXmkhxFFLYAUCGon4QKUZ06M0QZG4OvbSoW9a92nljQjuvPHozodWyIqP_GUbYL2Rby1dQJt1h7_slMP05QRlqezAp0y16z7_nm2KZSDUZMKOTK2PUU_9I5yzFXD1h0mKDZtLrkJY5DIkqvS278gmw_ThYPaJJLw5Wj8O69MZ-Lr1rkOjRjBL-WcTB7imMPyuajnaw-gA4wwH-QPtHNOrFwerRzahXlT-k0P5ZtOQT6pSVLOxnzMr7ce9qJ2f-OEPmH7kM9OrF6Z3Rzat3iFkrWUjIzvi2GWT2n06eK0k47DwW3X2w-uA4y3CkDwzwjOjXiwM8o5thL-3fLjG9sqQYLLnLclJITGpVynJLvq01sKOUZMSsmT_McH4_8v9o24szPKObb6_4lFIU_jZG5GiWE0FFSjSrpGj2S83OMhzfD_XyiM69GZKzfta9tOItnzVpMFyjRD9s8n03021v1PZggpKKdo2m9Pdqd9g7znB8P_Kz6OCbIanhZ-ErPqak7MxEidhnkGV7mYhBHS7yFGmGdoe9wwxH-COpQSx8kdRgHr7dygAUZpUMMw6ShDMA3XczeeQi3bcqbeQizyxTVGbaHfZ-BkCxP3IaaOKbIafBXHy77Zo0GsgjF-ls4TVKEjRA7AYTUjAyohl1mg7SpulgFS3dYe_RDOf4I6WBTr5TRJnXEYA-JHnLpDtWNknYMvlZbRJU4oxSCnUtEWdU5BbaNP6NpXPpDntHGRQCwPUmopEv0mbMx7cbnSE-JIvOSMOITGdMeo1emZJ5fKO1iRsAZFAFQNIMXXyRM2Mmvm5kBnlGSWSGiRCVs8smlsmcRtpNM-TsGEQ4sZwCMukOewcZlACQMkMLX5D-R-bg61fQnMojpHhBc2L1ULKkjKJENiKkh7wpsc0hEGG_kBRZtnL9vgGWA_ePwn_07kVKlln3duMwxAdkHS6T4KHOj5r2mx81JdORf0VBLAfiHwlZ9O1FiRmz7e1WLRcfkqVjTIKImo1Ne9WWplptaSQKM3-IAemPAjNi2YsQcxvrQ59Rryl4U0vpqsoxpvKhkqoxptqh8hcLMeT7EWK7vbsiM-v1Y_un_YSyU2yws3dKdvafygJGqkybklb0cfaS--ML9f6IL0j1Cb7ctD6MQMTJYlYIU8dRJPUtVRhCU_qWosa-jkSBEdwhBiQ_kq_EqBcg5ubTq86TsEKY6sZshrABxl6zXoNxhjB_fCG7j_gSEn03j16aBkUUpVqJPh39nzC8n4YwufWSZoER66wjzsL8IQbUPib6aNGLfIWbQy89y0UcJWxR-xQh-lGSuzFZQ6e0o2yhEfu_WIgBsY90BZr0IufqZtKrPiRrl0yCiErJlbKZEqXkig-K1_fHGPD6SLuiSy8Wj9xcetWHZO2USRBR6wol2euMKrg65GCctL47vgLQ-lg3QpderIC7mfRyQzaZ1lcVtDa-RD2-kYnRSSsfFKvvDzFg9bH-jR69qOTxs-gVH1JCJmYiRNV4lNZhQdN4FKR_brwSC3-IAauPOh506CWaRDeHXvUpWeXvJIyog9ytsWbdB7mPVyvmjzGk9ZEUQ4Neoq92M-gVH3KKJDFlWj_dbgqrR1PT3ZZarwg1O4yTBJBpd9ihrvYHGYr4kRlDg17SK-Jm0Ktawlu7JT2TFgk1cNpJTPh541BJd2spko1Ewu8PMpTwY6cIGvSSxjc3g94hfEdSKpQUY_J2Sen9UtsuR9KO5A8ypPixTIkGvaSJ182gV31MFnWRBBK1uzNa3iVad2dFRmaPt7fSH2Xo0IscLDr0kokEbg69tFW7KtVSJe3UjmTqtBnLtGq8lfn3MYegw2FSkjLtDnsHGQ7vR5IMDXrJeBU3g171MVmhLAUjDOO04Cjvl2rD3q9JchGA6CezVdCgl0Uyt8yfmsz2m61SJVh1DeACHT6oySrRG2QRB_hgJEODXpKUuRn0ik_JyvyTICLv1v2mRIUPaq6KP8hwfA_mZGjQS46Xfga9LBSFfnNVKqtfTT55WAdU7eQRP6ipKv4ow-k9eL5Eh17ClLk59KqPKUVnbYJkP5x__KBmqviDDDl_ZMrQoZdw_m4OvarWzwIZxUjPkSoFGSds7Jd0ZvYHNVHFH2QK508serF66ebRSw9osd9ElQIbTpLksIU1-EeTw7KKwXjnqfiDDDl_rF6iSS-qMNxMeulD6jdPJYXypwe0KNvZ0wJ98UFNU_HHGFD-qMJAn15kyfx8esWHZBEYSRDpIflOIDDKD2qWij_EgO9Hkgx9epEjc_PpFZ9RCn1hAkSl6KJso8rVkh-U4tofYsD2I0WGVr2o6ndz6lWN1axkjOZyVnukqvg-753RyAuq-P5gBqn440tQ9KNLLzKwbia96gOyTpRJ8FC7VqJsbsm7Vj4oybU7xgrg-YGBLdClF_orCzeTXvUhWfXKJIjImVivUpI4pH8kzW_-EAOWH_orC_ToBWKscLPoFYV-ViZGaTXiXmruktTlVj5P0g7i8oMapOIPMaT4EWKQ7AMtVvgZ9A7gOBgSBNd0CkKoew1SKT-YQSr--AJ2HyixgpjzIr68Mn2qSa8mqjlXzi4PdYI3F63F96JdK9EAms7gTvHm1e6wd4gBtx9JDINsHzixglnznn-hCLK3L9vnSWoBV6goK-gkgiphEgG7Xp91QftDp9Jx0mBLUsh9OocmkXgt3FEG5D6wYgV68wIrVjBr3o4gUx9TQpnSxIhapmTmuka-z34iJXE5HE-ZcniQAbsPvFiB1rzAixXMmbdrJKM5fyaXKSnK-o4YLvURwzQfIzLccTJj_ggDch-YsQJdeYEZK5gpb0eEqY8ohRszAaJyY6U-ZJieKsl0z_FyY_4o2z21p0BPXuTGmCVvR5SpjymFHTNBorJjpTxmmCb-JRlCO17uwh9lwPIjPUYceRFlfnm_-pRTGDL2lJMYMhaMjN1SRfmvCGUl6vkBZejHiwwZs-PtumPSnAy9sIYSwVKOrJSHDfPLCcU2To7MH2FA8yNHhla8AQkM3Yp3F8KGYMnKXGfJChYKCkKjcoRRloyYzbEgxK7NU1gyCu_8ffMXJRD9AQkMdOKNJJD5pf7ic7J2yySQsN2S3oB0FiW0jIhGvPQXsv2BKDCT7rB3mAkTfAo04gUNbOHmw8seUug3wId1bKRpYPs5CgYypGq8GtjSHWNA-IMGtkATXrJdujXxig8pSQPb11Cwn_JCbeIdhwbWH2IC248GvMj2-_nvas8oSQPb104w9nMTJL2hI-bI_CEmcP1ovotcv5v5Lq3uBrnrjWtg-zL9oZ-ZYCBTj8fJ9PvjS2D60XcXmX433131AaXw_CY8VJ4_9DMTDGRy-68phgk8P9ruIs_vZrurPqQUlt-EiJqJhV5mgpEYUIyXfvWHmEDyo-kukvxuprt0m0PZRArDH_oy_KGfmWDUzpO_VIhVAsOPtrtIjPnZ7g4w5CL05fdDPzPBSJzAxsnv--NL4PfRchc1sG6Wu5E-oFJVXGQUHpnuJkjxaZ0UXJ24RjJ0zB9iyO7jNomeu4GATE73dyouxDBk5WJiI4Cdi9FmFXWjLOhxg7TcsW2O5XHbNG5fG2XljjIg97fkwxZAqOaHeVAF8931VMGGoo8Kls0uT9MnygOHaT4WxJ4kdtjIU3gL7Q57hxma78JEqALddwPJyHRlz66UTHxOSSLFhDmdso7VSMnolj3VRg73Jy_Ym8_eezQDjj9gXoYOvDmy_G4WvJESAPKoi4yqz1JofjrxB4VFFn3Rw-Y50DCeUknS7rB3lAHNnyPPjz68ORL9bka8FCZRbhSnIC0SSDJaDSrkYRfyPJZh1D3SHfaOMiD7c2T70Yo3R7rfzYtXfUxWLEsCCdsx6RRFuT0pUJRnEhdL9QAx5ZSp3WHvKAO6P0e-H914kYx1c-NVn5J1xkzCCFmfabCi1Q0My9Mm0YhX_5pyfxzRjwiD1B8zfzcvXioRjCpVRj0kIrH6MEmMJP2ZJIQlAyBHysS6o6sGph8zfnTiDZjxu1nx9m0UpwGoShBa0106U4U99Fg7kUgySrBt93cFYdId9o4xge1HK17cI92seGk1J0aIQRZ1wSLgNMUsiQWhKVHjG4kYjYDEAXOcMax2x5cwsQd9eFFz4WbDSyvSUbbhpczaNNfVrwwf071Uk0ZSEPeHGPD8WExCF148S7qZ8KozXK2zJEVIwjQVtnwtzxim5aBCGzL8i4UYcPx4kkQPXiTF3Cx41Ydk7ZJJEFHVkbU8ZZgWGIoPasqwP8aA4EdODC14Mdl3c-BVH5K1UyZBRFV415b4TFN4F2Ri0DgV1v74EhT86L6LfUhu5ruUci3kKcOUcq0TKFcWQmt5yDDd5IsPasiwP8R2z-Iv0HoXuyndnHfVh5SQiZkIUTvtauuwoHXaFXhUGXGrmz_EgNTHbkpivIuUq5vxrvqUrPpkEkbUrnRLeCa65mjGuyPp2PXHGLL6SIoR411kxdyMd0UjP4t3pWPtUtrCueGjylpQ969SI_bpbI9t1UmpTkp32OHx5g6yKcr4kRkjxruoTnQz3qUjMsso75Z0DGxIaEdSxwUbh0pRGzmeCZ3DgwyNd1GbqBjvFm7GuzQUlP0iGc73TKP3TZ22OIxK2y5HYonqDzLBd7cgvrvIwLr57qqPaSgxv-yilaAZqzTN2Ejcnf1RhqN6kIMlxrtIkLkZ73Kn-FItVVKdcZkllCppUqiKrKnYoyJiD7bbsZQqS0nKtDvsHWRovIskGTHeRZbMzXhXfUxWKEvBCMN4knEvYpzGEm2_HEn3mz_I0HgXaTI03s2Rw3Bz3qUbTt2Pin3f6teaGFCMR_06fOqPSn4kMdB7N0cSw818l2ZlNdIQKVlZgSSIXRin_SqFyvhTkE5zifHn5hcpub92h72jDJX8yGKg_W6OLIab_y59ylOkIVJE1hFJEDv3pwK2gHmVkftTARtKeOmOyT76Vl6u7JjSHfa1Y363vfHmhQvMrW-3mG3e1p076_c6WzXPT5Y_vi1nPrt6w7C9evM5Hlz5002eOXvaHD862ty3Xq9zNF9evKf1fU8Wzd9-mP145xLlmbpi7rVirq5YdF1xeXK2OPrbajl__W7RMPjHJItGa9FCf5r5tUXL3YsW6qJR_aTCouX7-KSVtWjo-knjDujW6oryx2yvSD7mdPCPSRbNzEjUXlX-lSqrmtFoyC84MyPSoKuaIWnQVc2YFLuuWgirmkEpYdVJ8qpmVGqvKmNYWdUMS4N-w2ZoGnRVMzblXb_hsHvV3IxNZdeIWAmrmrGpvaqMYWVVMzYlrJonr2rGpkE_qxmb2qvKaFJWNWNT3XXVqbCqGZvaq8rfsLKqGZsGXdWMTe1V5eRbWdWMTUOuGszYNOQ3HMzYlLBqfuOq7VQ4mIHJ7YPCkmZUai8px_2dS5ohabgvVo5Hfl-sHIxcfypyMOr8ONmqcjDq_ETZqnIw8lw1ysHIc2uLwwcjtqpHPEpfVQ5Jbj_WuP-QFOWQ5BkfokeKlPhB30tIih4hKRFEHvEobclCDkZuu3ex_7SoGD4MwZLDxyBGM3uEocTH-V5OaoUZhrKuq-bCqmYkaq8q40hZ1YxEg35WMxi1V5UjQ3vVNpRKMxglfL2JS5rByO2JwpJmMJp0XTITakFmPEpYdXLjqvBBzWDk9kFhSTMYtZeUfyrKd2sGI7dV4YOakWjQD2pGIv8n-t22pL-txG-0ArPXs8P56sf1ja7Ursmrgb4a6asFfbWkr1b01Zq-OqWvnitRycv802X842X882X8A2b8E2b8I2b8M2b8Q2b8U-b8U-bGM-SfMuefMuefMuefMuefMuefMuefMuefMvBPGfinDAZU-acM_FMG_ikD_5SBf8rAP2XgnzLyTxn5p4ytT7n-Kb9qVrOj2Wq20f3MFrPjH1fzw9MnzWp1obz5x52T5fz5fPFJc7p-ZbaJBVf_8fBksbiIEF8364s3dy1--mkbYt6Gl_mVSLF-wyfLo2Z5IQZ6cbJcfXURuB7__s933kWxx7P58f9qVgd_fr2ONaebmHZyfLJ83Dxb_9vDB-v_fjY7fHEZvNavfbZevHnTzFePvv52_a-v5ov5q9nxN2fLxew8XL6VXq3vf3LUfNbMjtahbCNZutDXbF_7av35Ll8-vfhkb__l6u_q3UfI2h8BPsHI3nr-7q3n19_6owcPt-_90WLVLB-sQfLw72P8_sO7DxGuf4jzd_b2Mzw8W55sPsL19_7opvf-8eDvPL5757H99ZNvf1RvvXj31ovrb_2T7Tt_cvhi0Rwfvzl73nrrj2946_cHf-vlu7detr71x61v_XHzfH4yqvdevXvv1fX3_uBquNygxQqXjx_e8AEeDP4B6ncfoG4Fy4dX4_3mi1_vIA0LOO_rE1zRnF7KU82d7F2SfZHSnTx7droO_u09Liu2H_n7ZvmyebFcHXw_b5ar5vh09fO_FkfH88MX6785ni-ar2erNSQXF9_B-krcfq6vu8nrjHXzCVl3_uognxx8OV-crZrFwTezlyu28PpS3DyuLxzshQNb-MXs-OnNnzZsFw3GoqW9aMkWvXnBcrtgtB7rDd9vRr_gNz808-2yB__2vFnOjpp_p4_3ytdcKG-gxHfw34W3cLbY9Sa-owdEKYOrfptH8h7OFs06X2xOD18sf_7n4hxlR7MfNzc_j7nnkve_rpf9oWleHm1-eX_N7uZ3w914t7hb3t1oUuCdnq9Efw9X389n3_6FfSVny4PPZmevV29fOd1EEfqe_rH-9k9ebRL4jaz9ZJM_TzaLXrw6vXw1y-Lkp7T3v3ln9Fd19e1v3tfm8TXsQ1z5tx1fJlv_Lw8fffOnh4-ePDx_3otm9eb5cvZs_vLBJuhun3R-LQx_9YfHX378xWVoXr_w36py87-Xr3x6cnh2unl5cv4_ly9_uQ4vR5uXP3mw-d9taD-evf2H67f5ZLZ8-eU6RNv_8m6h63e8_Od3C15_H5f_jAtvvoPzR7CG6cfHG7SvXry67GV49mx--GR-_naOm2erz2aLo_Wj2_wum0-PT2abo9A3zd9X16iQv9_56F5WbfCxfgD3ppvWqh_mR6sXG-pt_eKLZv78xWqDoPUK89Xx5t5_auY__2ezPPh09mL5-ni2-Ojg8ebxbp7zyevV_NXZq_XnWK0X2qS2f3-9fq-vmsXqYHZ2enB0cnj62w0YTpvlvWdvr7_XLJ83TxebF3_z6uij8_veW_8Ujw7e7ZzroP_DvDl40ay_r4N_--odCNa7Ql7dm4R7k-m_3z1YrH8uR-s_u9wn1l_TwRfr_Xb9_67RuP5RnzxtFr85-Hz9G2_evfvvTzb_cjx7_j8OPl-fN9_MVz__c3V-q-fLk6cHz5vXy5__9Wz1mzsXLSjPzzftB5ew-vT8f95-3nevvnuaV0iq876Q8_--9v2fv_LuSHn-X79bL_H6Kst1genLLpSrv8bt1akXh-3FF-eppKvj9urzg0zSxcXVpVMvLrcXf5J6bXVl4cepF9fbix-kP6vplWf1UL_6u6t_eA03l8eY1fpHPlse3bl2g03DGunK-fxyg7xjL_dsvv7JrQPQBc1y8V9bGmWN4p_-Pw)
- [Tirol, Reisezeitoptimum](https://openrailassociation.github.io/netzgrafik-editor-frontend/#netzgrafik=7V3bdtvIlf0VLs5LskbqsAo30vPk9iVWu7vjZXnamWT1yoJIUOKYAhUQbLfVy78xr_OSb5infvOPDUBKvGDvEk-BBQnpKP0SQwSqwNo8dc4-p87-pZvORsm8--Svv3Qno-6T3lH3LMmzSXI2v1qkH_Lv48uk-6T73Zdf01fdo-54MZ1uXRpeJGnn1dm4-MvVbD7JJ7P0z90nKhrozYX_6j4ZhOU_s7wc5sejbp7F6epvNxeGszRNhlsXsmQ-W2TD5KSYkSruTbJsln6I0zxJiwu97TveTcrZBMunTtJskT6L8-R8ln16FU_z5DqZLO_5pbv-58mbH8p_X9z-u_vEOyq-hL-VF7pPxvF0nnw-2nz8aeXD-q4Pf23z4WeVD6u7Pvzc5sP_mQ5XX8LkOhlVbuxt3Zhni-RzceP80-Vlseifnv48KRYgLdb4qPsxztJJer7-9zQ-S6Yno-UCfT5agUVxsPwxzt7sYqW4cjmZDy-O38RZsR4fJlmJnF3UHEc93x1q9CNq2ooazVHzZpyd7qKmuDIrF-_4NE8maTy8qABG6X7PHWK8R8S0FTEeR8zbZPFuFzHFlTxPOpO0826SzaYVvAxcbkv-I1zaChefw-U0vd5Fy-nwonxafl3FSegOJsEjTNoKk8AAkySvwCRJxsl0ZLQqu2hRnu8fgJfwES9txUvI8fJ0VoFL_lXnaZrP0k582XmaTc-S7LzquPi9vkvQRI-gaStoIg6ab5Nd0Hwbp6Nk-OH4L_HlvAoWpXsuwdJ_BEtbwdLnYDm53AXLyeU8P35T-C15XN2M-p52iZXBI1baipUBx8qfKj7ul_9hMAl83yVMSlQ84qSdOFEGRvfdfBco75LpeH78ZhyPx0l6MRsDPacDp46ueuR124sZA7H7vhIZnaTp_CxbDD903ifz_Cy-KIFTyQUMnG5I6pHXbS9qDMTuiQk0mDiqgCX0e4dg5ZHRbS9WDJRuJcdYzGtq4F0Guu8SK490bnuxYuBzX37cBcvLrAiJknR-_D7Oi-WoxNFKq9AlYB6J3fYCxsDsfnO2C5hvkvQMsooqqKShD8TJI6HbXpwYGN33uzB5_-X_svOpoMzlQKQ8srjtRYqBxn29i5TXi_G8LFXYgxOvf1AI9EjgthcnBgb3tLLznMbT67NFdo5GRff9Xb_2WIUHWZVHCre9aDFwuKf5pJpSXNU_lRnFr7OkWLtsFzVR6DIY0o90bmsxow10bgGLr3dBcwOU2R9EiLkJp-si5pHMbS9iDGTu6-vKpvS6CJ_Pvvx6kVSYFq0jl36ufqRw24sVA4X7ahklbxNzs-HFeDK9rmaJdBD2XGLlkcJtL1YMFO7pxxjKLIvnXRf-y3FZG_VDOZO7fd4DQfPI5bYXNCYudzGtkLmL6dVlUuVwq8nEgT4IKI8cbnuBYuBwv4s_VY6hxZ8yUq4ANO7tYZG6WHnkcduHlR83X_fpZuXWBxlXq_f9bLTmV1dX3hQgOFl9JI-z8yRffyS8vXL7EXV7z-nN3G5e8_Zzm8vlS9x--HlyFWf5IkvKl86XyPCCJVrmyXCRT35KVnDxg-LqdDb8sPnyVg94mmWTn-Lp5vYSfnB7WF7dvX01KzK-og9QhgfA-GXRBk4_9OH2LP4pma7-fHvvgNw6uL1xufbFTz0efiiWevSO3H_zQ9t9QHlx5wnp4vIsyf40Ps1nV_Plwt1C42apt3_NJTiukuFkPBm-2wXQyyz5-yJJh5_Kj1UhuHPysYKusIouDegKqujyXKHLj-jyREJ0lZUbBBxajC62QmGvJwQXu9vv490MGx7DhmeDLvbum1fn6Oo1iy4N6Aqq6PIBXX4VXQGiawUjS3ApujxKiK2A_fyDwUCMLZ8-oG94AGKbTn8A06foElke57arYXR5gC6_iq4Q0OVV0RW5QpdwfQzwskMHgxfbmIM-bMwmeNF9fYC3E3DQPdUCXJL77xdaPkDLq0KrD9DSVWgNXEFLuDYmaFkhg0GL_fgDsrFxaGl6O9lVCTTo1C2gJbm_Ai3dLLSC_f68kjj0co_-5rLZ6SLfUaTBJTbti_R2hR61EV3Mo496Uo-e-j2Rhz4fQUef3Nq3QJfk_rsNl3KMrnC_P68EDr2Se_T70KUoPjwpvGjAtuywIoSXR2OCgSEmkAWskY_orO2SN-3Uu4ZYtN-pVwKvXhG3vibENIsaI18aNXrMcwuJZ22CmKYQ60sh5lGIBSKIHcpJSO6_X3j193v1SuDWK-LX14SXdH1MlJcVOpgFZdtMGPWF8KLeWxSK3K-H9-xdw2uw37NXAtdeEd--rvslXB8T52WFDukGHUaGHVa4QcsY1d8evBTS9bqKL43uvariSzt076n5CqXmi3OqkYX5ottrZNheEV90c0dKmDpgzHuycb8E998zvpCwV4AvdPB7gC93Dr50gUz4soIHGT-gGSHiPhniRzZ7ZIUpvJj9UTYGjDI7ag9B0TTEkLXvAcTAwR8Awtz598IlMhEUVviQMquhL2ZWKUFBAlCGD2qBrEyY6An3jDBg7gcAMHDx-wAwdx6-dIlsCFYjQKQu4LJ4TIYwaoEHoi3yAQjWptEF5H0f0AUefgTocufgKxZkR5g5NNET1MH35A4-pUdCjfAw0BPMgvSVbIc8nAFro_0CDl9DEOmBk68hiPSIk18vQUSTh4EUYT51wXy5C0ZDjKAvdsFoBEpSCMz-UANkZcFET7g7SaRdIwx4fA1hpAduvoYw0iNuPkdYLRqfrJEJYlYIkXKsQSjmWKkN9ERbpGa1OdqmNkezL0_vYSpUwxADHl9DJOkhjw-JSE_u5-8rLRRudCaelaaZCc9pDCTpAzyxF0aduEjEs9IklWezT3ps9M3cHwZiyOVDNtJDLh98MU9co7M3U0TXCCsZTFaMIkTLIUZXKVBSiGm2z4ekSKgt1au9hgGGbD4UU3jg6wMZ5rnz9aUrZPL1rfAhHd_3pUWG1A5FgYirCNk2GdpskyH1Q_f4-g17YhoIfUCYD64-cBW-2NPfCzC2SQY96SZpVw1xgAU1AYxGKkpkwRyQYQ7KKTzXAANGH-gKHzx9YFt9h3w--5oDLaVbD89HUjsSeUKE8UiDnDBpJRnmHF1A5gPV6qOTDzuk747Ml66PCV5W6GAGjN0vjiMDFkcGsjiyHWS-c4RhGT6ki3x08oGq8OV0_p44UrpGpjjSBiAM4NQA-tJyHbpHBTIXTJZOvBNhopTmPSMMq_GBqfAFNTu-s3p84RKZokgrgEgz7iHWO5oQxkxoEKAJbWVFhXN0YUE-UK0BVuxAwWHgjMznfPRBpz2skpFW2QBElzAX0c56MOfowoJ8SBUFWK-DZyDFRH7LU0ViIt7AgFHbFYps128QXViLD8XSAbr3cNwjcHXEVro8JnbCChxi-k2L6S8a-pJatFaeJXKOLqTv4aRHgJ49ZIgCV0dsPYoujP1Mjr1VHYR0Zw6VtBBMfA6ztUeJnCMM-XtIEAXo2UOCKHDl2VPPOuiLa1kpOaHk5AQFWE8KMF7JIDvD_dszXx4w91ilEwqqdEJn3D0Nrn35UUgps2nFTPihmJmg_U0GsnPcdO6hBcACmvjYAzF_F2K-a4gBd49lOqGgTCd0eNz2wDYUVhBhHhhbaJ-cl7VIQAakgw-rsmGvrm3YCVpkpPfskbphjAGDj3U6oaBOJ3RXp0PdMNzlTG4Y7WZhQVAEbJV8U5cnGJ_aEcK-sSIbNnXPhl-l351XTZJXEBY0jDBk8MELC9HPhygydFeQT0kKrGIwnfigG5VFFQWNQz1SUG8gKaS1is00AhM94W5fzDnEkMKHUDJERx9osNCVo08rMgM8tWoiKtgu5w0sylnpA8QV0x6dPjmz29pmYM4RhjQ-UGGRgMaPXNH40iUy7ZJWAJEWTHvyphR0myRlHK0kWp2jS0DjR0jjQywZuaLxpctjQpcVOFiYQXfISLpD-tSF7Ito_Icv0nGOLqTxwQGLwMXHMDIS0_h7i3SYA-aJHTB-ppscGTM6YJQuiKTboxjetT30O318UZRwt48fuIYYcPkYRUbg4yMZFrnz8WmuyEMbYHLB6O84koeRlI0LAnHfExrGEq62Ns9wJ1Mh4jruZiqcYwzYfGTDInDyNbpg8nL8fXQ-JaOwtaANnc8KZawSRqypqg3EQhHEDO2KmyZcw2Yh5gs4_T56-VCP33fl5XOEyZvrUFd3IO9uSCHqewaIyprrBCQlWvu0hvPzHlHDCMMGO8BU9JHSBzKs75DSp2d6xP0DqDPmWTTYoUc-PNOpNxhfyOVRI8Y7B9sYMVrRsQdiqmLFQtcYQ0ofNsq-wN_vO-uMz9ZIH1YU5lkUhdHxPXIqyGDFqDMk6-HkwBVzkDSKXCMMKH109_uC0p2-q9Idn35JGJGZbBjzRTxlUTItHN-U-paOz8JByuTZpL5lT7jbE3OOMGT04WBkHxl9RJjDPju0TwO661YYszi4xldJzFnQ2csqWx1Q-nWqwypGrO8aYkjpAy02QGcfXLGBu16avJGHOG1EiSESzxmtGIWYuLiCtmrVfVHWiDqB2gpibJNX1Yj07gIe5xBDXh-8_YGgPH_g8PgtA4nGKlGb4x-eRXUFzVt5WKRmqkFkENUkM9qeA5KqYYwJivQHWMADtNjA3Rlc6SKZqFcriEjL9D1xmT5vdXMvDc0PTx45hxdW6QMlNkBXH8WK3DH7wvUx5SapH6YtShAP4yuoM-WR6qFGHLEaddRNu2FA64OjPwBHHxjXgavKHbo94v5m8sAopW46wiE9Hen3DjodSZgWCq7D203XOd1dgdfAtR4WUPrQ_0T1wMuHBiiq54rS556uWI-B9gjzTRqizAGjbJpJjkbWI0yH99IjrIaajGoYXUDnQ_8T1RP0y1c9dx4-bfKlsVGgAWB0e7Joc0hrbzz_oJSRxiNS1IKxe1VkY8FET7i7tsI5xgQN81UPPXzg81XPYZsd5kjovrRAjPKlnm_RJ4xSFabDSjA-vZtoAjKIsDdXVR_qTpCx0dUevrVpQ4ZF-sDoq57Az1c9d46-cJVsDoJ4Wu6L8QoiLbVkNAjtiTZKOrBNzoj9OK3CSOf4Aj5fEyOGhD5xxJx5-uyHHGHSxQQvVlzQs-jj1IBed-TJ2ua34hBIuYu5xRgS-uiNEfFbtGFM_bZe5lu4SqZt8lDVbt7OU3wk95B-rQ6OS9YpQmwcZEjpQ3GFIhq4qCDJRHDdJb8jPA9mk5gMAjkhZlfH6FSB7eGL9d0DDPl8lJAUKeAyCVx3bSssJNgOrnOldVqBISaVndeMhJ3zD_TEJPffN8AkErhEAxdVvJkIbj1XTLhCJoBZ4UOYUQjE-lh08qRldWsPS7qHGDbeQRFvooML5TuKCeHWo13pIkn3SF6sbiGSZddcRVbIHZFC7tb2dnKOsRCIfSzfUUQLF7o7KSaGW8_bp1K44rw3rZ8JtDzvzY-1KXGJGBu_3xOB7OH7O7kHGJbqQ2ZSoRgucvtMDLfeuUnpCpkKK6zwwQBGW6OQeNAAMOZH9mWevgP5DyoxZpeddA8yJPcJyAT9dxQTxK3n7bM1xio-005JMWbRuoJmFgLMLJh2SgpRmRxuC4yYay3JEHl9sktKnH2mh1tvlxQeSjPtkodK_YmbmxiMGB1fmDtqhyvmHGSC9jsKRXEJZcFkceu5-w3oGAWRRX5S2ADIRLxKd-p_ESsm6L6jUBKXkK7ONHGlK2TKHlnhQ1pGZJSjrC812Mr-O-4BJmjAo1ARl6SO5JK4-9ww4QqZAGaFD2kwGwTSYFIczP6LAAxZfUwbET1cLOJhgrjuegtYKGVZ9Te5p7SRsLfAw8vMuAcYsvpYwEPUcJGukMvh1up2jivUVNqI9yjxxBUWNCkgK7B4mFLqxjGGtD4W8aAgLtbwMEXcerGkbI1MXIUVQMRcheksiVsttlao_TmHWASsPpbwCARxlVwRdx_CGhBjMyJEWk4diIsQaUFzEPyzFFc4h9d-NVyFcriYMmJ6uO5aoxyol0XEdO2OSgakStXAUxygaPQbJcMiYPSRcEVNXAIxV34-beGFBsS0R9LaH4UGxEi3UtEZcZM6cTv_9jTfqSLMtWZ8BJw-poxQEpfska4cfZrX81Ew1ES20tTewEJzmTZ6Iw2aDEaMNkATHppshxFzDjFg9Mk-KXD0nWniStfIxIZZIUSatArFSSNpH0cGMWqALQAmuf--4QV8Pnr5RBQXuQpnqrhSYSITV0FPg9jki9j9ctl4OntZN_2WlCA6hxgy-shVEGlcJFydaeNKV8lkw2wgIj1wFJJOmRYHjojyV4sPHDnHGJL6yLkSgVzMGjlTyD1Un80KI1I7ahSfd1q90wJS3znAkNTHrBHRyMW8tzOR3CayRqGyyBqxzSY0iW_JzoIE3j9L3ts5wJDRx7w3kcjFyh1nGrnSFbI5C2LEBxmfqjj3pMozAaVrScP0dp41co2vPhbpY-EOquSS8kO5TO4-fAlXyIAvK3iIk5LYbd19UrIFdWHO4SXopq9QIZdUTzOJ3NZkJE3ouKfq6X-ujKRzjGGFPhL6qJCL7fQVk8h1V0FNSm-aqqC2OzEua_4TyOSzaF2vtjFjsifcN8gEDfUViuSigJZiKrnuugqQVTL5YYd2FaCJp8CTOmI0p9AT-WEt6VzhHGPYggeDSVTJRQEt5UwmV7hINqlJI0KErr5PWs1ZuPohqU9rRnlG9IT7hhjw-qifpYhMLuYmnenkUpCEWABjyk1SiMhTk8Lkuwli0uQ7O-5IA2EbiMmesOfApHOIIa-PqUnUyiVWzJlYLm0oLU4dBZTXN52plXZbN564RG-MIlRUp89HtpGekT2hAjGvAjHPNcSA1mdWDD1-dMbkirk1IOZjFaENxALCqttkJwNTt06n2cmWbJTOIYZ6ueiLEcFcDCqZYm5bspNGiEgbnxsrGWWNz4mIYYv9fecYQ71cjClRMJeQY0wx1121q1xq8uBqVy5naqo0c3rkqCXEhWuQDSRdeIhkLhL87jRzKYeK6i8m4kJa52AEGQ0ZpIZMfCalvaU8zjEmYflRNJckKZlqbr3NUrhKJozZQESaw_IjqR2jZgzLdVuaRHIOLyT4MUeJermkyMKZYK5wgUzuvhU6pCl4nzTMNPhi1OMm7RjbmQN3ji9swYPhJFHLxXDSmVyudIVMALPCxwGy9iaASY-et7OIxznAsP0OBpNELBeDSaaW6_DoN1Lrpv2RWjBSRWP0wWgdoSdlLMRZ9HaWIToHGLbfwUiSSOVivT7TynVXr09WyKZe34gPqQPoiyXl6XEUovLW3lpq5xiT1OujVi4eOWJauc4qecga2VTyGAEiDWN98clcGsaGSgax32gcCbw-njpCpVzMTTKl3HoIoxlkBduciQ6j-WuLWkQ7LUFZi6lQ1kOsBYfanMMLOH1MTKJSLh78Zkq59Y7lCtfHBC8rdEh7MHriWkTagzEke3R7j-U6h9h-rVyFYrlI6DtTy6W9VEOU6jYljajCm0UlIlUKF3fZpNnnkLS4a29vAdcIW2rh7stMahTMxcyklivmLr_nu1BG6QJcJxPKaNd0-ZEjXmcmLROjkYaw2JW9t7apr6CdGfSejbKiZ1qyLY4xBoQ-ZiY1kc0FQ6ZdyubKKr1M7v7dhSz7CQvm7YvDSXGTKEZo8W3ehnNlIPP2gGzQOMiQ1ieGDGl9iCg1k82tZ8joKnu4zDb5b6M4vHj8SAwzBhWP6CQ1U2RRZ7-syOaWiUPHMEN2H6JKjcK5G2GazYfkwrn7yDHhOpnIMSuUCE2pFxrYW1nRqydrWedAAbyOOHO16NU9ygQUvybyuZCj1Ew-t-6OSQWWoTOXacekjb0iuTwz7TDti51_n44v6ivmgB-rc9KtWvcaOkcZ8vyQqdREQBcKLTQT0K2JMuE6mbZM6taZbBEDOSXZxN5_QEvWRCwsDU5tyvcF9-_ZLd0jDFl-qLXQRD0XysU0U8-tiTBeHi096CYNTs00GXXAxeqTtOGKLFMp2uqcb5Z-4yDDtjxQL6aJgi6Gl0xBtybIaGMdcb0YzQVZNKo-MF1J27zKWj854MnY70NXd9t7Bxm25oHCV01UdIHv10xFt65Hxr5sPOdh8sjoCQBl0avaKiEl26uV7MzuAzUfqDr-7mEmUNLVREmXuGRizn_vfkl_kIODOvR4FtVjtL7REwuH0JyDUL_t8B1TFKDuMWaRa5QpIP2JW0a0dDG8lGvp7kMZZQHQltjUwBoxIi1R9HxxiSIdH1P7TTj-NXLjVcffPcKwhh9DSxTTxSJYzdR069Fk0jUyhZZWCJGmtTzvILlmT3Zy18F2WafCp8pguIeZhPQncrqYvXQmp8urIMRnd6lL51lUKlKFBw-PQ9m4_p4n8v1bUMzvHmHI92PukgjqIt_PBHXrGTLpGpny40KE2lVhEN14iyoMT1iFwchBbSNSQ62o3lPRHzWOMoGirpYo6mq5ou4-h4zCxMfWvjaGLFByQ6YoESwWEhGnC9rr9_edw0ygq6slurparqtbj-8PpYS_HUqkrTbERYuU7_dlgkgt8PvdI0wgrKslwrqaCevW2y6la2RAmBVADmi04b6erCVev3uQCcR1tURcVzNx3Zpc7IGd-A8_Y0nJ2FBKxtIzlv5AtF22wO93jzGBvq6W6OtqZ_q60iWy4S-Mh3Clsls-aUZtiCxpDwWSk2rG7xc9YY_f7x5lQPfDITiNArvEjjms8hH67TYl_oEFyg5s0klFSIk7yHpVMDvUtzFkEYP4ppDO4JNVbdnANco00v2AMhTZxdiSiezWc8noUZ-eFGN0q-wfeFCJRLYNHFTyaDLMqvqaEoR7ymKrLpl7iAHfj4ElCu1imY8zoV0uMimWfZBKXFqyF1gtaVOtGArLFR_mMFw1tnSPMSD7kSNDpV3i9culdveSFzSGx5yQibygHh0epzM7_TQ6RENqcvpplRKp_GZ2iHrtVm5_HUsWNo4yCeGPcruEwZDr7dY6R0LWqalzJB7NGAzEFAa1xaSrdgP9exzElu4hBmw_ev2otkvsWMNevy8uim2l10822_Z6_aWP7hhlSPYDylB0F6l-prlbt7afLZMvJTDoQSE_svDJ2P3ilsO0uwJpj9Cexun9xiEGbD-S_ai5izulM8ndw-LKgwtieYWPuDU_zU2HsgqfB-pP4DcOMeD6MbBEyV0MLJ0p7lKHBLsLmCBGSdjIogPGYafgaGbbJwhtbVxZ2mvHEAOqH-NKIrqL_phcdHevw0-3uoG0GvbgU3A8mUWqwAz-GO03KlPdbUdc2QDKsLKf-GPo9ZPdstnK_gO1d32yzFZeP-mvb0AZdScJe9LKsNI9wjyk-TEtTsR30ZAx8d26aXHeLERqyYRaS-biC35mXUrDihtWEYiwqLAaFDpv21n1x1zLcSkPiH5ixlCCV2M2iUnw1gSZdJlMTpkVSIRhhydmYcUHgllcyENqm8iS62Pv8ckGjeMMyH48bokqvHjakonw1kSZcLcy-WTMlEUWpoympCJTSgqzlhRlsi79lMDVNj6ZC8Uk7bz5nQdcP_RX1KjCCx1iNRPhrUvEUs8bO0jYELGRxSElmpKKTCmp-pFHe-LL5lEGdD80itWow4t9yZgMb10i9sCia7bKkUW_fmoLTSdQWlV0TTMNDw0wYPqxJRlR4cVSRabCWxNhDRRdGwEi7eHJlHTbWHRdpzNB8yATNOzXKMRLoksmxOuujIwsk00-yYgRZkWpGSQNLAxcrJDkoyhjdkjZFMTSjV7ZSds0gDIs7cfwErV4CUvmTItX0awQFj-Y_H4G0sgUHDKPkLcSkh7opZ53INMeefjC_gYQhoX9yJKhFC85A-dMipdXT2CLEgPCeFN2cnTDiDCa2sYGLzaRZaBEkeXDy3M1gDBk-jEtToR4kSKTC_HuDSuFa2SCmBVCpBAPTZ3_cXxKUsnaqxxqxNoIMV_SwEciw6uZDG9d6kK4SDbUhREi0lRDaKoPqq823YBMqiRXcO8YE8jwaiLDi20VmQxvPYefOlOBlnr8tPohtKi-oCJb4b1oPR_e6VoUMtw7yrCDDxL9RI0XmX5narzUDuAxR1NUSd31wKJ3JwUZ6SHMQUYx5osw9vBiz-7w9ePmweWFFdqKx6VxOatut5hqnCfns-zTTW5pvP3ALUmU8jWebX209Hnis2R6MiqfGxXjjCbZak7Fc7PZIh39Lc8mV901xE2D-pVBPfOgemfQYP-g2jSorjuot39QzzSoV3dQf_-gvmnQoO6g4f5BA-mgYiAJBg1Ng_Yrg2rpoIP9g0amQaO6X2-_MugsTf72Mf60HrEvHVH8mtURyWsOHmJQZbRHqi6MtGBUo0Gqjipe0uqo1SVVRnPUq_uiat-QRmNUHVL8lnuHNJqigXzIylv2BOtpNEbVYcXYFQ1rNEcWb6vthzUapGa_ZKNVanZYo12qDuu7HFYbDVOjb6uNlqnZYY3WSVVthfwXVDUWbFyjiVK1LbG6awP4ceNcb3ziMtqIr-LhJC8iI73lP5KrHr3q06sBvRrSqxG92qdXB_TqshSZXOZvp_jrKf5-ir-g4m-o-Csq_o6Kv6Tib6n5W2rDGvK31PwtNX9Lzd9SV96ygFYRXMejOI_LeDBO4-mnfDKcnyZ5vorJfunOssn5JH2ezIsrcQnP7T8WgWO6Au2bpLi5fGrw-fMG9jeQnyQ70dwsGyXZKky8mGX596tf09tv_txd_7TexpPpfyd5589XBfbn5Q9tNp1lb5Nx8bcXz4p_j-Phxe0Pqrj2qhg8uU4m-cmbH4q_Xk7SyWU8fbfI0nj5W1oTwOlslLxK4lHhApTB7Crm2lz7vni_28vz1Zvd_GV7ndevoKqvAG_Qsqnr9dT17tSXM7uZ-otFNntWQmRn7id3zf1p4zP31jP3dmd-sjXzkzRPstZN3V9P3d-d-vPNzE-HF2kynV4vzitTf3vH1L9ufOrBeupB5Vt_W_nW3ybnk1mr5h6u5x7uzv3ZtqUp0WKyNG9f3PECzxp_gWj9AlHFzrzYNpXlF18Y3-Tn9r1Bf_0G_cob4PwB-qd3TP1541MfrKc-2J366daP9vjr-CJt06zVZntVlf319N3XWzNf_qM9097aUit76vutWb9vx6S3WOpbQtvo4awDgpXrORuP54VTUPV9VLB5yZ-S7ENykeWdnyZJlifTef7l13Q0nQwvis9MJ2nyJs4Le5uuvoLiTnRLdsct_U_DuLpHxp1cdnSv890kXeRJ2nkXf8jZwMWt6FTsDuyZB_bYwBfx9Ozut_V6XfQHdgcNzYOGbNC7Bwx7XdzFK8t6x_er6Bd8_TGZbIbt_O48yeJR8nu6vFtfcyCZQIgz-HfBFBbpvkn8SINZkWcf_UH7ZA6LNCniiGQ-vMi-_CNdomwUfyofvnQolvmxvxbDfkySD6Pyl_dXdaSPvCP_KDgKj8ocDsx0ORL9PWzP59UPf2FfySLrvIoXV_nNlXlpReicfim-_dlleaSxTITNygR3rxx0dXVwe1Upv_fZbv7lzOivanv65bzK5UvYS2z9bc-Xycb_y4uTd-9fnJy-WK53muTX51k8nnx4VtrczUrrHSv8_Z_efvf021vLXFz4tygs_7u98nI2XMzLy73l_24vf1eYl1F5-fmz8r-NZZ_GN3_YfczzOPvwXWGizX9ZD7T7xNs_rwfcncftn3Hg8jtYLkEB06fTEu35xeVt9nM8ngxPJ8vpTJNx_ipOR8XSlb_L5OV0Fpch8rvk53yHsvm5--S4AEXhCxULcOyVTVY-Tkb5Rdl9rnjqRTI5v8hLBBUjTPLpcstLJl_-N8k6L-OL7Goap086b8vlLdd5dpVPLheXxXvkxUBl3PbzVTHXyyTNO_Fi3hnNhvM_lGCYJ9nx-Ob-4yQ7T87S8uJXl6Mny-ceFz_FUWe9cxZG_-Mk6VwkxffV-d33axAUu4KOjnvecW_w-6NOWvxcRsXHbveJ4mvqfFvst8X_LdBY_KhnZ0n6Ved18RtP1rP_aVb-ZRqf_0fndXwVX0_yL__Il486z2ZnnfPkKvvy6zj_qrtKWZ8vN-1nt7B6ufzfzfuur65Xc4tQW2aSl__e-f6XV9ZUw_JffyyGuNpm5FaYvs1bb_8aN3fb3uxtbl7G2VY3-5ubT6xvDjY3P7e9N9wa-K3tzdHm5mf233Z_69t-YX33YOtu23tVb3PzqfXNWxhbedh2t2-B7L387h-3P7iD91tnPy-MU5yNujsPKItySOXB69uNvWsebjwpTEVhOFe04epfG1qw-PV9_n8)

Das ganze Netz ist für einen Link zu groß (75 000 Zeichen); die Links stehen in
`docs/weisser-fahrplan/voll/model-*.link.txt` (in die Adresszeile kopieren).

## 6. Was ist eine Minute wert?

Jeder Abschnitt zwischen zwei Knoten (≥ 10′) wird für alle Fahrten darüber 3′ schneller; danach
wird die Netzgrafik für Reisezeit neu gelegt. Gemessen: mittlere Reisezeit im ganzen Netz, einmal
ohne neue Lage (nur die schnelleren Züge), einmal mit.

![Wert von 3′ je Abschnitt](weisser-fahrplan/at/minuten-reisezeit.svg)

| Abschnitt                       | Fahrten | ohne neue Lage | mit neuer Lage |
| ------------------------------- | ------: | -------------: | -------------: |
| St. Pölten – Amstetten          |      12 |         −1,89′ |         +1,27′ |
| St. Valentin – Linz             |      10 |         −1,94′ |         +1,25′ |
| Linz – Wels                     |      16 |         −1,99′ |         +1,24′ |
| Bischofshofen – Schwarzach      |      11 |         +0,23′ |         +1,20′ |
| Wien Meidling – St. Pölten      |      10 |         −2,11′ |         +1,17′ |
| Bruck/Mur – Graz                |      15 |         +0,15′ |         +0,99′ |
| Wien Meidling – Wiener Neustadt |      13 |         −0,38′ |         +0,94′ |
| Salzburg – Bischofshofen        |       9 |         −2,32′ |         −0,99′ |
| Wien Hbf – Flughafen            |       9 |         −3,14′ |         −1,30′ |

(positiv = Netz wird schneller; alle Abschnitte: [at/minuten-reisezeit.md](weisser-fahrplan/at/minuten-reisezeit.md))

- **Ohne neu gelegte Minuten schadet Fahrzeitgewinn oft.** In einem abgestimmten Fahrplan kommen die
  Züge 3′ früher an und fahren an den folgenden Knoten 3′ früher ab – die Zubringer, die genau auf
  sie abgestimmt waren, verpassen sie. Auf der Westbahn kostet das ≈ 2′ im Netzmittel.
- **Mit neu gelegten Minuten bringen 3′ auf der Westbahn je Abschnitt ≈ 1,2′ für das ganze Netz** –
  der ganze Nutzen und mehr entsteht durch das Neulegen. Das ist die ITF-Grundregel in Zahlen:
  Ausbau ohne Fahrplankonzept ist wertlos oder schädlich, Ausbau mit Konzept wirkt im ganzen Netz.
- Die Westbahn ist der Abschnitt, auf dem Minuten am meisten wert sind (viele Fahrten, viele
  Relationen), danach Südbahn und Tauern–Giselabahn. Salzburg – Bischofshofen und der Flughafenast
  verlieren auch nach dem Neulegen: Die lokale Suche findet dort keine bessere Lage. Vermutlich
  hängen diese Linien an festen Grenzlinien (Freilassing, Hegyeshalom); das ist nicht geprüft.

Das Umsteigemodell beantwortet dieselbe Frage anders ([at/minuten.md](weisser-fahrplan/at/minuten.md)):
Dort sind Linz – Selzthal, Leoben – Selzthal und Bruck/Mur – Graz am meisten wert, weil sie die
großen Wartezeiten zwischen zweistündlichen Linien verkleinern und dabei je 2 Fahrzeuge sparen. Die
beiden Modelle sind sich hier wieder nicht einig (§ 5); für Ausbau-Fragen ist die Reisezeit das
richtige Maß, die Fahrzeugersparnis ein eigenes Argument.

## 7. Was kostet ein Vollknoten?

Die Reisezeitsuche legt von sich aus keine Vollknoten (§ 5). Was kostet es, einen zu erzwingen?
Je Knoten wird ein Strafterm für „Halte außerhalb des Knotens :00/:30“ (Ankunft ≤ 10′ vor, Abfahrt
≤ 10′ nach) zur Reisezeit addiert, ab dem Reisezeitoptimum neu gesucht und die Reisezeit ohne
Strafterm verglichen.

![Preis eines Vollknotens :00/:30](weisser-fahrplan/at/knotenpreis.svg)

| Knoten        | Knotenanteil heute | Reisezeitoptimum | erzwungen |  Preis |
| ------------- | -----------------: | ---------------: | --------: | -----: |
| Salzburg      |               67 % |             53 % |      87 % | +0,16′ |
| Attnang       |               75 % |             62 % |     100 % | +0,38′ |
| Graz          |               40 % |             48 % |      72 % | +0,03′ |
| Klagenfurt    |               56 % |             56 % |      69 % | ±0,00′ |
| Bischofshofen |               36 % |             55 % |      73 % | +0,44′ |
| Wien Hbf      |               31 % |             32 % |      50 % | +0,62′ |
| Linz          |               34 % |             28 % |      50 % | +1,03′ |
| Innsbruck     |                0 % |              0 % |      36 % | +1,77′ |

(Knotenanteil: Anteil der Halte, deren Ankunft ≤ 10′ vor und Abfahrt ≤ 10′ nach :00 oder :30 liegt;
zufällige Minuten ergäben ≈ 37 %. Alle 15 Knoten: [at/knoten.md](weisser-fahrplan/at/knoten.md).)

- **Salzburg, Graz, Klagenfurt und Attnang gibt es fast umsonst als Vollknoten** (≤ 0,4′ im
  Netzmittel). Dort liegen die Linien schon nahe an einer gemeinsamen Knotenminute.
- **Linz, Wien Hbf und vor allem Innsbruck sind teuer,** und selbst mit Strafterm erreicht die
  Suche dort nur 36–50 %. Innsbruck ist ein natürlicher :15/:45-Knoten (Fahrzeiten aus Wörgl,
  Brenner, Landeck); ein :00/:30-Knoten widerspricht den Kantenzeiten. Für einen weißen Fahrplan
  heißt das: Die Knotenminute ist je Knoten zu wählen, nicht landesweit.
- Diese Preise schwanken mit dem Modell stark: Vor der Aufnahme der zweistündlichen Linien (§ 2)
  kostete Salzburg noch +2,6′ und Wels +3′. Ein Knotenpreis ist also eine Frage an das ganze Netz,
  nicht an den Knoten allein – und braucht die Regionallinien, die dort anschließen (§ 11).

## 8. Fahrzeuge, Symmetrie, Systemzeiten

### 8.1 Was kostet ein Fahrzeug an Reisezeit?

Die Reisezeitsuche mit verschiedenen Preisen je Fahrzeug (in Minuten mittlerer Reisezeit), einmal
symmetrisch, einmal ohne Symmetrie:

![Fahrzeuge gegen Reisezeit](weisser-fahrplan/at/fahrzeuge-reisezeit.svg)

| Preis je Fahrzeug | symmetrisch: Reisezeit | Fahrzeuge | asymmetrisch: Reisezeit | Fahrzeuge |
| ----------------: | ---------------------: | --------: | ----------------------: | --------: |
|             heute |                 252,7′ |       135 |                       – |         – |
|                0′ |                 247,9′ |       133 |                  244,8′ |       134 |
|              0,2′ |                 246,8′ |       130 |                  246,6′ |       127 |
|                1′ |                 247,9′ |       127 |                  247,3′ |       126 |
|                4′ |                 249,1′ |       126 |                       – |         – |

- **Das Optimum ist flach.** Zwischen 126 und 133 Fahrzeugen ändert sich die mittlere Reisezeit um
  gut 2′. Acht Fahrzeuge weniger als heute (127) kosten ≈ 1′ gegenüber dem Reisezeitoptimum – und
  sind immer noch ≈ 5′ schneller als heute. Wer Fahrzeuge sparen will, verliert durch eine neue Lage der
  Linien wenig.
- **Symmetrie kostet ≈ 3′ bei Fahrzeugpreis 0** (244,8′ statt 247,9′), mit Fahrzeugpreis aber fast
  nichts (0,2′: 246,6′ gegen 246,8′, dafür 3 Fahrzeuge weniger asymmetrisch). Die
  Symmetrieregel ist im Modell also vor allem dann teuer, wenn man Fahrzeuge für umsonst hält.
- Der Punkt „0′ symmetrisch“ liegt über „0,1′“ – Suchrauschen von ≈ 1′ (§ 14).

### 8.2 Was kosten die festen Grenzzeiten?

Gibt man auch die Linien an der Grenze frei (`--free-border`), erreicht die Reisezeitsuche 246,1′
mit 125 Fahrzeugen statt 246,8′ mit 130. Die festen Minuten an Brenner, Passau, Buchs, Břeclav &
Co. kosten im Modell also nur ≈ 0,7′, aber 5 Fahrzeuge
([at/grenze-frei/travel.md](weisser-fahrplan/at/grenze-frei/travel.md)).

### 8.3 Systemzeiten: lohnt es, Züge langsamer zu machen?

Klassische ITF-Idee: Kanten auf die Systemzeit (Fahrzeit + Umsteigezeit = k · 30′) bringen, damit
die Knoten aufgehen. Wo ein paar Minuten Luft sind, streckt man die Fahrzeit (kostet nur Fahrzeit),
wo ein paar fehlen, braucht es Ausbau. Je FV/REX-Fahrt zwischen zwei Knoten (≥ 10′), danach neu
gelegt für Reisezeit:

| Fahrzeiten                      | Minuten mehr | weniger | mittlere Reisezeit | Fahrzeuge | Knotenanteil |
| ------------------------------- | -----------: | ------: | -----------------: | --------: | -----------: |
| wie heute                       |            0 |       0 |             248,1′ |       128 |         60 % |
| strecken bis 4′                 |          125 |       0 |             252,5′ |       130 |         56 % |
| strecken bis 8′                 |          273 |       0 |             252,9′ |       134 |         53 % |
| kürzen bis 4′ (Ausbau)          |            0 |      45 |             246,7′ |       127 |         56 % |
| strecken bis 4′ + kürzen bis 4′ |          125 |      45 |             249,1′ |       131 |         56 % |

(Minuten summiert über alle Linienrichtungen, je eine Fahrt; Knotenanteil im Mittel der 12 größten
Knoten.)

**Strecken schadet, und die Knoten werden dadurch nicht einmal deutlicher.** Mit Systemzeiten
werden die Kanten zwar „ITF-gerecht“, aber die Minuten sitzen nicht dort, wo die Reisezeitsuche sie
braucht: Sie legt ohnehin keine Vollknoten (§ 7), also hilft die Systemzeit nicht. Kürzen hilft
(−1,4′ mit 45 Minuten Ausbau, verteilt über viele Kanten), ähnlich viel wie 3′ auf einem einzigen
Westbahn-Abschnitt (§ 6). Für ein
weißes Blatt heißt das: **Systemzeiten sind kein Selbstzweck**; sie lohnen dort, wo ein Knoten aus
anderen Gründen (Nachfrage, eingleisige Zulaufstrecken, Bahnsteige) ohnehin gewollt ist.

## 9. Durchbindungen

`weiss durch` nimmt jedes Paar von Linien, die am selben Knoten enden und beginnen (gleiche
Gattungsgruppe, gleicher Takt, keine Grenzlinie), macht daraus eine Linie mit 2′ Aufenthalt, legt
die Netzgrafik ab dem Reisezeitoptimum neu und vergleicht mit einer gleich langen Nachsuche ohne
Durchbindung. Zugfolgen gelten wie vorher; eine Durchbindung kann also keinen Konflikt verstecken.

| Knoten  | Durchbindung                                      | Δ Reisezeit | Δ Fahrzeuge | Konflikte | mit 10′ Umsteigewiderstand |
| ------- | ------------------------------------------------- | ----------: | ----------: | --------: | -------------------------: |
| Linz    | REX Selzthal – Linz + REX Linz – Wels             |      −0,72′ |          +1 |         – |              +0,27′, ±0 Fz |
| Wien    | REX Flughafen – Wien + REX Wien – Neusiedl        |      +0,34′ |          −1 |         – |              +0,40′, −1 Fz |
| Villach | RJX Břeclav – Villach + D Villach – Spittal       |      −0,31′ |          −1 |     4 min |              −0,46′, −1 Fz |
| Wien    | CJX Wiener Neustadt – Wien + REX Wien – Neusiedl  |      +1,25′ |          −1 |     3 min |              +1,42′, −2 Fz |
| Wien    | CJX Wiener Neustadt – Wien + REX Wien – Flughafen |      −0,73′ |          +1 |    14 min |              −0,31′, ±0 Fz |

**Keine der fünf Durchbindungen im nationalen Modell lohnt eindeutig.** Die Reisezeitänderungen
liegen im Suchrauschen und wechseln mit dem Umsteigewiderstand das Vorzeichen; die
Fahrzeugersparnis ist höchstens eins. Durch Wien Hbf verbunden entstehen Zugfolgekonflikte, weil
die durchgebundene Linie die Lagen beider Teile erben muss. Durchbindung ist in diesem Modell eine
Umlauf- und Betriebsfrage, keine Reisezeitfrage – die Rechnung im ganzen Netz (dort viele S-Bahn-Paare; 57 Kandidaten schon nach dem einfachen Check in § 3.4) steht noch aus (§ 16).

## 10. Umsteigewiderstand

Fahrgäste meiden Umstiege mehr, als die Wartezeit allein sagt; Verkehrsmodelle rechnen 5–10′ je
Umstieg dazu. Mit `--penalty 10` zählt jede Reisezeit 10′ je Umstieg mehr (der Connection Scan
führt die Strafminuten je Startminute mit). Dieselben Rechnungen, national:

| mit 10′ je Umstieg                | wahrgenommene Reisezeit | Fahrzeuge |
| --------------------------------- | ----------------------: | --------: |
| heute                             |                  259,5′ |       135 |
| Umsteigeoptimum                   |                  258,3′ |       131 |
| Reisezeitsuche ab heute           |                  255,2′ |       128 |
| Reisezeitsuche ab Umsteigeoptimum |              **254,3′** |       129 |

Der Gewinn gegenüber heute (−5,2′) ist so groß wie ohne Umsteigewiderstand (−5,9′), der
Knotenanteil fällt wieder (59 % → 55 %), die Knotenpreise ändern sich kaum (Salzburg +0,12′,
Graz +0,13′, Linz +1,02′, Innsbruck +1,88′), und die Durchbindungen bleiben im Rauschen (§ 9).
**Die Ergebnisse hängen also nicht an der Annahme „Umsteigen kostet nur Wartezeit“.**
Tabellen: [at/umsteigen-10/](weisser-fahrplan/at/umsteigen-10/travel.md).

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
