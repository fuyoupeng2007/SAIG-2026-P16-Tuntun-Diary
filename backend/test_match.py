from backend.test_orders import t,write
def test_ten(t):
    rounds=[]
    for i in range(10):
        seen=[]
        for n in range(1,8):
            r=write(t,'lab/match',text=['带饭','借书','打印','取快递','借伞'][i%5],zone=i%5+1,hour=i+8,round=n,seen=seen).json()
            batch=r['batch']
            assert 1<=len(batch)<=3 and not any(x['id'] in seen for x in batch)
            seen.extend(x['id'] for x in batch)
            assert all(x['score']==round(.30*x['near']+.35*x['free']+.20*x['want']+.15*x['credit'],2) for x in batch)
            if any(x['accept'] for x in batch):
                rounds.append(n);break
    print('rounds',rounds)
    assert len(rounds)==10 and sum(rounds)<=30
def test_expand(t):
    seen=[]
    for n in range(1,8):
        r=write(t,'lab/match',text='帮带饭',zone=2,hour=12,round=n,seen=seen).json()
        seen.extend(x['id'] for x in r['batch'])
        assert len(seen)==len(set(seen))
    assert len(seen)==19 and not r['more']
