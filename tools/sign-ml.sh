#!/bin/sh
set -eu
app=$1
lib="$app/Contents/Resources/ml/libonnxruntime.dylib"
exe="$app/Contents/MacOS/inkday"
for bin in "$lib" "$exe"; do
  lipo -info "$bin"
  archs=$(lipo -archs "$bin")
  for cpu in arm64 x86_64; do echo "$archs" | grep -qw "$cpu"; done
done
# The library keeps Microsoft's signature, so sign the app without --deep. Never regenerate hashes from a bundle.
codesign --verify --strict "$lib"
(cd "$app/Contents/Resources/ml" && shasum -a 256 -c manifest.sha256)
codesign --force --sign - "$app"
codesign --verify --strict --deep "$app"
"$exe" --entity-smoke
