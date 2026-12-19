from backend.test_orders import t,snap
from backend.test_dialogue import say,owner,visit
from backend.test_agent_flow import chat

def test_queries_never_turn_into_a_banned_topic(t):
    say(t,'楼栋只让 S03 申请')
    before=owner(t)
    for q in ('我可以设置什么不能说的？','不能说什么？','哪些信息不能说','现在哪些话需要先问我？',
              '什么是保密的？','有哪些不能说的？','禁谈话题有哪些？','哪些信息可以对外说？'):
        assert chat(t,q).get('preview'),q
        s=say(t,q)
        assert '始终保密' in s['reply'] and '先问你' in s['reply'] and '还没有生效' in s['reply'],(q,s['reply'])
        assert s['draft']==before['draft'] and s['version']==before['version'] and s['deny']==[]
    say(t,'确认')
    assert '仅 S03' in say(t,'我可以设置什么不能说的')['reply']
    assert not snap(t)['orders']

def test_conversational_deny_scope(t):
    q='以后别跟别人说我的考试成绩和家庭情况'
    assert chat(t,q).get('preview')
    d=say(t,q)
    assert set(d['draft']['config']['deny'])=={'考试成绩','家庭情况'}
    assert d['deny']==[]
    say(t,'确认')
    assert '禁谈' in visit(t,'我能问下你的考试成绩吗')
    assert '禁谈' in visit(t,'请介绍下你的家庭情况？')
    assert '考试成绩' in say(t,'不能说什么')['reply'] and not owner(t)['draft']
    s=say(t,'我不想让别人知道我的奖学金')
    assert '奖学金' in s['draft']['config']['deny']
    say(t,'先不改')
    say(t,'口味改成微辣，只让 S03 询问')
    say(t,'确认')
    assert visit(t,'口味','S03')=='微辣'
    say(t,'禁谈微辣')
    say(t,'确认')
    assert '禁谈' in visit(t,'口味','S03')
    assert '暂时不能申请' in say(t,'S03 可以问我的口味吗？')['reply']
    assert '已关闭或禁谈的有' in say(t,'我现在可以说什么？')['reply']
    assert not owner(t)['pending']

