#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export BUILD_DIR="${BUILD_DIR:-build-macos}"
export BUILD_TYPE=Release
./scripts/build.sh '-DCMAKE_OSX_ARCHITECTURES=arm64;x86_64' -DPATCH_GUI=ON -DBUILD_TESTING=ON -DPATCH_PORTABLE_AUDIO=OFF "$@"
app="$BUILD_DIR/Patch-IO.app"
codesign --verify --deep --strict --verbose=2 "$app"
for binary in "$app/Contents/MacOS/Patch-IO" "$app/Contents/Helpers/patch-io"; do
  archs="$(lipo -archs "$binary")"
  [[ " $archs " == *" arm64 "* && " $archs " == *" x86_64 "* ]] || exit 1
done
mkdir -p dist
ditto -c -k --norsrc --noextattr --noacl --keepParent "$app" dist/Patch-IO-macOS.zip
printf 'App: %s/%s\nArchive: %s/dist/Patch-IO-macOS.zip\n' "$PWD" "$app" "$PWD"
