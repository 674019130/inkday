"""Private JSON lines protocol over stdin/stdout. No diary files or network."""
import json
import os
import sys
from pathlib import Path

root = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parents[1] / "ml"))
os.chdir(root)
sys.path.insert(0, str(root))
from v5.plan import Plan

model = Plan()
for request in sys.stdin:
    try:
        lines = json.loads(request)
        rows = []
        for text in lines:
            entities = model.predict(text)
            rows.append([{k: e.get(k) for k in ("span", "label", "score", "decision", "source", "candidates")} for e in entities])
        print(json.dumps(rows, ensure_ascii=False), flush=True)
    except Exception:
        print("null", flush=True)
