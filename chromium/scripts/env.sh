# Shared settings for the Open Arc Chromium scripts. Override any of these in your environment.
OPEN_ARC_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
CHROMIUM_DIR="${CHROMIUM_DIR:-$OPEN_ARC_DIR/../chromium}"
DEPOT_TOOLS_DIR="${DEPOT_TOOLS_DIR:-$OPEN_ARC_DIR/../depot_tools}"
SRC="$CHROMIUM_DIR/src"
OUT="${OUT:-out/Default}"
BRANCH=open-arc
BASE="$(cat "$OPEN_ARC_DIR/chromium/CHROMIUM_REVISION")"
PATCHES="$OPEN_ARC_DIR/chromium/patches"
export PATH="$DEPOT_TOOLS_DIR:$PATH"
