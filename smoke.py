"""Interactive integration test for a disposable running instance."""
import json,sys,urllib.request as net
from urllib.error import HTTPError

base=sys.argv[1] if len(sys.argv)>1 else 'http://localhost:8000'
def call(path,data=None):
    req=net.Request(base+'/api/'+path, data=json.dumps(data).encode() if data is not None else None,
                    headers={'Content-Type':'application/json'})
    return json.load(net.urlopen(req,timeout=15))

try:
    assert json.load(net.urlopen(base+'/health',timeout=5))['status']=='ok'
    for service in ['payments','inventory','auth-service']:
        call('scenario/'+service,{})
        with net.urlopen(base+'/api/live',timeout=15) as feed:
            first=None
            for line in feed:
                if not line.startswith(b'data: '):
                    continue
                batch=json.loads(line[6:])['history'][0]
                if first is None:
                    first=batch['id']
                if batch['id']>first and batch['findings'] and batch['findings'][0]['service']==service:
                    break
                assert batch['id']<first+4
        assert batch['id']>first and batch['findings'][0]['service']==service
        record=call('batches/'+str(batch['id']))
        trace=batch['findings'][0]['trace']
        assert len(record['events'])==180
        assert {e['service'] for e in record['events'] if e['trace']==trace}=={service,'api-gateway'}
        print(service,'SSE + trace verified')
    call('scenario/external',{})
    row=dict(trace='example',service='inventory',status=200,latency_ms=101,message='OK')
    key=call('events',[row])['id']
    assert call('batches/'+str(key))['events'][0]['trace']=='example'
    try:
        call('events',[row,row])
        raise AssertionError('accepted duplicate')
    except HTTPError as e:
        assert e.code==422
    print('API ingestion and duplicate rejection verified')
finally:
    call('scenario/normal',{})
