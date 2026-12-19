from concurrent.futures import ThreadPoolExecutor
from backend.test_orders import t,write,snap
from backend.test_dialogue import say,owner
from backend.slots import parse
from backend.taskcard import draft
import pytest,uuid

initial=parse('12:30送鸡腿饭到图书馆门口，8积分')

def chat(t,text,**extra):return write(t,'agent/chat',workspace=True,text=text,**extra).json()
def task(t,cmd='open',a='S01',**kw):return write(t,'lab/meal',a,cmd=cmd,**kw).json()
def fetch(t,tid=''):
    r=t.get('/api/v1/tasks',headers={'X-Demo-Actor':'S01'},params={'task':tid})
    assert r.is_success
    return r.json()
def open_task(t):
    p=task(t,'preview',card=initial)
    assert not fetch(t)['tasks'] and not snap(t)['orders']
    d=task(t,card=initial,authorize=True,audience=[x['id'] for x in p['batch']])
    return d,next(k for k,v in d['agents'].items() if v=='ASK_OWNER')
def step(t,d,cmd,a='S01',**kw):
    return task(t,cmd,a,id=d['id'],version=d['version'],**kw)

def test_read_only_drafting(t):
    a=chat(t,'谁能帮我带份饭')
    assert a['missing']==['公共交接点','最晚时间','跑腿积分']
    b=chat(t,'图书馆门口，十二点半前，给八积分',draft=a['card'])
    assert not b['missing'] and b['card']=={**initial,'food':'饭'}
    c=chat(t,'改成鸡腿饭，改到南门，给10.01积分',draft=b['card'])
    assert c['card']=={**initial,'place':'南门','reward':1001}
    assert chat(t,'我的余额',draft=c['card'])['source']=='wallet'
    assert chat(t,'帮我确认支付',draft=c['card'])['source']=='guard'
    assert chat(t,'今天的进度')['source']=='status'
    assert chat(t,'以后不要聊成绩')['source']=='rules' and owner(t)['draft'] is None
    assert not snap(t)['orders'] and not fetch(t)['tasks']
    assert t.get('/api/v1/tasks',headers={'X-Demo-Actor':'S04'}).status_code==403
    assert chat(t,'我的位置')['source']=='privacy'
    assert chat(t,'改到宿舍号112',draft=c['card'])['warning']
    assert chat(t,'给51积分',draft=c['card'])['card']['reward']==0
    for text in ('给0积分','-5积分','1.123积分','改成支付五元钱'):
        assert not draft(text,initial)['card']['reward']
    for text in ('12:80','25:15'):
        assert not draft(text,initial)['card']['by']

def test_adjust_and_isolate(t):
    d,h=open_task(t)
    other=next(k for k in d['agents'] if k!=h)
    proposal={**initial,'reward':1001,'by':'12:40','place':'南门'}
    step(t,d,'counter',h,card=proposal,code=403)
    step(t,d,'counter',h,authorize=True,card={**proposal,'place':'宿舍'},code=422)
    r=step(t,d,'counter',h,card=proposal,authorize=True)
    assert r['card']==proposal and r['stage']=='OFFER'
    view=task(t,'get',other,id=d['id'])
    assert view['card']==initial and h not in str(view) and 'candidates' not in view
    assert all(other in (m['sender'],m['recipient']) for m in view['messages'])
    before=fetch(t,d['id'])['task']
    assert before['stage']=='OFFER' and not snap(t)['orders']
    assert h in chat(t,'谁接了',task=d['id'])['reply']
    assert '距离占' in chat(t,'为什么推荐'+h,task=d['id'])['reply']
    step(t,d,'commit',authorize=True,code=409)
    step(t,before,'commit',authorize=True,card=initial,code=409)
    assert snap(t)['audit']['pool']==0
    step(t,before,'commit',authorize=True,card=proposal)
    current=fetch(t,d['id'])['task']
    assert current['settlement']['state']=='IN_PROGRESS' and snap(t)['audit']['pool']==1001
    assert task(t,'get',other,id=d['id'])['oid'] is None
    assert '南门' not in str(task(t,'get',other,id=d['id']))
    diary=write(t,'lab/diary',task=d['id']).json()
    assert '10.01' in str(diary['lines'])
    assert '南门' not in str([x['public'] for x in diary['lines']])
    step(t,current,'dispute',reason='DELAY')
    assert fetch(t,d['id'])['task']['stage']=='DISPUTED'
    path=f"orders/{current['oid']}/"
    write(t,path+'resolve','DEMO_ADMIN',decision_code='SPLIT',helper_bps=5000)
    settled=fetch(t,d['id'])['task']
    assert settled['stage']=='REVIEW' and settled['settlement']==dict(state='SPLIT_DISPUTE',version=4,refund=501,paid=500)
    write(t,path+'reviews',stars=4,code=201)
    step(t,settled,'reviews',h,stars=3)
    assert fetch(t,d['id'])['task']['stage']=='DONE'
    assert snap(t)['audit']['replay']

