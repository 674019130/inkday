#!/bin/sh
# Release build: a universal Inkday.app with the on-device recognizer inside, ad-hoc signed, and a .dmg.
# The recognizer is built from the local ml/ workspace, which is not part of the public repository;
# without it use `npm run tauri build`, which ships the rule-based recognizer only.
set -eu
cd "$(dirname "$0")/.."
version=$(node -p "require('./package.json').version")
out=src-tauri/target/universal-apple-darwin/release/bundle
app="$out/macos/Inkday.app"
dmg="$out/dmg/Inkday_${version}_universal.dmg"

if [ ! -x src-tauri/target/ml/inkday-recognizer ]; then sh tools/build-recognizer.sh; fi

node_modules/.bin/tauri build --config src-tauri/tauri.ml.conf.json --bundles app --target universal-apple-darwin

# Sign the nested recognizer first so the app seal covers a signed executable.
codesign --force --sign - "$app/Contents/Resources/inkday-recognizer"
codesign --force --sign - "$app"
codesign --verify --strict --deep "$app"
echo '["明天下午三点和 Sophia 开会"]' | "$app/Contents/Resources/inkday-recognizer" | grep -q Sophia

stage=$(mktemp -d)
cp -R "$app" "$stage/"
ln -s /Applications "$stage/Applications"
mkdir -p "$(dirname "$dmg")"
hdiutil create -volname Inkday -srcfolder "$stage" -ov -format UDZO "$dmg" >/dev/null
echo "$app"
echo "$dmg"
