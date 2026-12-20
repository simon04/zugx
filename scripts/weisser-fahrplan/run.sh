#!/usr/bin/env bash
# Alle Experimente und Abbildungen für docs/weisser-fahrplan-ergebnisse.md neu rechnen.
# Aufruf aus dem Repository: scripts/weisser-fahrplan/run.sh   (≈ 40 min auf 10 Kernen)
# Die Annealing-Läufe sind mit festen Seeds reproduzierbar; parallele Läufe (rayon) können bei
# Gleichstand in anderer Reihenfolge enden, die Zahlen weichen dann in der letzten Stelle ab.
set -euo pipefail
cargo build --release -q -p zugx-weiss
W=target/release/weiss
OUT=docs/weisser-fahrplan
# NETZ_DIR=.cache/netz-2027-11-16: Modelle eines anderen Tages (netz-tag.sh)
D=${NETZ_DIR:-packages/netz/data}
NETZ=$D/netz.toml
mkdir -p "$OUT/at"

$W taktmap --netz "$D" --out "$OUT"
$W check "$NETZ" --out "$OUT/at" > /dev/null
$W speed "$NETZ" --out "$OUT/at" > /dev/null
$W pesp "$NETZ" --sym --iter 3000000 --restarts 16 --clocks 15 \
  --title "Knotenuhren: heute und Umsteigeoptimum (Fernverkehr + REX/CJX)" --out "$OUT/at" > "$OUT/at/pesp.md" 2> "$OUT/at/pesp.log"
$W explore "$NETZ" --sym --iter 1500000 --n 48 --out "$OUT/at" > "$OUT/at/explore.md"
$W minutes "$NETZ" --sym --headway-weight 0 --iter 1500000 --seeds 8 --out "$OUT/at" > /dev/null 2>&1
$W minutes "$NETZ" --sym --pax --out "$OUT/at" > /dev/null 2>&1
$W travel "$NETZ" --sym --iter 3000000 --restarts 16 --rounds 12 --random 6 --out "$OUT/at" \
  > "$OUT/at/travel.md" 2> "$OUT/at/travel.log"
$W knots "$NETZ" --sym --out "$OUT/at" > /dev/null 2> "$OUT/at/knots.log"

# Länder, drei zugleich (jede Suche nutzt selbst mehrere Kerne, aber nicht alle)
region() {
  r=${1%%:*}
  mkdir -p "$OUT/$r"
  $W travel "$D/regions/$r/netz.toml" --sym --iter 2000000 --restarts 8 --rounds 4 --random 2 \
    --name "${1#*:}" --out "$OUT/$r" > "$OUT/$r/travel.md" 2> "$OUT/$r/travel.log"
}
export -f region
export W OUT D
printf '%s\n' at-1:Burgenland at-2:Kärnten at-3:Niederösterreich at-4:Oberösterreich at-5:Salzburg \
  at-6:Steiermark at-7:Tirol at-8:Vorarlberg at-9:Wien | xargs -P 3 -I{} bash -c 'region "$@"' _ {}
python3 -I scripts/weisser-fahrplan/regionen.py "$OUT" > "$OUT/regionen.md"

# Netzgrafik-Editor-Links (die Modelle selbst sind zu groß zum Einchecken)
node scripts/weisser-fahrplan/nge.ts "$OUT"/at/model-*.json "$OUT"/at-7/model-*.json > /dev/null
rm -f "$OUT"/*/model-*.json "$OUT"/*/model-*.nge.json "$OUT"/*/pesp.json
