# Weißer Fahrplan: Österreich von null an planen

Gedankenexperiment: Man löscht den Personenverkehrsfahrplan Österreichs vollständig – keine Zeiten,
keine Linien, keine Züge – und baut ihn auf der heutigen Infrastruktur neu auf, so dass er einen
Integralen Taktfahrplan (ITF) bildet, auf jeder Strecke ein Mindestangebot erfüllt und dafür
möglichst wenig Fahrzeuge, Zug-km und Personal braucht. Wie viel weniger (oder mehr) wäre das als
heute? Was lernt man daraus über den heutigen Fahrplan?

Erste Rechnungen dazu (Minuten der Linien neu gelegt, Wert einer Minute, Preis eines Vollknotens,
Durchbindungen, Mindestangebot, Datenlücken, wie weiter):
[weisser-fahrplan-ergebnisse.md](weisser-fahrplan-ergebnisse.md).

Dieses Dokument ist der Plan dazu: was zugx heute schon weiß, was man daraus als De-facto-Standard
ablesen kann, was man wirklich erfragen oder beschaffen muss und wie der algorithmische Ablauf
aussieht. Alle Zahlen sind eigene Auswertungen der genannten Daten; Aussagen über Absichten von
Bestellern oder Betreibern stehen nur hier, wo eine Quelle genannt ist.

## Inhalt

