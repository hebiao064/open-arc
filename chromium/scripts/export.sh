#!/usr/bin/env bash
# Writes the commits on the open-arc branch back out as patch files, one per commit.
set -euo pipefail
source "$(dirname "$0")/env.sh"
cd "$SRC"
rm -f "$PATCHES"/*.patch
git format-patch -q --no-signature --zero-commit --no-numbered -o "$PATCHES" "$BASE..$BRANCH"
# apply.sh regenerates the string rename, so don't keep it as a patch.
grep -l "Generated with open-arc/chromium/tools/rebrand_strings.py" "$PATCHES"/*.patch | xargs rm -f
ls "$PATCHES"
