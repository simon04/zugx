#!/usr/bin/env bash
# Experimente auf dem ganzen österreichischen Netz: nationales Modell (FV, REX/CJX) plus alle
# S-, R- und Privatbahn-Linien der neun Länder-Modelle (`weiss … full`, siehe model::merge_full).
# Aufruf aus dem Repository: scripts/weisser-fahrplan/run-full.sh   (≈ 2–3 h auf 10 Kernen)
set -euo pipefail
cargo build --release -q -p zugx-weiss
W=target/release/weiss
OUT=docs/weisser-fahrplan/voll
mkdir -p "$OUT"

$W bench full --sym > "$OUT/bench.txt"
$W check full --out "$OUT" > /dev/null
$W speed full --name "ganzes Netz" --out "$OUT" > /dev/null
$W angebot full > "$OUT/angebot.md"
$W pesp full --sym --iter 4000000 --restarts 16 --clocks 15 \
  --title "Knotenuhren: heute und Umsteigeoptimum (ganzes Netz)" --out "$OUT" > "$OUT/pesp.md" 2> "$OUT/pesp.log"
$W travel full --sym --iter 4000000 --restarts 8 --rounds 2 --random 1 --name "Ganzes Netz" \
  --out "$OUT" > "$OUT/travel.md" 2> "$OUT/travel.log"
$W knots full --sym --rounds 1 --nodes WHB,LZ,SBG,IBK,GRZ,KLU,STP,WEL --out "$OUT" > /dev/null 2> "$OUT/knots.log"

node scripts/weisser-fahrplan/nge.ts "$OUT"/model-*.json > /dev/null
rm -f "$OUT"/model-*.json "$OUT"/model-*.nge.json "$OUT"/pesp.json
