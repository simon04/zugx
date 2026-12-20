#!/usr/bin/env bash
# Zusatzexperimente auf dem nationalen Modell (FV + REX/CJX): Fahrzeugpreis, Systemzeiten,
# Durchbindung, Umsteigewiderstand, freie Grenzzeiten. Aufruf aus dem Repository (≈ 30–40 min auf 10 Kernen).
set -euo pipefail
cargo build --release -q -p zugx-weiss
W=target/release/weiss
OUT=docs/weisser-fahrplan/at
# NETZ_DIR=.cache/netz-2027-11-16: Modelle eines anderen Tages (netz-tag.sh)
D=${NETZ_DIR:-packages/netz/data}
NETZ=$D/netz.toml
mkdir -p "$OUT/umsteigen-10"

$W scenarios "$NETZ" --sym --rounds 6 --out "$OUT" > /dev/null 2> "$OUT/scenarios.log"
$W durch "$NETZ" --sym --rounds 4 --out "$OUT" > /dev/null 2> "$OUT/durch.log"
# dieselben Fragen mit 10′ Umsteigewiderstand je Umstieg
$W durch "$NETZ" --sym --rounds 4 --penalty 10 --out "$OUT/umsteigen-10" > /dev/null 2> "$OUT/umsteigen-10/durch.log"
$W travel "$NETZ" --sym --penalty 10 --iter 3000000 --restarts 16 --rounds 8 --random 2 \
  --out "$OUT/umsteigen-10" > "$OUT/umsteigen-10/travel.md" 2> "$OUT/umsteigen-10/travel.log"
$W knots "$NETZ" --sym --penalty 10 --out "$OUT/umsteigen-10" > /dev/null 2> "$OUT/umsteigen-10/knots.log"
# Grenzzeiten frei: was kosten die festen Minuten an Brenner, Passau, Buchs, Břeclav …?
mkdir -p "$OUT/grenze-frei"
$W travel "$NETZ" --sym --free-border --iter 3000000 --restarts 16 --rounds 8 --random 2 \
  --out "$OUT/grenze-frei" > "$OUT/grenze-frei/travel.md" 2> "$OUT/grenze-frei/travel.log"
rm -f "$OUT"/umsteigen-10/model-*.json "$OUT"/grenze-frei/model-*.json
