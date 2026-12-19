import hashlib, json, re, sqlite3, threading, time, uuid, logging
from contextlib import contextmanager, asynccontextmanager, closing
from pathlib import Path
from backend.practice import PracticeSpaces, SelectPractice, selected
from fastapi import FastAPI, Request, Body, HTTPException
from fastapi.responses import JSONResponse

ROOT = Path(__file__).resolve().parents[1]
DEFAULT = ROOT / 'data/demo.sqlite3'
ADMIN = 'DEMO_ADMIN'
IDS = [f'S{i:02}' for i in range(1,21)]
EVENTS = {
 'accept': ('OPEN','IN_PROGRESS','ORDER_ACCEPTED'),
 'cancel': ('OPEN','REFUNDED_CANCELLED','ORDER_CANCELLED'),
 'expire': ('OPEN','REFUNDED_TIMEOUT','ORDER_EXPIRED'),
 'deliver': ('IN_PROGRESS','DELIVERED_PENDING_CONFIRM','ORDER_DELIVERED'),
 'confirm': ('DELIVERED_PENDING_CONFIRM','RELEASED','ORDER_CONFIRMED'),
 'dispute': ('DELIVERED_PENDING_CONFIRM','DISPUTED','DISPUTE_OPENED'),
 'REFUND': ('DISPUTED','REFUNDED_DISPUTE','DISPUTE_REFUNDED'),
 'RELEASE': ('DISPUTED','RELEASED_DISPUTE','DISPUTE_RELEASED'),
 'SPLIT': ('DISPUTED','SPLIT_DISPUTE','DISPUTE_SPLIT')
}

def connect(path):
    if sqlite3.sqlite_version_info < (3,51,3):
        raise RuntimeError('SQLite >= 3.51.3 required')
    c = sqlite3.connect(path,autocommit=True)
    c.row_factory = sqlite3.Row
    for p in ['busy_timeout=5000','journal_mode=WAL','foreign_keys=ON','recursive_triggers=ON','synchronous=FULL']:
        c.execute('PRAGMA '+p)
    return c

def seed(path, now, receipt=None):
    with closing(connect(path)) as c:
        if c.execute('pragma user_version').fetchone()[0]==13:
            return
        c.executescript('BEGIN IMMEDIATE;\n'+Path(__file__).with_name('schema.sql').read_text(encoding='utf8'))
        for i,s in enumerate(IDS):
            c.execute("""INSERT INTO students(id,display_name,agent_name,building,dorm_room,phone_mock,schedule_json,personality,willingness,credit_score)
            VALUES(?,?,?,?,?,?,?,?,?,?)""",(s,s+' 同学','豚豚 '+s,'B'+str(i%5+1),'ROOM-'+s,'MOCK-'+s,json.dumps([h for h in range(24) if (h+i)%4]),['温柔','爽快','严谨'][i%3],50+i*17%51,70+i))
            c.execute('INSERT INTO wallets(student_id,updated_at) VALUES(?,?)',(s,now))
        if receipt:
            c.execute('INSERT INTO idempotency_keys VALUES(?,?,?,?,?,?)',receipt)
        c.execute('PRAGMA user_version=13')
        c.execute('COMMIT')

class Store:
    def __init__(self,path,clock):
        self.path,self.clock=path,clock
        self.gate=threading.Condition()
        self.active=0

    @contextmanager
    def session(self,write=True,target=None):
        with self.gate:
            self.active+=1
        try:
            with closing(connect(target or selected.get() or self.path)) as c:
                c.execute('BEGIN IMMEDIATE' if write else 'BEGIN')
                try:
                    yield c,int(self.clock())
                    c.execute('COMMIT')
                except BaseException:
                    if c.in_transaction: c.execute('ROLLBACK')
                    raise
        finally:
            with self.gate:
                self.active-=1
                self.gate.notify_all()

    def sweep(self,target=None):
        with self.session(True,target) as (c,now):
            due=c.execute("SELECT * FROM mutual_orders WHERE status='OPEN' AND expires_at<=? LIMIT 50",(now,)).fetchall()
            for o in due: transition(c,now,o,'expire','SYSTEM',{})
            return len(due)

def rows(c,q,args=()):
    return list(map(dict,c.execute(q,args)))

def check(ok,code='INVALID_INPUT',status=422):
    if not ok: raise HTTPException(status,code)

def number(x,low,high):
    check(type(x) is int and low<=x<=high)
    return x

