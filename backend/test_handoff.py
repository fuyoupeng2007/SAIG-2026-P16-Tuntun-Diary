from concurrent.futures import ThreadPoolExecutor
import time,json
from backend.test_orders import t,write,snap
from backend.test_dialogue import owner,say
from backend.test_interop import arm,ask,rpc,state,get
from backend.a2a_objects import message
from backend.test_agent_flow import initial,task,fetch,step

def offer(t,card=initial):
    m=message('',role='ROLE_USER',data={'skill':'tuntun.handoff','card':card})
    return rpc(t,'SendMessage',{'message':m,'configuration':{'returnImmediately':True}})['task']

def test_proto_numeric_representation(t):
    arm(t)
    for invalid in (False,True,800.5,0,-0.1,-1,5001.0,'800',None):
        card=dict(initial,reward=invalid)
        m=message('',role='ROLE_USER',data={'skill':'tuntun.handoff','card':card})
        rpc(t,'SendMessage',{'message':m,'configuration':{'returnImmediately':True}},error=-32602)
    assert not fetch(t)['proposals']
    assert state(offer(t,dict(initial,reward=800.0)))=='WORKING'
    value=fetch(t)['proposals'][0]['card']['reward']
    assert type(value) is int and value==800
    assert not snap(t)['events']

def test_default_wait_releases_transaction(t):
    arm(t)
    with ThreadPoolExecutor(max_workers=1) as executor:
        job=executor.submit(rpc,t,'SendMessage',{'message':message('申请使用8积分',role='ROLE_USER')})
        until=time.monotonic()+10
        try:
            while time.monotonic()<until and not owner(t)['pending'] and not job.done():time.sleep(.05)
            assert not job.done()
            owner(t,'decide',id=owner(t)['pending'][0]['id'],yes=False)
            assert state(job.result(8)['task'])=='REJECTED'
        finally:
            t.now[0]+=600

def test_cancel_and_rule_change(t):
    arm(t)
    q=offer(t)
    assert state(q)=='WORKING' and len(fetch(t)['proposals'])==1
    assert not snap(t)['orders'] and not fetch(t)['tasks']
    rpc(t,'CancelTask',{'id':q['id']})
    assert not fetch(t)['proposals']
    q=offer(t);t.now[0]+=300
    assert not fetch(t)['proposals'] and state(get(t,q))=='REJECTED'
    q=offer(t)
    say(t,'关闭见面');say(t,'确认')
    assert not fetch(t)['proposals'] and state(get(t,q))=='REJECTED'
    assert state(offer(t))=='REJECTED'

def test_reject_and_wrong_audience(t):
    arm(t)
    q=offer(t)
    task(t,'decline-proposal','S03',handoff=q['id'],code=403)
    task(t,'decline-proposal',handoff=q['id'])
    assert state(get(t,q))=='REJECTED'
    tid=offer(t)['id']
    audience=[x['id'] for x in task(t,'preview',card=initial)['batch']]
    task(t,card=initial,authorize=True,handoff=tid,audience=audience,code=403)
    task(t,card={**initial,'reward':100},authorize=True,audience=audience,handoff=tid,shareProgress=True,code=403)
    task(t,card=initial,authorize=True,audience=['S19'],handoff=tid,shareProgress=True,code=409)
    assert len(fetch(t)['proposals'])==1
    assert not fetch(t)['tasks'] and not snap(t)['events']

def test_open_and_follow_minimal_progress(t):
    arm(t)
    q=offer(t)
    p=task(t,'preview',card=initial)
    args=dict(authorize=True,card=initial,audience=[x['id'] for x in p['batch']],handoff=q['id'],shareProgress=True)
    d=task(t,**args)
    assert not fetch(t)['proposals']
    rpc(t,'CancelTask',{'id':q['id']},error=-32002)
    task(t,code=409,**args)
    h=next(x for x,k in d['agents'].items() if k=='ASK_OWNER')
    for cmd,actor,extra,phase in [('counter',h,dict(authorize=True,card={**initial,'reward':1001,'place':'南门'}),'OFFER'),
                ('commit','S01',dict(authorize=True),'ACTIVE'),('deliver',h,{},'DELIVERED'),
                ('confirm','S01',dict(authorize=True),'REVIEW'),('reviews','S01',{'stars':4},'REVIEW'),
                ('reviews',h,{'stars':3},'DONE')]:
        step(t,d,cmd,actor,**extra)
        d=fetch(t,d['id'])['task']
        progress=get(t,q)
        assert progress['metadata']['phase']==phase
        assert not any(s in json.dumps(progress,ensure_ascii=False) for s in ('南门','10.01',h,'信用','星','图书馆','鸡腿饭'))
    assert state(progress)=='COMPLETED'
    assert snap(t)['audit']['pool']==0 and len(snap(t)['reviews'])==2