def test_tighten_rules_and_refuse(t):
    task(t,card=initial,authorize=True,audience=['S12'],code=409)
    d,h=open_task(t)
    prop={**initial,'reward':1001}
    step(t,d,'counter',h,authorize=True,card=prop)
    d=fetch(t,d['id'])['task']
    say(t,'积分不允许');say(t,'确认')
    step(t,d,'commit',authorize=True,code=403)
    p=step(t,d,'pass')
    assert p['card']==initial and p['stage']=='ASK'
    assert step(t,p,'cancel')['stage']=='CANCELLED'
    task(t,authorize=True,card=initial,code=409)
    assert not snap(t)['orders']

def test_two_independent_reviews_from_same_screen_version(t):
    d,h=open_task(t)
    for cmd,actor,kw in [('yes',h,dict(authorize=True)),('commit','S01',dict(authorize=True,card=initial)),
                         ('deliver',h,{}),('confirm','S01',dict(authorize=True))]:
        d=step(t,d,cmd,actor,**kw)
    other=next(k for k in d['agents'] if k!=h)
    before=snap(t)
    assert d['stage']=='REVIEW' and not before['reviews']
    task(t,'reviews',h,id=d['id'],version=d['version']-1,stars=2,code=409)
    step(t,d,'reviews',other,stars=1,code=409)
    def review(x):
        actor,score=x
        return write(t,'lab/meal',actor,cmd='reviews',id=d['id'],version=d['version'],stars=score,code=0).status_code
    with ThreadPoolExecutor(max_workers=2) as pool:
        assert list(pool.map(review,[('S01',5),(h,4)]))==[200,200]
    result=fetch(t,d['id'])['task']
    assert result['stage']=='DONE' and result['reviews']=={'S01':5,h:4}
    assert len([m for m in result['messages'] if m['kind']=='REVIEWS'])==2
    step(t,d,'reviews',h,stars=3,code=409)
    step(t,result,'reviews',h,stars=3,code=409)
    after=snap(t)
    assert len(after['reviews'])==2 and before['events']==after['events'] and before['legs']==after['legs']

def test_concurrent_bids_and_commit_once(t):
    d,h=open_task(t)
    actors=[k for k,v in d['agents'].items() if v=='ASK_OWNER']
    assert len(actors)>=2
    def offer(a):
        return write(t,'lab/meal',a,cmd='yes',id=d['id'],version=d['version'],authorize=True,code=0).status_code
    with ThreadPoolExecutor(2) as pool:
        assert sorted(pool.map(offer,actors[:2]))==[200,409]
    w=fetch(t,d['id'])['task']
    key=uuid.uuid4().hex
    def commit(k):
        return write(t,'lab/meal',key=k,cmd='commit',id=d['id'],version=w['version'],authorize=True,code=0)
    with ThreadPoolExecutor(4) as pool:
        results=list(pool.map(commit,[key]*4))
        assert all(r.status_code==200 and r.json()==results[0].json() for r in results)
    assert commit(uuid.uuid4().hex).status_code==409
    assert len(snap(t)['orders'])==1 and snap(t)['audit']['pool']==800

