#!/bin/sh
# France's timetable from SNCF's current GTFS: download if changed, rebuild, about half a minute.
# SNCF renews it almost daily and wants derived data updated with it (docs/data-flow.md, France).
#   scripts/update-fr.sh        then look at `git diff --stat` and commit
set -eu
cd "$(dirname "$0")/.."
export COUNTRY=fr
zip=.cache/fr-sncf/gtfs.zip
url=https://eu.ftp.opendatasoft.com/sncf/plandata/Export_OpenData_SNCF_GTFS_NewTripId.zip
mkdir -p .cache/fr-sncf
before=$(cksum "$zip" 2>/dev/null || true)
# download beside the old file: a broken download must not replace it
new=$zip.new
rm -f "$new"
if [ -f "$zip" ]; then
  curl -fsSL -R -z "$zip" -o "$new" "$url"
else
  curl -fsSL -R -o "$new" "$url"
fi
if [ -s "$new" ]; then
  unzip -tq "$new" >/dev/null
  mv "$new" "$zip"
fi
rm -f "$new"
if [ "$before" = "$(cksum "$zip")" ] && [ "${1:-}" != "--force" ]; then
  echo "SNCF's GTFS is unchanged (--force rebuilds anyway)"
  exit 0
fi
for task in db:build stations:build; do pnpm exec vp run "$task"; done
# no HAFAS name lookups: it has no French train names
NAMES=0 pnpm exec vp run trains:build
for task in departures:build netz:build route:export; do pnpm exec vp run "$task"; done
pnpm exec vp check --fix packages/route/data/fr
pnpm exec vp run route:build
