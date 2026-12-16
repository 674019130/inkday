#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
version=$(node -p "require('./package.json').version")
out=src-tauri/target/universal-apple-darwin/release/bundle
app="$out/macos/Inkday.app"
dmg="$out/dmg/Inkday_${version}_universal.dmg"
if [ -d "$app" ] || [ -e "$dmg" ]; then
  old=$(mktemp -d src-tauri/target/archive-release.XXXXXX)
  echo 'Previous local universal build preserved before rebuilding the native ML bundle.' > "$old/README.md"
  if [ -d "$app" ]; then mv "$app" "$old/"; fi
  if [ -e "$dmg" ]; then mv "$dmg" "$old/"; fi
  echo "Previous build: $old"
fi
node_modules/.bin/tauri build --bundles app --target universal-apple-darwin
sh tools/sign-ml.sh "$app"
stage=$(mktemp -d)
ditto "$app" "$stage/Inkday.app"
ln -s /Applications "$stage/Applications"
mkdir -p "$(dirname "$dmg")"
hdiutil create -volname Inkday -srcfolder "$stage" -format UDZO "$dmg" >/dev/null
echo "$app"
echo "$dmg"
