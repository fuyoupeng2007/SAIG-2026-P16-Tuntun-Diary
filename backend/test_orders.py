import time,uuid,sqlite3,threading
from concurrent.futures import ThreadPoolExecutor
import pytest
from fastapi.testclient import TestClient
from backend.main import build,connect,seed,operation,IDS,ADMIN
from contextlib import closing

@pytest.fixture
def t(tmp_path):
    now=[86400*20000]
    with TestClient(build(tmp_path/'disk.db',lambda:now[0])) as client:
        client.now=now
        yield client

def write(t,path='',a='S01',key=None,code=200,**b):
    if not path:
        b={'client_order_id':uuid.uuid4().hex,'reward':1001,**b}
        if code==200:code=201
    r=t.request('PUT' if path=='me/limits' else 'POST','/api/v1/'+(path or 'orders'),headers={'X-Demo-Actor':a,'Idempotency-Key':key or uuid.uuid4().hex},json=b)
    if code: assert r.status_code==code,r.text
    return r

def snap(t):
    return t.get('/api/v1/snapshot').json()

def delivered(t,amount=1001):
    i=write(t,reward=amount).json()['id']
    path=f'orders/{i}/'
    write(t,path+'accept','S02')
    write(t,path+'deliver','S02')
    return path

def test_schema(t):
    assert t.get('/health').json()['journal_mode']=='wal'
    with t.app.state.db.session(False) as (c,_):
        assert sum(r['strict'] for r in c.execute('pragma table_list'))==7
        assert len(c.execute("select * from sqlite_master where type='trigger'").fetchall())==10
        assert [c.execute('pragma '+k).fetchone()[0] for k in ('foreign_keys','recursive_triggers','busy_timeout','synchronous')]==[1,1,5000,2]
    assert set(snap(t)['students'][0])=={'id','display_name','agent_name','is_virtual'}
    assert t.post('/api/v1/orders',json={}).status_code==400

@pytest.mark.parametrize("after_delivery",[False,True])
def test_three(t,after_delivery):
    write(t,delivered(t,1200)+'confirm')
    write(t,reward=800,ttl_seconds=10)
    t.now[0]+=10
    for _ in range(30):
        if snap(t)['orders'][0]['status']=='REFUNDED_TIMEOUT':break
        time.sleep(.1)
    assert snap(t)['orders'][0]['status']=='REFUNDED_TIMEOUT'
    write(t)
    path='orders/3/'
    write(t,path+'accept','S02')
    if after_delivery: write(t,path+'deliver','S02')
    write(t,path+'dispute')
    o=write(t,path+'resolve',ADMIN,decision_code='SPLIT',helper_bps=5000).json()
    assert (o['helper_amount'],o['requester_refund'])==(500,501)
    s=snap(t)
    assert [w['available'] for w in s['wallets'][:2]]==[18300,21700]
    assert (s['wallets'][0]['daily_used'],len(s['legs']),len(s['events']),s['audit']['total'],s['audit']['pool'])==(3001,13,11 if after_delivery else 10,400000,0)
    assert [m["event_type"] for m in s["events"] if m["order_id"]==3]==["ORDER_CREATED","ORDER_ACCEPTED"]+(["ORDER_DELIVERED"] if after_delivery else [])+["DISPUTE_OPENED","DISPUTE_SPLIT"]
    assert all(s['audit'][k] for k in ('replay','balanced','per_order'))

@pytest.mark.parametrize('d,status',[('REFUND','REFUNDED_DISPUTE'),('RELEASE','RELEASED_DISPUTE')])
def test_resolve(t,d,status):
    p=delivered(t,1)
    write(t,p+'dispute','S02')
    write(t,p+'resolve',code=403,decision_code=d)
    write(t,p+'resolve',ADMIN,code=422,decision_code='SPLIT',helper_bps=5000)
    assert write(t,p+'resolve',ADMIN,decision_code=d).json()['status']==status
    assert snap(t)['audit']['replay']

def test_rights(t):
    write(t)
    for act,a in [('accept','S01'),('cancel','S02'),('accept',ADMIN),('reviews','S03')]:
        write(t,'orders/1/'+act,a,code=403)
    write(t,'orders/1/accept','S02')
    write(t,'orders/1/deliver',code=403)
    write(t,'orders/1/confirm',code=409)
    write(t,'orders/1/deliver','S02')
    write(t,'orders/1/confirm','S02',code=403)
    write(t,'orders/1/confirm')
    for a in IDS[:2]: write(t,'orders/1/reviews',a,stars=5,code=201)
    write(t,'orders/1/reviews',stars=5,code=409)
    assert len(snap(t)['reviews'])==2

