#!/usr/bin/env bash
# Netzgrafik-Modelle (national + neun Länder, Werktag) für einen anderen Tag bauen, ohne die
# committeten Daten in packages/netz/data zu ändern: Ergebnis in .cache/netz-TAG/.
# Der Referenztag 2027-03-09 liegt in den Sperren von Korridor (Kufstein – Rosenheim – Salzburg)
# und Tauernbahn (9. 2. – 9. 7. 2027) und der Wiener Stammstrecke (bis Oktober 2027);
# Dienstag 2027-11-16 hat alle drei.
#
#   scripts/weisser-fahrplan/netz-tag.sh [2027-11-16]
#   NETZ_DIR=.cache/netz-2027-11-16 scripts/weisser-fahrplan/run.sh   (ebenso run-more, run-full)
set -euo pipefail
day=${1:-2027-11-16}
data=packages/netz/data
if [ -n "$(git status --porcelain -- "$data")" ]; then
  echo "$data hat lokale Änderungen; erst committen oder zurücksetzen" >&2
  exit 1
fi
./node_modules/.bin/vpx packages/netz/src/build.ts --day="$day" --netz-only > /dev/null
dir=.cache/netz-$day
rm -rf "$dir"
mkdir -p "$dir"
cp "$data/netz.toml" "$dir/"
# Zugdichte je Streckenkilometer (Karte takt-km.svg), mit dem Korridor über Rosenheim
./node_modules/.bin/vpx packages/netz/src/build.ts --day="$day" --density-only > /dev/null
cp "$data/density.toml" "$dir/"
for r in "$data"/regions/at-*/; do
  mkdir -p "$dir/regions/$(basename "$r")"
  cp "$r/netz.toml" "$dir/regions/$(basename "$r")/"
done
git checkout -- "$data"
echo "$dir: $(grep -m1 '^day' "$dir/netz.toml")"
