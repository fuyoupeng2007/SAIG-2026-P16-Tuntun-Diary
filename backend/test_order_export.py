import pytest
from backend.test_orders import write,t
from backend.test_agent_flow import step,task,initial

def get(t,d,who,code=200):
    res=t.get('/api/v1/agent/document',params={'task':d['id']},headers={'X-Demo-Actor':who})
    assert res.status_code==code,res.text[:120]
    return res.json()

@pytest.mark.parametrize('mode',['JSONRPC','HTTP+JSON'])
def test_protocol_and_final_document(t,mode):
    d=task(t,authorize=True,card=initial,binding=mode,screen='near')
    assert len(d['seen'])==3
    assert d['binding']==mode
    helper,other,third=d['seen']
    get(t,d,'S01',409)
    step(t,d,'yes',helper,authorize=True,binding='HTTP+JSON' if mode=='JSONRPC' else 'JSONRPC',code=409)
    step(t,d,'note',other,to='S01',text='另一位的留言')
    d=step(t,d,'yes',helper,authorize=True)
    d=step(t,d,'commit',authorize=True)
    d=step(t,d,'deliver',helper)
    d=step(t,d,'confirm',authorize=True)
    d=step(t,d,'reviews',helper,stars=5)
    get(t,d,'S01',409)
    d=step(t,d,'reviews',stars=4)
    report=get(t,d,'S01')
    assert report['reviews']=={helper:5,'S01':4} and report['settlement']['paid']==800
    assert report['binding']==mode and report['messages']==d['messages']
    assert len(report['exchanges'])==12
    assert '另一位的留言' in str(report)
    scoped=get(t,d,helper)
    assert '另一位的留言' not in str(scoped) and other not in str(scoped) and third not in str(scoped)
    get(t,d,other,403)
    for e in report['exchanges']:
        req,res=e['request'],e['response']
        assert e['binding']==mode
        if mode=='JSONRPC':
            assert req['id']==res['id'] and e['url'].endswith('/a2a')
            req,res=req['params'],res['result']
        else:
            assert 'jsonrpc' not in req and e['url'].endswith('/rest/message:send')
        assert req['message']['contextId']==res['message']['contextId']==d['id']

def test_reply_after_note_for_me_is_stale(t):
    d=task(t,authorize=True,card=initial,screen='near')
    helper=d['seen'][0]
    step(t,d,'note',to=helper,text='需要等一下')
    step(t,d,'yes',helper,authorize=True,code=409)

def test_invalid_protocol(t):
    task(t,authorize=True,card=initial,binding='unsupported',code=422)
    assert not t.get('/api/v1/tasks',headers={'X-Demo-Actor':'S01'}).json()['tasks']

def test_review_from_ledger(t):
    d=task(t,authorize=True,card=initial,screen='S03',binding='HTTP+JSON')
    d=step(t,d,'yes','S03',authorize=True)
    d=step(t,d,'commit',authorize=True)
    d=step(t,d,'deliver','S03')
    d=step(t,d,'confirm',authorize=True)
    write(t,'orders/'+str(d['oid'])+'/reviews','S01',stars=5,code=201)
    write(t,'orders/'+str(d['oid'])+'/reviews','S03',stars=4,code=201)
    assert get(t,d,'S01')['reviews']=={'S01':5,'S03':4}

