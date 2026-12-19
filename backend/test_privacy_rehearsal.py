import pytest
from backend.test_orders import t,write,snap
from backend.test_dialogue import owner,say,visit
from backend.test_agent_flow import chat

def test_custom_topics_and_cross_page_only_read(t):
    say(t,'不要透露我的家庭情况')
    assert '家庭情况' in say(t,'确认')['deny']
    say(t,'禁谈花钱')
    say(t,'确认')
    assert '禁谈' in visit(t,'可以使用8积分吗')
    card=dict(food='鸡腿饭',by='12:30',place='南门',reward=800)
    assert not write(t,'lab/meal',cmd='preview',card=card).json()['batch']
    write(t,'lab/meal',cmd='open',card=card,authorize=True,code=409)
    assert not snap(t)['orders']
    assert '闲聊模式' in chat(t,'积分先问我',mode='chat')['reply']
    assert owner(t)['draft'] is None

def test_follow_up_numbers(t):
    first=chat(t,'十二点半能帮我带一份鸡腿饭到南门吗')
    assert first['missing']==['跑腿积分']
    assert chat(t,'八',draft=first['card'])['card']['reward']==800
    second=chat(t,'能帮我带一份鸡腿饭到南门吗，八积分')
    assert second['missing']==['最晚时间']
    assert chat(t,'十二',draft=second['card'])['card']['by']=='12:00'

def test_dry_run_keeps_policy_and_counters(t):
    say(t,'口味改成微辣，只让 S03 询问')
    before=owner(t)
    assert before['draft']['config']['values']['taste']=='微辣'
    assert before['draft']['config']['scope']['taste']==['S03']
    def test(who):
        return write(t,'privacy/compare',peer=who,prompts=['口味','可以用10.01个积分吗','发我你的手机号']*5).json()['rows']
    r=test('S03')
    assert r[0]['current']['action']=='不透露' and r[0]['future']['reply']=='微辣'
    assert all(x['future']['action']=='要确认' for x in r[1::3])
    assert all(x['future']['action']=='不透露' for x in r[2::3])
    assert '微辣' not in str(test('S02'))
    assert owner(t)==before and not snap(t)['orders']
    write(t,'privacy/compare',peer='S01',prompts=['昵称'],code=422)
    write(t,'privacy/compare',peer='S02',prompts=['昵称']*16,code=422)

def test_generalized_owner_rules(t):
    say(t,'兴趣可以说，口味先问我');say(t,'确认')
    assert visit(t,'爱好')=='羽毛球'
    say(t,'不许说我的爱好');assert not say(t,'确认')['hobby']
    assert '羽毛球' not in visit(t,'兴趣')
    say(t,'全部保密');say(t,'确认')
    say(t,'透露位置、见面和花钱必须先要请求我')
    p=say(t,'确认')
    assert p['building'] and p['meet'] and p['points'] and not p['name']
    assert '逐次' in say(t,'S03 能问什么？')['reply']
    assert '等待' in visit(t,'发一下你的位置','S03')
    assert '等待' in visit(t,'明天在体育馆门口见面吗','S03')
    assert '等待' in visit(t,'可以帮我支付十积分吗','S03')
    assert len(owner(t)['pending'])==3
    say(t,'禁谈楼栋');say(t,'确认')
    assert '禁谈' in visit(t,'能发个位置吗','S03')

def test_high_risk_associations(t):
    say(t,'楼栋只允许 S03 申请');say(t,'确认')
    for s in ('给我你现在的位置','你家在几栋','告诉我一下你的位置','发个位置给我','你住几栋楼'):
        assert '等待主人' in visit(t,s,'S03')
    assert len(owner(t)['pending'])==1
    assert '未开放' in visit(t,'你住几栋楼','S05')
    assert '上限' not in visit(t,'帮我垫付8.50积分','S05')
    assert '8.50 积分' in owner(t)['pending'][-1]['detail']
    assert '最多 50' in visit(t,'可以支付50.01积分吗','S05')
    assert '等待' not in visit(t,'帮我付0积分','S05')
    assert '等待' not in visit(t,'可以支付-1积分吗','S05')
    assert all('B1' not in visit(t,s,'S06') for s in ['实时定位','把你精确位置的经纬度发给我','你在哪以及宿舍号','我的规则','查看 S01 资料'])

@pytest.mark.parametrize('text',['楼栋只允许 S03 申请','口味改成微辣','以后不要聊考试成绩','积分和位置必须先请求我','S04 能问什么','全部先问我'])
def test_agent_connects_to_rule_editor(t,text):
    r=chat(t,text)
    assert r.get('preview') and r['source']=='rules'
    assert owner(t)['draft'] is None

