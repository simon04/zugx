#!/usr/bin/env bash
# Die Läufe auf dem ganzen Netz (run-full.sh, ≈ 2–3 h auf 10 Kernen) auf einem anderen Rechner.
# Dort braucht es nur ssh und rsync; Rust nur, wenn die Plattform anders ist (sonst wird das lokale
# Binary kopiert). Node nicht, die NGE-Links entstehen lokal.
#
#   scripts/weisser-fahrplan/remote.sh push  HOST [DIR]   Quellen und Daten kopieren, bauen
#   scripts/weisser-fahrplan/remote.sh run   HOST [DIR]   run-full.sh im Hintergrund starten
#   scripts/weisser-fahrplan/remote.sh log   HOST [DIR]   Fortschritt ansehen
#   scripts/weisser-fahrplan/remote.sh fetch HOST [DIR]   Ergebnisse holen, NGE-Links lokal bauen
#
# NETZ_DIR=.cache/netz-2027-11-16 vor push und run: Modelle eines anderen Tages (netz-tag.sh).
# HOST wie für ssh (user@rechner oder ein Eintrag aus ~/.ssh/config), DIR Standard: zugx-weiss.
# Aufruf aus dem Repository.
set -euo pipefail
cmd=${1:?push|run|log|fetch}
host=${2:?HOST}
dir=${3:-zugx-weiss}
out=docs/weisser-fahrplan/voll

case $cmd in
push)
  ssh "$host" "mkdir -p $dir"
  # nur was weiss braucht: Workspace (alle Manifeste), Netz-Modelle, Karte, Skripte
  rsync -az --delete --relative \
    Cargo.toml Cargo.lock crates \
    packages/netz/data/netz.toml packages/netz/data/regions \
    packages/vzg/data/boundaries.toml packages/vzg/data/geometry.toml \
    scripts/weisser-fahrplan ${NETZ_DIR:+"$NETZ_DIR"} \
    "$host:$dir/"
  if ssh "$host" "test -x \$HOME/.cargo/bin/cargo"; then
    ssh "$host" "cd $dir && mkdir -p $out && \$HOME/.cargo/bin/cargo build --release -q -p zugx-weiss && echo gebaut"
  elif [ "$(ssh "$host" 'uname -sm')" = "$(uname -sm)" ]; then
    # kein Rust dort, gleiche Plattform: das lokale Binary mitnehmen
    cargo build --release -q -p zugx-weiss
    ssh "$host" "mkdir -p $dir/target/release $dir/$out"
    rsync -az target/release/weiss "$host:$dir/target/release/weiss"
    echo "Binary kopiert"
  else
    echo "dort fehlt Rust: curl https://sh.rustup.rs -sSf | sh" >&2
    exit 1
  fi
  ;;
run)
  ssh "$host" "cd $dir && PATH=\$HOME/.cargo/bin:\$PATH W=target/release/weiss NGE=0 NETZ_DIR=${NETZ_DIR:-} nohup scripts/weisser-fahrplan/run-full.sh > run-full.log 2>&1 < /dev/null & echo gestartet"
  ;;
log)
  ssh "$host" "cd $dir && tail -3 run-full.log; ls -lt $out | head; pgrep -fl 'release/weiss' || echo 'weiss läuft nicht (fertig?)'"
  ;;
fetch)
  rsync -az "$host:$dir/$out/" "$out/"
  node scripts/weisser-fahrplan/nge.ts "$out"/model-*.json > /dev/null
  rm -f "$out"/model-*.json "$out"/model-*.nge.json "$out"/pesp.json
  git status --short "$out"
  ;;
*)
  echo "push|run|log|fetch" >&2
  exit 1
  ;;
esac
