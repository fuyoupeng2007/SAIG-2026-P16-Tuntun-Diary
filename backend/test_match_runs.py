from backend.test_orders import t,write
from backend.matching import category
import pytest

def test_run_and_stop(t):
    def go(**b):return write(t,'lab/match',**b).json()
    d=go(cmd='start',text='二区下午三点到图书馆门口借伞',zone=5,hour=8)
    assert d['zone']==2 and d['hour']==15 and d['kind']==4
    assert len(d['seen'])==3
    go(cmd='next',id=d['id'],version=1,code=409)
    d=go(cmd='decline',id=d['id'],version=1)
    assert len(set(d['seen']))==6
    go(cmd='choose',id=d['id'],winner=d['seen'][0],version=2,code=403)
    helper=next(x['id'] for x in d['history'][-1]['batch'] if x['screen']=='ASK_OWNER')
    d=go(cmd='choose',id=d['id'],version=2,winner=helper)
    assert d['stage']=='TAKEN'
    go(cmd='decline',id=d['id'],version=3,code=409)
    assert go(cmd='get',id=d['id'])==d
    write(t,'lab/match','S03',cmd='get',id=d['id'],code=404)

def test_live_credit_and_block(t):
    def pool():
        all_=[]
        for n in range(1,8):
            r=write(t,'lab/match',text='帮带饭',zone=2,hour=12,round=n,seen=[x['id'] for x in all_]).json()
            all_+=r['batch']
            if not r['more']:break
        return {x['id']:x for x in all_}
    x=pool()['S02']['credit']
    data=write(t,'lab/credit',stars=1).json()
    y=pool()['S02']['credit']
    assert x!=y and y==data['members'][1]['score']
    write(t,'lab/privacy',cmd='block',peer='S02')
    assert 'S02' not in pool()

def test_custom_ten(t):
    data=write(t,'lab/match',cmd='bench',zone=2,hour=13,prompts=['帮我带杯豆浆','带本教材','取快递','打印实验报告','羽毛球','借铅笔','带把伞','代还图书','一起自习','带份盒饭']).json()
    assert data['accepted']==10 and data['mean']<=3 and data['peak']==3
    for x in data['cases']:
        ids=sum(x['batches'],[])
        assert len(ids)==len(set(ids))
        assert x['winner'] in x['batches'][-1]
    write(t,'lab/privacy',cmd='chat',text='全部保密')
    d=write(t,'lab/privacy',cmd='get').json()
    write(t,'lab/privacy',cmd='apply',draft=d['draft']['id'])
    d=write(t,'lab/match',cmd='bench',zone=2,hour=13,prompts=['带饭']*10).json()
    assert d['accepted']==0 and d['mean'] is None