def transition(c,now,o,act,a,b):
    if act=='resolve':
        act=b.get('decision_code')
        check(act in ('REFUND','RELEASE','SPLIT'))
    old,new,event=EVENTS[act]
    r,h=o['requester_id'],o['helper_id']
    check(a in {'accept':set(IDS)-{r},'cancel':{r},'deliver':{h},'confirm':{r},'dispute':{r,h},'expire':{'SYSTEM'}}.get(act,{ADMIN}),'FORBIDDEN',403)
    check(o['status']==old or (act=='dispute' and o['status']=='IN_PROGRESS'),'INVALID_STATE',409)
    check(type(b.get('version',o['version'])) is int and b.get('version',o['version'])==o['version'],'STALE_VERSION',409)
    bp={'REFUND':0,'RELEASE':10000,'confirm':10000,'cancel':0,'expire':0}.get(act)
    if act=='SPLIT': bp=number(b.get('helper_bps'),1,9999)
    amount=refund=None
    if bp is not None:
        amount=o['reward']*bp//10000
        refund=o['reward']-amount
        check(act!='SPLIT' or min(amount,refund)>0,'SPLIT_TOO_SMALL')
    reason=b.get('reason','CHECK') if act=='dispute' else o['dispute_code']
    if act=='dispute':check(reason in ('CHECK','MISSING','MISMATCH','DELAY'))
    c.execute("""UPDATE mutual_orders SET version=version+1,status=?,last_event=?,last_actor=?,updated_at=?,helper_id=?,
    delivery_code=?,dispute_code=?,decision_code=?,helper_bps=?,helper_amount=?,requester_refund=? WHERE id=?""",
    (new,event,a,now,a if act=='accept' else h,'DONE' if act=='deliver' else o['delivery_code'],
    reason,act if old=='DISPUTED' else None,bp,amount,refund,o['id']))

def operation(c,now,a,b,act,oid):
    if act=='limits':
        n=number(b.get('per_order_limit'),1,5000)
        d=number(b.get('daily_limit'),100,30000)
        v=number(b.get('limit_version'),1,2**31)
        check(a in IDS,'FORBIDDEN',403)
        check(c.execute("""UPDATE wallets SET per_order_limit=?,daily_limit=?,limit_version=limit_version+1,updated_at=?
         WHERE student_id=? AND limit_version=?""",(n,d,now,a,v)).rowcount,'STALE_VERSION',409)
        return 200,{'limit_version':v+1}
    if act=='create':
        check(a in IDS,'FORBIDDEN',403)
        cid=b.get('client_order_id')
        check(isinstance(cid,str) and re.fullmatch('[a-zA-Z0-9_-]{1,64}',cid))
        amount=number(b.get('reward'),1,5000)
        ttl=number(b.get('ttl_seconds',600),1,86400)
        oid=c.execute("""INSERT INTO mutual_orders(client_order_id,requester_id,template_code,title,reward,status,version,
         created_at,updated_at,expires_at,last_actor,last_event) VALUES(?,?,'HELP','同学互助',?,'OPEN',1,?,?,?,?,'ORDER_CREATED')""",
         (cid,a,amount,now,now,now+ttl,a)).lastrowid
    else:
        o=c.execute('SELECT * FROM mutual_orders WHERE id=?',(oid,)).fetchone()
        check(o,'NOT_FOUND',404)
        if act in ('accept','cancel') and o['status'] in ('OPEN','REFUNDED_TIMEOUT') and now>=o['expires_at']:
            if o['status']=='OPEN': transition(c,now,o,'expire','SYSTEM',{})
            return 409,{'detail':'ORDER_EXPIRED'}
        if act=='reviews':
            check(a in (o['requester_id'],o['helper_id']),'FORBIDDEN',403)
            other=o['helper_id'] if a==o['requester_id'] else o['requester_id']
            c.execute('INSERT INTO reviews VALUES(?,?,?,?,?)',(oid,a,other,number(b.get('stars'),1,5),now))
            return 201,{'reviewee_id':other}
        check(act in ('accept','deliver','cancel','confirm','resolve','dispute'),'NOT_FOUND',404)
        transition(c,now,o,act,a,b)
    return (201 if act=='create' else 200),dict(c.execute('SELECT * FROM mutual_orders WHERE id=?',(oid,)).fetchone())

