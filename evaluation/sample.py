"""Use only an externally supplied public corpus. Samples stay outside the repo."""
import csv,json,random,sys
from pathlib import Path
with open(sys.argv[1],encoding='utf8') as f:
    rows=list(dict.fromkeys(r['review'].strip() for r in csv.DictReader(f) if 8<=len(r['review'])<=150 and '//@' not in r['review']))
random.Random(1729).shuffle(rows)
print('eligible',len(rows))
for name,items in [('dev',rows[:2000]),('check',rows[2000:5000]),('final',rows[5000:7000]),('reserve',rows[7000:10000]),('unseen',rows[10000:11000]),('audit',rows[11000:13000])]:
    Path(sys.argv[2]+'-'+name+'.json').write_text(json.dumps(items,ensure_ascii=False))
