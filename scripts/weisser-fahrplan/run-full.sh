#!/usr/bin/env bash
# Experimente auf dem ganzen österreichischen Netz: nationales Modell plus die neun Länder-Modelle
# (`weiss … full`, siehe model::merge_full: S/R/Privatbahn ganz, Fern- und REX-Linien über die
# Zugnummern ergänzt).
# Aufruf aus dem Repository: scripts/weisser-fahrplan/run-full.sh   (≈ 2–3 h auf 10 Kernen)
set -euo pipefail
# W=… : fertiges Binary (remote.sh kopiert eins, wenn dort kein Rust ist)
if [ -z "${W:-}" ]; then
  cargo build --release -q -p zugx-weiss
  W=target/release/weiss
fi
OUT=docs/weisser-fahrplan/voll
# NETZ_DIR=.cache/netz-2027-11-16: Modelle eines anderen Tages (netz-tag.sh)
F=full${NETZ_DIR:+:$NETZ_DIR}
mkdir -p "$OUT"

$W bench "$F" --sym > "$OUT/bench.txt"
$W check "$F" --out "$OUT" > /dev/null
$W speed "$F" --name "ganzes Netz" --out "$OUT" > /dev/null
$W angebot "$F" > "$OUT/angebot.md"
$W pesp "$F" --sym --iter 4000000 --restarts 16 --clocks 15 \
  --title "Knotenuhren: heute und Umsteigeoptimum (ganzes Netz)" --out "$OUT" > "$OUT/pesp.md" 2> "$OUT/pesp.log"
# die Reisezeitsuche ist hier ≈ 100× teurer als national: nur ab heute, grobe Minutenwahl
$W travel "$F" --sym --coarse --only-today --iter 4000000 --restarts 8 --rounds 2 --name "Ganzes Netz" \
  --out "$OUT" > "$OUT/travel.md" 2> "$OUT/travel.log"
$W knots "$F" --sym --coarse --rounds 0 --nodes WHB,LZ,SBG,GRZ,IBK,KLU --out "$OUT" > /dev/null 2> "$OUT/knots.log"

# NGE=0 (Rechner ohne Node, siehe remote.sh): Modelle liegen lassen, NGE-Links später lokal
if [ "${NGE:-1}" = 1 ]; then
  node scripts/weisser-fahrplan/nge.ts "$OUT"/model-*.json > /dev/null
  rm -f "$OUT"/model-*.json "$OUT"/model-*.nge.json "$OUT"/pesp.json
fi
