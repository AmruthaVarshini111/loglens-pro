"""Rebuild the reproducible 24-hour demo snapshot with Python 3."""
import sqlite3,random,math
from pathlib import Path
random.seed(29)
path=Path(__file__).parent/'static'/'logs.db'
if path.exists(): path.unlink()
db=sqlite3.connect(path)
db.execute('CREATE TABLE logs(id INTEGER PRIMARY KEY, time TEXT, service TEXT, level TEXT, status INT, latency_ms INT, message TEXT)')
services=['api-gateway','auth-service','payments','orders','inventory','notifications']
messages=['GET /v1/products','POST /session','POST /payments','GET /orders','PATCH /stock','POST /notify']
def rows():
 for m in range(1440):
  n=int((29+8*math.sin(m/62)+6*math.sin(m/21)+21*math.exp(-((m-1315)/23)**2))*random.uniform(.76,1.25))
  for sec in sorted(random.randrange(60) for _ in range(n)):
   i=random.choices(range(6),[30,22,18,14,10,6])[0]
   spike=1304<=m<1326 and i==2
   p=random.random()
   if p<(.86 if spike else .021):
    level,status,msg='ERROR',504 if spike else 500,'Payment provider timeout' if spike else 'Upstream request failed'
   elif p<.125:
    level,status,msg='WARN',429,'Rate limit exceeded'
   else: level,status,msg='INFO',200,'Request completed'
   yield f'{m//60:02}:{m%60:02}:{sec:02}',services[i],level,status,int(random.lognormvariate(4.45,.73))+(3000 if status==504 else 0),messages[i]+' · '+msg
with db:
 db.executemany('INSERT INTO logs(time,service,level,status,latency_ms,message) VALUES(?,?,?,?,?,?)',rows())
 db.execute('CREATE INDEX service_time ON logs(service,time)')
 db.execute('CREATE INDEX severity_time ON logs(level,time)')
print(db.execute('SELECT count(*),sum(status=504) FROM logs').fetchone())