@pytest.mark.parametrize('path',['accept','cancel'])
def test_late(t,path):
    write(t,ttl_seconds=1)
    t.now[0]+=1
    a='S02' if path=='accept' else 'S01'
    for i in range(2):
        r=write(t,'orders/1/'+path,a,'same',409)
        assert r.json()['detail']=='ORDER_EXPIRED'
        assert ('Idempotent-Replayed' in r.headers)==bool(i)
    assert snap(t)['events'][-1]['actor']=='SYSTEM'
    assert snap(t)['audit']['pool']==0
    assert write(t,'orders/1/'+path,a,'same',409,version=2).json()['detail']=='IDEMPOTENCY_CONFLICT'

def test_limits(t):
    def limit(n,d,v=1,code=200):
        return write(t,'me/limits',per_order_limit=n,daily_limit=d,limit_version=v,code=code)
    for n,d in [(0,100),(5001,100),(1,99),(1,30001)]:limit(n,d,code=422)
    limit(100,100)
    limit(1,100,code=409)
    t.now[0]+=57599
    write(t,reward=101,code=409)
    write(t,reward=100)
    assert write(t,'orders/1/cancel').json()['status']=='REFUNDED_CANCELLED'
    assert write(t,reward=1,code=409).json()['detail']=='DAILY_LIMIT'
    t.now[0]+=1
    limit(1,100,2)
    write(t,reward=1)
    limit(5000,30000,3)
    write(t,reward=5001,code=422)
    for _ in range(3):write(t,reward=5000)
    write(t,reward=5000,code=409)

def test_fault_and_audit(t):
    with t.app.state.db.session() as (c,_):
        c.execute("CREATE TRIGGER fault BEFORE INSERT ON a2a_messages BEGIN SELECT RAISE(ABORT,'FAULT');END")
    write(t,code=409)
    assert not snap(t)['legs'] and not snap(t)['orders'] and snap(t)['audit']['pool']==0
    with t.app.state.db.session() as (c,_):c.execute('DROP TRIGGER fault')
    write(t)
    with t.app.state.db.session() as (c,_):
        for tbl in ['a2a_messages','ledger_entries','mutual_orders']:
            with pytest.raises(sqlite3.IntegrityError):c.execute('DELETE FROM '+tbl)
        c.execute('DROP TRIGGER ledger_u')
        c.execute('UPDATE ledger_entries SET delta=-1 WHERE id=1')
    a=t.get('/api/v1/audit/reconciliation').json()
    assert a['missing'] and a['extra'] and not a['replay']

def test_restart(tmp_path):
    p=tmp_path/'restart.db'
    seed(p,10)
    with closing(connect(p)) as c:
        for i in range(52):operation(c,10,'S01',dict(client_order_id=str(i),reward=1,ttl_seconds=2),'create',0)
    with TestClient(build(p,lambda:12)) as c:
        assert len(snap(c)['events'])==104 and snap(c)['audit']['pool']==0

def test_reset(t):
    write(t)
    write(t,'sandbox/reset',code=403,confirm='RESET')
    write(t,'sandbox/reset',ADMIN,'reset',confirm='RESET')
    assert not snap(t)['orders']
    write(t)
    write(t,'sandbox/reset',ADMIN,'reset',confirm='RESET')
    assert len(snap(t)['orders'])==1

@pytest.mark.parametrize('race',['accept','idem','daily','cancel'])
def test_disk_wal(t,race):
    if race in ('accept','cancel'):write(t)
    barrier=threading.Barrier(8)
    def run(i):
        barrier.wait()
        if race=='cancel' and not i:return write(t,'orders/1/cancel',code=None)
        if race in ('accept','cancel'):return write(t,'orders/1/accept',IDS[i+1],code=None)
        if race=='idem':return write(t,key='k',client_order_id='same',code=None)
        return write(t,reward=5000,code=None)
    with closing(connect(t.app.state.db.path)) as reader, ThreadPoolExecutor(8) as pool:
        reader.execute('BEGIN')
        count=reader.execute('SELECT count(*) FROM a2a_messages').fetchone()[0]
        results=list(pool.map(run,range(8)))
        assert reader.execute('SELECT count(*) FROM a2a_messages').fetchone()[0]==count
        assert reader.execute('pragma journal_mode').fetchone()[0]=='wal'
        reader.execute('COMMIT')
    assert sum(r.status_code<300 for r in results)=={'daily':3,'idem':8}.get(race,1)
    if race=='idem':assert sum('Idempotent-Replayed' in r.headers for r in results)==7
    assert snap(t)['audit']['replay'] and len(snap(t)['orders'])==(3 if race=='daily' else 1)
