import uuid
from backend.test_orders import t,write,snap
from fastapi.testclient import TestClient
from backend.main import build

def space(t,key):
    r=t.post('/api/v1/practice',json={},headers={'Idempotency-Key':key,'X-Demo-Actor':'S01'})
    assert r.status_code==200
    return r.json()['space']

def test_isolation(t):
    write(t,reward=75)
    key=uuid.uuid4().hex
    token=space(t,key)
    assert token==space(t,key)
    t.headers['X-Practice']=token
    assert not snap(t)['orders']
    write(t,reward=123,ttl_seconds=2)
    write(t,'lab/privacy',cmd='block',peer='S04')
    t.headers['X-Practice']=space(t,uuid.uuid4().hex)
    assert not snap(t)['orders']
    assert not write(t,'lab/privacy',cmd='get').json()['blocked']
    t.now[0]+=2
    t.headers['X-Practice']=token
    assert write(t,'orders/1/accept','S02',code=409).json()['detail']=='ORDER_EXPIRED'
    assert snap(t)['audit']['pool']==0
    assert write(t,'lab/privacy',cmd='get').json()['blocked']==['S04']
    t.headers['X-Practice']='void'
    assert t.get('/api/v1/snapshot').status_code==404
    del t.headers['X-Practice']
    assert snap(t)['audit']['pool']==75
    assert not write(t,'lab/privacy',cmd='get').json()['blocked']

def test_resume_space(tmp_path):
    path=tmp_path/'regular.db'
    with TestClient(build(path,lambda:100)) as s:
        token=space(s,uuid.uuid4().hex)
        s.headers['X-Practice']=token
        write(s,ttl_seconds=2)
    with TestClient(build(path,lambda:110)) as s:
        assert not snap(s)['orders']
        s.headers['X-Practice']=token
        assert snap(s)['orders'][0]['status']=='REFUNDED_TIMEOUT'
        assert snap(s)['audit']['pool']==0

