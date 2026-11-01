# Open Arc on Chromium

Open Arc is moving from Electron to a patched Chromium, so it gets a real browser engine: Google sign-in, extensions and DRM video work as they do in Chrome. The Electron version at the repository root stays usable until this one catches up.

We don't fork Chromium. This folder holds a small set of patches applied on top of a pinned Chromium revision, the same approach Brave and Vivaldi use. Keep each patch small and focused. Put new features in new files where possible, so moving to a newer Chromium only means fixing a few hook points.

## Layout

```
CHROMIUM_REVISION   the Chromium commit the patches apply to
args.gn             build settings, copied into out/Default
patches/            one patch per change, in order
scripts/            apply, export and build helpers
```

## First-time setup

You need macOS with full Xcode, about 100 GB of free disk space and a few hours.

```bash
cd ..                                   # the folder that contains open-arc/
git clone https://chromium.googlesource.com/chromium/tools/depot_tools.git
export PATH="$PWD/depot_tools:$PATH"
sudo xcode-select -s /Applications/Xcode.app/Contents/Developer
xcodebuild -downloadComponent MetalToolchain
mkdir chromium && cd chromium
fetch --nohooks --no-history chromium   # the main repository alone is about 7 GB
cd ..
open-arc/chromium/scripts/apply.sh      # check out the pinned revision and apply our patches
(cd chromium && gclient runhooks)
open-arc/chromium/scripts/build.sh      # the first build takes 3–6 hours
open "chromium/src/out/Default/Open Arc.app"
```

The scripts expect `chromium/` and `depot_tools/` next to `open-arc/`. Set `CHROMIUM_DIR` or `DEPOT_TOOLS_DIR` if yours live elsewhere.

On a 16 GB Mac, keep parallel compiles at 8 or fewer (`JOBS=8`, the default). More than that pushes the machine into swap and the build slows to a crawl.

## Making a change

1. Edit the Chromium source in `chromium/src`, which is on the `open-arc` branch.
2. Build with `scripts/build.sh` and try it.
3. Commit in `chromium/src`, one commit per logical change. Amend or reorder commits to keep the history tidy.
4. Run `scripts/export.sh` to write the commits to `patches/`, then commit the patch files in this repository.

## The string rename

Renaming "Chromium" to "Open Arc" in user-visible strings touches every translation file, so it isn't kept as a patch. `tools/rebrand_strings.py` makes the change and `apply.sh` runs it after the patches, as the last commit on the branch; `export.sh` leaves that commit out. Change the script, not the generated commit.

## Moving to a newer Chromium

1. Put the new commit in `CHROMIUM_REVISION`.
2. Run `scripts/apply.sh`. If a patch no longer applies, fix the conflict, then run `git am --continue`.
3. Run `scripts/export.sh` to save the updated patches, and rebuild.
