#!/usr/bin/env bash
# Recreates the open-arc branch in the Chromium checkout: the pinned base revision plus our patches.
set -euo pipefail
source "$(dirname "$0")/env.sh"
cd "$SRC"
if ! git diff --quiet || ! git diff --cached --quiet; then
  echo "Chromium checkout has uncommitted changes; commit or stash them first." >&2
  exit 1
fi
# Sync dependencies at the base revision first; gclient checks src out at that revision too.
git cat-file -e "$BASE^{commit}" 2>/dev/null || git fetch --depth=1 origin "$BASE"
(cd "$CHROMIUM_DIR" && gclient sync -D --no-history --nohooks --revision "src@$BASE")
git checkout -q -B "$BRANCH" "$BASE"
shopt -s nullglob
patches=("$PATCHES"/*.patch)
if ((${#patches[@]})); then git am -q --3way "${patches[@]}"; fi
# The string rename touches every translation file, so it is regenerated rather
# than kept as a patch.
python3 "$OPEN_ARC_DIR/chromium/tools/rebrand_strings.py"
git commit -q -a -F "$OPEN_ARC_DIR/chromium/tools/rebrand_strings_commit.txt"
echo "Applied ${#patches[@]} patches and the string rename onto $(git rev-parse --short "$BASE")."
