# Weststrecke Wien – Salzburg: Produkte, Knoten, Varianten

Anlass ist eine Idee aus Diskussionen im Herbst 2026 zur Neuordnung des Fernverkehrs auf der
Weststrecke: ein robustes IC-Grundsystem Wien – Salzburg (– Westösterreich),
das St. Pölten nicht zwingend bedient, darüber schnelle Express- und internationale Züge ohne
Knotenbedienung. Die Problembeschreibung dahinter ist plausibel. Die Idee ist aber nicht
mehrheitsfähig: St. Pölten verliert seine Knotenbedienung, und die WESTbahn würde ihr Produkt
verlieren. Dieses Dokument prüft die Ausgangslage mit Daten und sucht Varianten, die das Problem
lösen, ohne an diesen zwei Stellen anzuecken. Es ist die erste Anwendung des Gedankenexperiments aus
[weisser-fahrplan.md](weisser-fahrplan.md) auf einen einzelnen Korridor.

## Grundlagen

- **Fahrplan 2027:** Bahn-GTFS der Mobilitätsverbünde Österreich (feed_version 2026-12-12),
  Dienstag 2027-10-12. **Nicht** der 9. März: Zwischen 2027-02-08 und 2027-07-09 fährt der RJX
  Budapest – München über Passau und ist bis Linz mit dem RJX Wien – Salzburg vereinigt. Das ist ein
  Sonderfahrplan. Dienstage im Jänner, September, Oktober und November haben auf der Weststrecke
  dasselbe Angebot.
- **Pünktlichkeit 2026:** Istdaten der ÖBB-Infrastruktur (`punctuality-2026.toml`), 2025-12-14 bis
  2026-11-22, gemessen am letzten Punkt des Zuges in Österreich. WESTbahn fehlt, weil ihre Züge nicht
  im ÖBB-Zugindex 2026 stehen.
- **Infrastruktur:** VzG-Daten von zugx (OpenStreetMap, Stand 2026-12-16): Gleiszahl und zulässige
  Geschwindigkeit je Abschnitt.