def audit(c):
    actual="SELECT order_id,version,phase,leg,student_id,bucket,delta,created_at FROM ledger_entries"
    expected="SELECT * FROM expected_legs"
    missing=rows(c,expected+' EXCEPT '+actual)
    extra=rows(c,actual+' EXCEPT '+expected)
    w=rows(c,'SELECT * FROM wallets')
    total=sum(x['available']+x['frozen'] for x in w)
    pool=sum(x['frozen'] for x in w)
    replay={s:{'available':20000,'frozen':0} for s in IDS}
    history={}
    errors=[]
    seen_at={}
    orders={o['id']:o for o in rows(c,'SELECT * FROM mutual_orders')}
    for m in rows(c,'SELECT * FROM a2a_messages ORDER BY id'):
        i=m['order_id']
        o=orders[i]
        v,old=history.get(i,(0,None))
        to=m['to_status']
        valid=(old,to,m['event_type']) in [('IN_PROGRESS','DISPUTED','DISPUTE_OPENED'),(None,'OPEN','ORDER_CREATED'),*EVENTS.values()]
        actor={'IN_PROGRESS':o['helper_id'],'DELIVERED_PENDING_CONFIRM':o['helper_id'],'REFUNDED_TIMEOUT':'SYSTEM','DISPUTED':m['actor'] if m['actor'] in (o['requester_id'],o['helper_id']) else None}.get(to,ADMIN if old=='DISPUTED' else o['requester_id'])
        close=to not in ('OPEN','IN_PROGRESS','DELIVERED_PENDING_CONFIRM','DISPUTED')
        data={'reward':o['reward']} if not v else {
          'helper_amount':o['helper_amount'] if close else None,
          'refund':o['requester_refund'] if close else None,
          'bps':o['helper_bps'] if close else None}
        stamp=m['created_at']
        valid_time=(stamp>=seen_at.get(i,o['created_at']) and
                    (v or stamp==o['created_at']) and
                    (stamp==o['updated_at'] or m['version']!=o['version']) and
                    (old!='OPEN' or (stamp>=o['expires_at'])==(to=='REFUNDED_TIMEOUT')))
        seen_at[i]=stamp
        if (not valid or not valid_time or json.loads(m['payload_json'])!=data or
            actor!=m['actor'] or m['from_status']!=old or v+1!=m['version']):
            errors.append(i)
        history[i]=(v+1,to)
    for i,o in orders.items():
        if history.get(i)!=(o['version'],o['status']): errors.append(i)
    for e in rows(c,'SELECT * FROM ledger_entries ORDER BY id'):
        account=replay[e['student_id']]
        account[e['bucket']]+=e['delta']
        if min(account.values())<0: errors.append(e['order_id'])
    mismatch=[x['student_id'] for x in w if any(x[k]!=v for k,v in replay[x['student_id']].items())]
    return dict(total=total,pool=pool,balanced=total==400000 and len(w)==20,
                per_order=not (missing or extra),missing=missing,extra=extra,
                replay=not (errors or mismatch),history_errors=errors,wallet_errors=mismatch)

