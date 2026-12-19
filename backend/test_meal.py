from backend.test_orders import t,write,snap
from backend.meal import parse,screen

def test_parse():
    assert parse('下午3点半送牛肉面到南门，给5.50积分')==dict(food='牛肉面',by='15:30',place='南门',reward=550)
    assert parse('带饭')['place']==''
    assert screen([dict(free=0),dict(free=100,want=55),dict(free=100,want=90)])==['BUSY','DECLINE','ASK_OWNER']

def test_end(t):
    def go(cmd,a='S01',**kw):return write(t,'lab/meal',a,cmd=cmd,**kw).json()
    card=parse('12:30送鸡腿饭到图书馆门口，8积分')
    go('open',card=card,code=403)
    d=go('open',card=card,authorize=True)
    assert len(d['agents'])==3 and not snap(t)['orders']
    def step(cmd,a='S01',**kw):
        nonlocal d
        r=go(cmd,a,id=d['id'],version=len(d['messages']),**kw)
        if 'stage' in r:
            d=go('get',id=d['id']) if a!='S01' else r
            assert r['version']==d['version']==len(d['messages'])
    h=next(s for s in d['agents'] if d['agents'][s]=='ASK_OWNER')
    step('commit',authorize=True,code=403)
    step('yes',h,code=403);step('yes',h,authorize=True)
    assert not snap(t)['orders']
    step('commit',code=403);step('commit',authorize=True)
    assert snap(t)['audit']['pool']==800
    step('confirm',authorize=True,code=409)
    step('deliver',h)
    step('confirm',code=403);step('confirm',authorize=True)
    step('reviews',stars=5);step('reviews',h,stars=4)
    assert d['stage']=='DONE' and snap(t)['audit']['replay'] and snap(t)['audit']['pool']==0
    assert go('get',id=d['id'])==d
    assert all(x['seq']==i+1 for i,x in enumerate(d['messages']))
def test_next(t):
    d=write(t,'lab/meal',cmd='open',authorize=True,card=parse('带饭到南门，12:00，8积分')).json()
    write(t,'lab/meal',cmd='next',id=d['id'],version=7,authorize=True,code=409)
    for a,k in list(d['agents'].items()):
        if k=='ASK_OWNER':
            r=write(t,'lab/meal',a,cmd='no',id=d['id'],version=d['version']).json()
            assert set(r['agents'])=={a}
            d=write(t,'lab/meal',cmd='get',id=d['id']).json()
    q=write(t,'lab/meal',cmd='next',id=d['id'],version=len(d['messages']),authorize=True).json()
    assert len(set(q['seen']))==6
    write(t,'lab/meal',cmd='cancel',id=d['id'],version=7,code=409)
