#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
icons="$tmp/Patch-IO.iconset"
mkdir "$icons"
for size in 16 32 128 256 512; do
  sips -s format png -z "$size" "$size" ui/icon.svg --out "$icons/icon_${size}x${size}.png" >/dev/null
  sips -s format png -z "$((size*2))" "$((size*2))" ui/icon.svg --out "$icons/icon_${size}x${size}@2x.png" >/dev/null
done
iconutil -c icns "$icons" -o native/mac/Patch-IO.icns

sips -s format ico -z 256 256 ui/icon.svg --out native/desktop/Patch-IO.ico >/dev/null
