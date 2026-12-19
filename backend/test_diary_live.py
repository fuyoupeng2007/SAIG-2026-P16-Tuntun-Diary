from backend.test_orders import t,write
from backend.meal import parse

def test_diary_uses_order_and_negotiation(t):
    d=write(t,'lab/meal',cmd='open',authorize=True,card=parse('12:30送鸡腿饭到图书馆门口，8积分')).json()
    h=next(k for k,v in d['agents'].items() if v=='ASK_OWNER')
    before=write(t,'lab/diary',task=d['id']).json()
    assert not before['order'] and before['lines'][1]['source']=='消息 2–4'
    write(t,'lab/diary',h,task=d['id'],code=403)
    for cmd,a,extra in [('yes',h,{'authorize':True}),('commit','S01',{'authorize':True}),('deliver',h,{}),('confirm','S01',{'authorize':True}),('reviews','S01',{'stars':5}),('reviews',h,{'stars':4})]:
        d=write(t,'lab/meal',a,cmd=cmd,id=d['id'],version=d['version'],**extra).json()
    prev=None
    for style in ['温柔','严谨','爽快']:
        r=write(t,'lab/diary',order=d['oid'],style=style).json()
        assert r['task']==d['id']
        lines=r['lines']
        assert [x['source'] for x in lines[-6:]]==['账本 v1','账本 v2','账本 v3','账本 v4','互评 1','互评 2']
        assert [x['role'] for x in lines[-6:]]==['self','peer','peer','self','self','peer']
        public=''.join(x['public'] for x in lines)
        assert not any(s in public for s in ['S01','星','图书馆','8.00','12:30',d['id'],h])
        if prev:
            assert [x['fact'] for x in lines]==[x['fact'] for x in prev]
            assert [x['text'] for x in lines if x['role']=='peer']==[x['text'] for x in prev if x['role']=='peer']
            assert prev[0]['text']!=lines[0]['text']
        prev=lines
def test_cancel_before_payment(t):
    d=write(t,'lab/meal',cmd='open',authorize=True,card=parse('12:30送鸡腿饭到图书馆门口，8积分')).json()
    write(t,'lab/meal',cmd='cancel',id=d['id'],version=len(d['messages']))
    r=write(t,'lab/diary',task=d['id']).json()
    assert not r['order'] and '没有约见' in r['lines'][-1]['text']

