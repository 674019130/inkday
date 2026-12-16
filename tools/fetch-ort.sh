#!/bin/sh
# Puts Microsoft's ONNX Runtime universal2 library where the entity engine loads it from.
# The library is not kept in Git; this downloads the official release and checks it twice:
# the archive against Microsoft's published hash, the library against manifest.sha256.
# The library keeps Microsoft's Developer ID signature: re-signing it ad hoc gives different bytes on
# different macOS versions, which would break the manifest check on other machines.
set -eu
cd "$(dirname "$0")/.."
version=1.23.2
archive_sha=49ae8e3a66ccb18d98ad3fe7f5906b6d7887df8a5edd40f49eb2b14e20885809
dir=src-tauri/resources/ml
lib="$dir/libonnxruntime.dylib"
want=$(awk '$2 == "libonnxruntime.dylib" { print $1 }' "$dir/manifest.sha256")
have() { [ -f "$1" ] && [ "$(shasum -a 256 "$1" | cut -d' ' -f1)" = "$want" ]; }
if have "$lib"; then exit 0; fi
if [ -e "$lib" ]; then
  echo "$lib does not match manifest.sha256; move it aside and run this again." >&2
  exit 1
fi
tmp=$(mktemp -d)
name="onnxruntime-osx-universal2-$version"
curl -fsSL -o "$tmp/ort.tgz" "https://github.com/microsoft/onnxruntime/releases/download/v$version/$name.tgz"
echo "$archive_sha  $tmp/ort.tgz" | shasum -a 256 -c - >/dev/null
tar -xzf "$tmp/ort.tgz" -C "$tmp"
mkdir "$tmp/out"
cp "$tmp/$name/lib/libonnxruntime.$version.dylib" "$tmp/out/libonnxruntime.dylib"
if ! have "$tmp/out/libonnxruntime.dylib"; then
  echo "ONNX Runtime does not match manifest.sha256" >&2
  exit 1
fi
mv "$tmp/out/libonnxruntime.dylib" "$lib"
echo "$lib"
