#!/bin/sh
# Compiles native/*.swift for arm64 and x86_64 into one executable. The plugin's
# panel is built without options; build-dmg.sh adds the updater's options for the
# dmg's app only.
#   sh packaging/compile-panel.sh <output> [swiftc options...]
set -eu
out="$1"; shift
for arch in arm64 x86_64; do
  swiftc -swift-version 5 -target "$arch-apple-macosx15.4" -O "$@" native/*.swift -o "$out-$arch"
done
lipo -create "$out-arm64" "$out-x86_64" -output "$out"
rm "$out-arm64" "$out-x86_64"
