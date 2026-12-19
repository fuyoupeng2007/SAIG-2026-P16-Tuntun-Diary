from backend.test_orders import t,write,delivered
from backend.credit import generate,calc,flag
def test_fraud():
    items=generate()
    flag(items)
    assert len(items)==222
    assert [x['flags'] for x in items[210:]]==[[],[],[],['重复配对'],[],[],[],['密集发单'],*([['五星闭环']]*3),[]]
    assert calc([], 'S01')['score']==80
    sample=[dict(r='S02',h='S01',flags=[],done=True,stars={'S02':3}),dict(r='S03',h='S01',flags=[],done=False,stars={})]
    assert calc(sample,'S01')['score']==53
def test_live(t):
    r=write(t,'lab/credit',stars=5).json()
    write(t,'lab/credit',stars=1,code=409)
    write(t,'lab/credit','S03',stars=1,code=403)
    q=write(t,'lab/credit','S02',stars=3).json()
    assert q['members'][0]['stars']==r['members'][0]['stars']+3
    p=delivered(t)
    write(t,p+'confirm');write(t,p+'reviews',stars=5,code=201)
    assert write(t,'lab/credit').json()['items'][0]['stars']=={'S01':5}
