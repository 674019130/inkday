"""Run the actual offline helper, preserving only synthetic outputs."""
import json, subprocess, time
from pathlib import Path
start=time.perf_counter()
p=subprocess.Popen(['src-tauri/target/ml/inkday-recognizer'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
rows=[]
for name in ['matrix','blind']:
    rows += json.loads(Path('evaluation/'+name+'.json').read_text())
pred=[]
for i in range(0,len(rows),32):
    print(json.dumps([x['text'] for x in rows[i:i+32]]), file=p.stdin,flush=True)
    pred.extend(json.loads(p.stdout.readline()))
p.stdin.close()
assert p.wait()==0
Path('evaluation/model.json').write_text(json.dumps(pred,ensure_ascii=False))
print(len(pred),time.perf_counter()-start)
