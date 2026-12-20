# Weißer Fahrplan: Analyse-Skripte

Die Ist-Zahlen in [docs/weisser-fahrplan.md](../../docs/weisser-fahrplan.md) (§ 2). Python 3.11+,
nur Standardbibliothek; mit `-I` starten, Pfade als Argumente.

| Skript        | Eingabe                                                        | Ausgabe                                                                    |
| ------------- | -------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `baseline.py` | entpackter Bahn-GTFS der Mobilitätsverbünde, `stats-2027.toml` | Zug-km/Zugstunden je Gattung, gleichzeitig fahrende Züge, Halte je Station |
| `takt.py`     | `packages/netz/data/density.toml`                              | Streckenkilometer je Grundtakt und je Züge pro Tag                         |
| `floor.py`    | `packages/netz/data/density.toml`                              | Untergrenzen der Zug-km (Stundentakt überall, heutiger Grundtakt)          |

```sh
python3 -I scripts/weisser-fahrplan/baseline.py .cache/at-mvo-2027 packages/netz/data/stats-2027.toml
python3 -I scripts/weisser-fahrplan/takt.py packages/netz/data/density.toml
python3 -I scripts/weisser-fahrplan/floor.py packages/netz/data/density.toml
```

Referenztag ist in `baseline.py` fest Dienstag 2027-03-09.

## Experimente in Rust: `crates/weiss`

Die Experimente in [docs/weisser-fahrplan-ergebnisse.md](../../docs/weisser-fahrplan-ergebnisse.md)
rechnet das Programm `weiss` (`crates/weiss`, Rust, ohne externen Solver). Eingabe ist ein
Netzgrafik-Modell (`packages/netz/data/netz.toml`, `regions/<code>/netz.toml` oder `full` für das
ganze Netz: national plus alle S-, R- und Privatbahnlinien der Länder); Fahr- und Haltezeiten
bleiben wie heute, verschoben werden nur die Minuten der Linien.

| Befehl                   | macht                                                                                      |
| ------------------------ | ------------------------------------------------------------------------------------------ |
| `weiss check <netz>`     | § 7 der Planung: ITF-Kantencheck (Karte), Wende-Luft, Durchbindungen, Taktlücken           |
| `weiss speed <netz>`     | Luftlinien-Reisegeschwindigkeit heute je Knoten (Karte) und langsamste Relationen          |
| `weiss angebot <netz>`   | Mindestangebot: Fahrzeuge und Zug-km für Stundentakt überall, 30′ auf S-Bahn bzw. REX      |
| `weiss pesp <netz>`      | Simulated Annealing auf gewichtete Umsteigewartezeit, Zugfolge, Fahrzeuge; Knotenuhren     |
| `weiss explore <netz>`   | Pfadabhängigkeit: viele Zufallsstarts, schrittweiser Aufbau in verschiedenen Reihenfolgen  |
| `weiss minutes <netz>`   | Wert einer Minute je Abschnitt (`--pax`: in mittlerer Reisezeit)                           |
| `weiss travel <netz>`    | mittlere Reisezeit zwischen allen Knoten (Connection Scan) und Suche darauf; Gewinnerkarte |
| `weiss knots <netz>`     | Preis eines erzwungenen Vollknotens :00/:30 je Knoten                                      |
| `weiss scenarios <netz>` | Fahrzeugpreis gegen Reisezeit (mit/ohne Symmetrie); ITF-Systemzeiten strecken/kürzen       |
| `weiss durch <netz>`     | jede mögliche Durchbindung einzeln: Reisezeit und Fahrzeuge danach                         |
| `weiss bench <netz>`     | Größe des Modells, mittlere Reisezeit heute, Dauer einer Auswertung                        |
| `weiss taktmap`          | Karte Grundtakt je Streckenkilometer                                                       |

Gemeinsame Optionen: `--sym` (symmetrischer Fahrplan), `--free-border` (Grenzlinien nicht fest),
`--penalty <min>` (Umsteigewiderstand je Umstieg in der Reisezeit), `--strict-takt` (nur Linien
mit Takt in den Daten; sonst zählen zweistündliche Linien mit Lücken als 120′-Takt), `--iter`,
`--restarts`, `--rounds`, `--vehicle`, `--headway-weight`, `--out <dir>`.

`run.sh` (national und Länder, ≈ 30 min), `run-more.sh` (Zusatzexperimente, ≈ 40 min) und
`run-full.sh` (ganzes Netz, 2–3 h) rechnen alles neu und schreiben nach `docs/weisser-fahrplan/`;
`nge.ts` macht aus den Modell-JSON-Dateien Links in den Netzgrafik-Editor. `remote.sh` lässt
`run-full.sh` auf einem anderen Rechner laufen (nur ssh, rsync und Rust nötig, ≈ 7 MB werden
kopiert): `push HOST` kopiert und baut, `run HOST` startet im Hintergrund, `log HOST` zeigt den
Stand, `fetch HOST` holt die Ergebnisse und baut die NGE-Links lokal.

```sh
cargo build --release -p zugx-weiss
target/release/weiss travel packages/netz/data/netz.toml --sym --out /tmp/weiss
scripts/weisser-fahrplan/run.sh
```
