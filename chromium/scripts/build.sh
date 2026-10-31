#!/usr/bin/env bash
# Builds Open Arc. JOBS caps parallel compiles (8 keeps a 16 GB Mac out of swap); extra arguments go to autoninja.
set -euo pipefail
source "$(dirname "$0")/env.sh"
cd "$SRC"
mkdir -p "$OUT"
cmp -s "$OPEN_ARC_DIR/chromium/args.gn" "$OUT/args.gn" || cp "$OPEN_ARC_DIR/chromium/args.gn" "$OUT/args.gn"
gn gen "$OUT" >/dev/null
autoninja -C "$OUT" -j "${JOBS:-8}" "$@" chrome
echo "Built $SRC/$OUT/Open Arc.app"
