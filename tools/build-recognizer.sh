#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
build=$(mktemp -d)
uv pip install --python ml/.venv/bin/python --target "$build/tools" pyinstaller==6.22.3
PYTHONPATH="$build/tools" ml/.venv/bin/python -m PyInstaller --onefile --paths ml --collect-data opencc \
 --exclude-module torch --exclude-module sklearn --exclude-module scipy --exclude-module pandas --exclude-module transformers \
 --exclude-module matplotlib --exclude-module huggingface_hub --exclude-module tensorflow --exclude-module IPython \
 --add-data "$PWD/ml/v5/artifacts:v5/artifacts" --workpath "$build/work" --specpath "$build" \
 --distpath "$build/dist" --name inkday-recognizer tools/recognizer.py
echo '["明天下午三点和 Sophia 开会"]' | "$build/dist/inkday-recognizer" | grep Sophia
mkdir -p src-tauri/target/ml
cp "$build/dist/inkday-recognizer" src-tauri/target/ml/
