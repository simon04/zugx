# Zillertalbahn: Takt, Fahrzeit und neue Akku-Hybrid-Züge

Untersucht wird, welcher Takt auf der Zillertalbahn (ZB, Jenbach – Mayrhofen, 31,7 km, Spurweite
760 mm) mit der heutigen Infrastruktur und den heutigen Zügen möglich ist und was die
ausgeschriebenen Akku-Hybrid-Züge daran ändern. Aussagen über Planungen, Fahrzeuge und Infrastruktur
stammen aus den genannten Quellen; alles andere ist Rechnung unter den genannten Annahmen.

## Grundlagen

- **Fahrplan 2027:** Verbund-GTFS der Mobilitätsverbünde Österreich (feed_version 2026-12-12), wie
  in zugx verarbeitet; ausgewertet für Dienstag 2027-03-09.
- **Streckendaten** aus der VzG-Grafik von zugx (OpenStreetMap): zulässige Geschwindigkeit je
  Fahrtrichtung, Bogenhalbmesser, Geländehöhen im Abstand von 100 m. Die Kilometrierung ist aus der
  OSM-Geometrie ab Jenbach berechnet und weicht von der im Wikipedia-Streckenband um bis zu 0,1 km
  ab; Ausnahme ist Angererbach-Ahrnbach (OSM km 18,55, Streckenband km 19,000).
