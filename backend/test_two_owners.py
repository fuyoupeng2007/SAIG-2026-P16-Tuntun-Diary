from backend.test_orders import t,write,snap
from backend.test_agent_flow import task,step,initial

def desk(t,actor,task='',code=200):
    res=t.get('/api/v1/agent/desk',headers={'X-Demo-Actor':actor},params={'task':task})
    assert res.status_code==code,res.text
    return res.json()

def test_direct_private(t):
    for who,peer in [('S01','S03'),('S03','S01')]:
        write(t,'lab/direct',who,to=peer,text='你好呀'+who,key='same')
        write(t,'lab/direct',who,to=peer,text='你好呀'+who,key='same')
        write(t,'lab/direct',who,to=who,text='你好',code=403)
        write(t,'lab/direct',who,to=peer,text='我的手机号12345678900',code=403)
    assert [x['sender'] for x in desk(t,'S01')['direct']]==['S01','S03']
    assert desk(t,'S03')['direct']==desk(t,'S01')['direct']
    assert not desk(t,'S08')['direct'] and not snap(t)['orders']
    assert write(t,'agent/mine','S03',text='我的余额').json()['source']=='wallet'

def test_personal_boundaries(t):
    from backend.test_dialogue import say
    say(t,'拉黑 S03')
    say(t,'确认')
    for a,b in [('S01','S03'),('S03','S01')]:
        write(t,'lab/direct',a,to=b,text='你好呀',code=403)
        task(t,a=a,card=initial,screen=b,authorize=True,code=409)
        assert not desk(t,a)['direct']
    assert not snap(t)['orders']

def test_scoped_personal_workspace(t):
    import uuid
    headers={'X-Demo-Actor':'S01','Idempotency-Key':uuid.uuid4().hex}
    room=t.post('/api/v1/practice',headers=headers).json()['space']
    headers['X-Practice']=room
    token=t.get('/api/v1/agent/pair?peer=S03',headers=headers).json()['key']
    identity={'X-Inbox-Key':token,'X-Demo-Actor':'S03'}
    for resource in ['agent/desk','privacy/me','agent/ledger']:
        endpoint='/api/v1/'+resource
        assert t.get(endpoint,headers=identity).is_success
        assert t.get(endpoint,headers={**identity,'X-Demo-Actor':'S01'}).status_code==403
    assert t.get('/api/v1/snapshot',headers=identity).status_code==403
    assert t.get('/api/v1/agent/pair?peer=S08',headers=identity).status_code==403
    assert t.post('/api/v1/lab/direct',headers={**identity,'Idempotency-Key':uuid.uuid4().hex},json=dict(to='S01',text='中午好')).is_success
    assert t.get('/api/v1/agent/desk',headers=headers).json()['direct'][0]['text']=='中午好'
    assert not desk(t,'S01')['direct']

def test_both_directions(t):
    a=task(t,card=initial,screen='S03',authorize=True)
    b=task(t,a='S03',card=initial,screen='S01',authorize=True)
    assert a['id']!=b['id']
    for card,other in [(a,b),(b,a)]:
        who,peer=card['owner'],other['owner']
        view=desk(t,who,card['id'])
        assert view['incoming'][0]['id']==other['id']
        assert [x['id'] for x in view['tasks']]==[card['id']]
        desk(t,peer,card['id'],403)
        write(t,'agent/mine',peer,text='查看进度',task=card['id'],workspace=True,code=403)
        assert card['agents']=={peer:'ASK_OWNER'}
        step(t,card,'yes',who,authorize=True,code=403)
        card=step(t,card,'note',peer,to=who,text='好的呀')
        card=step(t,card,'yes',peer,authorize=True)
        step(t,card,'commit',peer,authorize=True,code=403)
        card=step(t,card,'commit',who,authorize=True)
        card=step(t,card,'deliver',peer)
        card=step(t,card,'confirm',who,authorize=True)
        card=step(t,card,'reviews',who,stars=5)
        assert step(t,card,'reviews',peer,stars=5)['stage']=='DONE'
    assert not desk(t,'S08')['incoming']
    assert snap(t)['audit']['pool']==0
    assert all(desk(t,a)['wallet']['available']==20000 for a in ('S03','S01'))

