# Weißer Fahrplan: erste Experimente

Erste Rechnungen zum Gedankenexperiment aus [weisser-fahrplan.md](weisser-fahrplan.md): Wie sähe der
österreichische Taktfahrplan aus, wenn man die Minuten aller Linien neu legen dürfte – und was lernt
man daraus über den heutigen? Alles hier ist ohne Nachfragedaten und ohne externen Solver gerechnet,
mit dem Rust-Programm `weiss` (`crates/weiss`, Befehle in
[scripts/weisser-fahrplan/README.md](../scripts/weisser-fahrplan/README.md)). Die Zahlen sind
Modellzahlen: gut für Vergleiche und Richtungen, nicht für Fahrplanentwürfe.

**Stand:** Referenztag Dienstag 2027-03-09, Netzgrafik-Modelle aus `packages/netz/data/`. Neu
rechnen: `scripts/weisser-fahrplan/run.sh`, `run-more.sh`, `run-full.sh`.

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
14. [Grenzen des Modells und Datenlücken](#14-grenzen-des-modells-und-datenlücken)
15. [Wie weiter](#15-wie-weiter)

## 1. Auf einen Blick

Gleiche Linien, gleiche Fahrzeiten, nur die Minuten neu gelegt – was bringt das, und was lernt man
für ein echtes weißes Blatt?

1. **Mit denselben Linien und Fahrzeiten ginge es national ≈ 6′ (2,3 %) schneller und mit 5
   Fahrzeugen weniger** (mittlere Reisezeit zwischen allen Knoten 252,7′ → 246,8′, 135 → 130
   Fahrzeuge im Grundtakt). In den Ländern 7–9 % (§ 13). Im ganzen Netz mit
   S-Bahnen und Regionalzügen sind es −9′ (−3,4 %) und 29 Fahrzeuge weniger (§ 11).
2. **Das Gerüst ist gut, die Ränder nicht.** Westbahn-RJX, Südbahn-RJ und CJX bleiben fast auf
   ihrer Minute; was sich bewegt, sind die zweistündlichen Linien (oft um genau eine Stunde) und
   die REX-Zubringer. Die Gewinne landen in Kärnten und der Steiermark (§ 5).
3. **Das Lehrbuch-Ziel führt in die Irre.** Das Umsteigemodell (gewichtete Wartezeit) wird um 15 %
   besser, die Reisezeit fast nicht (−1,5′), und es erzeugt Verlierer. Ein weißer Fahrplan sollte
   auf Reisezeit optimieren (§ 4, § 5).
4. **Vollknoten sind je Knoten eine eigene Frage.** Salzburg, Graz, Klagenfurt, Attnang gibt es
   fast umsonst als :00/:30-Knoten; Linz, Wien Hbf und Innsbruck kosten 0,6–1,8′ Netzreisezeit
   und erreichen trotzdem keinen sauberen Knoten (Innsbruck ist ein :15/:45-Knoten) (§ 7).
5. **Fahrzeitgewinn wirkt nur mit neuer Netzgrafik.** 3′ schneller auf einem Westbahn-Abschnitt
   bringen mit neu gelegten Linien ≈ 1,2′ für das ganze Netz, ohne sie kosten sie ≈ 2′. Züge
   absichtlich auf ITF-Systemzeiten zu verlangsamen schadet (§ 6, § 8).
6. **Fahrzeuge sind billig zu sparen, Symmetrie ist billig zu halten.** Acht Fahrzeuge weniger als
   heute kosten ≈ 1′ gegenüber dem Reisezeitoptimum; Symmetrie kostet mit Fahrzeugpreis fast
   nichts. Die Wende-Luft heute: 13 % der Fahrzeuge im Grundtakt (§ 3, § 8).
7. **Ein Stundentakt auf allen regionalen 2-Stunden-Linien kostet ≈ 31 Fahrzeuge und +4 %
   Zug-km**; teuer sind die zweistündlichen Fernzüge und der Halbstundentakt auf allen S-Bahnen
   (§ 12).
8. **Das Modell hat Löcher, die man zuerst stopfen muss:** keine Linie über die Tauernachse, keine
   Wiener Stammstrecke, zweistündliche Fernzüge ohne Takt. Die Tempo-Karte findet sie (§ 3.2, § 14).

Die nächsten Schritte stehen in § 15: Datenlücken schließen, echte Nachfrage, exakter Solver als
Gegenprobe, dann Linienplanung.

## 2. Modell und Werkzeug

**Netz.** Zwei Modelle:

- **national:** `packages/netz/data/netz.toml`, Fernverkehr und REX/CJX, 42 Knoten, 62 Linien, 90
  Linienrichtungen;
- **ganzes Netz** (`weiss … full`): das nationale Modell plus alle S-, R- und Privatbahnlinien der
  neun Länder-Modelle (`regions/at-*/netz.toml`), 279 Knoten, 239 Linien, 383 Linienrichtungen.
  Knoten werden über ihre Id vereinigt; eine Linie, die in zwei Ländern steht, zählt einmal.

Linien ohne strengen Takt in den Daten (die zweistündlichen Fernzüge mit Lücken: Arlberg-RJX, IR
Innsbruck–Graz, IC Wien–Spittal …) zählen als 120′-Takt, wenn sie den ganzen Tag fahren (≥ 4 Fahrten
über ≥ 8 Stunden), sonst übernehmen sie den Takt der Gegenrichtung; Verstärker und Einzelzüge
bleiben draußen. Ohne diese Regel wäre Vorarlberg im Modell vom Osten abgeschnitten (§ 14).

**Was frei ist.** Nur die **Minute jeder Linienrichtung** (bei 120′-Linien die Minute in zwei
Stunden). Fahrzeiten, Halte, Haltezeiten und Linienwege bleiben wie heute; Linien an der Grenze
(Brenner, Passau, Buchs, Břeclav …) bleiben fest. Mit `--sym` liegen Hin- und Rückrichtung
symmetrisch wie heute.

**Ziele.** Zwei, bewusst verschieden:

| Ziel                      | was zählt                                                                                                                                                                                                                                      |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Umsteigemodell** (PESP) | gewichtete Wartezeit an allen Umstiegen (Fernverkehr × Fernverkehr zählt 9, × REX 6, … S × S 1), Mindestumsteigezeit 4′; Zugfolge 3′ auf gemeinsamen Kanten; Fahrzeuge nach Umlaufformel mit Mindestwende 10/6/4′                              |
| **Reisezeit** (J)         | mittlere Reisezeit von Tür zu Tür zwischen allen Knotenpaaren, gemittelt über die Startminute (also inklusive Warten auf den ersten Zug), gewichtet mit Größe × Größe der Knoten (Zahl der Linien); + 0,2′ je Fahrzeug, + 1′ je Konfliktminute |

Das Umsteigemodell ist die Lehrbuch-Formulierung (Periodic Event Scheduling Problem); die Reisezeit
ist das, was Fahrgäste merken. Beide brauchen keine Nachfrage; die Knotengröße steht für sie.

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
(Wolfsberg 25). Bei den Relationen zwischen größeren Knoten fallen zwei Gruppen auf, die beide
**Datenlücken** sind, keine Fahrplanschwächen (§ 14): alles über die Tauernachse (Schwarzach –
Spittal 63 km in 394′, 10 km/h) und Wiener S-Bahn-Relationen über die Stammstrecke (Wiener Neustadt –
Praterstern 47 km in 142′).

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
   (Mit Regionalverkehr ändert sich das, § 11.)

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

**Im Netzgrafik-Editor ansehen:** Links folgen mit dem nächsten Lauf von `run.sh`.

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

- **Ohne neue Netzgrafik schadet Fahrzeitgewinn oft.** In einem abgestimmten Fahrplan kommen die
  Züge 3′ früher an und fahren an den folgenden Knoten 3′ früher ab – die Zubringer, die genau auf
  sie abgestimmt waren, verpassen sie. Auf der Westbahn kostet das ≈ 2′ im Netzmittel.
- **Mit neuer Netzgrafik bringen 3′ auf der Westbahn je Abschnitt ≈ 1,2′ für das ganze Netz** –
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

### 8.2 Systemzeiten: lohnt es, Züge langsamer zu machen?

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
Umlauf- und Betriebsfrage, keine Reisezeitfrage – die Rechnung im ganzen Netz (57 Kandidaten, viele
S-Bahnen) steht noch aus (§ 15).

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
Knoten im Fernverkehr da sind. Im ganzen Netz (279 Knoten, 383 Linienrichtungen) dieselben
Rechnungen; die Reisezeitsuche ist hier ≈ 100-mal teurer und lief nur ab heute, mit grober
Minutenwahl (jede 5. Minute und ±5′ um die aktuelle), also eher zu vorsichtig.

| ganzes Netz, symmetrisch | mittlere Reisezeit | Fahrzeuge | Ø Umsteigewartezeit | Anschlüsse ≤ 9′ |
| ------------------------ | -----------------: | --------: | ------------------: | --------------: |
| heute                    |             264,5′ |       570 |               28,1′ |            18 % |
| Umsteigeoptimum          |             258,8′ |       569 |               24,4′ |            27 % |
| Reisezeitsuche ab heute  |         **255,5′** |   **541** |                   – |               – |

- **Im ganzen Netz ist der Hebel größer: −9′ (−3,4 %) und 29 Fahrzeuge weniger (−5 %).** Mehr
  Linien, mehr Anschlüsse, mehr Spielraum. Auch das Umsteigemodell hilft hier (−5,7′) – mit den
  Regionallinien zeigt die gewichtete Wartezeit eher in dieselbe Richtung wie die Reisezeit.
- **Verschoben wird fast nur der Regionalverkehr:** 262 von 383 Richtungen bewegen sich, davon um
  5′ oder mehr 78 R-, 55 S- und 14 REX-Richtungen, aber nur 5 Fernverkehrsrichtungen (IC, IR;
  kein RJX/RJ). Der Fernverkehr ist das Gerüst, der Regionalverkehr wird darauf neu abgestimmt.
- **Mit Regionalverkehr entstehen Knoten.** Im Umsteigeoptimum steigt der Knotenanteil in Linz von
  60 % auf 73 %, in Salzburg von 47 % auf 69 %, in Graz von 55 % auf 67 %, in St. Pölten von 70 %
  auf 84 % (national: kein Anstieg, § 4). Die Reisezeitsuche hält ihn dagegen konstant (51 % →
  50 %): Sie verteilt Anschlüsse auf viele Minuten.

![Knotenuhren ganzes Netz: heute und Umsteigeoptimum](weisser-fahrplan/voll/knotenuhren.svg)

![Gewinner und Verlierer im ganzen Netz](weisser-fahrplan/voll/reisezeit-reisezeitoptimum.svg)

Die größten Gewinne haben Orte an Nebenbahnen, deren Zubringer heute knapp an den Fernzügen
vorbeifahren (Gesäuse mit Weißenbach-St. Gallen,
Kitzbühel, Gailtal mit Hermagor, Donauuferbahn); Verlierer gibt es fast
keine. Alle Tabellen: [voll/travel.md](weisser-fahrplan/voll/travel.md),
[voll/reisezeit.md](weisser-fahrplan/voll/reisezeit.md).

Knotenpreise im ganzen Netz: Rechnung läuft.

## 12. Mindestangebot

Der Gegenpol zur Minutensuche: Was kostet es, das Angebot anzuheben? Rechnung mit der Umlaufformel
(Fahrzeuge = ⌈(Fahrzeit hin + zurück + 2 Mindestwenden) / Takt⌉) und 18 Betriebsstunden, im ganzen
Netz ([voll/angebot.md](weisser-fahrplan/voll/angebot.md), jede Linie einzeln):

| Anhebung                                | Linien | Fahrzeuge im Grundtakt | Zug-km je Tag |
| --------------------------------------- | -----: | ---------------------: | ------------: |
| alle 120′-Linien auf 60′                |     43 |         97 → 172 (+75) |       +75 600 |
| – davon Fernverkehr                     |     16 |                    +44 |       +55 400 |
| – davon REX/CJX                         |      7 |                     +8 |        +8 600 |
| – davon S/R/Privatbahn                  |     20 |                    +23 |       +11 600 |
| alle S-Bahnen mit 60′ oder mehr auf 30′ |     35 |        101 → 196 (+95) |       +56 200 |
| alle REX/CJX auf 30′                    |     13 |          26 → 63 (+37) |       +35 500 |

Zum Maßstab: Heute fahren an einem Werktag ≈ 463 000 Zug-km (§ 2.1 der Planung), und das ganze
Netz braucht im Grundtaktmodell 570 Fahrzeuge. **Ein Stundentakt auf allen heutigen
Regionallinien mit 2-Stunden-Takt kostet nur ≈ 31 Fahrzeuge und 20 000 Zug-km (+4 %)** – der große
Posten beim „Stundentakt überall“ sind die zweistündlichen Fernzüge (Arlberg, Innsbruck–Graz,
Passau–Hegyeshalom). Halbstundentakt auf allen S-Bahnen ist mit +95 Fahrzeugen der teuerste
Schritt. Die km-Zahlen fehlen für einige Linien (Kanten ohne km im Modell) und sind daher eher
zu niedrig; Fahrzeuge zählen je Linie, ein gemeinsamer Umlauf über Linien hinweg spart davon
etwas.

## 13. Regionen

Rechnung läuft.

## 14. Grenzen des Modells und Datenlücken

Was die Zahlen **nicht** sind, und wo die Daten Löcher haben:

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
- **Datenlücken im Netzgrafik-Modell**, gefunden mit der Tempo-Karte (§ 3.2):
  - **Tauernachse:** Zwischen Schwarzach-St. Veit und Spittal-Millstätter See gibt es im nationalen
    Modell keine einzige Linie; die Tauern-EC/IC fehlen ganz. Darum sind Spittal, Villach und
    Kärnten im Modell nach Westen viel zu langsam (Spittal – Schwarzach: 63 km Luftlinie, im
    Modell 394′). Das liegt im Netzgrafik-Build (`packages/netz`), nicht in `weiss`.
  - **Zweistündliche Fernzüge ohne strengen Takt** (Arlberg, Innsbruck–Graz, Wien–Spittal) waren
    im Modell nicht drin; `weiss` nimmt sie jetzt als 120′-Takt (§ 2). Besser wäre, das im Build
    zu lösen.
  - **An Ländergrenzen geschnittene Linien:** Eine Handvoll Regionallinien sind in zwei Stücke
    geteilt (Hochfilzen, Wien Praterstern, Kledering, Badner Bahn in Wien); im ganzen Netz sind sie
    zwei Linien mit Umstieg statt einer.
  - **Wiener S-Bahn-Stammstrecke:** Die S-Linien aus dem Norden enden im Modell in Praterstern; die
    Stammstrecke Praterstern – Wien Mitte – Meidling fehlt als Verbindung (Wien Mitte ist kein
    Knoten), die Linien aus dem Süden fahren nur über Wien Hbf. Darum Wiener
    Neustadt – Praterstern 47 km in 142′ und Bruck/Leitha – Heiligenstadt 40 km in 144′.
  - **Linz Urfahr – Mühlkreisbahn** ist ein eigenes Netz ohne Schienenverbindung zum Hbf; im Modell
    gibt es keinen Fußweg/Straßenbahn-Übergang, daher die langsamsten Knoten Österreichs.

## 15. Wie weiter

Was die Experimente nahelegen, in der Reihenfolge, in der es sich lohnt:

1. **Datenlücken schließen** (§ 14): Tauernachse im Netzgrafik-Build, zweistündliche Linien als Takt
   im Build statt in `weiss`, an Ländergrenzen geschnittene Linien zusammennähen, Wiener S-Bahn-Stammstrecke
   durchgehend, Fußwege bzw. Straßenbahn zwischen nahen Knoten (Linz Hbf – Urfahr). Sonst optimiert man um Löcher herum.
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
