from engine import train,generate,analyze
from random import Random
from pathlib import Path
import json
model=train()
rng=Random(82)
batches=[]
for i in range(36):
 mode=['normal','payments','normal','inventory','normal','auth-service'][i//6]
 rows=generate(rng,mode)
 metrics,findings=analyze(model,rows)
 events=[dict(zip(['trace','service','status','latency_ms','message'],r)) for r in rows]
 batches.append(dict(id=i+1,source='simulator',observed_at=f'2026-12-25T21:{44+i//20:02}:{i*3%60:02}Z',mode=mode,metrics=metrics,findings=findings,events=events))
Path('docs/replay.json').write_text(json.dumps(batches,separators=(',',':')))
