#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
app="src-tauri/target/universal-apple-darwin/release/bundle/macos/Inkday Preview.app"
if [ -d "$app" ] || [ -d src-tauri/target/records-ui ]; then
  archive=$(mktemp -d src-tauri/target/archive-records.XXXXXX)
  echo 'Previous local preview and web assets superseded by a new preview build.' > "$archive/README.md"
  if [ -d "$app" ]; then mv "$app" "$archive/"; fi
  if [ -d src-tauri/target/records-ui ]; then mv src-tauri/target/records-ui "$archive/"; fi
fi
node_modules/.bin/tauri build --config '{"identifier":"app.inkday.records-preview","productName":"Inkday Preview","build":{"frontendDist":"target/records-ui","beforeBuildCommand":"sh tools/fetch-ort.sh && npm run typecheck && vite build --outDir src-tauri/target/records-ui"}}' --bundles app --target universal-apple-darwin
sh tools/sign-ml.sh "$app"
