# Weststrecke: Analyse-Skripte

Zahlen für [docs/weststrecke.md](../../docs/weststrecke.md). Python 3.11+, nur Standardbibliothek; mit
`-I` starten, Pfade als Argumente.

```sh
python3 -I scripts/weststrecke/west.py .cache/at-mvo-2027 2027-10-12        # Zeiten je Zug an den Knoten
python3 -I scripts/weststrecke/sections.py .cache/at-mvo-2027 2027-10-12    # Züge je Stunde und Abschnitt
python3 -I scripts/weststrecke/punctuality.py packages/trains/data/punctuality-2026.toml packages/trains/data/trains-2026.full.toml
```

Referenztag Dienstag 2027-10-12: Zwischen 2027-02-08 und 2027-07-09 fährt der RJX Budapest – München
über Passau, der Fahrplan auf der Weststrecke ist dann nicht der Regelfahrplan.