1. [Abgrenzung](#1-abgrenzung)
2. [Ist-Zustand in Zahlen](#2-ist-zustand-in-zahlen)
3. [Was heißt „optimal“?](#3-was-heißt-optimal)
4. [De-facto-Standards aus vorhandenen Daten](#4-de-facto-standards-aus-vorhandenen-daten)
5. [Was wir wirklich brauchen: Fragen und Daten](#5-was-wir-wirklich-brauchen-fragen-und-daten)
6. [Algorithmischer Ablauf](#6-algorithmischer-ablauf)
7. [Schnelle Abschätzungen vor jeder Optimierung](#7-schnelle-abschätzungen-vor-jeder-optimierung)
8. [Umsetzung in zugx](#8-umsetzung-in-zugx)
9. [Grenzen und Fallstricke](#9-grenzen-und-fallstricke)
10. [Nächste Schritte](#10-nächste-schritte)

## 1. Abgrenzung

**Drin:**

- Schienenpersonenverkehr in Österreich: Fern-, Regional- und S-Bahn-Verkehr aller Betreiber, die
  der Bahn-GTFS der Mobilitätsverbünde Österreich enthält (ÖBB, WESTbahn, Raaberbahn, CAT,
  Montafonerbahn, ausländische Betreiber auf ihren österreichischen Abschnitten), dazu die
  Privatbahnen, die zugx aus Verbund-Feeds kennt (WLB, SLB, STB, Zillertalbahn …).
- Infrastruktur wie heute (Fahrplanjahr 2027, also mit Koralmbahn). Varianten mit künftiger
  Infrastruktur (Semmering-Basistunnel, Brenner-Basistunnel, Zielnetz 2040) sind ein späterer
  Schritt, siehe [§ 6.11](#611-infrastruktur-rückkopplung).
- Ein Werktag (Dienstag) als Referenz, Samstag und Sonntag danach als Ableitung.

**Draußen bzw. als Randbedingung:**

- **Güterverkehr:** wird nicht geplant, aber bekommt Kapazität reserviert (Systemtrassen je Stunde
  und Richtung auf den Hauptachsen), sonst ist jeder Vergleich mit heute geschönt.
- **Ausland:** Züge über die Grenze behalten ihre Zeiten an der Grenze (München, Passau, Buchs SG,
  Brennero, Tarvisio, Jesenice, Spielfeld-Straß/Maribor, Hegyeshalom, Břeclav, Summerau …). Der
  österreichische Fahrplan muss an diese fixen Knoten anschließen.
- **Bus:** Bahnersatz und Zubringer sind nicht Teil der Optimierung, aber eine eingestellte
  Bahnstrecke ist kein gültiges Ergebnis (Mindestangebot, § 5.2).
- **Bestellerstruktur** (Bund über Verkehrsdiensteverträge, Länder über Verbünde, eigenwirtschaftlicher
  Fernverkehr): im Gedankenexperiment gibt es einen Planer für alles. Dass die Wirklichkeit das
  nicht ist, ist selbst ein Befund, den das Ergebnis messen kann.

## 2. Ist-Zustand in Zahlen

Referenztag Dienstag 2027-03-09. Quellen: `packages/netz/data/stats-2027.toml` (Zug-km, Zugstunden;
Zuglänge aus `shape_dist_traveled`, sonst Shape, sonst Luftlinie), Bahn-GTFS der Mobilitätsverbünde
2027 (gleichzeitig fahrende Züge, Halte), `packages/netz/data/density.toml` (Takt je km),
`packages/netz/data/netz.toml` (Knotenzeiten). Skripte: `scripts/weisser-fahrplan/`.

### 2.1 Leistung je Gattung

| Gattung | Züge | Zug-km | Zugstunden |
| ------- | ---: | -----: | ---------: |
| S       | 2964 | 112815 |       2320 |
| REX     | 1452 |  97304 |       1572 |
| R       | 1752 |  60441 |       1312 |
| RJX     |   88 |  34193 |        385 |
| WB      |   94 |  28112 |        268 |
| IC      |   95 |  23144 |        273 |
| IR      |  140 |  22032 |        334 |
| RJ      |   80 |  16754 |        195 |
| CJX     |  154 |  13896 |        176 |
| NJ      |   40 |  13003 |        245 |
| EC      |   56 |   8643 |        233 |
| EN      |   30 |   7592 |        116 |
| WLB     |  318 |   7060 |        272 |
| ICE     |   27 |   6999 |         61 |
| SLB     |  178 |   3665 |         87 |
| D       |   35 |   3531 |        121 |
| PLB     |   61 |   1375 |         39 |
| STB     |   71 |   1156 |         62 |
| andere  |   53 |    987 |         34 |
| Summe   | 7688 | 462701 |       8103 |

Übers ganze Fahrplanjahr sind es laut `/stats` rund 133 Mio. Zug-km und 2,9 Mio. Zugstunden.
S-Bahn, REX und R zusammen machen 58 % der Zug-km und 64 % der Zugstunden aus: Der Hebel liegt im
Regionalverkehr, nicht bei den paar hundert Fernzügen.

### 2.2 Fahrzeuge: gleichzeitig fahrende Züge

Die Höchstzahl gleichzeitig fahrender Züge ist eine harte Untergrenze für die Zahl der
Zuggarnituren (eine Garnitur kann nicht zwei Züge zugleich fahren):

| Abgrenzung             | gleichzeitig fahrend | mit je 5′ Vor-/Nachlauf |
| ---------------------- | -------------------: | ----------------------: |
| alle Züge (GTFS, 7666) |          510 (17:34) |             585 (17:40) |
| S                      |          140 (07:13) |             173 (07:05) |
| REX                    |          132 (06:36) |             147 (06:18) |
| R                      |           91 (06:24) |             109 (06:34) |
| ohne Gattung im GTFS   |           58 (17:18) |              66 (16:41) |
| RJX                    |           31 (19:15) |              34 (13:10) |
| ÖBB-Personenverkehr    |                    – |             523 (07:09) |
| WESTbahn               |                    – |              21 (13:47) |
| Raaberbahn             |                    – |              18 (06:41) |

Nicht drin: Doppel- und Mehrfachtraktion (der GTFS kennt nur den Zug, nicht die Zahl der Einheiten),
Betriebsreserve, Werkstattstand, Leerfahrten. Die tatsächliche Flotte ist also deutlich größer; für
den Vergleich „weiß gegen heute“ reicht aber dieselbe Messgröße auf beiden Seiten.

Die Spitzen liegen bei S/REX/R in der Früh-HVZ, beim Gesamtnetz am Nachmittag. Ein Fahrplan, der die
Spitzen glättet (Verstärker nur wo nötig, Durchbinden statt Wenden), spart genau hier Fahrzeuge.

### 2.3 Personal (grobe Größenordnung)

Der GTFS enthält kein Personal. Grobe Abschätzung nur für Triebfahrzeugführer, unter Annahmen, die
in § 5 zu prüfen sind:

- 8103 Zugstunden pro Tag ≈ 8103 Stunden Fahrzeit am Führerstand.
- Anteil Fahrzeit an der Dienstschicht 50–60 % (Vor- und Abbereitung, Gastfahrten, Pausen, Wenden).
- Schicht rund 8 h → etwa 1700–2000 Tf-Schichten an einem Werktag.

Zugbegleiter: hängt an der Gattung (Fernverkehr und REX begleitet, S-Bahn oft nicht) und ist ohne
Angabe der Betreiber nicht abschätzbar. Wichtiger als die absolute Zahl ist, dass der weiße Fahrplan
mit **demselben** Modell gerechnet wird.

### 2.4 Takt je Streckenkilometer

Aus `density.toml` (netz:build): je 1-km-Abschnitt der VzG-Strecken die Züge pro Tag und der
Grundtakt der stärkeren Richtung zwischen 06 und 20 Uhr.

| Grundtakt    | Streckenkilometer | Anteil |
| ------------ | ----------------: | -----: |
| 15′          |               526 |   12 % |
| 30′          |               877 |   20 % |
| 60′          |              2248 |   51 % |
| 120′         |               559 |   13 % |
| unregelmäßig |               199 |    5 % |
| Summe        |              4409 |        |

| Züge pro Tag (beide Richtungen) | Streckenkilometer |
| ------------------------------- | ----------------: |
| unter 16                        |               186 |
| 16–31                           |               501 |
| 32–63                           |              1431 |
| 64–127                          |              1125 |
| 128 und mehr                    |              1166 |

Der Stundentakt ist der De-facto-Standard des österreichischen Netzes. Rund 190 km haben weniger als
acht Zugpaare pro Tag – das sind die Kandidaten, an denen sich die Frage „Mindestangebot“
entscheidet.

### 2.5 Halte je Station

1220 Stationen mit Halten im Bahn-GTFS (Halte pro Tag, beide Richtungen):

| Halte pro Tag | Stationen |
| ------------- | --------: |
| unter 8       |        80 |
| 8–15          |        63 |
| 16–31         |       177 |
| 32–63         |       511 |
| 64 und mehr   |       389 |

32 Halte pro Tag entsprechen ungefähr einem Stundentakt über 16 Stunden in beiden Richtungen. Rund
320 Stationen liegen darunter.

### 2.6 Knotenzeiten heute

Aus der Netzgrafik (Fern- und Regionalexpressverkehr, Mo–Fr): der Knotentyp ist die Minute, die die
meisten An- und Abfahrten der Taktlinien erklärt; „Anteil“ ist der so erklärte Teil.

| Knoten                                   | Knotentyp      | Anteil   |
| ---------------------------------------- | -------------- | -------- |
| Salzburg Hbf, Klagenfurt Hbf, Attnang-P. | Vollknoten :00 | 50–63 %  |
| St. Pölten, Wr. Neustadt, Wien Meidling  | :00 und :30    | 58–68 %  |
| Villach, Leoben, Kufstein, Hegyeshalom   | Halbknoten :30 | 50–86 %  |
| Innsbruck, Wörgl, Wels, Feldkirch, …     | :15/:45        | 50–100 % |
| Wien Hbf, Linz, Graz, Bruck/Mur, …       | kein Knoten    | 29–46 %  |

Wien Hbf, Linz und Graz – die drei größten Knoten – haben im Fernverkehr keine klare Knotenminute.
Das ist kein Fehler der Auswertung, sondern typisch für Knoten mit vielen Linien und Taktverdichtung
(30′ oder dichter): dort zählt die Anschlussmatrix, nicht eine einzelne Minute. Der weiße Fahrplan
muss für diese Knoten entscheiden, ob er sie als Vollknoten erzwingt oder als „dichten Knoten“ mit
gewichteten Einzelanschlüssen behandelt (§ 6.5).

### 2.7 Was die Zahlen nebeneinander sagen

Auf den 4409 km mit Personenverkehr fahren zusammen rund 435000 Zug-km pro Tag. Ein reiner
Grundtakt nach heutigem Muster (Takt je km wie in 2.4, 18 Stunden, beide Richtungen, ohne jede
Verdichtung) ergäbe rund 233000 Zug-km. **Gut die Hälfte der heutigen Leistung ist also Grundtakt,
der Rest Überlagerung** (Fern- und Nahverkehr auf denselben km, HVZ-Verstärker, zweite Linien,
Randzeiten außerhalb von 5–23 Uhr). Ein einheitlicher Stundentakt auf jedem km ergäbe 159000 Zug-km –
eine harte Untergrenze für „überall Stundentakt“, ohne Fernverkehr und ohne S-Bahn-Dichte.

Daraus folgt die eigentliche Frage des Experiments: **Wie viel der Überlagerung braucht die
Nachfrage, wie viel ist historisch gewachsen?** Ohne Nachfragedaten lässt sie sich nicht
beantworten (§ 5.1).

## 3. Was heißt „optimal“?

Ein Fahrplan ist immer ein Kompromiss zwischen Fahrgastnutzen und Kosten. Drei saubere
Formulierungen, in aufsteigendem Anspruch:

1. **Kostenminimum bei festem Angebot:** Mindestangebot (Takt je Strecke, Betriebszeiten) und
   ITF-Knoten sind vorgegeben; minimiert werden Fahrzeuge, dann Zug-km, dann Personalschichten.
   Braucht keine Nachfrage, nur Regeln. Beantwortet: „Was kostet der heutige Angebotsstandard, wenn
   man ihn ohne Altlasten fährt?“
2. **Nutzenmaximum bei festem Budget:** Fahrzeuge und Zug-km wie heute; maximiert wird die
   gewichtete Reisezeitersparnis aller Fahrgäste (Fahrzeit + Umsteigewartezeit + Taktmalus).
   Braucht eine OD-Matrix. Beantwortet: „Was könnte man mit dem heutigen Geld besser machen?“
3. **Pareto-Front:** für eine Reihe von Budgets (z. B. 70 %, 85 %, 100 %, 115 % der heutigen
   Fahrzeuge) jeweils das Nutzenmaximum. Zeigt, wo der heutige Fahrplan liegt – auf, unter oder
   jenseits der Front.

**Vorschlag:** mit (1) anfangen, weil es ohne Nachfrage geht und sofort eine Zahl liefert; (2) und
(3), sobald eine brauchbare Nachfrageschätzung da ist.

Die Kostenfunktion, mit Sätzen aus § 5.5:

```text
Kosten = c_fz · Fahrzeuge + c_km · Zug-km + c_h · Zugstunden + c_tf · Tf-Schichten + Trassenentgelt
```

Die Nutzenfunktion (übliche Gewichtung in Verkehrsmodellen, Faktoren zu kalibrieren):

```text
wahrgenommene Reisezeit = Fahrzeit + 1,5–2,5 · Umsteigewartezeit + 5–10′ je Umstieg
                          + 0,5 · Takt/2 (mittlere Wartezeit beim Zugang, gedämpft)
Nutzen = Σ_OD Nachfrage(OD) · (wahrgenommene Reisezeit_heute(OD) − wahrgenommene Reisezeit_neu(OD))
```

## 4. De-facto-Standards aus vorhandenen Daten

Was der heutige Fahrplan implizit als Regel vorgibt und zugx schon auslesen kann (oder mit wenig
Aufwand könnte). Diese Werte sind die **Defaults** des weißen Fahrplans; man kann sie später
lockern.

| Größe                          | Quelle in zugx                                                  | Befund / Ableitung                                                             |
| ------------------------------ | --------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Taktraster                     | `density.toml`, Netzgrafik-Taktfindung                          | 60′ Standard; 30′/15′ um Ballungsräume; 120′ am Rand (§ 2.4)                   |
| Symmetrieminute                | `density.toml` (`sym`)                                          | fast überall :58–:00 (europäische Symmetrie), wenige Abweichungen              |
| Knotenzeiten                   | `netz.toml` (`nodeTimes`)                                       | Salzburg/Klagenfurt/Attnang :00, St. Pölten :00/:30, Innsbruck :15/:45 (§ 2.6) |
| Kantenfahrzeiten je Gattung    | Netzgrafik-Kanten (typischer Zug), Bildfahrplan-Mindestfahrzeit | Ist-Fahrzeiten zwischen Knoten; mit Reserve, nicht technisch                   |
| technische Fahrzeit            | `@zugx/vzg/dynamics` (Buchfahrplan), VzG-Geschwindigkeiten      | untere Schranke je Fahrzeugklasse und Haltemuster; Differenz = Reserve         |
| Fahrzeitreserve                | Bildfahrplan „Reserve“, Buchfahrplan-Tabelle                    | Ist-Zuschlag je Abschnitt; Default: heutiger Median je Gattung                 |
| Haltemuster je Gattung         | GTFS-Haltefolgen, Zugindex (`stops`)                            | S/R hält überall, REX/CJX ausgewählt, Fernverkehr an Knoten; Muster je Strecke |
| Haltezeiten                    | GTFS (Ankunft ≠ Abfahrt), Abfahrtspläne                         | Median je Gattung und Stationsklasse                                           |
| Wendezeiten                    | Umläufe (`workings-2027`, block_id oder Abgleich ≥ 4′)          | Mindestwendezeit je Endbahnhof und Gattung, beobachtet                         |
| Durchbindungen                 | Umläufe („kommt von / weiter als“)                              | welche Linien heute schon durchgebunden sind                                   |
| Betriebszeiten                 | GTFS (erste/letzte Abfahrt je Strecke)                          | Default 5–23 Uhr; je Strecke auslesbar                                         |
| HVZ-Verdichtung                | GTFS je Stunde                                                  | Faktor Spitzenstunde / Grundtakt je Strecke                                    |
| Wochenendfaktor                | `netz-saturday.toml`, `netz-sunday.toml`, Statistik je Tag      | Verhältnis Sa/So zu Mo–Fr je Linie                                             |
| Bedienungsniveau je Station    | `stats-2027.toml` (Stationen), Abfahrtspläne                    | implizite Stationsklassen (§ 2.5)                                              |
| Mindestumsteigezeit            | ÖBB-Infrastruktur NeTEx (`stations:infra`)                      | je Station, offiziell                                                          |
| Gleisanzahl, Kreuzungsbahnhöfe | VzG/OSM (`vzg:build`), Bildfahrplan eingleisig/zweigleisig      | Kapazität und Kreuzungsorte; Blockabschnitte nur, wo OSM Signale hat           |
| Elektrifizierung               | VzG/OSM                                                         | Fahrzeugklasse je Strecke (elektrisch, Diesel, Akku-Kandidaten)                |
| Höchstgeschwindigkeit, Bögen   | VzG/OSM, Bogengrenze (`curve-speed.ts`)                         | Eingang für technische Fahrzeit                                                |
| Steigungen                     | Mapterhorn-Höhenprofil (`vzg:elevation`)                        | Eingang für technische Fahrzeit                                                |
| Pünktlichkeit                  | ÖBB-Infrastruktur-Istzeiten (`trains:punctuality`)              | wo die heutige Reserve nicht reicht → Mindestreserve nicht senken              |
| Grenzzeiten                    | GTFS (Züge über die Grenze), DELFI für Bayern                   | fixe Zeiten an den Grenzpunkten                                                |
| Fahrzeugklasse je Linie        | Gattung, Betreiber; teils Wikipedia/ÖBB-Flottenlisten           | grob: Railjet, Cityjet, Talent, Desiro ML, KISS, Doppelstock, Diesel           |

Was man daraus **nicht** ablesen kann: warum ein Angebot so ist (Nachfrage, politische Zusage,
Fahrzeugmangel, Baustelle) und was es kostet.

### 4.1 Implizite Mindeststandards

Ein naheliegender De-facto-Standard für das Mindestangebot ist das, was die schwächsten heute
bedienten Strecken bekommen. Daraus lassen sich Stationsklassen ableiten (Vorschlag, aus § 2.5
gerundet):

| Klasse | heute typisch                   | Default-Mindestangebot weiß     |
| ------ | ------------------------------- | ------------------------------- |
| A      | Fernverkehrsknoten, ≥ 128 Halte | 30′ oder dichter, 5–24 Uhr      |
| B      | S-Bahn-/Regionalknoten, 64–127  | 30′, 5–23 Uhr                   |
| C      | Stundentakt, 32–63              | 60′, 5–23 Uhr                   |
| D      | Zweistundentakt, 16–31          | 120′ mit HVZ-Ergänzung auf 60′  |
| E      | unter 16 Halte                  | 4–8 Zugpaare, an HVZ orientiert |

Die Klasse E ist die heikle: hier entscheidet das Experiment über „Bahn oder Bus“, und das ist keine
technische Frage (§ 5.2).

## 5. Was wir wirklich brauchen: Fragen und Daten

Nach Wichtigkeit. Zu jedem Punkt ein Default, mit dem man ohne Antwort weiterrechnen kann.

### 5.1 Nachfrage (die eigentliche Lücke)

Ohne Nachfrage geht nur Variante (1) aus § 3. Mögliche Quellen:

- **Verkehrsmodell Österreich (VMÖ)** des Verkehrsministeriums: OD-Matrizen für alle Verkehrsmittel.
  Nicht offen; anfragen (Lizenz, Granularität, Bezugsjahr). Erst das Nutzungsrecht klären, dann darauf bauen.
- **Statistik Austria, Pendlerstatistik** (Abgestimmte Erwerbsstatistik, Pendler nach Gemeinde):
  Pendlerströme Wohn- → Arbeitsgemeinde. Als Proxy für die Werktagsspitze brauchbar; Lizenz und
  Granularität prüfen.
- **Einwohner je Gemeinde / Rasterzellen** (Statistik Austria, offen) + **Gravitationsmodell**:
  OD ∝ Pop_A · Pop_B · f(Reisezeit). Grob, aber vollständig und reproduzierbar. Default, solange
  nichts Besseres da ist.
- **Querschnittszählungen** (Fahrgastzählungen der Betreiber, Verbünde): kalibrieren das
  Gravitationsmodell. Nicht offen; anfragen.
- **Heutiges Angebot als Nachfrage-Proxy:** Zugdichte ≈ Nachfrage (zirkulär, aber als
  Plausibilitätsprüfung nützlich).

**Default:** Gravitationsmodell aus Gemeindebevölkerung, Erreichbarkeit über die heutige
Reisezeitmatrix (zugx-Router), Ziel-Querschnitte gegen die heutige Zugdichte plausibilisiert.

### 5.2 Mindestangebot (politische Entscheidung)

Das ist keine Datenfrage, sondern eine Vorgabe, die der Nutzer des Experiments setzt:

- Welche Strecken müssen bedient bleiben? **Default:** alle heute bedienten.
- Welches Mindestangebot je Stationsklasse? **Default:** Tabelle § 4.1.
- Betriebszeiten? **Default:** 5–23 Uhr, Klasse A bis 24 Uhr.
- Wochenende? **Default:** Samstag wie Werktag ohne HVZ-Verstärker, Sonntag wie Samstag, Klasse D/E
  Sonntag 120′.
- Vorbild zum Nachlesen: Die Schweiz koppelt das abgegoltene Regionalverkehrsangebot an die
  Nachfrage (Verordnung über die Abgeltung des regionalen Personenverkehrs, ARPV: Mindestnachfrage
  und Angebotsstufen nach Fahrgästen pro Tag). Für Österreich gibt es mit den ÖV-Güteklassen
  (ÖROK) eine Klassifikation der Erschließung, aber meines Wissens keine bundesweite
  Mindestbedienung je Strecke – zu prüfen.

### 5.3 Fahrzeuge

- Flotte je Typ: Anzahl, Höchstgeschwindigkeit, Beschleunigung, Sitzplätze, Länge, Traktion,
  Kuppelbarkeit. Quellen: ÖBB-Geschäftsbericht, Wikipedia-Typenlisten, Betreiberseiten.
  **Default:** sechs Klassen (Railjet, Fernverkehr lokbespannt, Doppelstock-Triebzug,
  Nahverkehrstriebzug elektrisch, Diesel-/Akkutriebzug, Schmalspur/Lokalbahn) mit den Werten aus
  `@zugx/vzg/dynamics`.
- Werkstätten und Abstellanlagen: wo Fahrzeuge über Nacht stehen können (Umlaufbeginn und -ende).
  **Default:** an jedem heutigen Endbahnhof mit ≥ 6 beginnenden Zügen (wie die Netzgrafik-Knoten).
- Reserve- und Instandhaltungsquote. **Default:** +10 % auf die Spitzenzahl.

### 5.4 Personal

- Dienstorte (Personaleinsatzstellen), Schichtlängen, Pausenregeln, Lenk-/Ruhezeiten
  (Arbeitszeitgesetz, Kollektivvertrag, Betriebsvereinbarungen), Streckenkunde und Baureihenkunde.
- Zugbegleiterpflicht je Gattung.
- **Default:** Tf-Schicht 8 h, Fahrzeitanteil 55 %, Dienstorte = Knoten mit Fernverkehrshalt plus
  heutige Endbahnhöfe der S-Bahnen; Zugbegleiter in Fernverkehr und REX/CJX.

### 5.5 Kostensätze

- Trassenentgelt: Schienennetz-Nutzungsbedingungen (SNNB) der ÖBB-Infrastruktur, öffentlich, je
  Zug-km und Streckenkategorie.
- Energie je Zug-km (aus Fahrdynamik abschätzbar), Strompreis Bahnstrom.
- Fahrzeugkosten je Jahr (Kapital + Instandhaltung), Personalkosten je Schicht.
- **Default:** relative Sätze statt Euro – 1 Fahrzeug ≙ 150000 Zug-km pro Jahr, 1 Tf-Schicht ≙ 120
  Zug-km. Dann ist das Ergebnis ein Index „Kosten heute = 100“, und die Euro kommen später.

### 5.6 Infrastruktur im Detail

- Blockabschnitte und Signale: OSM nur teilweise. **Default:** Stationen als Blockgrenzen, wie in
  der Trassensuche.
- Knotenkapazität (Fahrstraßenausschlüsse, Bahnsteiggleise, Bahnsteiglängen): fehlt fast ganz.
  **Default:** je Knoten höchstens so viele gleichzeitig stehende Züge wie Bahnsteiggleise
  (`platforms.toml`, Belegungsplan), keine Fahrstraßenkonflikte.
- Güterverkehr: Trassenbedarf je Achse. **Default:** 2 Systemtrassen je Stunde und Richtung auf
  Westbahn, Südbahn, Tauern, Brenner, Pyhrn–Schober; 1 auf den übrigen zweigleisigen Hauptstrecken;
  keine auf eingleisigen Nebenbahnen.

### 5.7 Entscheidungen für den Nutzer

Wenige echte Fragen, der Rest läuft mit Defaults:

1. Zielfunktion: Kostenminimum bei festem Angebot (Default) oder Nutzen bei festem Budget?
2. Mindestangebot je Stationsklasse: Tabelle § 4.1 übernehmen oder strenger/lockerer?
3. Sind Fernverkehr und Grenzzeiten fix (Default: Grenzzeiten fix, Fernverkehr frei)?
4. Darf eine Strecke ohne Mindestnachfrage auf Bus gehen (Default: nein)?

## 6. Algorithmischer Ablauf

Die Praxis plant in Stufen (Angebotskonzept → Netzgrafik → Fahrplan → Umlauf → Dienstplan). Der
weiße Fahrplan macht dasselbe, nur mit Optimierung in jeder Stufe und Rückkopplung zwischen ihnen.
Vorbild in der Forschung: das Göttinger Werkzeug **LinTim** (Schöbel et al.), das genau diese Kette
– Linienplanung, Taktfahrplan, Umlaufplanung, Bewertung – als Pipeline mit austauschbaren Verfahren
hat.

```mermaid
flowchart TD
  N[6.0 Netzmodell<br/>VzG-Graph, Fahrzeiten] --> D[6.1 Nachfrage &<br/>Mindestangebot]
  D --> L[6.2 Linienplanung<br/>Linien + Takte]
  L --> P[6.3–6.5 Grundtakt-Netzgrafik<br/>PESP, ITF-Knoten]
  P --> K[6.6 Kapazität<br/>Trassen, Kreuzungen, Güterverkehr]
  K --> U[6.7 Umläufe<br/>Fahrzeuge, Durchbinden]
  U --> T[6.8 Tagesfahrplan<br/>HVZ, Randzeiten, Wochenende]
  T --> C[6.9 Personal<br/>Dienste]
  C --> B[6.10 Bewertung<br/>Kennzahlen gegen heute]
  B -- Fahrzeiten / Wendezeiten passen nicht --> P
  B -- Linie zu teuer / zu schwach --> L
  B -- fehlende Minuten --> I[6.11 Infrastruktur-<br/>Rückkopplung]
  I --> N
```

### 6.0 Netzmodell

- **Knoten:** Betriebsstellen mit Personenhalt aus VzG/OSM und GTFS (gemeinsamer Stationsindex),
  dazu Abzweige und Kreuzungsbahnhöfe auf eingleisigen Strecken.
- **Kanten:** Streckenabschnitte mit Länge, Gleisanzahl, Elektrifizierung, Geschwindigkeitsprofil,
  Steigung.
- **Fahrzeit je Kante und Fahrzeugklasse:** technische Fahrzeit aus `@zugx/vzg/dynamics`
  (Durchfahrt und Halt getrennt: Anfahr- und Bremszuschlag je Halt), plus Regelzuschlag (Default:
  heutiger Median je Gattung, mindestens 3 %).
- **Prüfung:** technische Fahrzeit ≤ heutige Fahrzeit auf jeder Kante. Wo nicht, ist das Modell
  falsch (fehlende Langsamfahrstelle, falsche Bogengeschwindigkeit) – vor allem anderen beheben.

### 6.1 Nachfrage und Mindestangebot

- OD-Matrix zwischen Stationen (oder Gemeinden mit Zuordnung zur nächsten Station) nach § 5.1.
- Mindestangebot als **harte Nebenbedingung je Kante und Station**: Mindestfrequenz f_min(e) pro
  Stunde, Betriebszeitfenster.
- Ergebnis: für jede Kante eine Zielbelastung (Fahrgäste pro Stunde und Richtung in der Spitze) nach
  einer ersten Umlegung auf das heutige Netz.

### 6.2 Linienplanung

Das **Line Planning Problem**: Aus einem Pool von Kandidatenlinien (Weg von Endbahnhof zu
Endbahnhof + Haltemuster + Fahrzeugklasse) wählt man Linien und deren Takt.

**Linienpool erzeugen:**

- alle heutigen Linien (aus der Netzgrafik-Linienbildung) als Startmenge – sie sind sicher zulässig;
- Varianten: verlängern bis zum nächsten Knoten, verkürzen auf den stark belasteten Teil,
  durchbinden zweier Linien an einem Knoten, Halte-Muster S/R/REX auf derselben Strecke;
- neue Endpunkte nur an Knoten mit Wendemöglichkeit (Abstell- oder Bahnsteiggleis).

**Modell (ganzzahlig linear):**

```text
Variablen   x(l, f) ∈ {0,1}   Linie l mit Takt f ∈ {120′, 60′, 30′, 15′} (Frequenz φ(f) = 0,5/1/2/4 pro h)
Ziel        min Σ_l,f x(l,f) · Kosten(l,f)
            Kosten(l,f) ≈ c_fz · Fahrzeuge(l,f) + c_km · Zug-km(l,f)
            Fahrzeuge(l,f) = ⌈ Umlaufzeit(l) / f ⌉   (Umlaufzeit = hin + zurück + 2 Wenden)
NB          Σ_f x(l,f) ≤ 1                          je Linie höchstens ein Takt
            Σ_{l∋e} φ(f) · Kapazität(l) · x(l,f) ≥ Belastung(e)    je Kante (Nachfrage)
            Σ_{l∋e, l hält an s} φ(f) · x(l,f) ≥ f_min(s)          je Station (Mindestangebot)
            Σ_{l∋e} φ(f) · x(l,f) ≤ Kapazität_Trassen(e) − Güterverkehr(e)   je Kante (Kapazität)
```

Lösbar mit einem MIP-Solver (HiGHS, offen) bei einigen tausend Kandidatenlinien in Minuten.
Feinheit: Die Nachfrage-NB setzt voraus, dass die Fahrgäste ihre Wege kennen; besser ist ein
Wechsel aus Linienwahl und Umlegung (Fahrgäste auf die gewählten Linien legen, Belastungen neu
rechnen, wiederholen), weil sich Wege ändern, wenn Direktverbindungen wegfallen. Umsteigezahl als
Malus im Ziel (Variante 2/3 aus § 3).

### 6.3 Grundtakt-Netzgrafik: PESP

Der Kern des ITF ist das **Periodic Event Scheduling Problem** (PESP, Serafini & Ukovich 1989): Jede
Ankunft und Abfahrt jeder Linie an jedem Knoten ist ein Ereignis i mit Zeit π_i ∈ [0, T), T = 60′
(Linien mit 30′ oder 15′ als zwei bzw. vier um T/2 bzw. T/4 versetzte Ereignisse, Linien mit 120′
mit Periode 120′ und Kopplung zur 60′-Welt).

Jede Beziehung zwischen zwei Ereignissen ist eine Kante a = (i, j) mit Spanne [l_a, u_a]:

```text
(π_j − π_i − l_a) mod T ∈ [0, u_a − l_a]
```

| Kantentyp | l_a                                   | u_a                      | Gewicht                 |
| --------- | ------------------------------------- | ------------------------ | ----------------------- |
| Fahrt     | technische Fahrzeit + Mindestzuschlag | + Höchstzuschlag (≈10 %) | Fahrgäste auf der Fahrt |
| Halt      | Mindesthaltezeit                      | Mindesthaltezeit + 3′    | Fahrgäste im Zug        |
| Umstieg   | Mindestumsteigezeit (NeTEx)           | l_a + T − 1              | Umsteiger (OD)          |
| Wende     | Mindestwendezeit                      | l_a + T − 1              | Fahrzeugkosten          |
| Zugfolge  | Mindestzugfolgezeit (Blockzeit)       | T − Mindestzugfolgezeit  | –                       |
| Kreuzung  | Kreuzung nur in Kreuzungsbahnhof      | (Disjunktion)            | –                       |
| Symmetrie | π_hin + π_rück ≡ 2·σ (σ = :00)        | weich, mit Toleranz      | klein                   |
| Grenzzeit | fix                                   | fix                      | –                       |

**Ziel:** min Σ_a Gewicht_a · (x_a − l_a) mit x_a = tatsächliche Dauer der Kante, also gewichtete Wartezeit plus Zuschlag. Ohne
Nachfrage: Gewichte nach Stationsklasse (Umstieg an A-Knoten zwischen Fernverkehr und Regionalbahn
zählt viel, an E-Stationen wenig).

**ITF-Knoten als Folge, nicht als Vorgabe:** Man kann Vollknoten vorgeben (alle Linien an Salzburg
zwischen :50 und :10), aber besser lässt man sie entstehen: Die Umstiegs-Kanten mit hohem Gewicht
ziehen die Ankünfte vor und die Abfahrten nach die Knotenminute. Vorgaben nur für Knoten, die das
Ausland fixiert (Grenzzeiten) oder die der Nutzer will.

**Die ITF-Grundregel als Prüfstein:** Zwischen zwei Vollknoten muss die Kantenfahrzeit
(Fahrzeit + Halte + halbe Umsteigezeit an beiden Enden) ein Vielfaches der halben Periode sein:

```text
Kantenfahrzeit(A→B) ≈ k · T/2 − Umsteigezeit      (k = 1, 2, 3 …; T/2 = 30′)
```

Kanten, die 5–10 Minuten zu lang sind, sind die klassischen Kandidaten für Ausbau („fehlende
Minuten“), Kanten, die 10 Minuten zu kurz sind, verschenken Zeit im Knoten. Ein Ergebnisbericht
listet beides (§ 6.11).

**Lösungsverfahren:** PESP ist NP-schwer, aber praktisch gut lösbar:

- **SAT/CP:** jede Ereigniszeit als Ganzzahl 0..59, Modulo-Bedingungen als Disjunktionen;
  CP-SAT (OR-Tools, Apache-2.0) löst Netze mit einigen tausend Ereignissen. Großmann et al. haben
  gezeigt, dass SAT für PESP sehr effizient ist.
- **MIP** mit Periodenvariablen p_a ∈ ℤ: π_j − π_i + T·p_a ∈ [l_a, u_a]. Gute Schranken, für ganz
  Österreich groß.
- **Modulo-Netzwerk-Simplex** (Nachtigall & Opitz), Heuristik mit lokaler Suche, schnell.

**Zerlegung für ganz Österreich:** erst das Fernverkehrs- und REX-Netz (≈ 45 Knoten wie die heutige
Netzgrafik), dann die Regionen je Bundesland mit den Fernverkehrszeiten als festen Randbedingungen,
dann eine gemeinsame Nachoptimierung der Ränder. Das entspricht der Praxis und hält jedes Teilproblem
klein.

### 6.4 Der „weiße Blatt“-Aufbau: inkrementell hinzufügen

Die Idee aus der Frage – mit einem leeren Fahrplan beginnen und Schritt für Schritt das Beste
hinzufügen – ist ein gutes **Konstruktionsverfahren** und sehr anschaulich (man sieht den Fahrplan
wachsen):

```text
Fahrplan F = leer; Grenzzeiten fix
Kandidaten K = Linienpool aus 6.2, jede Linie mit Takt
wiederhole:
  für jede Linie l in K (die mit F verträglich ist):
    lege l zeitlich in F ein (kleines PESP: nur die Ereignisse von l frei, F fest)
    Nutzen(l) = Reisezeitgewinn (oder erfülltes Mindestangebot) durch l
    Kosten(l) = zusätzliche Fahrzeuge, Zug-km, Schichten
  wähle l* mit größtem Nutzen/Kosten; F = F + l*
bis alle Mindestangebote erfüllt und kein l mehr Nutzen/Kosten > Schwelle hat
```

Reihenfolge typischerweise: Fernverkehrsachsen (Westbahn, Südbahn) → Knoten entstehen → REX/CJX in
die Knoten → S-Bahnen → Regionalbahnen → Ergänzungen.

**Schwäche:** Pfadabhängigkeit. Was zuerst kommt, legt die Knotenzeiten fest, und eine später
wichtige Linie findet keinen guten Platz mehr. Darum:

- das inkrementelle Ergebnis nur als **Startlösung** nehmen;
- danach **große Nachbarschaftssuche** (LNS): wiederholt eine Region oder eine Achse freigeben, neu
  optimieren, behalten, wenn besser;
- das Verfahren mit verschiedenen Reihenfolgen starten und die Ergebnisse vergleichen – die
  Streuung zeigt, wie viel der heutige Fahrplan „Geschichte“ ist.

Als Nebenprodukt erzählt der Aufbau eine Geschichte: Welche Linie bringt pro Fahrzeug am meisten,
welche kommt erst am Ende? Das ist für sich ein spannendes Ergebnis.

### 6.5 Dichte Knoten

Für Wien, Linz, Graz (heute ohne klare Knotenminute) zwei Varianten rechnen:

- **erzwungener Vollknoten** (:00/:30) mit den Kapazitätsgrenzen aus den Bahnsteiggleisen;
- **gewichtete Anschlüsse ohne Knotenminute**, nur die stärksten Umsteigerelationen zählen.

Der Vergleich zeigt, was ein echter ITF-Knoten in den großen Städten kosten oder bringen würde.

### 6.6 Kapazität

Nach dem PESP liegt eine Netzgrafik vor; jetzt wird sie mit der Infrastruktur geprüft:

- **Zugfolge** auf zweigleisigen Strecken: Sperrzeiten wie im Bildfahrplan (Stationen als
  Blockgrenzen, wo Signale fehlen). Konflikt → Zugfolge-Kante im PESP verschärfen, neu lösen.
- **Kreuzungen** auf eingleisigen Strecken: nur in Kreuzungsbahnhöfen; ist die Kreuzungszeit nicht
  mit dem Takt vereinbar, braucht die Linie einen anderen Takt oder einen Halt mehr (Aufenthalt zur
  Kreuzung). Das ist dieselbe Rechnung wie in [stubaitalbahn-takt.md](stubaitalbahn-takt.md), nur
  automatisch für alle eingleisigen Strecken.
- **Güterverkehr:** die reservierten Systemtrassen (§ 5.6) als eigene „Linien“ ohne Halte im PESP
  mitführen, so dass sie in die Lücken passen.
- **Bahnsteiggleise** in Knoten: Belegung wie in `/station/<id>/tracks`, höchstens so viele
  gleichzeitig stehende Züge wie Gleise.

Die Bildfahrplan-Trassensuche ist das bestehende Werkzeug für die Stichprobe von Hand; automatisch
gehören diese Prüfungen als Nebenbedingungen ins PESP selbst (Zugfolge- und Kreuzungskanten).

### 6.7 Umläufe und Fahrzeugbedarf

Im Taktfahrplan ist der Fahrzeugbedarf einer Linie fast eine Formel:

```text
Fahrzeuge(l) = ⌈ (Fahrzeit_hin + Wende_B + Fahrzeit_rück + Wende_A) / Takt ⌉
```

Die Wendezeit ergibt sich aus der Netzgrafik (Ankunft und nächste mögliche Abfahrt), nicht frei.
Das heißt: **Die Knotenzeiten an den Endbahnhöfen bestimmen die Fahrzeugzahl.** Eine Linie mit
2 × 52′ Fahrzeit braucht bei 60′-Takt mit 4′ Wende zwei Fahrzeuge, mit 10′ Wende drei. Darum gehört
die Wendezeit als gewichtete Kante ins PESP (§ 6.3), und die Fahrzeuge werden schon dort mitoptimiert.

Weitere Hebel, nach der Netzgrafik:

- **Durchbinden:** zwei Linien, die am selben Knoten enden und deren Ankunft/Abfahrt passt, werden
  eine – spart Wenden und oft ein Fahrzeug. Modell: Matching am Knoten, Kosten = gesparte
  Fahrzeugminuten.
- **Flügeln und Stärken:** zwei Äste mit gemeinsamem Stamm in einem Zug; spart Trassen auf dem
  Stamm, kostet Kuppelzeit.
- **Fahrzeugklassen mischen:** periodisches Umlaufproblem als Min-Cost-Flow über die Ereignisse
  einer Periode; Fahrzeuge dürfen zwischen Linien derselben Klasse wechseln.
- **Tagesumlauf:** aus dem periodischen Umlauf den Tagesumlauf mit Ein- und Aussetzfahrten
  (Abstellung, Werkstatt) bauen; Min-Cost-Flow mit Zeitachse über den Tag.

### 6.8 Vom Grundtakt zum Tagesfahrplan

- **Betriebszeiten:** Grundtakt je Linie über das Fenster aus § 5.2 ausrollen.
- **Randzeiten:** vor 6 und nach 21 Uhr Takt halbieren, wo die Nachfrage es erlaubt (Default: in
  Klasse C–E 120′ nach 21 Uhr).
- **HVZ-Verstärker:** wo die Spitzenbelastung die Kapazität des Grundtakts übersteigt, zuerst
  **längere Züge** (Doppeltraktion, kostet Fahrzeuge, keine Trassen), dann **zusätzliche Fahrten**
  in festen Taktlagen (die 30′-Lage einer 60′-Linie). Die Reihenfolge ist ein Unterschied zu heute,
  der direkt Zug-km spart.
- **Wochenende:** Samstag/Sonntag aus dem Werktag ableiten (Verstärker weg, ggf. Takt halbieren),
  Tourismusverkehr (Tauern, Arlberg, Zillertal) als Saisonzusatz.

### 6.9 Personal

- **Dienstplanung** als Set-Covering mit Spaltengenerierung: Dienst = Folge von Fahrten
  (Umlaufstücken) eines Tf von seinem Dienstort zurück zu seinem Dienstort, mit Pausen und
  Höchstarbeitszeit; Ziel: minimale Zahl der Dienste.
- Für den Vergleich reicht anfangs die Kennzahl aus § 2.3 (Zugstunden / Fahrzeitanteil); die echte
  Dienstplanung ist ein eigenes, großes Teilprojekt.
- Wichtiger Effekt: Umläufe, die an Dienstorten wenden, sparen Gastfahrten. Das ist eine
  Rückkopplung von Personal auf die Linienplanung (Endpunkte bevorzugt an Dienstorten).

### 6.10 Bewertung

Für jeden Lauf dieselben Kennzahlen wie für heute (§ 2):

- Fahrzeuge (Spitzenzahl gleichzeitig fahrend, + Reserve), Zug-km, Zugstunden, Tf-Schichten,
  Kostenindex.
- Reisezeitmatrix zwischen allen Stationen (oder den 100 größten) mit dem zugx-Router: mittlere und
  gewichtete Reisezeit, Umsteigezahl, Anteil der Relationen mit Verbesserung/Verschlechterung.
- Mindestangebot: Anteil der Stationen, die ihre Klasse erfüllen (heute und neu).
- Knotenqualität: Anteil der Umstiege mit Wartezeit ≤ 10′ an A/B-Knoten.
- Robustheit: Reserve je Abschnitt, Zahl der kritischen Kreuzungen und Anschlüsse.
- Eine **Karte der Verlierer**: Relationen und Stationen, die schlechter werden. Ein Fahrplan, der
  20 % Fahrzeuge spart und dafür das Ennstal halbiert, ist ein anderes Ergebnis als einer, der sie
  gleichmäßig spart.

### 6.11 Infrastruktur-Rückkopplung

Aus dem PESP lässt sich ablesen, wo Infrastruktur den ITF verhindert:

- **fehlende Minuten** je Kante zwischen zwei Knoten (§ 6.3): wie viel schneller müsste sie sein,
  damit der Knoten in beiden Richtungen hält?
- **fehlende Kreuzungen:** wo eine Kreuzungsstelle an einer anderen Position den Takt ermöglicht;
- **fehlende Gleise** in Knoten (Vollknoten passt nicht in die Bahnsteiggleise).

Das ist das, was die Zielnetz-Planung in Österreich und die Schweiz („erst der Fahrplan, dann die
Infrastruktur“) von Hand machen. Mit dem Modell lässt sich dann eine Variante mit künftiger
Infrastruktur rechnen (Semmering-Basistunnel, Brenner-Basistunnel) und der Nutzen einer Maßnahme in
Fahrzeugen und Reisezeit beziffern.

## 7. Schnelle Abschätzungen vor jeder Optimierung

Bevor man ein PESP aufsetzt, geben einfache Rechnungen schon Orientierung (alle mit den Daten von
heute machbar):

1. **Untergrenzen Zug-km (gerechnet, § 2.7):** überall Stundentakt 5–23 Uhr 159000 Zug-km/Tag;
   heutiger Grundtakt ohne Verdichtung 233000; heute 435000 auf denselben km.
2. **Fahrzeuge je Linie heute vs. Formel:** für jede Netzgrafik-Linie ⌈Umlaufzeit / Takt⌉ mit
   Mindestwendezeit berechnen und mit den gleichzeitig fahrenden Zügen der Linie vergleichen. Die
   Differenz ist „Wende-Luft“ – der Teil, den bessere Knotenlagen an Endbahnhöfen ohne jede andere
   Änderung sparen würden.
3. **Durchbindungspotenzial:** an jedem Knoten die endenden Linien gleicher Fahrzeugklasse paaren,
   deren Ankunft und Abfahrt in der Netzgrafik ≤ 15′ auseinanderliegen.
4. **ITF-Kantencheck:** für jede Kante zwischen heutigen Knoten die Kantenfahrzeit gegen die nächsten
   Vielfachen von 30′ (§ 6.3) – zeigt, welche Knoten heute überhaupt ein Vollknoten sein können.
5. **Doppelbedienung:** km, auf denen zwei Gattungen mit gleichem Haltemuster parallel fahren (z. B.
   R und S auf demselben Abschnitt mit fast denselben Halten) – Kandidaten für Zusammenlegen.

Diese fünf Rechnungen sind der sinnvolle erste Meilenstein: Sie liefern Zahlen, brauchen keine
Nachfrage und keinen Solver und zeigen, wo die großen Hebel liegen.

## 8. Umsetzung in zugx

Was es schon gibt und wiederverwendet wird:

| Baustein                  | in zugx                                                  | Verwendung im weißen Fahrplan          |
| ------------------------- | -------------------------------------------------------- | -------------------------------------- |
| Streckennetz              | VzG (`packages/vzg`, OSM): Strecken, km, Gleise, Signale | Netzmodell § 6.0                       |
| Fahrdynamik               | `@zugx/vzg/dynamics`, Bogengrenze, Höhenprofil           | technische Fahrzeiten                  |
| Linienbildung, Takt       | Netzgrafik-Build (`packages/netz`)                       | Startpool der Linien, Ist-Knotenzeiten |
| NGE-Export                | Netzgrafik-Editor JSON                                   | Ergebnis im SBB-Editor ansehen/ändern  |
| Sperrzeiten, Trassensuche | Bildfahrplan (`lib/bf-path.ts`)                          | Kapazitätsprüfung § 6.6                |
| Umläufe                   | `workings-2027` (block_id / Abgleich)                    | Ist-Fahrzeuge, Wendezeiten             |
| Statistik                 | `stats-2027.toml`, `/stats`                              | gleiche Kennzahlen für weiß und heute  |
| Router                    | `crates/route` (WebAssembly)                             | Reisezeitmatrix § 6.10                 |
| Bahnsteiggleise           | `platforms.toml`, Belegungsplan                          | Knotenkapazität                        |
| Umsteigezeiten            | ÖBB-Infrastruktur NeTEx (`stations:infra`)               | Umstiegskanten im PESP                 |

Neu zu bauen, in dieser Reihenfolge:

1. **Analyse-Skripte** für § 7 (Python unter `scripts/weisser-fahrplan/`, wie bei der Stubaitalbahn)
   – kein Solver, nur Zahlen. Erster Teil liegt mit `baseline.py`, `takt.py`, `floor.py` vor.
2. **Netzmodell-Export:** VzG-Graph mit technischen Fahrzeiten je Fahrzeugklasse als Datei
   (TOML/JSON), damit ein externer Solver ihn lesen kann.
3. **PESP für eine Region** (Tirol: kuratierte Knoten, Netzgrafik-Layout vorhanden, Stubaitalbahn
   schon analysiert) mit CP-SAT; Ergebnis als NGE-JSON, damit man es im Netzgrafik-Editor neben der
   heutigen Tirol-Netzgrafik sieht.
4. **Linienplanung** mit HiGHS für dieselbe Region, mit dem Gravitationsmodell als Nachfrage.
5. **Umläufe** (Formel + Durchbinden) und Kennzahlen gegen heute.
6. **Ganz Österreich** mit der Zerlegung Fernverkehr → Regionen (§ 6.3).
7. Optional eine Seite in zugx (`/weiss`?), die heute und weiß nebeneinander zeigt: Netzgrafik,
   Kennzahlen, Verliererkarte.

Solver laufen offline (wie die anderen Builds), nicht im Browser; das Ergebnis wird als Daten
committet. Lizenzen: HiGHS MIT, OR-Tools Apache-2.0 – beide unproblematisch.

## 9. Grenzen und Fallstricke

- **Die Nachfrage bestimmt alles, was über Variante (1) hinausgeht.** Ein Gravitationsmodell ist
  plausibel, aber kein Ersatz für Zählungen; Ergebnisse von (2)/(3) immer mit Bandbreite angeben.
- **Infrastrukturdetails fehlen:** Fahrstraßen, Bahnsteiglängen, Blockteilung, Langsamfahrstellen.
  Ein weißer Fahrplan, der im Modell aufgeht, kann in Wien Hbf trotzdem scheitern. Immer gegen den
  heutigen Fahrplan prüfen: Was heute auf einer Kante fährt, muss auch im Modell gehen.
- **Fahrzeitreserven** sind nicht verhandelbar nach unten, wo die Pünktlichkeit heute schon schlecht
  ist. Ein „optimaler“ Fahrplan mit 0 % Reserve ist wertlos.
- **Güterverkehr** wird leicht zu billig modelliert; ohne Systemtrassen sieht jede Achse leer aus.
- **Grenzen:** Ausländische Knoten sind fix; mancher österreichische Knoten ist heute so, weil
  München oder Zürich so liegen.
- **Fernverkehr ist teilweise eigenwirtschaftlich** (WESTbahn, Railjet-Anteile): im Experiment ein
  Planer, in Wirklichkeit Wettbewerb. Ergebnis als „Systemoptimum“ beschriften, nicht als Vorschlag
  an einen Betreiber.
- **Fahrzeuge sind nicht frei:** Eine Lösung, die 200 Doppelstock-Triebzüge braucht, die es nicht
  gibt, muss mit Flottenobergrenzen je Klasse rechnen (§ 5.3).
- **„Optimal“ ist relativ zur Zielfunktion.** Das Dokument einer Lösung nennt immer die Gewichte und
  das Mindestangebot, mit denen sie gerechnet ist.
- **Daten-Abdeckung:** Zug-km aus der Statistik und Züge aus dem GTFS weichen leicht ab (7688
  gegen 7666 Züge, 763 Fahrten ohne Gattung im GTFS); Privatbahnen kommen aus verschiedenen Feeds.
  Für weiß und heute dieselbe Datenbasis nehmen.

## 10. Nächste Schritte

Stand der Experimente und daraus abgeleitete nächste Schritte:
[weisser-fahrplan-ergebnisse.md § 16](weisser-fahrplan-ergebnisse.md#16-wie-weiter).

1. Die fünf Abschätzungen aus § 7 rechnen (Wende-Luft, Durchbindungspotenzial, ITF-Kantencheck,
   Doppelbedienung) und hier eintragen.
2. Die vier Entscheidungen aus § 5.7 treffen oder die Defaults bestätigen.
3. Lizenz und Bezug der Nachfragedaten klären (VMÖ, Pendlerstatistik) – vorher nichts darauf bauen.
4. Netzmodell-Export und PESP-Prototyp für Tirol.
5. Ergebnis Tirol: weiß gegen heute in Fahrzeugen, Zug-km, Reisezeit; danach entscheiden, ob ganz
   Österreich lohnt.

## Literatur und Werkzeuge

- Serafini, Ukovich (1989): A mathematical model for periodic scheduling problems – Ursprung des
  PESP.
- Liebchen (2006): Periodic Timetable Optimization in Public Transport – PESP in der Praxis (Berliner
  U-Bahn).
- Nachtigall, Opitz (2008): Modulo-Netzwerk-Simplex für PESP.
- Großmann et al. (2012): Solving Periodic Event Scheduling Problems with SAT.
- Borndörfer, Grötschel, Pfetsch (2007): A column-generation approach to line planning in public
  transport.
- Schöbel (2012): Line planning in public transportation: models and methods (Übersicht).
- LinTim (Universität Göttingen / TU Kaiserslautern): offene Software für die ganze Planungskette.
- SBB Netzgrafik-Editor (OpenRailAssociation): Darstellung und Bearbeitung des Ergebnisses; zugx
  exportiert schon dorthin.
- Verkehrsministerium / ÖBB-Infrastruktur: Zielnetz 2040 und der zugrunde liegende Zielfahrplan –
  der offizielle Gegenentwurf, mit dem ein weißer Fahrplan zu vergleichen wäre.
