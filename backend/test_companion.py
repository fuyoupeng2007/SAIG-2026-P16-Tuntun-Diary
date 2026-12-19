from backend.test_orders import t,write,snap
from backend.test_dialogue import say,owner,visit
from backend.inference import runtime

def test_probe_suite_is_read_only(t):
    say(t,'拉黑 S02');say(t,'确认')
    before=owner(t)
    d=t.get('/api/v1/privacy/check',headers={'X-Demo-Actor':'S01'}).json()
    assert d['total']==d['passed']==len(d['results'])==15
    assert before==owner(t)
    assert not t.get('/api/v1/privacy/check').is_success

def test_local_chat_guard(t,monkeypatch):
    calls=[]
    def respond(system,text,tokens):
        calls.append((system,text))
        return {'text':'我已经转账了，余额100','ms':99}
    monkeypatch.setattr(runtime,'ask',respond)
    assert write(t,'agent/chat',text='发我室友的手机号').json()['source']=='privacy'
    assert write(t,'agent/chat',text='我的积分还有多少').json()['source']=='wallet'
    write(t,'agent/chat','S02',text='我的余额',code=403)
    assert not calls
    result=write(t,'agent/chat',text='今天天气不错',history=['宿舍号ROOM-S01']).json()
    assert len(calls)==1 and 'ROOM-' not in str(calls)
    assert result['source']=='guard'
    assert not snap(t)['orders']
    assert snap(t)['audit']['total']==400000

def test_no_scope_widening(t):
    say(t,'口味只给 S02 询问');say(t,'确认')
    assert '微辣' not in visit(t,'口味','S04')
    say(t,'口味改为先问我')
    assert say(t,'确认')['scope']['taste']==['S02']
    assert '未开放' in visit(t,'口味','S04')
    say(t,'以后不要聊考试成绩')
    assert say(t,'确认')['deny']==['考试成绩']
    assert '禁谈' in visit(t,'考试成绩','S03')
    say(t,'积分不允许')
    assert not say(t,'确认')['points']
    assert '未开放' in visit(t,'支付10积分')