- **Bestellungen:** Vorinformationen des Verkehrsministeriums zu den Verkehrsdiensteverträgen
  ([aktuelle](https://www.bmimi.gv.at/themen/mobilitaet/transport/nahverkehr/finanzierung/verkehrsdienstevertraege/aktuelle_vergaben.html)
  und [bisherige Vergaben](https://www.bmimi.gv.at/themen/mobilitaet/transport/nahverkehr/finanzierung/verkehrsdienstevertraege/bisherige_vergaben.html)),
  vor allem „AT0 Fernverkehr“ (Direktvergabe an ÖBB-Personenverkehr, TED 2018/S 229-524862, mit
  Systemangebot je Linie und Musterfahrplan). Hier nur zusammengefasst; © BMIMI.
- **Skripte:** `scripts/weststrecke/`.

Alle Zeiten sind Plandaten. Wo dieses Dokument eine Fahrzeit für eine Variante nennt, ist das eine
Skizze aus den heutigen Abschnittsfahrzeiten. Gegen Sperrzeiten und Fahrdynamik ist sie nicht
geprüft (siehe § 6).

## 1. Das heutige Stundenmuster

Westwärts, Mittagsstunde, Abfahrtszeiten (Ankunft in Salzburg):

| Produkt                                    | Takt    | Wien ab                            | St. Pölten | Amstetten | Linz    | Wels    | Attnang | Salzburg an | Wien – Salzburg |
| ------------------------------------------ | ------- | ---------------------------------- | ---------- | --------- | ------- | ------- | ------- | ----------- | --------------- |
| RJX (Bregenz + Budapest–München vereinigt) | 60′     | Hbf :28, Meidling :35              | :59        | –         | :46     | –       | –       | :53         | 2:25 ab Hbf     |
| WB                                         | 30′     | Westbf :08/:38, Hütteldorf :15/:45 | :36/:06    | :00/:30   | :26/:56 | :41/:11 | :54/:24 | :38/:08     | 2:30 ab Westbf  |
| IC (Flughafen – Salzburg)                  | 60′     | Hbf :57, Meidling :04              | :31        | :55       | :30     | :46     | :00     | :49         | 2:52 ab Hbf     |
| ICE (Wien – Passau – DE)                   | 60–120′ | Hbf :13, Meidling :20              | :46        | –         | :34     | (Wels)  | –       | –           | –               |

Ostwärts:

- RJX: Salzburg :07, Linz :17, St. Pölten :03, Wien Hbf an :32.
- WB: Salzburg :22/:52, Attnang :07/:37, Wels :20/:50, Linz :36/:06, Amstetten :01/:31,
  St. Pölten :25/:55, Westbahnhof an :52/:22.
- IC: Salzburg :11, Attnang :01, Wels :16, Linz :32, Amstetten :06, St. Pölten :30, Meidling an :58.

Der IC hält zusätzlich in Tullnerfeld, St. Valentin (5′ Aufenthalt) und Neumarkt-Köstendorf. Die
WESTbahn fährt teils weiter nach München oder Innsbruck, der RJX nach Bregenz bzw. München.

**Der RJX ist ein vereinigter Zug.** RJX 60 (Budapest – München) kommt um :20 in Wien Hbf an, wird mit
RJX 860 (Wien – Bregenz) vereinigt, fährt um :28 gemeinsam ab und wird in Salzburg wieder geteilt
(860 ab :56 nach Bregenz, 60 ab :00 nach München). Die Verschränkung nationaler und internationaler
Linien ist also wörtlich zu nehmen: Eine Verspätung aus Ungarn hält den Zug nach
Vorarlberg auf.

### Züge je Stunde und Richtung

Mittags (10–14 Uhr), Personenzüge laut GTFS, vereinigte Züge als eine Trasse:

| Abschnitt          | Fernverkehr                            | Nahverkehr         |
| ------------------ | -------------------------------------- | ------------------ |
| Wien – St. Pölten  | RJX 1, WB 2, IC 1, ICE ¾ (+ RJ selten) | REX 2, CJX 1, S 1  |
| St. Pölten – Linz  | RJX 1, WB 2, IC 1, ICE ¾               | CJX 1, R 1 abschn. |
| Linz – Wels        | RJX 1, WB 2, IC 1                      | REX 1½, S ¾–1      |
| Wels – Attnang     | RJX 1, WB 2, IC 1                      | R 1                |
| Attnang – Salzburg | RJX 1, WB 2, IC 1                      | R bis Vöcklabruck  |

Dazu kommen Güterzüge, die im GTFS fehlen. Die Salzburger S-Bahn Richtung Straßwalchen hat das
Skript nicht erfasst; zwischen Seekirchen und Salzburg sind also mehr Züge unterwegs als hier stehen.

## 2. Befunde

### 2.1 Die drei Produkte sind kaum unterschiedlich schnell

Abschnittsfahrzeiten (Abfahrt bis Ankunft, Halte inklusive):

| Abschnitt                      | RJX             | WB                | IC                                |
| ------------------------------ | --------------- | ----------------- | --------------------------------- |
| Wien → St. Pölten              | 22′ ab Meidling | 20′ ab Hütteldorf | 26′ ab Meidling, Halt Tullnerfeld |
| St. Pölten → Linz              | 44′ ohne Halt   | 48′, 1 Halt       | 57′, 2 Halte (5′ in St. Valentin) |
| Linz → Salzburg                | 67′ ohne Halt   | 72′, 3 Halte      | 79′, 4 Halte                      |
| Meidling/Hütteldorf → Salzburg | 2:18, 2 Halte   | 2:23, 6 Halte     | 2:45, 9 Halte                     |

- **RJX gegen WB:** Der RJX ist zwischen Wien und Salzburg nur 5 Minuten schneller, obwohl er vier
  Halte weniger hat. Zwischen Linz und Salzburg fährt er ohne Halt 67′, die WESTbahn mit drei Halten
  72′. Rechnet man rund 2′ je Halt, ist der RJX dort planmäßig nicht schneller als die WESTbahn. Er
  hat also deutlich mehr Fahrzeitreserve – plausibel, weil er Verspätungen aus Ungarn mitbringt.
- **IC gegen WB:** Zwischen Linz und Salzburg ist der IC bei fast gleichen Halten 7′ langsamer, auf
  St. Pölten – Linz 9′ (davon 5′ Aufenthalt in St. Valentin). Diese Minuten sind keine Technik,
  sondern Fahrplanlage: Sie bringen den IC genau in die Knoten (§ 2.3).

Das heutige System ist eine Kombination von Kompromissen. Die Daten sagen genauer: **Drei Produkte belegen drei bis vier Trassen pro Stunde, unterscheiden sich in der
Reisezeit aber nur um 5 bis 25 Minuten auf 2½ Stunden.** Der Unterschied liegt in den Halten und
Reserven, nicht in der Geschwindigkeit.

### 2.2 Wo Geschwindigkeit überhaupt etwas bringt

Zulässige Geschwindigkeiten laut VzG (OSM):

| Abschnitt                    | Gleise                                            | km/h                  |
| ---------------------------- | ------------------------------------------------- | --------------------- |
| Wien – St. Pölten            | Neue Westbahn (Tullnerfeld) + Bestandsstrecke     | 250 bzw. bis 150      |
| St. Pölten – Linz            | großteils Neue Westbahn neben der Bestandsstrecke | 200–250               |
| Linz – Wels                  | mehrgleisig                                       | 160–230               |
| Wels – Attnang               | zweigleisig                                       | 200–230               |
| Attnang – Salzburg (≈ 70 km) | zweigleisig                                       | 90–160, meist 100–140 |

Die Gleiszahl zwischen St. Pölten und Linz ist aus OSM abgeleitet und im Detail zu prüfen.

Folgerung: **Östlich von Linz** gibt es Kapazität und Geschwindigkeit; dort lohnt ein schnelles
Produkt und dort kann es langsamere überholen. **Westlich von Wels** ist die Strecke zweigleisig und
ab Attnang kurvig. Ein schneller Zug gewinnt dort kaum Zeit, braucht aber wegen des
Geschwindigkeitsunterschieds mehr Kapazität. Der Engpass für zusätzliche internationale Züge
(ein Ziel der EU-Kapazitätsverordnung) ist Wels – Salzburg, nicht Wien – Linz.

### 2.3 Wer welchen Knoten bedient

Knotenminuten aus der zugx-Netzgrafik (Fern- und Regionalexpressverkehr, Mo–Fr; Referenztag 2027-03-09 liegt in der Bauphase, die Zeiten Wien – Linz – Salzburg sind dort aber dieselben):
St. Pölten :00/:30, Wels :15/:45, Attnang :00, Salzburg :00. Linz und Amstetten haben keine
ausgeprägte Knotenminute.

| Knoten             | RJX             | WB                 | IC               |
| ------------------ | --------------- | ------------------ | ---------------- |
| St. Pölten :00/:30 | **:59 / :03** ✓ | :36/:06, :25/:55 – | **:31 / :30** ✓  |
| Wels :15/:45       | –               | :41/:11, :20/:50 ≈ | **:46 / :16** ✓  |
| Attnang :00        | –               | :54/:24, :07/:37 ≈ | **:00 / :01** ✓  |
| Salzburg :00       | **:53 / :07** ✓ | :38/:08, :22/:52 – | :49 / :11 (früh) |

Westwärts Abfahrt / ostwärts Abfahrt; ✓ im Knoten, ≈ knapp daneben, – außerhalb.

Die ITF-Rechnung dahinter:

- **RJX:** Wien Hbf :30 → St. Pölten :00 → Salzburg :00. Die Kanten Wien – St. Pölten (30′) und
  St. Pölten – Salzburg (≈ 2 h) passen genau. Der RJX ist heute **das** Knotenprodukt für St. Pölten
  :00 und Salzburg :00.
- **IC:** St. Pölten :30 → Attnang :00 braucht 90′ Kantenzeit. Mit WESTbahn-Fahrzeiten wären es 77′,
  also 13′ zu kurz. Der IC füllt die Lücke mit dem Halt in St. Valentin, 5′ Aufenthalt und Reserve.
  Attnang :00 → Salzburg :00 bräuchte rund 55′; der IC braucht 49′, die WESTbahn 44′. Darum kommt der
  IC 11′ vor dem Knoten an: gut für Anschlüsse in Salzburg, schlecht für eine Durchbindung nach
  Westen. Darum ist der IC für eine Durchbindung zu langsam.
- **WB:** Mit ihren Fahrzeiten trifft die WESTbahn nicht St. Pölten und Attnang zugleich. Sie liegt
  dazwischen: knapp an Wels und Attnang, nicht an St. Pölten und Salzburg.

**Kern des Problems:** St. Pölten :30, Attnang :00 und Salzburg :00 lassen sich mit einem
WESTbahn-schnellen Grundprodukt nicht alle drei bedienen. Zwischen St. Pölten und Salzburg fehlen
gut 20 Minuten Fahrzeit (Kanten zu kurz), oder es fehlen 7 Minuten, wenn man Attnang aufgibt
(St. Pölten :00 → Salzburg an :55 braucht 1:55, die WESTbahn braucht 2:02). Die Idee aus
dem Herbst gibt St. Pölten auf. Die Varianten unten geben jeweils einen anderen Knoten auf oder bezahlen ihn
anders.

### 2.4 Pünktlichkeit 2026

ÖBB-Züge auf der Weststrecke, am letzten Punkt in Österreich gemessen:

| Produkt           | Züge | Fahrten | pünktlich (< 5:30) | Median | 90 %-Wert |
| ----------------- | ---: | ------: | -----------------: | -----: | --------: |
| IC                |   46 |   14145 |               88 % |     0′ |        6′ |
| RJX national      |   85 |   16244 |               58 % |     4′ |       31′ |
| RJX international |   12 |    3206 |               45 % |     8′ |       40′ |
| ICE               |   16 |    1627 |               46 % |     9′ |       48′ |
| EC                |    8 |    1614 |               41 % |     8′ |       59′ |

Median und 90 %-Wert sind Mediane über die Züge. Der RJX national endet meist in Tirol oder
Vorarlberg, also ist nicht alles Weststrecke; internationale Züge bringen ausländische Verspätung an
die Grenze mit. Die Richtung ist trotzdem eindeutig und passt zur Problembeschreibung: Das langsame,
reservereiche IC-Produkt ist pünktlich, das schnelle verschränkte nicht.

### 2.5 Das Grundprodukt gibt es schon

Gewünscht ist für das IC-Grundprodukt: etwas schneller als der heutige IC, Durchbindung nach
Westösterreich, viele Taktknoten, 200 km/h, gute Beschleunigung, rascher Fahrgastwechsel. Genau das
fährt die WESTbahn heute: 30′-Takt, 2:30 Wien – Salzburg mit sechs Halten, KISS-Doppelstocktriebzüge
mit 200 km/h, Durchbindung nach Innsbruck und München. Es fehlt nur die Knotenlage.

Das dreht die Frage um. Nicht „Wie baut man ein neues IC-Grundsystem?“, sondern: **Wie bekommt das
bestehende 30′-System der WESTbahn Knotenlage, und was passiert dann mit dem ÖBB-IC?** Die WESTbahn
muss dann nicht verlieren, sie wäre Teil der Lösung.

### 2.6 Was der Bund bestellt – und was nicht

Der Verkehrsdienstevertrag Fernverkehr (AT0) läuft seit Dezember 2019 und endet mit dem
Fahrplanwechsel 2029/30; nur die fünf IR-Linien (Aichfeld, Ennstal + Pinzgau, Pyhrn, Alpe-Adria,
Mur-Drau) laufen bis 2034/35. Er ist als Nettovertrag konzipiert (Erlösrisiko beim Betreiber), mit
Verbundtarif und ±15 % Spielraum bei den Zug-km. Für die Weststrecke steht darin:

- **Wien – Salzburg ist nicht bestellt** (Stand der Vorinformation 2018; spätere Vertragsänderungen
  im Rahmen der ±15 % sind hier nicht bekannt). Die Linie „FV HB Ost<>West inkl. Ausläufern“ (rund
  4,25 Mio. Zug-km pro Jahr) beginnt in Salzburg: Stundentakt Salzburg – Korridorstrecke – Innsbruck
  – Feldkirch, weiter zweistündlich nach Buchs (– Zürich) und Bregenz (ein Zugpaar bis Lindau), ein
  Zugpaar Innsbruck – Brenner. Dazu der Satz: „Eine Durchbindung dieser Linie über Salzburg hinaus
  in einer beschleunigten Trasse Richtung Wien (und ggf. weiter) ist erwünscht.“
- Zwischen Wien und Salzburg bestellt der Vertrag nur Nachtzüge. Railjet, IC und ICE zwischen Wien
  und Salzburg fahren demnach **eigenwirtschaftlich**, wie die WESTbahn. Der Bund bezahlt erst ab
  Salzburg.
- Die Musterfahrplan-Taktkarte legt Salzburg für diese Linie auf :57/:03 – das ist genau der heutige
  RJX-Knoten :00 (§ 2.3).

Das erklärt die Mischung, die § 2 beschreibt. Der RJX Wien – Bregenz ist zwei Produkte in einem Zug:
östlich von Salzburg ein schneller eigenwirtschaftlicher Fernzug, westlich davon ein bestellter Zug
mit Interregio-Halten. Und es verschiebt die Frage der Varianten:

- **Es gibt einen natürlichen Zeitpunkt.** Mit dem Fahrplanwechsel 2029/30 läuft der Vertrag aus.
  Eine Neuordnung muss vorher in die Vorinformation (spätestens ein Jahr vor Beginn des
  Vergabeverfahrens) und den Musterfahrplan.
- **Das Grundprodukt Wien – Salzburg wäre eine neue Bestellung**, keine Umordnung bestehender
  Leistung. Heute fahren WESTbahn und ÖBB dort ohne Bestellung im Wettbewerb. Wer das Grundprodukt
  als Systemtrassen mit Knotenlage will (V3), muss es bestellen oder die Trassen so vergeben, dass
  sich Eigenwirtschaftlichkeit und Knotenlage nicht widersprechen.
- **Die Express-Ebene westlich von Salzburg ist schon bestellt**, mit Halten, die zum Interregio
  passen. Die Entkopplung aus V4 kann man im Vertrag fortschreiben: Der bestellte Zug Salzburg –
  Vorarlberg muss nicht mit einem schnellen Zug aus Wien durchgebunden werden, wenn die
  Anschlüsse in Salzburg :00 sitzen.

**Regionalverkehr** (Vorinformationen „AT1 Ostregion 2024+“ und „AT31 Oberösterreich 2024+“, beide
Direktvergabe an ÖBB-Personenverkehr ab Dezember 2023 für zehn Jahre; „AT32 Salzburg 2023+“ betrifft
nur die Strecke nach Saalfelden):

- **St. Pölten:** Der REX51 Wien Westbahnhof – Neulengbach – St. Pölten fährt im Halbstundentakt und
  kommt laut Taktkarte 2024 um :25/:55 an, ab :05/:35 – er sitzt also im Knoten :00/:30. Die S40
  Tullnerfeld – St. Pölten fährt stündlich; Anschlüsse in Tullnerfeld sind „in Abhängigkeit der
  Trassenlagen und des Fernverkehrsangebotes erwünscht“. Die äußere Westbahn (IRX5 Wien Westbahnhof
  – St. Pölten – Amstetten, R52, R53) liegt in einem älteren Vertrag von 2020 und fehlt in dieser
  Vorinformation; für St. Pölten – Amstetten gibt es dort keine Minuten.
- **Attnang:** Die Salzkammergutbahn kommt um :53 an und fährt um :07 ab, Knoten :00. Eine
  zusätzliche Linie Attnang – Gmunden ist optional „in Abhängigkeit des Fernverkehrsangebotes auf der
  Weststrecke im Knoten Attnang-Puchheim (Voraussetzung direkter Umsteigerelationen)“. Der Knoten
  Attnang :00 ist also auch aus Sicht der Landesbestellung an den Fernverkehr gebunden.
- **Linz – Wels:** Oberösterreich plant ab Fahrplan 2032 mit dem viergleisigen Ausbau bei Linz und
  der Neubaustrecke Linz – Wels: S-Bahn Linz – Wels im Halbstundentakt, Regionalzug Linz – Wels –
  Attnang „beschleunigt“ zwischen Linz und Wels.
- **Attnang – Salzburg:** Für den Regionalzug Attnang – Vöcklabruck – Salzburg – Freilassing ist
  „zum Fahrplanwechsel 2029/30 eine ordentliche Kündigungsmöglichkeit vorzusehen“ – derselbe
  Zeitpunkt, zu dem der Fernverkehrsvertrag endet.

Für die Varianten heißt das:

- **2029/30** ist der Zeitpunkt, an dem Fernverkehr Salzburg – West und Regionalverkehr Attnang –
  Salzburg gleichzeitig neu geordnet werden können.
- **Ab 2032** ändert die Neubaustrecke Linz – Wels die Kantenzeiten. Die fehlenden Minuten aus § 5
  können genau dort entstehen und sind dann neu zu rechnen.
- **St. Pölten :00/:30** ist im Regionalverkehr schon bestellt (REX51). Das stützt V2: Das
  Grundprodukt muss den Knoten St. Pölten nicht tragen, wenn REX51 und Express ihn bedienen – es
  muss dort nur halten.

## 3. Varianten

Gemeinsamer Rahmen für alle Varianten: zwei Ebenen wie in der Idee.

- **Grundprodukt:** 30′-Takt, Halte Wien, St. Pölten (je nach Variante), Amstetten, Linz, Wels,
  Attnang, Vöcklabruck, Salzburg; St. Valentin, Tullnerfeld und Neumarkt-Köstendorf übernimmt der
  Regionalverkehr (CJX/REX).
- **Express-Ebene:** national (Wien – Tirol/Vorarlberg) und international (Budapest – München,
  Wien – Deutschland), getrennt geführt.

### V0: heute

Drei Produkte, RJX vereinigt. Wels – Salzburg: 4 Fernverkehrstrassen pro Stunde und Richtung (RJX 1,
WB 2, IC 1).

### V1: Idee aus dem Herbst 2026

Grundprodukt mit WESTbahn-Lage Wien – Amstetten und IC-Lage Amstetten – Salzburg, ohne Halt in
St. Pölten; Express ohne Knotenbedienung.

- **Plus:** robust, Knoten Wels/Attnang bedient, Trassen frei für internationale Züge.
- **Minus:** St. Pölten verliert den direkten Fernverkehr nach Linz/Salzburg im Grundtakt und seinen
  :00-Knoten, falls der Express dort nicht hält. Die WESTbahn verliert ihr Produkt oder muss es in fremde
  Lagen legen.

### V2: Halt ja, Knoten nein in St. Pölten

Wie V1, aber das Grundprodukt **hält** in St. Pölten, außerhalb der Knotenminute (etwa :36/:06 wie
die WESTbahn heute). Den Knoten St. Pölten :00 bedient weiter der nationale Express (wie der RJX
heute), :30 der CJX/REX.

- **Kosten:** etwa 2–3′ mehr Fahrzeit im Grundprodukt.
- **Gewinn:** St. Pölten behält zwei Grundprodukt-Züge pro Stunde nach Linz und Salzburg plus den
  stündlichen Express im Knoten. Gegenüber heute fehlt nur der IC zur :30 – und den ersetzt der
  Regionalverkehr im Knoten.
- Der Express hält in St. Pölten wie heute. Das kostet 3–4′ auf dem Abschnitt mit der meisten
  Kapazität und ist der Preis für die Mehrheit in Niederösterreich.

### V3: Systemtrassen statt Betreiberprodukte

Das Grundprodukt wird als **Bündel von Systemtrassen** definiert (2 pro Stunde und Richtung, feste
Knotenlage), nicht als Produkt eines Betreibers. Wer darauf fährt, ist eine zweite Frage:

- **V3a, WESTbahn fährt beide Trassen:** Ihre heutigen Lagen verschieben sich um wenige Minuten in
  die Knoten. Der ÖBB-IC Wien – Salzburg entfällt, ÖBB übernimmt die Express-Ebene und den
  Regionalverkehr. Die WESTbahn gewinnt (Knotenlage, Anschlüsse), ÖBB gibt ein Produkt ab.
- **V3b, je eine Trasse pro Betreiber:** 30′-Takt aus zwei Betreibern (WESTbahn zur vollen, ÖBB zur
  halben Stunde oder umgekehrt). Für die Fahrgäste ist das nur ein Takt, wenn Fahrkarten gegenseitig
  gelten und Anschlüsse in beide Richtungen garantiert sind. Ohne Tarifintegration ist ein
  ITF-Knoten für die Hälfte der Fahrgäste nichts wert.
- **V3c, Bestellung:** Der Bund bestellt das Grundprodukt (Verkehrsdienstevertrag) und vergibt es im
  Wettbewerb; Tarifanerkennung ist Teil des Vertrags. Heute ist Wien – Salzburg nicht bestellt
  (§ 2.6); der nächste Anlass ist der Fahrplanwechsel 2029/30.

Welche Unterform rechtlich und politisch geht, ist keine Fahrplanfrage. Der Fahrplan ist bei allen
dreien derselbe, und darum taugt V3 als Verhandlungsbasis: Die Knotenlage wird festgelegt, bevor
über Betreiber gesprochen wird.

### V4: Express entkoppeln, als Paket führen

Der nationale und der internationale RJX fahren nicht mehr vereinigt, sondern **als Paket**
hintereinander, 3–4′ Abstand, mit gleichem Haltemuster zwischen Wien und Salzburg:

- national: Wien Hbf :30 → St. Pölten :00 → Linz → Salzburg :55 → Tirol/Vorarlberg (Knotenlage wie
  heute);
- international: 3–4′ davor oder dahinter, ohne Halt in St. Pölten falls gewünscht, Salzburg weiter
  nach München.

Zwei gleich schnelle Züge im kurzen Abstand belegen auf einer zweigleisigen Strecke kaum mehr
Kapazität als einer, weil keine Geschwindigkeitsschere dazwischen liegt. Eine Verspätung aus Ungarn
trifft dann nur den internationalen Zug; der nationale fährt pünktlich ab, der internationale fällt
im Zweifel hinter das Paket zurück und nicht in den nächsten Takt.

### V5: Kombination (Vorschlag)

**V2 + V3 + V4:**

| Ebene                 | Trassen/h je Richtung                           | St. Pölten        | Knoten                                 |
| --------------------- | ----------------------------------------------- | ----------------- | -------------------------------------- |
| Grundprodukt (30′)    | 2                                               | Halt, kein Knoten | Wels :45, Attnang :00, Salzburg (≈)    |
| Express national      | 1                                               | Halt, Knoten :00  | Wien :30, St. Pölten :00, Salzburg :00 |
| Express international | 1 (Paket mit national)                          | optional          | keine                                  |
| ICE Wien – Passau     | ¾–1 (nur bis Wels)                              | wie heute         | –                                      |
| CJX/REX               | wie heute + St. Valentin, Tullnerfeld, Neumarkt | Knoten :30        | St. Pölten :30, Linz                   |

Wels – Salzburg: 2 + 1 + 1 = **4 Fernverkehrstrassen pro Stunde, wie heute.** Aus WB 2 + IC 1 werden
2 Trassen; die frei werdende nimmt der entkoppelte internationale Express. Weil die beiden Expresse als
Paket fahren, bleibt Platz für eine weitere schnelle Trasse (New Entrants), wenn man sie ebenfalls
ans Paket hängt.

## 4. Vergleich

| Kriterium                              | V0 heute         | V1 Idee      | V5 Kombination                     |
| -------------------------------------- | ---------------- | ------------ | ---------------------------------- |
| Fernverkehr mit Halt St. Pölten pro h  | ≈ 4¾             | 0–1          | ≈ 3¾ (2 Grund, 1 Express, ICE)     |
| Knoten St. Pölten :00 / :30            | RJX / IC         | – / CJX      | Express / CJX                      |
| Knoten Wels, Attnang                   | IC               | Grundprodukt | Grundprodukt                       |
| Knoten Salzburg :00                    | RJX              | (Express)    | Express national                   |
| national und international verschränkt | ja (vereinigt)   | nein         | nein (Paket)                       |
| FV-Trassen/h Wels – Salzburg           | 4                | 3–4          | 4                                  |
| Rolle der WESTbahn                     | eigenes Produkt  | unklar       | Betreiber im Grundprodukt (V3)     |
| Fahrzeit Grundprodukt Wien – Salzburg  | WB 2:30, IC 2:52 | ≈ 2:35–2:45  | ≈ 2:35–2:45 (+2–3′ für St. Pölten) |

Die Fahrzeiten der Varianten sind Skizzen (§ Grundlagen).

**Was V5 kostet:**

- ÖBB gibt den IC Wien – Salzburg ab oder teilt ihn mit der WESTbahn.
- St. Valentin, Tullnerfeld und Neumarkt-Köstendorf verlieren den direkten IC-Halt und bekommen
  dafür Regionalverkehr.
- Das Grundprodukt bindet in Salzburg nicht im :00-Knoten nach Westen durch, denn dafür fehlen auch
  hier rund 7 Minuten (§ 2.3). Durchbindung nach Tirol wäre mit Wartezeit in Salzburg möglich, sonst
  macht das der nationale Express.

## 5. Die fehlenden Minuten

Alle Varianten stoßen auf dieselbe Rechnung: Ein Grundprodukt mit WESTbahn-Haltemuster braucht von
St. Pölten bis Salzburg 2:02, für die Knoten St. Pölten :00 und Salzburg :00 wären es höchstens
1:55. Woher 7 Minuten kommen könnten, ist zu prüfen:

- Reserven: Wie viel der heutigen WESTbahn-Fahrzeit ist Zuschlag? Die zugx-Fahrdynamik (Buchfahrplan)
  kann die technische Fahrzeit für einen KISS-ähnlichen Zug rechnen.
- Halte: Vöcklabruck dem Regionalverkehr überlassen (≈ 2–3′)?
- Infrastruktur: Die Neubaustrecke Linz – Wels (laut Oberösterreichs Vorinformation ab Fahrplan 2032)
  verkürzt Linz – Wels. Auf Attnang – Salzburg (90–160 km/h) liegt weiteres Potenzial. Geplant ist dort
  eine Neubaustrecke Köstendorf – Salzburg; wie viele Minuten sie bringt, ist nachzulesen.

Wenn die 7 Minuten da sind, kann das Grundprodukt St. Pölten :00/:30 **und** Salzburg :00/:30 bedienen,
und der Konflikt zwischen V1 und St. Pölten löst sich auf. Das ist der stärkste Hebel und gehört
zuerst geprüft.

## 6. Nächste Schritte mit zugx

1. **Technische Fahrzeit** für das Grundprodukt (KISS, 200 km/h, Halte wie WESTbahn) St. Pölten –
   Salzburg mit der Fahrdynamik aus dem Buchfahrplan rechnen: Sind 1:55 möglich?
2. **Bildfahrplan** Linz – Salzburg für 2027-10-12: das Express-Paket (V4) und die frei werdende Trasse
   mit der Trassensuche einzeichnen; Güterverkehr fehlt im GTFS und muss als Annahme dazu.
3. **Netzgrafik-Editor:** V0 und V5 als NGE-JSON exportieren, damit man die Knoten nebeneinander
   diskutieren kann.
4. **Pünktlichkeit je Abschnitt** statt am Endpunkt (braucht Istzeiten an Zwischenpunkten).
5. Die Salzburger S-Bahn in der Abschnittszählung nachtragen.
