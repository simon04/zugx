#!/bin/sh
# France's timetable from SNCF's current GTFS: download if changed, rebuild, about half a minute.
# SNCF renews it almost daily and wants derived data updated with it (docs/data-flow.md, France).
# Only what is really different changes: days gone by stay, and the few days a version adds at the end
# wait until it's four weeks (packages/gtfs/src/keep-past.ts).
#   scripts/update-fr.sh        then look at `git diff --stat` and commit
#   scripts/update-fr.sh --keep-end --minutes=1
#                               a small update: no new days at the end, no moves by a minute only
#   scripts/update-fr.sh --force  rebuild although SNCF's file is unchanged
set -eu
cd "$(dirname "$0")/.."
export COUNTRY=fr
force=
options=
for a in "$@"; do
  case $a in
    --force) force=1 ;;
    --keep-end | --minutes=*) options="$options $a" ;;
    *) echo "unknown option $a" >&2; exit 2 ;;
  esac
done
# SNCF's version as downloaded, and merged into the one before: what is built
zip=.cache/fr-sncf/download.zip
gtfs=.cache/fr-sncf/gtfs.zip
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
if [ "$before" = "$(cksum "$zip")" ] && [ -z "$force" ]; then
  echo "SNCF's GTFS is unchanged (--force rebuilds anyway)"
  exit 0
fi
if [ -f "$gtfs" ]; then
  merged=.cache/fr-sncf/merged.zip
  # shellcheck disable=SC2086 # several options
  pnpm exec vpx packages/gtfs/src/keep-past.ts "$gtfs" "$zip" "$merged" $options
  mv "$merged" "$gtfs"
else
  cp "$zip" "$gtfs"
fi
for task in db:build stations:build; do pnpm exec vp run "$task"; done
# no HAFAS name lookups: it has no French train names
NAMES=0 pnpm exec vp run trains:build
for task in departures:build netz:build route:export; do pnpm exec vp run "$task"; done
pnpm exec vp check --fix packages/route/data/fr
# calendars and the statistics' trains keep their index of the last commit
old=$(mktemp -d)
trap 'rm -rf "$old"' EXIT
git archive HEAD packages/trains/data/fr/departures packages/netz/data/fr | tar -xf - -C "$old"
pnpm exec vpx packages/gtfs/src/stable-pools.ts "$old" packages/trains/data/fr/departures \
  packages/netz/data/fr/corridors packages/netz/data/fr/workings-*/ packages/netz/data/fr/stats-*.toml
pnpm exec vp run route:build
if [ -z "$(git status --porcelain -- 'packages/*/data/fr/*')" ]; then
  echo "nothing to commit: only the period of SNCF's GTFS moved"
else
  git diff --shortstat -- 'packages/*/data/fr/*'
fi
