import uuid
from backend.test_orders import t,write,snap
from backend.test_agent_flow import task,step,initial,fetch
from backend.test_dialogue import say

def start(t):
    return task(t,authorize=True,card=initial,screen='S03',audience=['S03'],selected=['S03'],policyVersion=1)
def listen(t,a='S03'):
    return t.get('/api/v1/inbox?live=true',headers={'X-Demo-Actor':a}).json()

def test_delivery_and_note(t):
    assert listen(t)['task'] is None
    assert 'S03' in fetch(t)['receivers']
    d=start(t)
    assert listen(t,'S18')['task'] is None
    assert listen(t)['task']['id']==d['id']
    assert fetch(t,d['id'])['receivers']['S03']==d['version']
    first=step(t,d,'note',to='S03',text='可以帮忙带饭吗？')
    assert listen(t)['task']['messages'][-1]['text']=='可以帮忙带饭吗？'
    step(t,d,'note','S03',to='S01',text='好的，稍等。')
    state=fetch(t,d['id'])['task']
    assert len(state['messages'])==len(first['messages'])+1
    assert state['stage']=='ASK' and not snap(t)['orders']
    assert [x['kind'] for x in state['exchanges'][-2:]]==['NOTE']*2
    proposal=step(t,state,'yes','S03',authorize=True)
    step(t,state,'note','S03',to='S01',text='晚一点',code=409)
    paid=step(t,proposal,'commit',authorize=True)
    assert listen(t)['task']['stage']=='ACTIVE'
    delivered=step(t,paid,'deliver','S03')
    assert step(t,delivered,'confirm',authorize=True)['stage']=='REVIEW'
    assert snap(t)['audit']['pool']==0

def test_private_notes_not_broadcast(t):
    d=task(t,authorize=True,card=initial)
    step(t,d,'note','S03',to='S18',text='你好',code=403)
    step(t,d,'note',to='S03',text='手机号是12345678900',code=403)
    d=step(t,d,'note',to='S03',text='谢谢你')
    assert '谢谢你' not in str(listen(t,'S18'))
    say(t,'拉黑 S03');say(t,'确认')
    step(t,d,'note','S03',to='S01',text='你好',code=403)
    assert not snap(t)['orders']

def test_scoped_inbox_link(t):
    def h(actor,**extra):return {'X-Demo-Actor':actor,'Idempotency-Key':uuid.uuid4().hex,**extra}
    room=t.post('/api/v1/practice',headers=h('S01')).json()['space']
    def demo():return h('S01',**{'X-Practice':room})
    key=t.get('/api/v1/agent/pair?peer=S03',headers=demo()).json()['key']
    assert key and room not in key
    def peer(a='S03'):return h(a,**{'X-Inbox-Key':key})
    assert t.get('/api/v1/inbox',headers=peer('S08')).status_code==403
    assert t.get('/api/v1/privacy/me',headers=peer('S01')).status_code==403
    assert t.get('/api/v1/tasks',headers=peer()).status_code==403
    d=t.post('/api/v1/lab/meal',headers=demo(),json=dict(cmd='open',authorize=True,card=initial,screen='S03')).json()
    assert t.get('/api/v1/inbox',headers=peer()).json()['task']['id']==d['id']
    assert listen(t)['task'] is None
    assert t.post('/api/v1/lab/meal',headers=peer(),json=dict(cmd='yes',id=d['id'],version=d['version'],authorize=True)).json()['stage']=='OFFER'
    assert not fetch(t)['tasks']