def build(path=DEFAULT,clock=time.time):
    db=Store(path,clock)
    spaces=PracticeSpaces(db,seed)
    @asynccontextmanager
    async def lifespan(app):
        seed(path,int(clock()))
        while db.sweep()==50: pass
        stop=threading.Event()
        def tick():
            while not stop.wait(1):
                try:
                    db.sweep()
                    spaces.sweep()
                except sqlite3.Error: logging.exception('timeout scan')
        thread=threading.Thread(target=tick,daemon=True)
        thread.start()
        try: yield
        finally: stop.set();thread.join()
    app=FastAPI(lifespan=lifespan)
    app.state.db=db
    from backend.receiving import Inboxes
    inboxes=Inboxes()
    app.add_middleware(SelectPractice,spaces=spaces,inboxes=inboxes)
    from backend.a2a_http import mount
    mount(app,db,spaces)

    @app.post('/api/v1/practice')
    def new_space(request:Request):
        key=request.headers.get('Idempotency-Key','')
        check(request.headers.get('X-Demo-Actor')=='S01' and re.fullmatch('[a-fA-F0-9-]{32,40}',key),'HEADERS_REQUIRED',400)
        return {'space':spaces.start(key)}

    @app.get('/health')
    @app.get('/api/health')
    def health():
        with db.session(False) as (c,_):
            return dict(status='ok',sqlite_version=sqlite3.sqlite_version,journal_mode=c.execute('pragma journal_mode').fetchone()[0])

    @app.get('/api/db/overview')
    def db_overview():
        target=selected.get() or db.path
        with db.session(False) as (c,_):
            names=[r[0] for r in c.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")]
            tables=[dict(name=t,rows=c.execute('SELECT COUNT(*) FROM "'+t.replace('"','""')+'"').fetchone()[0]) for t in names]
            return JSONResponse(dict(
                status='ok',
                database=target.name,
                is_practice=selected.get() is not None,
                sqlite_version=sqlite3.sqlite_version,
                user_version=c.execute('PRAGMA user_version').fetchone()[0],
                journal_mode=c.execute('PRAGMA journal_mode').fetchone()[0],
                table_count=len(tables),
                total_rows=sum(t['rows'] for t in tables),
                tables=tables,
            ),headers={'Cache-Control':'no-store'})

    @app.post('/api/v1/agent/chat')
    def ask_agent(request:Request,body:dict=Body(...)):
        from backend.companion import owner_chat
        # This query is read-only. It never commits business state or stores the text.
        return owner_chat(db,request.headers.get('X-Demo-Actor'),body)

    @app.get('/api/v1/agent/document')
    def order_document(request:Request,task:str):
        from backend.meal_documents import read
        from fastapi.responses import Response
        with db.session(False) as (c,_):
            text=read(c,task,request.headers.get('X-Demo-Actor'))
        return Response(text,media_type='application/json',headers={'Cache-Control':'no-store',
                        'Content-Disposition':f'attachment; filename="A2A-{task}.json"'})

    @app.get('/api/v1/agent/desk')
    def workspace(request:Request,task:str=''):
        from backend.desk import desk
        with db.session(False) as (c,now):
            result=desk(c,now,request.headers.get('X-Demo-Actor'),task,inboxes)
            return JSONResponse(result,headers={'Cache-Control':'no-store'})

    @app.post('/api/v1/agent/mine')
    def personal_chat(request:Request,body:dict=Body(...)):
        from backend.companion import owner_chat
        return owner_chat(db,request.headers.get('X-Demo-Actor'),body,personal=True)

    @app.get('/api/v1/showcase')
    def exhibit():
        from backend.showcase import guide
        return JSONResponse(guide(),headers={'Cache-Control':'no-store'})

    @app.get('/api/v1/showcase/archive')
    def download_archive():
        from backend.showcase import archive
        return archive()

    @app.get('/api/v1/showcase/{code}/{index}')
    def attachment(code:str,index:int):
        from backend.showcase import asset
        return asset(code,index)

    @app.get('/api/v1/agent/pair')
    def pair(request:Request,peer:str):
        data=inboxes.link(request.headers.get('X-Demo-Actor'),peer)
        return JSONResponse(data,headers={'Cache-Control':'no-store'})

    @app.get('/api/v1/inbox')
    def inbox(request:Request,task:str='',live:bool=False):
        from backend.receiving import inbox as read_inbox
        a=request.headers.get('X-Demo-Actor')
        with db.session(False) as (c,now):
            result=read_inbox(c,now,a,task)
            if live:
                d=result['task']
                inboxes.received(a,d['id'] if d else '',d['version'] if d else 0)
            return JSONResponse(result,headers={'Cache-Control':'no-store'})

    @app.post('/api/v1/agent/estimate')
    @app.post('/api/v1/agent/candidates')
    def candidate_estimate(request:Request,body:dict=Body(...)):
        from backend.meal import suggest
        if request.url.path.endswith('/candidates'):check(request.headers.get('X-Demo-Actor')=='S01','FORBIDDEN',403)
        check(request.headers.get('X-Demo-Actor') in IDS and 'card' in body and set(body)<={'card','screen'},'FORBIDDEN',403)
        with db.session(False) as (c,now):
            return JSONResponse(suggest(c,now,body['card'],body.get('screen','all'),owner=request.headers.get('X-Demo-Actor')),headers={'Cache-Control':'no-store'})

    @app.get('/api/v1/tasks')
    def list_tasks(request:Request,task:str=''):
        from backend.meal import dashboard
        with db.session(False) as (c,now):
            check(request.headers.get('X-Demo-Actor')=='S01','FORBIDDEN',403)
            result=dashboard(c,now,request.headers.get('X-Demo-Actor'),task)
            result['receivers']=inboxes.presence(task)
            return JSONResponse(result,headers={'Cache-Control':'no-store'})

    @app.get('/api/v1/admin/queue')
    def queue(request:Request):
        from backend.moderation import queue as board
        check(request.headers.get('X-Demo-Actor')==ADMIN,'FORBIDDEN',403)
        with db.session() as (c,now):return JSONResponse(board(c,now),headers={'Cache-Control':'no-store'})

    @app.get('/api/v1/credit')
    def community_credit(request:Request):
        from backend.credit import summary
        check(request.headers.get('X-Demo-Actor') in IDS,'FORBIDDEN',403)
        from backend.moderation import log_flags,risks
        with db.session() as (c,now):
            data=summary(c)
            log_flags(c,now,data['items'])
            return JSONResponse(dict(**data,risks=risks(c)),headers={'Cache-Control':'no-store'})

    @app.post('/api/v1/privacy/compare')
    def before_save(request:Request,body:dict=Body(...)):
        from backend.visits import compare
        a=request.headers.get('X-Demo-Actor')
        check(a in IDS,'FORBIDDEN',403)
        with db.session(False) as (c,now):
            return JSONResponse(compare(c,now,a,body),headers={'Cache-Control':'no-store'})

    @app.get('/api/v1/privacy/check')
    def privacy_check(request:Request,expanded:bool=False):
        from backend.companion import boundary_check
        a=request.headers.get('X-Demo-Actor')
        check(a in IDS,'FORBIDDEN',403)
        with db.session(False) as (c,now):
            return boundary_check(c,a,now,expanded)

    @app.get('/api/v1/agent/status')
    def local_agent():
        from backend.inference import runtime
        from backend.actors import campus
        campus.start()
        return {**runtime.describe(),'peers':campus.status()}

    @app.get('/api/v1/audit/reconciliation')
    def reconciliation():
        with db.session(False) as (c,_): return audit(c)

    @app.get('/api/v1/agent/visit')
    def visit_status(request:Request,task:str):
        from backend.contact import status
        with db.session(False) as (c,now):
            result=status(c,now,request.headers.get('X-Demo-Actor'),task)
            return JSONResponse(result,headers={'Cache-Control':'no-store'})

    @app.get('/api/v1/privacy/me')
    def privacy_state(request:Request):
        from backend.visits import public_state
        from backend.privacy import current
        a=request.headers.get('X-Demo-Actor')
        check(a in IDS,'FORBIDDEN',403)
        with db.session(False) as (c,now):
            return JSONResponse(public_state(current(c,a,now),now),headers={'Cache-Control':'no-store'})

    @app.get('/api/v1/agent/ledger')
    def personal_ledger(request:Request):
        actor=request.headers.get('X-Demo-Actor')
        check(actor in IDS,'FORBIDDEN',403)
        with db.session(False) as (c,now):
            linked='SELECT id FROM mutual_orders WHERE requester_id=? OR helper_id=?'
            args=(actor,actor)
            return dict(server_now=now,
              wallets=rows(c,'SELECT w.*,coalesce((SELECT sum(reward) FROM mutual_orders WHERE requester_id=w.student_id AND biz_day=?),0) daily_used FROM wallets w WHERE student_id=?',((now+28800)//86400,actor)),
              orders=rows(c,'SELECT * FROM mutual_orders WHERE id IN ('+linked+') ORDER BY id DESC',args),
              events=rows(c,'SELECT * FROM a2a_messages WHERE order_id IN ('+linked+') ORDER BY id',args),
              legs=rows(c,'SELECT * FROM ledger_entries WHERE order_id IN ('+linked+') ORDER BY id',args),audit=audit(c))

    @app.get('/api/v1/snapshot')
    def snapshot():
        with db.session(False) as (c,now):
            return dict(server_now=now,students=rows(c,'SELECT id,display_name,agent_name,is_virtual FROM students'),
             wallets=rows(c,'SELECT w.*,coalesce((SELECT sum(reward) FROM mutual_orders WHERE requester_id=w.student_id AND biz_day=?),0) daily_used FROM wallets w',((now+28800)//86400,)),
             orders=rows(c,'SELECT * FROM mutual_orders ORDER BY id DESC'),events=rows(c,'SELECT * FROM a2a_messages ORDER BY id'),
             legs=rows(c,'SELECT * FROM ledger_entries ORDER BY id'),reviews=rows(c,'SELECT * FROM reviews'),audit=audit(c))

    @app.post('/api/v1/lab/{topic}')
    @app.post('/api/v1/orders')
    @app.put('/api/v1/me/limits')
    @app.post('/api/v1/sandbox/reset')
    @app.post('/api/v1/orders/{oid}/{action}')
    def write(request:Request,oid:int=0,action:str='',topic:str='',body:dict=Body(default={})):
        a=request.headers.get('X-Demo-Actor')
        key=request.headers.get('Idempotency-Key','')
        check(a in IDS+[ADMIN] and re.fullmatch('[ -~]{1,128}',key),'HEADERS_REQUIRED',400)
        route=request.scope['route'].path
        act={'/api/v1/orders':'create','/api/v1/me/limits':'limits','/api/v1/sandbox/reset':'reset'}.get(route,action)
        check(not request.query_params and (not action or 0<oid<2**63))
        if action: check(action in ('accept','cancel','deliver','confirm','resolve','dispute','reviews'),'NOT_FOUND',404)
        digest=hashlib.sha256(json.dumps(dict(method=request.method,route=route,path=request.url.path,body=body),sort_keys=True).encode()).hexdigest()
        def replay(c):
            row=c.execute('SELECT * FROM idempotency_keys WHERE actor=? AND idem_key=?',(a,key)).fetchone()
            if row:
                check(row['request_sha256']==digest,'IDEMPOTENCY_CONFLICT',409)
                return JSONResponse(json.loads(row['response_json']),row['status_code'],headers={'Idempotent-Replayed':'true'})
        if topic=='contact':
            from backend.visitor_chat import prepare
            guest_reply=prepare(db,a,body,replay)
        if act=='reset':
            check(selected.get() is None and a==ADMIN and body=={'confirm':'RESET'} and request.client.host in ('127.0.0.1','::1','testclient'),'FORBIDDEN',403)
            with db.gate:
                db.gate.wait_for(lambda:db.active==0)
                with closing(connect(path)) as c:
                    result=replay(c)
                    if result: return result
                    check(c.execute('pragma wal_checkpoint(truncate)').fetchone()[0]==0,'BUSY',409)
                fresh=path.with_name(uuid.uuid4().hex+'.sqlite3')
                now=int(clock())
                seed(fresh,now,(a,key,digest,200,'{"reset":true}',now))
                # Preserve the original ledger even when a local administrator explicitly resets it.
                from shutil import copy2
                copy2(path,path.with_name('archive-'+uuid.uuid4().hex+'.sqlite3'))
                fresh.replace(path)
                return {'reset':True}
        completed=None
        with db.session() as (c,now):
            result=replay(c)
            if result: return result
            c.execute('SAVEPOINT op')
            try:
                if topic=='contact':
                    from backend.contact import receive
                    status,data=200,receive(c,now,a,body,guest_reply)
                elif topic=='risk-review':
                    from backend.moderation import review
                    check(a==ADMIN,'FORBIDDEN',403)
                    status,data=200,review(c,now,body)
                elif topic:
                    from backend.modules import handle
                    check(a in IDS,'FORBIDDEN',403)
                    status,data=200,handle(c,now,a,topic,body)
                else: status,data=operation(c,now,a,body,act,oid)
                if act=='resolve':
                    from backend.moderation import record_decision
                    record_decision(c,now,oid,body)
                if act in ('resolve','confirm','reviews') or (topic=='meal' and body.get('cmd') in ('confirm','reviews')):
                    from backend.moderation import log_flags
                    from backend.credit import summary
                    log_flags(c,now,summary(c)['items'])
                if act=='reviews' or (topic=='meal' and body.get('cmd')=='reviews'):
                    from backend.meal import exists,load
                    from backend.meal_documents import archive
                    # Both the meal flow and the standalone credit screen can post the last review.
                    order=oid if act=='reviews' else data.get('oid')
                    if order and exists(c):
                        row=c.execute('SELECT id FROM conversations WHERE json_extract(body,\'$.oid\')=?',(order,)).fetchone()
                        if row:completed=archive(c,load(c,row[0]))
            except (HTTPException,sqlite3.IntegrityError) as e:
                c.execute('ROLLBACK TO op')
                if isinstance(e,HTTPException): status,data=e.status_code,{'detail':e.detail}
                else: status,data=409,{'detail':str(e) if str(e).isupper() else 'CONFLICT'}
            c.execute('RELEASE op')
            c.execute('INSERT INTO idempotency_keys VALUES(?,?,?,?,?,?)',(a,key,digest,status,json.dumps(data),now))
        if completed and path==DEFAULT and selected.get() is None:
            from backend.meal_documents import save_copy
            save_copy(*completed)
        return JSONResponse(data,status)
    return app

app=build()
