from backend.test_agent_flow import task,initial,chat,fetch,step
from backend.test_dialogue import owner,say
from backend.test_orders import t,write,snap

def preview(t,card=initial,screen='all'):
    return write(t,'agent/candidates',card=card,screen=screen).json()

def test_local_forecast_never_enables_dispatch(t):
    say(t,'全部保密')
    say(t,'确认')
    p=owner(t)
    before=snap(t)
    r=preview(t)
    assert not r['canInvite'] and r['closed']==['见面','积分'] and len(r['people'])==3
    assert chat(t,'我想看谁能够接单？',draft=initial)['estimate']==r
    assert all('schedule' not in x and 'building' not in x for x in r['people'])
    assert not task(t,'preview',card=initial)['batch']
    task(t,card=initial,authorize=True,code=409)
    assert owner(t)==p and not fetch(t)['tasks'] and snap(t)==before
    write(t,'agent/candidates','S02',card=initial,code=403)

def test_filter_select_and_stale_permissions(t):
    for screen in ['all','free','near','credit']:
        r=preview(t,screen=screen)
        assert all(x['available'] for x in r['people'] if screen!='all')
        if screen=='near':assert all(x['near']>=80 for x in r['people'])
        if screen=='credit':assert all(x['credit']>=90 for x in r['people'])
    r=preview(t,screen='free')
    ids=[x['id'] for x in r['people']]
    assert len(ids)==3
    inputs=dict(authorize=True,card=initial,screen='free',policyVersion=r['version'],audience=ids)
    for bad in [['S01'],[],[ids[0]]*2]:
        task(t,**inputs,selected=bad,code=409)
    task(t,**{**inputs,'policyVersion':0},selected=ids,code=409)
    assert not fetch(t)['tasks']
    d=task(t,**inputs,selected=ids[1:2])
    assert d['seen']==ids[1:2] and len(d['exchanges'])==1 and not snap(t)['orders']
    assert ids[1] in chat(t,'谁能接单',task=d['id'])['reply']
    d=step(t,d,'yes',ids[1],authorize=True)
    assert '提出约定' in chat(t,'谁能接单',task=d['id'])['reply']

def test_estimate_partial_and_protection(t):
    card={**initial,'place':'','reward':0}
    r=preview(t,card)
    assert len(r['people'])==3 and not r['canInvite'] and len(r['missing'])==2
    assert chat(t,'看看人选',draft=card)['card']==card
    say(t,'拉黑 '+r['people'][0]['id']);say(t,'确认')
    assert r['people'][0]['id'] not in [x['id'] for x in preview(t)['people']]
    say(t,'禁谈花钱');say(t,'确认')
    r=preview(t)
    assert not r['people'] and not r['canInvite'] and '禁谈' in r['reason']
    assert not snap(t)['orders']

