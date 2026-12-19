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

**Netzgrafiken** der Varianten im [Netzgrafik-Editor](https://github.com/OpenRailAssociation/netzgrafik-editor-frontend)
(öffnet im Browser; die Daten stecken im Link, es wird nichts hochgeladen). Nur Fernverkehr, Mittagsstunde,
Wien – Salzburg. V0 sind Plandaten, die anderen sind Skizzen mit Minuten aus diesem Dokument. V3 hat
denselben Fahrplan wie V2 bzw. V5 und darum keine eigene Grafik. Erzeugt mit `scripts/weststrecke/nge.ts`.

<!-- nge:begin -->

- [V0: heute](https://openrailassociation.github.io/netzgrafik-editor-frontend/#netzgrafik=7Zzbctu4GYBfhcPe7E7lhAB4ku8c21m7G2c9sRun2fHsQBIkoaZJl4SS2BnP9B32FfYZ9qp3eZM-SQFSFEXipwTZtOPO2L4iCODH4cN_IqmvdpyMWGZv__rV5iN72-nZAyZSzgbZ1Sy-EG_pJbO37ZNXds8ez6KovKbRzWCWTqyDwVjeuUoyLngSf8g7KK_-Mb9Kher_vGeLlMbFrXnBMIljNlwqSFmWzNIhO5RDQbItS9MkvqCxYLEscJZbnHI1Ei_vlcfpLN6lgk2S9PqARoLdMJ63-WovLg-P36vraXltb5OenP1vqsDeHtMoY7e9qvpOozJeVfnVJpV3G5XRqsp7m1T-ezwsFoHfsFGjobPUUKQzdisbZteXl3K3r3e-cLkBsdzfnv2ZpjGPJ4vriA5YdDjKN-i2V1CCYEp2TuuU7AgR03iydTwbTqeMX9ZJ8RDujBX8zMpTZQXDrJzt11k5Y1GmaxPkYLczSMgzJE8VEgJD8uZjHZI3PL55uZfEdAag4hG_M1TcZ1SeKipui-05atiey0wwofahRgl23LAzSrxnSp4qJV6LH3vc8GPFC-v4259yCLGuUbDnd-fN-s-sPFVW_BYP5awR9JxxSckZy8SATuNp0qCFOEHdn91CfXwPYIJnYJ4qMEELMAcQMJpa0UC5HyfhMydPjpPzarlPqo1bZFiKzXubjMqDXhQcSwQOixqCphMmyhpeWVDWQGWTk_nIirGW1ZqlRd09dkVTMUuZmrHIscBhjkrGhjPBP7GClUB5SFEyvKhWruhgJ035JxpVzQkGmoeK7nrzYlSAfAK1dwncXhPvBdDog0BrntJPLCpuL2beB9qqwqJpvvPylNPhhdzo0emde4hnlwOW_jI-EclVlm9cCcZ8p5ePskLjig35mA9P6_i8Ttm_ZiweXqtqTQBreZk6W16TLdxky22yRUzZypd3BVwetEBB0DeEC4FsIGO2XLAD3NKBJh47UHPHMYILEl1JNoELko6d1XA5DwsXbsLlNuFym3CRJlyeDtcco03pMt2fFro2owOQj0Dl09eVD4yX64LyXSO8oLZVUxO8jHp4XLxIEy_SxMtv4oWbeAWd4eX64P74psrLA-nw7mUZg9DYMkJ2PSSaXYfoQpBRR3gDusx6eFy63CZduElX2KQLNenqG9O1xu0y3Z42t2sTNiDxkOoMAt20wXAhUPN6RpaxA7ig2SPyXeHymnChJlxI8-mdJl2oK6fedH9a6NqMDkA-aBixqWH0wJigr9MNsOFCbd0mG6voMuvhcenym3T5Gl2aV69HjJ259WDIiE11lweGjH3zkBFDljX0WyyrrjshzyfwzPwuyCeoXAITvws6G9XRMIoZUcd4BU28tJgRaX69FjQic8d-jfYi0CIHnqnjhUH14Zsbx43CTh1vw5gXxAsaOt5Ee2HocOHNHK-u8QrXRo1I8-u1sBEBjv2dbCNo20JT0wgaVtfcMoJsh0hjuy0lAcaMzv9RzNg1XP0mXFrMiDS3XgsaEeDX3800ggYidEx1F2ibQqTvb6ttNM1ZtdhGSHmFyEh5mbnlKx17aPbo-_KFtGS9FjZizbPX4kbclWdvmrRqS0qAxqmv7-9Gnn14P8-eGHn2TyMp0TleWr5eCxyx5tprgSM2du3XpSVA_UM0_dOCF-i4hS3GDdJe0A4FbktooGsvMKkSGOW8wGysu4l1NOvhcT17pGXstUeNWHPttcgRA679HR8IGT6v2yDt1XfMPXsCWkfjtBf4vC90jKwj-KCUbKK-CDR7siYxget84a750lL2-uNGzbfXQkdsnrRfFzqC5hGZmkfwYXjo6wqkDTDQ-3NNvXtT7ft0Q8fO-dKS9lrsiDX3XosdsbF7v848gpknomWe2jJfIB0bPBECM2fI1Dwa031n5dO5-kIPjJeWtteiR6I591r0SLpy7k3NU5t1BJsj8-QEAv23vqn6gh9oh0bqyyz0e-jgsXO-tMS9FjwSzbvXgkfSlXcPP9HW_fO24BFMnPfNkxOQcQ7CeyVWQyB2fZjcRAcPHTvHS0vca8Ej0bx7LXgkxt79HTKrfePXcQzzsu1wgXQRU7pciK6-a0QX2Nbd5E1Csx4e2bfX8vZa7Eg0316LHUlnvj14AgM9edT2uhfo_ehPLR_VOga-kXUEw5oKbRPvyyj8XO19ka4B03L3WvBINOdef1m1K-cetI6B_2jWEUyOBoHpC1-mmdmHeVnVqIfV1rFrvLCWudffVtWcey12dLty7g33py103AiOe7zn35ZaNQ09ITiguBd7m-Bl1MMj4bX0ZUftk464-OLHd16GvmPLAc-_splLGy93S6o-1GR261WXPiRBUtqIp8XIZO9pMotHv4mUX9lLb_zPRTeEkoZQbCrUXS8UtwnFd50pWS-UtAlFdxWKVwg9r4Cp9lnpOXpFh1zIE4-XVgMoJWCpC5Z6YKkPlgZgaVgvlaOXeomOqKDqHNGYRteCD7MTJkSB8lc7SfmEx3sskyVUrcDyzer7sWMmG6tevdvbamHni8rrvxyTpCOWFqdrKjXo_Cu4d3_7YC_27h3l0T-ZsD5cyeXN1E4mUZK-Y2N5b39XfT5Hh9Nyy2RZ7bM0OSse80sanc7SmObbNXeWe_nP2BwwOvpMr5UKmH9btih7K-dXFmfFzOZ3llYRLaaA6lM43N2vpnAYC5buypXe__IUJ4EXk8DNSQBzqA_-cNXgdx586GQxdFIfev4lblz-cMjJqfoAtzHyd99n5Ev2oDQdrYdioaWK3GMyHmdMaMcFedVcP7H0gk1TYX3iLBUsysS3_8SjiA-nsk7EY3ZMhdzIuFgD2VInuS5XuUUtcrEDyOWXFnasIx7P1Bfyp_RCQIJlU52-umDSLphAgqc0GqyeLXFsnZu6UL9dqA8JXS3QrwS6bdu6Yn0RuMA3nxmvxFo_TFhKR-xHcHuXltkzGYCvj-CvBkOYxesGcQ5aWCNjELzELjCGWcyk6WHZcJp--yPOKRvRa9V5rqlyb1R9-PyZsYuROnm_oh7ukZ7b83p-LzgHRppLAs_D8ngO3n-ElmSWWgd0diXmJVn-bTA0pq9y9ZNLlQxRHmci0cCOElqU9stShFzndrPxq5GBp2p5-GpcavsYNImle2sWE5L_cf_w9Gz_8GQ_3--YiZtJSsf8Ylcp3WqncU0Nv_3l3dHOm1I1y4K_BL76L0teJ8NZpoqd_K8sPpLqZaSK93bVf6XaIzq_Ue9mj6YXR1JFt99ZCKr3WN5eCKyPo7ytC1ZrkG-BxHQnUrSL6WUZZoxlHHHC8-FEbCwOaDySW6fOJXsdJVR5Vafsi6g5kl_yxnLxt4h6SPKZj8RUHlkVlE4Zn0yFokf2zkWUWz3pp2VC-qoXzHrvbFtTJmcghy1kv_L2cSRlUqWjsYODLeRsIWz98Eqaya2fTl-fWHLg1lEy4BEX3_4QmWRkoA48-7EnlbsQdJJlQtpE9sKS3ppVRDGWrCVPJZ-IF5Z0gKz81wz---_frWOaZXRmxfKQDHhmqR9lsibK0A6nEpMXdhHOTXIru1ty8Dr_m494UbpY_ubn8_l1bcHykoU7mV_9JEVczeOOvKCAsAzplo9P2brw5DZqTZZbb9rYrRrnToxZ4_PlirVViMvfrVH7nY7sWgcqjwEEaT-X-tluFzfm0leS_BcBQ3FVBQRyT27_Bw)
- [V1: Idee aus dem Herbst 2026](https://openrailassociation.github.io/netzgrafik-editor-frontend/#netzgrafik=7ZtRb-O4EYD_iqC-tKg3J1GSZQfoQ87JXtzb5IJNutnuITgwFm2zlilXopJNggD9Mf0FfejTve0_6S8pKVm2JI4c6lYbpEWSJ404HJLzcTikqQeTRQFJzP2fH0wamPtWz7wmPKbkOlmlbMFP8ZKY--b592bPnKZhWDzj8P46jWfG8fVUvFlFCeU0Yh-zCoqnv66fYi7rv-qZPMYsf7UWTCLGyKQkiEkSpfGEjEVTbKFL4jhiC8w4YUJglTUuqGyJl9VKWZyyEeZkFsV3xzjk5J7QTOfB3DyOzz7I53nxbO47PdH7X6TA3J_iMCGPvW3xg1phtKvw920Kj2qF7V2FD9sU_gub5INA70lQU7RKijxOyaNQTO6WS-Htu4PPVDiACf_2zFscM8pmm-cQX5NwHGQOeuzllNgwJQcXVUoOOGeYzd6cpZP5nNBllRTPRp2xgl5ZeamsIJiVy6MqK5ckTNRoYlvI7QwS5xWSlwqJA0Py7lMVkneU3X93GDGcAqh4Tr8zVNxXVF4qKm7D2nNSW3uWCSdc-qFCCbLcQWeUeK-UvFRKvIY89qyWx_I94-zLv0UTmBpRkNfvLpvtv7LyUlnpN2Qol7VNzyUVlFyShF_jOZtHNVocy6_ms2_sIfoKYPxXYF4qMH4DMMcQMEpYUUD5Ok4Gr5y8OE6utsN9vnXc5oQld95pFBQrQy44EwiM8xIcxzPCixJeIShK2IXK-bpleVuLYnVpXvaQrHDM05jIHvMMC9vOUEnIJOX0huSs-I6QhtFksR25vIKDOKY3ONyqu0NAfTAY1tXzVgH2kQdV0PfgChT7DqTue6p6jG9ImL_emHYBXSnMVTPXi2mOJwvh6eDiN9fA0uU1iX-anvNolWSeK8hYu7o8lyUbKzKhUzq5qPLzNiZ_Twmb3MlidQIrBzNVuLw6XKgOl1uHy-kILl3vNMDVjg3AvgXpu5YmW5C2P1C1ITCgliOvDVpaNdTQsr4tWqiOlltHy62j5dTR8rqKW6BzdMOWB4YtRz9sOQiqQB5naqGFBpC6NdBiy4fI8NuwpVXD87Ll1Nly6mz162yhOlt-V2ELjBu2MvMb4NJVb4TL7kNwD_uacLnQqjTYLku74LIhXbvNmqhXw_PC5dbhQnW4BnW47Dpcw47gciHnDpDi3Aa4wOH1h6pzG-HSC5wNbGkHTogMByLDacOWVg3Py5ZXZ8uus2Ur2bxVh8vuKp3XzHga4NLNeNoFLufrAtdAK3CBum6bwKVXw_Mm8_06XL4Cl5LNq1vFrtJ5MGvxXSVraVoXwZzJb8iZoNAJwt0Q-tTQBcLpq3BCGRPUczRok3Np1bCbLrtjuvw6XcpW0VYSemWvaHeV0ev6p-kkog0cEFzQ2jJAjiZdNpRT-0Nfiy5oTUZ2G7q0ati9MHZN1-DJ3aKtpPTKdtHuKqfX9U8TXa3ogGInuDJbumcRLqiO9A4joLajNnmXXg3Pi9ewjpeyYbSVpF7ZMdqdZfXg2oaUta0pqwdX1qF6HtCEFxg7B7qJlwcGT0dvxwj1fHsQopPVa9XwvHTZyhm9smVESlqv7BlRV2m9roMa8GpFh65539fNvMAdr6uVeP2f0qUc0iubRqTk9cqmEXWV12v6p-kstRUcX_ETVNPSqPsTFLTngxY2t83SqFfDM-OlHNQr20akJPbKthEBiX02lu1zL2iMfEdJnppyL_CwHOkvjt_iPNXva62ODsS20ya1B3fNzhPxq7ZxRF0DppzWqz8yKrm9snNEXeX24JGq33-2I1UP5NvX3TqCO5PB_9DOsXO8lPN6ZeuIlNxe2TqirnJ7Tf80LY-t4PiKU7emGxK6v1S-2J-xO8OrdCenchmH5Xe1TNHU9c2otdlpuUK01ZbdGJWKWpXLP46wE9A4b5OoN45SFvzCY7oyS5c0YKNWzaija9R-2ihqMmr_VqNoh9HSHbXtYMtgg1d4QrmYdqjUMEDqgFIXlHqgtA9KfVA6qEpF60VwwAHmWMKMGQ7vOJ0k54TznKcHM4rpjLJDkggJliNQfrm9fndGhLKs1Xt8VO7g0eqHd1EckDhHfC7C2PoS4fs_fzQ3vnuPafg3wo2PKzG8ifRkFEbxezIV745G8vYhnswLlwlZ5Vaf6BVldInDizRmOHPXRXF6Kr8CPCY4uMV3ch6ur-ZtZKeif4U4yXu2flMaRXvTBbvahfHoaNuFMeMkHomRPvr8EjuBNp1A9U4Afag2fryr8Qffruml0FZEwUa0NnM9P7yPptOEcAU629t29obECzKPuXFDScxJmPAvv7IgpJO5KBNSRs4wF8PB8jEQmioPVbvy7KTBLrIAu3RpIMs4oSyV1_Qv8IJDhoWq6sOqYafZsAMZnuPwendvna1Rp8Fov9loHzK622B_a9BtcuuO8bXBAb6_JXRr1vj9jMQ4IH8A3VsaZk-nAX21BX_UaELKnmrEFbhOaYVU_zvkAm1IGREBnCSTefzlnyyjLMB3svJsvmeJlbx9fUvIIpAz72e7h3pOz-15vX7PvwJamlkC50O5PccfPkFDksbGMU5XfC1JsgvKUJsexOhHS4GgHGweyQNpSxrNpcNCatuu9diu_bJl4KwqN1-2S7qPQJ0ovXtiMCH7n47GF5dH4_OjzN-M8PtZjKd0MZJBd-tpVAnDpz-9Pzl4V4RmIfid35f_heRtNEkTKbayv0J8IsJLIMWHI_m_De0hXr-oVnOI48WJCNHNbzaGqjUWrzcGq-0oXquG5RhkLhCYHoSSdj5fFhnzVKTE5zRrTkim_BizQLhOzkvyNoywzE0uyGdeScc-Z8pi8N848qLFLQ34XExZ-XvTnNDZnEt6RO2UhyT7RjfhCRcZ34IYH-x9YxwQYuA0MQKyNI5JLIKliNRIjgMXpuT3VQt6f0_2jPHI-JPxg5iqwSqOgnTBDcf6zz_-ZURzRgy5RBqlL7F6xo8s4tm3NmFi7LuemJmBsf6Y3Ni3rD1jnTvk-nnpaxJQwkTc2DNORQjhxozMRB3n8uOI_DMHIVnFX36d8j0z37fMsjV4VFDyNvtbN34j3TinfsM_e64MZybZpGzZ0w_CxGq9gcgEOaLF3qU8uQrtPFtqpe2UtbWVr8oFKx1hxddxAiKxtzMrFcg9N7Ct-LEIwGazuSkV_hWA53l1_rTNm8WwPv4X)
- [V2: Halt ja, Knoten nein in St. Pölten](https://openrailassociation.github.io/netzgrafik-editor-frontend/#netzgrafik=7ZxBc9u4FYD_Coe9tFPFIUFSlDzTg1d21u7GXk_sxml2MjuwCElYUaBKgnZsj2f6T3rpL-ihp735n_SXFCBFiSQeZTBmPD44yYWPAB6A9-HhPQjMncmigCTm7i93Jg3MXatnXhIeU3KZLFM25yd4Qcxd8-wHs2dO0jAsnnF4e5nGU-PwciLeLKOEchqxT1kDxdPfV08xl-1_6Zk8xix_tRKMI8bIuCSISRKl8Zgcia7Yoi6J44jNMeOECYFVrnFOZU-8rFXK4pSNMCfTKL45xCEnt4Rmde7M9ePR6Uf5PCuezV2nJ0b_qxSYuxMcJuS-tym-VyuMthX-oU3hUa2wva3wfpvCf2PjfBLoLQlqFa1SRR6n5F5UTG4WC2Htm72vVBiACfv2zGscM8qm6-cQX5LwKMgMdN_LKbFhSvbOq5Tscc4wm745TcezGaGLKimejTpjBb2y8lJZQTArFwdVVi5ImKjexLaQ2xkkziskLxUSB4bk_ecqJO8pu327HzGcAqh4Tr8zVNxXVF4qKm7D3nNc23sWCSdc2qFCCbLcQWeUeK-UvFRKvIY49rQWx_Id4_Thv6ILTPUoyOt3F832X1l5qaz0GyKUi1rSc0EFJRck4Zd4xmZRjRbH8qvx7Bt7iJ4AjP8KzEsFxm8A5hACRnErCihP42TwysmL4-TLZrrPNoZbn7DkxjuJgmJnyAWnAoGjvATH8ZTwooRXCIoSdlHlbNWzvK9Fsbo0L7tPljjmaUzkiHmGxSAjJSHjlNMrkqPiIyENo_F8M3F5_b04plc43NT2EFB9IGGuVs87BahHfaiBfh9uQNHvuFD3PVepHuMrEuavt6pGa82Z5cUqx-O5MHRw_s0tsHRxSeKfJ2c8WiaZ4QowVpYuL2WJxpKM6YSOz6v4vIvJP1LCxjeyWB3AyrlMlS2vzhaqs-XW2XI6YsuB5sf3FOM2wIUg4w76qnGb4LKg-q6lyRZU2x-otSEwoJ4jtw1aWi3U0LK-L1qojpZbR8uto-XU0fI6QssGjWPruq0hRIYz1CbLAf2e3eD3VLIhrzuwFK8LsuVDZPht2NJq4XnZcupsOXW2-nW2UJ0tvyu3BfoNW1n5DXDpVm-Eywbd5lB3T3RBt4m09kQbqmu3cVx6LTwvXG4dLlSHa1CHy67DNewILhcMeJDunghOrz_U3xM1HWcDW9qOEyLDgchw2rCl1cLzsuXV2bLrbNlKMG_V4bK7iuY1I54GuHQjnnaOy3ma4xpoOS6wrtvGcem18LzBfL8Ol6_ApUTzaqbYVTgPRi2-q5srwjGTr58rQqt_4Dq6rguKenzf14q5ILeHhm1iLq0WttNld0yXX6dLSRVtJaBXckVbO6LPJngLXuDe4vvK3tK0M4J0NGxs0MYMNoB0d0YEul5LL12EVG806-AFaUdWq52xa7wGj6aLthLTK_miDQT1K5Da8qVroQa-2vEB7Y6gAxqqDqj7sP5lnEd0DdiwDpiSM9pKXK8kjTYQ2H8jYE8N7T2QD-9J-6M_0N4fwTMJR-tMwoa29s1piE5or9XC8_JlK-f0St6IlNheSRwRENs3APZI_KVroab4qw0ekHowPfB1j1Nt0P16WhtkB3x1kDp2zpdyVq_kjkgJ75XcEXUV3usaqOlMtRUegH5we0S626MHZgdDFW8o9YPqum1OJvRaeGa8lPN6JXtESnyvZI8IiO-_zX2BS9B3FAs1xV-g91N_qXzWY1Uf-DUKwMOBYkenTYAPJs_OI_tjLX9EXQOmHNqrvzUqEb6SQKKuju3B8MtXf0r-XieroAfyfd34C3R_A73jiafnj1otbPdfneOlHNsrCSRS4nslgURdHdxr2qdpd2wFxxMO35ouSuj-YAnBASUmyGuDl1YLz4RX6WZO5UoOy29smaKrq_tRK7WTcoNoU1sOY1QqalWuADlCT0DjvE-i3ThKWfArj-nSLN3VWCntW28Hfaum2qqpdnRV24-rRk3jtb9VKdqitHRfbTPl0uXgJR5TLhYfKnUMkDqg1AWlHijtg1IflA6qUtF74SJwgDmWSGOGwxtOx8kZ4Tyn6s6MYjqlbJ8kQoLlDJRfbq7inRJRWbbq3d8r9_Fo9SO8KA5InIM-E85sdaHww18_mWvbfcA0_I1w49NSTG8iLRmFUfyBTMS7g5G8iYjHs8JkQla54SdGRRld4PA8jRnOzLWKW3vZF4GHBAfX-EauxtU1vbXsRIyvECf5yFZvSrNor4dgV4dwNDrYDOGIcRKPxEwffH2Jg0DrQaD6IIAxVDt_tK3ze9-v6yUHV_jCRrTWaz0_f4omk4RwBTrb2wz2isRzMou5cUVJzEmY8IffWRDS8UyUCSkjp5iL6WD5HIiaKg9VvfIMpUEvsgC9dGEgyzimLJVX9s_xnEOKRVXVhlXFTrNiB1I8w-Hl9tE6G6VOg9J-s9I-pHS7wv5Godtk1i3za4MTfHtN6Eat8ccpiXFA_gSatzTNnk4H-moP_qzRhZQ91okv4D6l5VL9t8gF-pAyIhw4Scaz-OHfLKMswDey8Wy9Z-GVvIl9Tcg8kCvvF7uHek7P7Xm9fs__AvQ00wSuh3J_Dj9-hqYkjY1DnC75SpJkl5WhPt2J2Y8W8vqlDKEigQaypNJcOiyktu1a9-36L3sGrqpy92W_pPkINIjSu0cmE9L_-eDo_OLg6Owgszcj_HYa4wmdj6TT3VgaVdzwyc8fjvfeF65ZCP7g9-XfQvIuGqeJFFvZn0J8LNxLIMX7I_l349pDvHpRbWYfx_Nj4aKb36wVVVssXq8VVvtRvFYVyznITCAw3Qsl7Xy2KOLmiQiMz2jWnZBM-CFmgTCdXJfkXRhhGZuck6-8Eo59zSqLyX_jyFsX1zTgM7Fk5f2RGaHTGZf0iNYpD0n2vW7CEy4ivjkxPqJdQ-5txm-4Z_zEIuma5foxxL_SF1ZiUFxolZ9dzentLdkxjkbGX4wfxaoNlnEUpHNuONb__vkfY0F53mD5-6xdx30rsDZw-vAvEkt_bAQkWelLdoxVDGFcU2LMiJhPuVmselNpx7LE8g6M9f9hIAQ7xolwNdyYkqksLT-oyD-NEJJl_PD7hO-YeZYzzfbqUUHTu-zPamRr6dqI9a8CsufKtGeSdWiXPf0oVCxX6UYmyFEuMp3yIixq51FVq9pOubZ25S_lgpWBsOKLOgGbyATNSgMyQwfSj58KR202q5tQYTWxEPL4O3_axNdiWu__Dw)
- [V4: Express als Paket](https://openrailassociation.github.io/netzgrafik-editor-frontend/#netzgrafik=7Vzdctu4FX4VjXqzO1WyBMA_-c7rOLW7SdYTu3GaHc8OLUEWK5p0KciJnfFMH2afoBe92ru8SZ-kAClKIs-hdGjTXnXGyZVAAgc_H8_5vgMYX7txMpTT7s4vX7vhsLtj9brnUqWhPJ9ezeKJehdcyu5O9_jHbq87mkVR8TuIbs9n6UXn4Hykn1wl01CFSfwxa6D49ff5r1SZ9s96XZUGcf5oXjBI4lgOVgpSOU1m6UAe6q4wXVemaRJPgljJWBdYqzVOQtMTJ2s1jNNZvBcoeZGkNwdBpOStDLM6X7uLn4dHH8zvcfG7uyN6evS_moLuziiIpvKut3x9t_IyX_fyj01e3qu8zNa9_KrJy3-LB_kkhLdyWKlorVRU6Uze6YrTm8tLvdo3u19CvQCxXt9e93OQxmF8sfgdBecyOhxmC3TXy1HCcJTsnpRRsqtUHMQXL45mg_FYhpdlpDiMt4YV_oyVbcUKx7Fyul_GyqmMptCbMIvbrYFEPINkW0EicJC8-VQGyZswvv3hVRIHMwQqjnBbg4r9DJVthYpdE3veVmLP5VRJZdahhBJu2X5rKHGeUbKtKHFqeOxRhceql52jb__RXYihR-GO2x6bdZ-xsq1YcWsYymlF9JyGGiWncqrOg3E8TipoEZZX5rMvWJ8_ADDeM2C2FTBeDWAOMMAAtwKA8jCc-M842TqcnC2n-3i5cIsMS75475Jh8aHnBUcaAof5GypIL6Qq3nCKguINVlQ5nvcs72vxWrU0f_eVvApSNUulGbHKYMH9DCpTOZip8FrmWPEMQ4qSwWQ5c3kDu2kaXgfRsrrgSHXfoLtcPe8VYl9g9W2B1wfmHQ_rveeB6mlwLaP88WLkfaSuKcyrZiuvv_JgMNELPTy5dwvx7PJcpj-PjlVyNc0WrgDGfKVXP2UDjSs5CEfh4KQMn9ep_OdMxoMb81oVgKW8TBlbThVbvIotu4otQcVWNr1rwOVgE-R5fSK4GIoNRsaWjTbAaxoA5rmFVbcsErgw00vLFHBh1rm1HlzW44KLV8FlV8FlV8ElquByILjmMGqKLur61KCrGToQ-wx1Pn3ofHB42TZq3ybBC6u7rEqBF6mFp4WXqMJLVOHlVuHFq_DyWoOX7aLr41Kdl4Oiw3lQZPR8cmTE4rovQFzH0MWwoM54A3TRWnhadNlVdPEquvwqulgVXX0yujbQLury1NGuJtjAzGOu0_NgaMPBxVDP65AiYwvgwkbPxB8KLqcKLlYFFwOc3qqii7VF6qnrU4OuZuhA7KOBkVMDo4Nqgj5EN4ING6trV7GxDl20Fp4WXe5GwcgAq4eKEaH192VeGHnwbEBdavCFak7fhbGp1n1husIXQFc0AZjnkQC2HaqRtQwwrwowoBoZYPZANrL2qL2DkicPkKc6B4Y5IF_UOCCMe6ENMKoHYxh19PqAOm6vcmwbYP5G5cgAtwfSkbVH7qkrVMe_GuEDs4-6ICTG1WhHNMBzEgHbDu3YNsD6VYAB7cgAvQfikdH5_Ub1iCZGOUiM1qlHzAt4fXpygpp6qwuRaHJCkJIT2yEf2wYYA1l7oB85oPhAQHKE4t83RhKXqC5GNgIINT_iuTDI4QhDsys2KURuh4RsHWAgdQ80JAcsH2hI3h7LJ65QXXq1ETyo-S9OjpCoRPAhvLdWRLaOL5C9dwG-AMkHKpIjJP9-m0PoxiOnZsAcNL726RuPHJMYvluTn4UMEJXADi17j30ay8QyhYFh_HOZYCFpSN42vkD6Hm49Ao4PRCSnc_wNSTCBOiCH6r84moVy6TnWRruX9w_PGDqwrvMm_otjXxdvRsBaxxdI4AMNyQHFBxqSIxT_XjlWNEfqU1OsqH6z6RlWFNw-o5IvVMH51v_R3mPr6AIZfCAgBaD3QEAKcgZ_Y4oVXWCLnKBAF5jBBa4Nj9TDDzXhEaVfjOS-aOR8Lb3HRs_-YICBJD7QjwLQe6AfBflszgb3RT39UJefQMNTn64e0S0i_2FbRIKUwd-O9ETr8AIpfKAeBWD3QD0KMrvftL_9sOQESt18unZE-Ytn16gD6L3QDSqPdHgCPdZjNwmPtBaemNyDBD7YghSA3APxKBByf8-ThcSDnw3OT_QtOrcXaHQkn59AtwB9ixQd0RO3oon7EtjoxYbkBC_jS7SNL5C_B-JRAHIPD662dj5HoOGRUcPjg3e4qdnR9rP32yEe28YXB9l7eHQV0HsgHu22Duig-9u-IO9vo-hocLQQTZ4xangko_vezqd198UeGV4gdw_Uow3IPVCPdlvknhqe6qIjWp3RsxPk8w9NTkb7tM1HkvR7bPHYOr5A7h6IRxuweyAe7bbYPX40GvLzOvGI5s779OQEujnuPyi16iPa9XFyEy1sPbYOL5C6B-LRBuweiEebzO7vkVrtk_-ug5iYrQcXii5BRRe68di3aRuPWF27yeFCWgtPy-05SNwD7WgDbg-0o90at8fPXsHkUd3GNsp-4Mblk0ZHzyVFR1TWLKFNYV8k-bmefdltAwzk7oF4dAC5B-LRaYvcU08-PFZ0JB9vxvFFzcw-ztlVUgvro2Pr8AKZe6AdHUDu4d89tkXuietTJx0bgeMBfzBel1qlSk8MHJju5U4TeJFaeCJ4nS3bLd0NEOdXR_iu1dW9nd_VMDc1Wm1TLBswI9krv7pyHQHTpoZhmndLN50ms3j4q0rDq-7K343P7T6pWb4wWzEqKkY51ai92aioM8rvO1Kx2ahdZ5Td1yhfY_RsCdIltoxvDa6CQai0l-ErS4CUCrTURksdtNRFSz201C-X6t5rXxgMAxWYbzeIg-hGhYPpsVQq_3y-dpM0vAjjV3KqSwIzA6sPB4vLT46krmxade7ulhM7n9SwfO1pkg5lmn_RY-2151e4vP_rx-5i7d4HYfQPqTofr_T0Ts1KJlGSvpcj_Wx_z9z9EgzGxZLpstKdKnpUYRxeBtHJLI2DbLnmBL2X3cF6IIPh5-DGuJ35xSiLsnd6fEXxNB_Z_MnKLLLFEFh5CId7-8shHMZKpnt6pve_bOMg-GIQvDoIZAzlzh-u6_zuo3ddLLouyl3PrpGKi1svj0_M7VGVnr__Y3q-EoOKcFX7USy8VH5aJhmNplKBz4U5y7Fey3Qix6nqXIcyVTKaqm-_x8MoHIz1O1EYy6NA6YWM8znQNSGSy3ZNGr_GLrcQu-Flh1udt2E8M9e7nQQThRnWVSH6yoZFvWGBGR4H0fn60QqrC3FTNurWG3Uxo-sNutZqLMKXdc38MnSCbz_LcGm2892FTIOh_B5d3pVpdigdcGEP_kzowize1IkzNMKSgoH3A7eRPsxiqUOPnA7G6bff4gxlw-DGNJ55qowBm1u7Pks5GZov7xfW4z3Rs3tOz-15Z0hPM0vo97Dan4MPn7ApmaWdg2B2peYl0-xiK6xPX_XsJ5dm896w3MRsU1jGaF7aL0oZs627Zv03PUO_qtXum36Z5ZPYIFaebZhMzP6n_cOT0_3D4_1svWOpbi_SYBRO9ozTXa40L7nhdz-_f7v7pnDNuuBPnmv-FyWvk8Fsaoqt7F9R_Fa7l6EpfrVn_i9dexTMH5SbeRWkk7faRdc_WRgqt1g8Xhgs96N4DA2bOciWQMN0NzJoV-PLQtqMtHY5DrPuRHKkDoJ4qJfOfJfydZQEhlWdyC-qRCS_ZJX15L8QZmPmczhUY_3Jmk3UsQwvxsqgR7ceqiiLepqnTZXmqhPZ-WDvdObco6PVXucomEiDTqVtmAs5J-HtrXzZOQ1lZyz1QHsdzXnTjuZhHdfqfBcaEOSUL4i-74y-_WbQorVmKuNYdez__uvfneskf983FRbvvuy80x7CvHuho8GxuTMvv_1Ol1yl334fqZfdXD9eZCF2rwDB6-zfvIuL0sXcVy9-y36XZisrWXDJ7NdftImruejICnIEFhpy9dspauc0rlFtsVq7aWV7WTljMLTKZ6svlmYhLm5c1QDTAr1basAkThBZ-FPhnLv15kahJkoa_LlayH8t1YBek7v_AQ)
- [V5: Kombination](https://openrailassociation.github.io/netzgrafik-editor-frontend/#netzgrafik=7ZxBc9u4Fce_Coe97E6VLAmQouSZHhzbWXsTZz2xG6fZ8ezAEiShokCVBJPYGc_0m_TST9BDT3vLN-knKUCKEkk8ymDMeHSwfRJI4IF4Pz783xOpLzaPxjSx9377YrOxvef07GsqYkavk2XK5-INWVB7zz5_YffsSRqGxWcS3l6n8dQ6vp7II8soYYJF_H02QPHpb6tPsVDjX_VsEROeH1o1jCLO6ajUENMkSuMRPZFTcWVfGscRnxMuKJcNTrnHBVMz8bNRGY9TfkAEnUbxzTEJBb2lLOvzxV5_PDl7pz7Pis_2Hu7Jq_9dNdh7ExIm9K63OX2_djLadvKLNicf1E52t5182Obkv_JRvgjslo5rHZ1SRxGn9E52TG4WC-ntm_3PTDqAS__27E8k5oxP159Dck3Dk3HmoLteTokLU7J_UaVkXwhO-PTZWTqazShbVEnxXdQZK-iJlV1lBcGsXB5VWbmkYaJHE9dBXmeQ4CdIdhUSDEPy-kMVkteM3_50GHGSAqj4uN8ZKt4TKruKitew95zW9p5FIqhQfqhQghxv0Bkl_hMlu0qJ36Bjz2o6Vjy3zr7-V06B6xEF-f3u1Gz_iZVdZaXfoFAua0nPJZOUXNJEXJMZn0U1WrATVPXsM3eIHgBM8ATMrgITNABzDAGjhRUNlIdxMnjiZOc4udos9_nGcesKS-68N9G42BnyhjOJwEl-hiDxlIriDL9oKM5wiy7nq5nlcy1Oq7fm5x7SJYlFGlN1xSLDYpCRktBRKthHmqMSINkaRqP5ZuHy_vtxzD6ScNPbR0D3gYK52j2fFGAe9aEB-n14AM0-9qDp-57WPSYfaZgf3moarS1nnpd3ORnNpaPHF988Ak8X1zT-dXIuomWSOa4AY-Xp8q2s0FjSEZuw0UUVn5cx_UdK-ehGnVYHsFKXqbLl19lCdba8Olu4I7YwtD6Brzm3AS4EOXfQ153bBJcD9fccQ7ag3sFA7w2BAc0ceW3QMhqhhpbzfdFCdbS8OlpeHS1cR8vvCC0XdI5rGraGEBl4aEwWBuOe2xD3dLKhqDtwtKgLshVAZARt2DIa4XHZwnW2cJ2tfp0tVGcr6CpsgXHD1e78BrhMuzfC5YJhc2i6J3pg2ERGe6IL9XXbBC6zER4XLq8OF6rDNajD5dbhGnYElwcKHmS6J4LLGwzN90TDwNnAlnHghMjAEBm4DVtGIzwuW36dLbfOlquJeacOl9uVmjdUPA1wmSqedoELPyxwDYwCF9jXaxO4zEZ4XDHfr8MVaHBpal7PFLuS86BqCTzTXBHWTIF5rgjd_QMPm4YuSPUEQWCkuaCwh4ZtNJfRCNvpcjumK6jTpaWKribotVzRNVb02QJvwQvcW4JA21uadkaQjoaNDdqYwQGQ6c6IwNDrmKWLkOmNZRO8IOvIabUzdo3X4N500dU0vZYvuoCoX4HUli9TDzXw1Y4PaHcEA9BQD0Ddy_rdqEd0DdiwDpiWM7qarteSRhcQ9t8I2EOlvQ_y4T9ofwwGxvsjWJPARjUJF9raN9UQE2lvNMLj8uVqdXotb0SattcSRwRo-wbA7tFfph5q0l9t8IDMg-lBYFpOdcHw6xttkB3w1UHq2DlfWq1eyx2RJu-13BF1Je9NHdRUU22FB2Af3B6R6fbog9nBUMcbSv2gvl6byoTZCI-Ml1av17JHpOl7LXtEgL7_VgEG1q48TcE0fR0Ehr--vkE1BrBWVX8zwoLAiLDdSCBR14RpVXv9y0ZN4msZJOpO4vughAo0CdUUwqAQNMANIQhSYOAArmkMMy7872wO2TlhWuleSyKRpvG1JBJ1p_FNXdSkwVoBAtkHgxCwzTUkkeAej8yqFDuRRHZOmFbA17JIrIl8LYvE5iL_3iwSLJMirUzalEWCX_AMzcsUpmW4pl0SLFNgs28fdyKN7JwwrYqvpZFYk_laGokBmf-tu6Shi9o8PNEIiGmdJDB-5gussnhGm-Ru5JGdA6YV8rU8EmtCX8sjcXdC39BDTYXWVniY1sGQ8RYJZgkDo6-4dyOR7JwvrZKvJZJYk_laIonNZf59hQrQwVhzcBNfYB6pP_L6qM_nBMBjjQAeGNrdcRuVD34Li-_ZIWt5JO4aMK2Sr-WRWFP5-lOr3_URHSAAfa9HdIwLDTBfYB1tYPY998OTSKMRtsevrvFCWh1ff3BVk_haEul19YyOoX-a1FcrOB7wFEfTE_emT75CcEDlGeS3wctohEfCq_SKR-XdDp6_-mPLqa5etFntypPygGjTW13GQelUp_IuCZZ2xizO5yTHjaOUj38XMVvapYf-V0YHfadm16nZxaZ23fvtorXdRzWLm9bY_VajaIvRqw0vGzerMEeWZMSEvOFRaT2AVgy2emCrD7b2wdYAbB1UW-XsZVgiYyKIuo0IJ-GNYKPknAqRk_zFjmI2ZfyQJrKFqBUoH9y8R3ZGZWc1qn93t1nY1aKy6i_IRPGYxvnNNZMBdPU23Ntf3ttr370lLPw7Fdb7pVzeRHkyCqP4LZ3IY0cH6jU6MpoVLpNtldfT5FUxzhYkvEhjTjJ3rbRyL_s5m2NKxp_IjYoAq3fM1m1v5PUVzUl-ZasjpVV015fgVi_h5OBocwknXND4QK700eddvAi0vghUvwjgGqqTP9k2-f3vN_VSUC3ibyNa63s9L-NFk0lChQad628u9iON53QWC-sjo7GgYSK-_sHHIRvN5Dkh4_SMCLkcPF8D2VPnoWpXaYsGu8gB7LKFhRzrlPFUvW9-QeYCMiy76j6sGsbNhjFkeEbC6-1Xi51ygAWN9puN9iGj2w32Nwa9JrduWV8XXODbT5RtzFo_TGlMxvRH0L2lZfZNJtDXZ_Bngymk_L5JXIH7lFFIDX5CHjCHlFMZwGkymsVf_80zysbkRg2e3e-ZpFOvEX-idD5Wd95vbg_1cM_r-b1-L7gCZppZAu-H8nyO332AliSNrWOSLsWqJcnetIXm9EWufrRQFQUl2yJVD3eU0bx1WLS6rufctZu_mhl4V5Wnr-al3Eehiygdu2cxIfsfjk4uLo9Ozo8yf3MqbqcxmbD5gQq6G0-jShh-8-vb0_3XRWiWDX8K-uq_aHkZjdJENTvZX9F8KsPLWDUfHqj_TWgPyepAdZhDEs9PZYhuPrI2VB2xOLw2WJ1HcVg3rNYgc4HEdD9UtIvZotDqEynGz1k2nZBOxDHhY-k6dV_Sl2FElDa5oJ9FRY59zjrLxX-G1SsDn9hYzOQtqzK7GWXTmVD0yNGZCGn2Y1OJSIRUfHNqvfP3rFfR4nqlfuTkhRxd_TbInN3e0ufWyYH1F-tneXeOl3E0TufCws7__vkf64cXMuOjTCYblowRlPesd_jHnqX2Sav8uyIk_fovGqsQbI1pYr3ikWxNnltSD1lSsVu5XRKq7SE_2MuOyUNMEbY-LpMr64zMqRz7jYwtwprSqRz_XL3-n7_IL1uW8dc_JuK5nadS02xzPijweZn9rS5x3br2Wv0d9uxzZZ2zlrWWyz79LE0sVzlN1pCzW6RT5buu6J3LqFa9cbm3ceer8omVC-HF779IumS6aVcGUGUAIM15VURmu9nchEmfS_JzwZ1_2ghquax3_wc)

<!-- nge:end -->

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
3. **Netzgrafik-Editor:** Die Skizzen in § 3 im Editor auf Konflikte prüfen und dort weiterbearbeiten;
   Regionalverkehr (CJX/REX St. Pölten :30, Salzkammergut in Attnang) ergänzen.
4. **Pünktlichkeit je Abschnitt** statt am Endpunkt (braucht Istzeiten an Zwischenpunkten).
5. Die Salzburger S-Bahn in der Abschnittszählung nachtragen.
