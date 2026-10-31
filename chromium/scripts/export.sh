#!/usr/bin/env bash
# Writes the commits on the open-arc branch back out as patch files, one per commit.
set -euo pipefail
source "$(dirname "$0")/env.sh"
cd "$SRC"
rm -f "$PATCHES"/*.patch
git format-patch -q --no-signature --zero-commit --no-numbered -o "$PATCHES" "$BASE..$BRANCH"
ls "$PATCHES"
