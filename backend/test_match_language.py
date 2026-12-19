from backend.test_orders import t,write,snap
from backend.test_dialogue import say
from backend.matching import CATEGORIES,category

def test_public_category_is_not_a_substring_of_the_venue(t):
    by_kind={
        '带饭':['带一杯咖啡到教学楼门口','图书馆门口一份牛肉面','食堂门口拿午餐','去快递站门口帮忙送份凉面','去打印店旁边买碗粉'],
        '借书':['可以帮忙还两本书吗','想从图书馆借一本小说','食堂门口借教材','去还图书'],
        '打印':['麻烦打印两面资料','去食堂旁边打印一份报告','复印两张读书笔记','双面印这两页讲义'],
        '快递':['到图书馆对面帮我拿个快递','有人去驿站吗，帮我取个件','替我去快递站取件','去快递柜拿一下件'],
        '借伞':['外面下雨，谁能借我把伞','借一件雨衣','图书馆外面借一把伞'],
        '运动':['食堂对面一起打篮球','借羽毛球拍','门口集合去跑步','今晚有人一起踢足球吗'],
        '文具':['在打印店门口借我一支笔','可以借支中性笔吗','借橡皮'],
        '其他':['外面有人方便帮忙搬箱子吗','食堂对面一起自习','帮我借一台笔记本电脑']}
    for expected,examples in by_kind.items():
        for text in examples:assert CATEGORIES[category(text)]==expected,text

def test_matching_honors_custom_category_bans(t):
    def call(**kwargs):return write(t,'lab/match',text='去快递站取件',zone=1,hour=13,**kwargs).json()
    d=call(cmd='start')
    target=next(x['id'] for x in d['history'][0]['batch'] if x['screen']=='ASK_OWNER')
    say(t,'禁谈快递')
    say(t,'确认')
    call(cmd='choose',id=d['id'],version=d['version'],winner=target,code=409)
    assert not call(cmd='preview')['batch']
    blocked=call(cmd='start')
    assert blocked['stage']=='EMPTY' and not blocked['history'][0].get('exchanges')
    assert not snap(t)['events']
    say(t,'取消禁谈快递')
    say(t,'确认')
    assert len(call(cmd='preview')['batch'])==3