- **TU Wien, „Bewertung Dekarbonisierung Zillertalbahn“** (Mai 2024, im Auftrag des Landes Tirol):
  [Studie](https://www.tirol.gv.at/fileadmin/buergerservice/Beauftragte_Gutachten_Studien_Umfragen/TUW_Zillertalbahn-Dekarbonisierung_.pdf),
  [Zusammenfassung](https://www.tirol.gv.at/fileadmin/presse/downloads/Zillertalbahn_TUWien/Zusammenfassung_Bewertung_Dekarbonisierung_Zillertalbahn_TU_Wien.pdf).
  Quelle der Beschleunigungswerte beider Fahrzeuge (siehe Fahrzeitrechnung).
- **Wikipedia-Artikel „Zillertalbahn“** (de): Streckenband, zweigleisige Abschnitte, Fahrzeuge.
- **Ausschreibung und Beschlüsse:** EU-Amtsblatt (TED), Land Tirol, Zillertaler Verkehrsbetriebe
  (ZVB), Bundesministerium für Innovation, Mobilität und Infrastruktur (BMIMI); einzeln unter
  [Neue Züge](#neue-züge-ausschreibung) verlinkt.

## Ist-Zustand

### Infrastruktur

- **Eingleisig mit drei zweigleisigen Abschnitten** (Wikipedia):
  - Zell am Ziller – Ramsau-Hippach (km 24,4–27,6), laut Wikipedia seit 2008 in Betrieb;
  - Kaltenbach-Stumm – Aschau (km 16,5–20,3, rund 3,8 km), 2008 bis April 2010 gebaut, mit der
    Haltestelle Angererbach-Ahrnbach; „Planmäßig finden die Kreuzungen während der Fahrt auf dem
    zweigleisigen Abschnitt bis Aschau statt“;
  - Schlitters – Gagering (km 6,4–8,2), 2025 gebaut.
- **Bahnhöfe** laut Streckenband: Rotholz, Strass, Schlitters-Bruck, Gagering, Fügen-Hart, Uderns,
  Kaltenbach-Stumm, Aschau, Zell am Ziller und Ramsau-Hippach; die übrigen Stationen sind
  Haltestellen. In Rotholz wird seit Dezember 2021 nicht mehr gekreuzt (Wikipedia).
- **Zulässige Geschwindigkeit** (OSM): auf der freien Strecke überwiegend 60–70 km/h, in den
  meisten Bahnhöfen 25–40 km/h (Jenbach, Zell am Ziller und Mayrhofen 25 km/h).

### Fahrplan

Von 08:09 bis 19:09 (ab Jenbach) bzw. 08:17 bis 18:17 (ab Mayrhofen) gilt ein
**30-Minuten-Takt** mit gleicher Fahrplanlage in jeder halben Stunde:

| Fahrt               | ab            | an            | Fahrzeit |
| ------------------- | ------------- | ------------- | -------- |
| Jenbach → Mayrhofen | Jenbach :09   | Mayrhofen :59 | 50 min   |
| Mayrhofen → Jenbach | Mayrhofen :17 | Jenbach :08   | 51 min   |

- **Kreuzungen:** in Jenbach (an :08, ab :09), in Fügen-Hart (:23/:53), auf dem zweigleisigen
  Abschnitt Kaltenbach-Stumm – Aschau bei Angererbach-Ahrnbach (beide Richtungen :07/:37, ohne Halt
  zum Kreuzen) und in Ramsau-Hippach am Ende des zweigleisigen Abschnitts von Zell (:22/:52). Der
  2025 gebaute Abschnitt Schlitters – Gagering ist im Fahrplan 2027 keine Kreuzungsstelle.
- **Wendezeiten:** In Jenbach fährt nicht der eben angekommene Zug wieder ab (an :08, ab :09),
  sondern der eine halbe Stunde vorher angekommene („überschlagende Wende“ laut Wikipedia):
  Wendezeit 31 Minuten. In Mayrhofen 18 Minuten (an :59, ab :17).
- **Garniturenbedarf:** 50 + 51 Minuten Fahrzeit und 31 + 18 Minuten Wendezeit ergeben 150
  Minuten Umlaufzeit, also **5 Garnituren** im 30-Minuten-Takt. Wikipedia: „Für den Halbstundentakt sind fünf Kompositionen erforderlich.“

### Fahrzeuge

- **Wendezüge** aus Diesellokomotive Gmeinder D75 BB-SE und Wagen; die Studie rechnet mit Lok und
  drei Wagen: 68,5 m, 151,4 t, 174 Sitzplätze, 746 kW Motorleistung, „am Rad 500 kW (Annahme)“,
  80 km/h.
- **Dieseltriebwagen** VT 1 und VT 3–8 (Wikipedia).

## Neue Züge: Ausschreibung

- **Wasserstoff (eingestellt):** 2018 gewann Stadler die Ausschreibung über fünf
  Brennstoffzellen-Triebzüge (TED 104106-2018), bestellt wurde laut Wikipedia nicht. Am 2. April 2024 entschied
  sich das Land nach der TU-Wien-Studie gegen Wasserstoff
  ([Land Tirol](https://www.tirol.gv.at/presse/meldungen/meldung/zillertalbahn-dekarbonisierung-mittels-akku-technologie/)):
  „so viel Ladeinfrastruktur wie notwendig, so wenig Oberleitung wie möglich“.
- **Akku-Hybrid:** Im April 2025 beschloss der Aufsichtsrat der ZVB die „Akku-Hybrid-Variante“ mit
  Oberleitung „im Bereich Jenbach–Kaltenbach/Uderns sowie im hinteren Tal bei Mayrhofen“
  ([ZVB](https://www.zillertalbahn.at/page.cfm?vpath=aktuell%2Faktuelles&genericpageid=3201)). Die
  Oberleitungsabschnitte werden laut [ORF](https://tirol.orf.at/stories/3363808/) (22.07.2026) neu
  geplant; Umstellung bis Ende 2030.
- **Fahrzeuge laut Land Tirol** (20.11.2025,
  [Pressemeldung](https://www.tirol.gv.at/presse/meldungen/meldung/dekarbonisierung-zillertalbahn/)):
  „sechs Stück vierteilige Akku-Hybrid-Schmalspurschienenfahrzeuge“, rund 80 m lang, mindestens
  180 Sitzplätze und 24 Fahrradstellplätze.
- **Markterkundung:** TED 418590-2025 (30.06.2025), gemeinsam für Murtalbahn, Pinzgauer Lokalbahn
  und Zillertalbahn. Laut
  [LOK Report](https://www.lok-report.de/news/europa/item/59559-oesterreich-markterkundung-schmalspurschienenfahrzeuge-fuer-die-murtalbahn-pinzgauer-lokalbahn-und-zillertalbahn.html)
  für die Zillertalbahn 6 vierteilige Akku-Hybrid-Triebzüge,
  Vergabe im ersten Quartal 2027, Betrieb im Zillertal ab Dezember 2030. Wikipedia nennt aus der
  Markterkundung eine „betriebliche Höchstgeschwindigkeit von 80 km/h“, alle Achsen beider Endwagen
  angetrieben, mindestens 204 Sitzplätze und 18 Fahrradstellplätze; die Zahlen des Landes Tirol
  (oben) weichen davon ab.
- **Ausschreibung:** TED **647851-2026** (21.09.2026,
  [Bekanntmachung](https://ted.europa.eu/de/notice/647851-2026/html)), „Schmalspurschienenfahrzeuge
  für die Murtalbahn, Pinzgauer Lokalbahn und Zillertalbahn“: Rahmenvereinbarung mit einem
  Auftragnehmer über Entwicklung, Herstellung, Lieferung, Zulassung und Instandhaltung von EMU und
  BEMU, Verhandlungsverfahren mit vorherigem Teilnahmewettbewerb, Höchstwert 569 Mio. €, Laufzeit
  96 Monate, Teilnahmeanträge bis 27.10.2026. Stückzahlen und technische Anforderungen stehen in den
  nicht öffentlichen Ausschreibungsunterlagen; die Bekanntmachung nennt weder Höchstgeschwindigkeit
  noch Beschleunigung. **Ein Zuschlag ist noch nicht bekanntgemacht.**
- **Finanzierung:** Der Bund erhöht das Investitionsprogramm für Privatbahnen ab 2027 um 25 Mio. €
  jährlich, unter anderem für Oberleitung, Ladeinfrastruktur und Unterwerke der Zillertalbahn
  ([BMIMI, 17.07.2026](https://www.bmimi.gv.at/en/service/press/releases/2026/0717-zillertalbahn.html)).

## Fahrzeitrechnung

Mindestfahrzeit aus zulässiger Geschwindigkeit und Längsneigung (`scripts/zillertalbahn/run.py`):

- **Beschleunigung** nach den Annahmen der TU-Wien-Studie (S. 46 ff.), als Nettowerte:
  - heutiger Wendezug: „0,65 m/s² bis 30 km/h, danach abfallend auf 0,225 m/s² bis 80 km/h“,
    Bremsverzögerung 0,8 m/s²;
  - Akku-Hybrid-Zug unter Oberleitung: „1,0 m/s² bis 28 km/h, danach abfallend auf 0,275 m/s² bis
    100 km/h“, im Akkubetrieb 0,9 m/s², Bremsverzögerung 1,0 m/s².
- **Zuglänge:** Eine Geschwindigkeitserhöhung gilt erst, wenn der ganze Zug den langsameren
  Abschnitt verlassen hat (Wendezug 69 m, neuer Zug 76 m).
- **Halte:** 30 Sekunden an allen 16 Zwischenhalten; 5 % Fahrzeitzuschlag auf die Mindestfahrzeit.

| Fahrzeug, Geschwindigkeit      | Mindestfahrzeit | mit 5 % Zuschlag |
| ------------------------------ | --------------- | ---------------- |
| Wendezug heute, V_zul heute    | 47,9 min        | 50,4 min         |
| Akku-Hybrid-Zug, V_zul heute   | 46,0 min        | 48,4 min         |
| Akku-Hybrid-Zug im Akkubetrieb | 46,2 min        | 48,6 min         |
| Akku-Hybrid-Zug, 70 → 80 km/h  | 45,0 min        | 47,4 min         |
| stärkerer Zug, V_zul heute     | 45,7 min        | 48,1 min         |
| stärkerer Zug, 70 → 80 km/h    | 44,6 min        | 46,9 min         |

- **Abgleich:** Mit Zuschlag entspricht die Rechnung für den heutigen Wendezug dem Fahrplan (50 bzw.
  51 Minuten); zwischen den Kreuzungsstellen weicht sie um bis zu rund eine Minute ab (`cmp.py`).
- **Neue Züge:** Die höhere Beschleunigung verkürzt die Fahrt um rund 2 Minuten, mit 80 statt
  70 km/h auf allen heutigen 70-km/h-Abschnitten um rund 3 Minuten. Grund ist der kurze Halteabstand
  (im Mittel 1,9 km) mit den Bahnhofsbereichen von 25–40 km/h; der Akkubetrieb kostet 0,2 Minuten.
- **Vergleich mit der Studie:** Die Studie simuliert 50:17/51:06 Minuten für den Wendezug und
  45:17/45:34 Minuten für den Akku-Hybrid-Zug und schreibt: „Der Fahrzeit-Unterschied zwischen
  a = 0,65 m/s² und a = 1,0 m/s² beträgt rund 5 Minuten.“ Die Rechnung hier ergibt rund 3 Minuten.
  Die Studie rechnet mit 80 km/h und nennt die Neutrassierung Aschau – Zell als geplantes Projekt;
  welche Streckengeschwindigkeiten und Haltezeiten sie im Einzelnen annimmt, ist hier nicht
  nachgerechnet.

### Beschleunigung im Vergleich mit Schmalspur-Triebzügen

Datenblätter des Herstellers Stadler:

| Triebzug                                       | Spurweite | Länge  | Leistung       | Anfahrzugkraft | Anfahrbeschleunigung | V_max    |
| ---------------------------------------------- | --------- | ------ | -------------- | -------------- | -------------------- | -------- |
| RhB ABe 4/16 „Capricorn“, vierteilig           | 1000 mm   | 76,4 m | 1600 kW max.   | 142 kN         | 0,95 m/s² brutto     | 120 km/h |
| NÖVOG Be 4/8 „Himmelstreppe“, Mariazellerbahn  | 760 mm    | 50,7 m | 1200 kW am Rad | 140 kN         | nicht angegeben      | 80 km/h  |
| Akku-Hybrid-Zug Zillertalbahn (Annahme Studie) | 760 mm    | 75,5 m | 1400 kW am Rad | 180 kN         | 1,0 m/s²             | 100 km/h |

Quellen:
[Capricorn, TMRHB0522d](https://www.bahnonline.ch/wp-content/uploads/2022/10/Datenblatt-Capricorn_Stadler.pdf),
[Himmelstreppe, TMNÖVOG1211d](https://web.archive.org/web/20120316164029/http://www.stadlerrail.com:80/media/uploads/TMNOVOG1211_d.pdf)
(Dienstmasse tara ca. 75 t).

- **Anfahrbeschleunigung:** 1,0 m/s² entspricht dem Capricorn, dem vierteiligen Triebzug gleicher
  Länge.
- **Beschleunigung bei höherer Geschwindigkeit:** Die Kurve der Studie (a · v ≈ 7,7 W/kg bei 28 und
  bei 100 km/h) entspricht bei rund 120 t etwa 925 kW Beschleunigungsleistung, rund zwei Dritteln der
  angenommenen 1400 kW am Rad. Die Himmelstreppe hat 1200 kW am Rad bei rund 75 t Leergewicht
  (16 W/kg). Die Studie liegt hier also eher vorsichtig.
- **Stärkerer Zug** (obere Variante der Rechnung, `neu-stark`): 1,0 m/s² bis 40 km/h, danach
  abfallend mit 11 W/kg, wie beim Capricorn mit voller Anfahrzugkraft bis rund 40 km/h. Er ist
  gegenüber der Studienkurve rund 0,3 Minuten je Fahrt schneller (Tabelle oben).

## Takt und Garniturenbedarf

Kreuzungsbedingung im Taktfahrplan (`scripts/zillertalbahn/plan.py`): Zwischen zwei Kreuzungen
eines Zuges liegt eine Taktzeit an Berg- plus Talfahrzeit; eine Differenz wird als
Kreuzungsaufenthalt eingeplant. Gekreuzt wird in einem Bahnhof mit Ausweiche (1 Minute Zuschlag)
oder ohne Halt irgendwo auf einem zweigleisigen Abschnitt. Die Wendezeiten liegen damit fest: Der
Zug, der in der letzten Kreuzungsstelle vor Mayrhofen gekreuzt hat, muss nach der Wende dort wieder
einen Zug kreuzen; Berg- und Talfahrt ab dieser Kreuzungsstelle und die Wendezeit ergeben zusammen
ein Vielfaches der Taktzeit, ebenso in Jenbach. Mindestwendezeit 5 Minuten (Annahme).

Annahme Ausweichen: alle Bahnhöfe des Streckenbands außer Rotholz. Ob jeder dieser Bahnhöfe eine für
Kreuzungen nutzbare Ausweiche hat, ist nicht aus einer Quelle belegt; die Fahrplanaufenthalte von
1–2 Minuten in Strass, Fügen-Hart, Uderns, Kaltenbach-Stumm, Aschau, Zell am Ziller und
Ramsau-Hippach deuten darauf hin.

| Taktzeit | Wendezug heute | Akku-Hybrid-Zug | Akku-Hybrid-Zug, 80 km/h | stärkerer Zug, 80 km/h |
| -------- | -------------- | --------------- | ------------------------ | ---------------------- |
| 60 min   | 2              | 2               | 2                        | 2                      |
| 30 min   | 4 (5)          | 4 (5)           | 4 (5)                    | 4 (5)                  |
| 20 min   | 7              | 7               | 6                        | 6                      |
| 15 min   | 11             | 11              | 11                       | 10                     |

Garnituren je Taktzeit; in Klammern mit der heutigen Fahrplanlage in Jenbach.

- **30-Minuten-Takt:** 4 Garnituren mit Kreuzungen auf den drei zweigleisigen Abschnitten. Heute
  sind es 5, weil in Jenbach 31 Minuten gewendet wird (an :08, ab :09). Bleibt diese Fahrplanlage,
  bleibt es auch mit den neuen Zügen bei 5: Mit der festen Wende in Jenbach müssten die
  Kreuzungsstellen bei 29 und 59 Minuten Berg- plus Talfahrt ab Jenbach liegen; dort gibt es keine.
  Das gilt auch für Eilzüge ohne Halt an den Haltestellen (unten). Die Studie: Weniger Umläufe gehen
  nur, wenn die Fahrzeit „deutlich unter 45 min“ liegt.
- **20-Minuten-Takt:** 7 Garnituren mit den heutigen Zügen und mit dem Akku-Hybrid-Zug; 6 mit dem
  Akku-Hybrid-Zug, wenn er 80 km/h fährt oder in den Bahnhöfen 40 km/h (unten). Am Knoten Jenbach
  wiederholen sich die Übergangszeiten zu den Zügen im 30-Minuten-Takt erst nach einer Stunde.
- **15-Minuten-Takt:** 11 Garnituren, mit Kreuzungen in acht Bahnhöfen und 22–27 Minuten
  Kreuzungsaufenthalt je Umlauf, weil Bahnhöfe und zweigleisige Abschnitte nicht im
  Fahrzeitabstand von 7,5 Minuten liegen. 10 Garnituren: mit dem stärkeren Zug und 80 km/h, mit
  einer Ausweiche in Kapfing (km 11,7) und dem Akku-Hybrid-Zug, mit den heutigen Zügen erst mit
  einem zweigleisigen Abschnitt Kapfing – Uderns (km 11,7–12,5). Weniger als 10 Garnituren ergibt
  keine der gerechneten Maßnahmen. Die Studie nennt für einen 15-Minuten-Takt „bis zu
  8 Einheiten“ plus Reserve und empfiehlt „10 Zügen (6 + 4 Angebotsverdichtung)“; sie rechnet die
  Wendezeiten nicht aus den Kreuzungsstellen.

### Freie Taktzeiten und Endstellen

Statt fester Taktzeiten: Für jede Taktzeit von 15 bis 60 Minuten und jede Endstelle mit Ausweiche
rechnet `scan.py` den Garniturenbedarf und die **Pufferzeit** (Garnituren × Taktzeit minus Fahrzeit,
Mindestwendezeiten und Kreuzungsaufenthalte, je Umlauf). Gezeigt ist die kürzeste Taktzeit je
Garniturenzahl mit mindestens 2 Minuten Puffer, in Klammern der Puffer; Wende in Jenbach frei:

| Garnituren | Fügen-Hart | Uderns     | Kaltenbach-Stumm | Aschau     | Zell      | Mayrhofen |
| ---------- | ---------- | ---------- | ---------------- | ---------- | --------- | --------- |
| 2          | 25 (8,0)   | 27 (2,9)   | 33 (3,3)         | 39 (3,8)   | 48 (8,4)  | 58 (5,2)  |
| 3          | 19 (10,9)  | 21 (11,8)  | 26 (10,9)        | 29 (12,7)  | 30 (2,3)  | 42 (15,2) |
| 4          | 15¹ (17,9) | 19 (20,8)  | 19 (6,2)         | 21 (9,5)   | 26 (11,3) | 29 (5,0)  |
| 5          | 15¹        | 15¹ (15,8) | 17 (19,2)        | 19 (13,8)  | 21 (8,5)  | 25 (10,0) |
| 6          | 15¹        | 15¹        | 17               | 17 (24,8)  | 19 (19,4) | 21 (6,3)  |
| 7          | 15¹        | 15¹        | 15¹ (29,2)       | 15¹ (17,8) | 19        | 19 (7,4)  |

Minuten, Wendezug heute; ¹ untere Grenze der Rechnung (15 Minuten). Mit dem Akku-Hybrid-Zug und
80 km/h verschieben sich die Werte um 1–2 Minuten, zum Beispiel Mayrhofen mit 6 Garnituren 20
statt 21 Minuten, mit 7 Garnituren 18 statt 19.

- **Mit 5 Garnituren**, so vielen wie heute, sind ein 25-Minuten-Takt bis Mayrhofen oder ein
  15-Minuten-Takt bis Uderns möglich.
- **Mit 3 Garnituren** fährt ein 30-Minuten-Takt bis Zell, allerdings mit nur 2 Minuten Puffer.

### Vordertal im 15-Minuten-Takt

Für das Vordertal, wo nach dem Beschluss der ZVB von 2025 Oberleitung vorgesehen ist (Jenbach –
Kaltenbach/Uderns, siehe [Neue Züge](#neue-züge-ausschreibung)): Takt 15 Minuten bis zur Endstelle, jede zweite Fahrt weiter nach Mayrhofen.
Periodische Rechnung mit `pattern.py` (Rechenweg wie in der Stubaitalbahn-Analyse, mit zweigleisigen
Abschnitten; Talfahrten in Jenbach im 15-Minuten-Abstand ±2 Minuten). Die Rechnung findet zulässige
Fahrpläne, nicht sicher den besten; die Werte sind eine obere Grenze.

| Endstelle des 15-Minuten-Takts | Wendezug heute | Akku-Hybrid-Zug | Akku-Hybrid-Zug, 80 km/h |
| ------------------------------ | -------------- | --------------- | ------------------------ |
| Fügen-Hart                     | 7              | 7               | 7                        |
| Uderns                         | 8              | 7               | 7                        |
| Kaltenbach-Stumm               | 9              | 9               | 9                        |

Zum Vergleich: 30-Minuten-Takt bis Mayrhofen 4–5, 15-Minuten-Takt bis Mayrhofen 10–11 Garnituren.
Ein 15-Minuten-Takt bis Fügen-Hart oder Uderns kostet also 2–3 Garnituren mehr als heute. Fahrzeit
und Mindestwendezeiten allein ergäben 5–6; der Rest geht in Kreuzungsaufenthalten und Wendezeiten
auf, die nicht in den Takt passen.

### Geschwindigkeit in den Bahnhöfen

In den Bahnhöfen mit Ausweiche gelten heute meist 30–40 km/h, in Jenbach, Zell und Mayrhofen
25 km/h; Gagering hat keine eigene Beschränkung (VzG-Grafik).
Gerechnet wurde, was eine Anhebung auf mindestens 40 bzw. 60 km/h im Bereich von 0,35 km um jeden
Bahnhof mit Ausweiche und die Endbahnhöfe bringt (`ZB_BF_V`):

| Bahnhöfe           | Wendezug heute: Fahrzeit / 20 min / 15 min | Akku-Hybrid-Zug: Fahrzeit / 20 min / 15 min |
| ------------------ | ------------------------------------------ | ------------------------------------------- |
| heute              | 50,4 min / 7 / 11                          | 48,5 min / 7 / 11                           |
| mindestens 40 km/h | 48,8 min / 7 / 11                          | 46,9 min / 6 / 10                           |
| mindestens 60 km/h | 47,6 min / 6 / 11                          | 45,3 min / 6 / 10                           |

Fahrzeit Jenbach – Mayrhofen, Mittel beider Richtungen. Beim 30-Minuten-Takt bleibt es in allen
Fällen bei 4 (5) Garnituren.

### Eilzüge

Ohne Halt an den Haltestellen (Rotholz, Kapfing, Ried, Angererbach-Ahrnbach, Erlach, Laimach,
Bichl) sinkt die Fahrzeit mit den heutigen Zügen auf 43,6 Minuten, mit dem Akku-Hybrid-Zug und
80 km/h auf 41,5 Minuten; mit Halt nur in Fügen-Hart, Kaltenbach-Stumm und Zell auf 39 bzw.
37 Minuten. Am Garniturenbedarf ändert das nichts: 4 Garnituren im 30-Minuten-Takt, mit der
heutigen Fahrplanlage in Jenbach 5.

### Bus

Die Buslinie 8330 Jenbach – Mayrhofen fährt am Dienstag 2027-03-09 12-mal je Richtung und braucht
58–65 Minuten, der Zug 50 Minuten (Verbund-GTFS). Anders als im Stubaital ist hier der Zug das
schnellere Verkehrsmittel.

## Ergebnis

- **Heute** sind auf der bestehenden Infrastruktur rechnerisch möglich: 30-Minuten-Takt mit 4
  Garnituren statt 5, wenn die Wende in Jenbach nicht überschlagend sein muss; 20-Minuten-Takt mit
  7; 15-Minuten-Takt mit 11.
- **Die Akku-Hybrid-Züge** verkürzen die Fahrt Jenbach – Mayrhofen nach dieser Rechnung um rund
  2 Minuten, mit 80 km/h um rund 3 Minuten (Studie: rund 5 Minuten). Im 30-Minuten-Takt ändert das
  am Garniturenbedarf nichts, auch nicht mit der heutigen Fahrplanlage in Jenbach (5). Im
  20-Minuten-Takt spart der Akku-Hybrid-Zug mit 80 km/h eine Garnitur (6 statt 7). Die angenommene
  Beschleunigung liegt im Bereich vergleichbarer Schmalspur-Triebzüge, bei höherer Geschwindigkeit
  eher vorsichtig; ein stärkerer Zug spart rund 0,3 Minuten mehr.
- **Sechs neue Züge** reichen für den 30-Minuten-Takt mit 4–5 Garnituren und 1–2 Reservezügen, und
  rechnerisch für einen 20-Minuten-Takt ohne Reserve, wenn 80 km/h oder 40 km/h in den Bahnhöfen
  gefahren werden. Ein 15-Minuten-Takt bis Mayrhofen braucht 10–11 Garnituren, mehr als
  ausgeschrieben; die Studie empfiehlt 10 Züge.
- **Ein 15-Minuten-Takt im Vordertal** (bis Fügen-Hart oder Uderns, jede zweite Fahrt bis
  Mayrhofen) braucht nach der Rechnung 7 Garnituren, 2–3 mehr als der 30-Minuten-Takt.
- **Höhere Geschwindigkeit in den Bahnhöfen** (mindestens 40 km/h) bringt 1,5 Minuten je Richtung
  und mit dem Akku-Hybrid-Zug je eine Garnitur weniger im 20- und 15-Minuten-Takt. Eilzüge sparen
  Fahrzeit, aber keine Garnitur.

Ob und mit welchem Aufwand V_zul angehoben oder Ausweichen gebaut werden können, ist örtlich und
betrieblich zu prüfen; die Rechnung beziffert nur Fahrzeit und Garniturenbedarf.
