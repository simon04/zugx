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
