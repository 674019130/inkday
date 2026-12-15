#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
if [ ! -x src-tauri/target/ml/inkday-recognizer ]; then sh tools/build-recognizer.sh; fi
app="src-tauri/target/aarch64-apple-darwin/release/bundle/macos/Inkday Preview.app"
if [ -d "$app" ] || [ -d src-tauri/target/records-ui ]; then
  archive=$(mktemp -d src-tauri/target/archive-records.XXXXXX)
  echo 'Previous local preview and web assets superseded by a new preview build.' > "$archive/README.md"
  if [ -d "$app" ]; then mv "$app" "$archive/"; fi
  if [ -d src-tauri/target/records-ui ]; then mv src-tauri/target/records-ui "$archive/"; fi
fi
node_modules/.bin/tauri build --config src-tauri/tauri.preview.conf.json --bundles app --target aarch64-apple-darwin
codesign --force --sign - "$app"
codesign --verify --strict "$app"
test -x "$app/Contents/Resources/inkday-recognizer"
