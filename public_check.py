import urllib.request as u, urllib.error,json
import sys
base=sys.argv[1].rstrip('/')
for p in ['/','/health','/archive.html','/logs.db']:
 assert u.urlopen(base+p).status==200
for p,d in [('/api/events',[]),('/api/scenario/payments',{})]:
 try:
  u.urlopen(u.Request(base+p,data=json.dumps(d).encode(),headers={'Content-Type':'application/json'}))
  raise AssertionError()
 except urllib.error.HTTPError as e:
  assert e.code==403
print('read-only controls and assets passed',flush=True)
with u.urlopen(base+'/api/live',timeout=20) as r:
 for line in r:
  if not line.startswith(b'data: '): continue
  data=json.loads(line[6:])
  assert data['public']
  b=data['history'][0]
  if b['findings']:
   print(b['findings'][0]['service'],len(json.load(u.urlopen(base+'/api/batches/'+str(b['id'])))['events']))
   break
