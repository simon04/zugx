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

## Netzgrafiken

`node scripts/weststrecke/nge.ts [--json <dir>]` baut für V0, V1, V2, V4 und V5 eine Netzgrafik
(NGE-JSON über `packages/netz/src/nge.ts`) und schreibt Links in den Netzgrafik-Editor zwischen die
Marker `<!-- nge:begin -->`/`<!-- nge:end -->` in `docs/weststrecke.md`. V0 sind die Minuten aus
`west.py` (2027-10-12), die anderen Varianten Skizzen; die Minuten stehen direkt im Skript.
