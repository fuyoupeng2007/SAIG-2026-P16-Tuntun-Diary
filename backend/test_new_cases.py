from backend.test_orders import t,delivered,write,snap,ADMIN
from backend.diary import styles
import pytest

def board(t):
    return t.get('/api/v1/admin/queue',headers={'X-Demo-Actor':ADMIN}).json()

@pytest.mark.parametrize('finding,decision,paid',[('FULL','RELEASE',1001),('ABSENT','REFUND',0),('PART','SPLIT',370)])
def test_dispute_assistant(t,finding,decision,paid):
    path=delivered(t)
    write(t,path+'dispute',reason='MISMATCH')
    before=snap(t)
    assert t.get('/api/v1/admin/queue',headers={'X-Demo-Actor':'S01'}).status_code==403
    options=board(t)['orders'][0]['options']
    assert options['NONE']['suggestion']=='WAIT' and options[finding]['suggestion']==decision
    body=dict(finding=finding,decision_code=decision,helper_bps=3700,version=4,basis='双方确认')
    write(t,path+'resolve',ADMIN,code=422,**body)
    write(t,path+'resolve','S02',code=403,confirmed=True,**body)
    assert snap(t)==before
    for _ in range(2):write(t,path+'resolve',ADMIN,key='moderated',confirmed=True,**body)
    after=snap(t)
    assert after['audit']['pool']==0 and after['audit']['replay'] and after['audit']['balanced']
    ruling=board(t)['decisions']['1']
    assert ruling['paid']==paid and ruling['refund']==1001-paid and ruling['advice']==options[finding]
    assert len(after['events'])==5 and sum(r['delta'] for r in after['legs'])==0

def test_evidence_immutable(t):
    log=board(t)['risks']
    assert len(log)==5 and {r['kind'] for r in log}=={'重复配对','密集发单','五星闭环'}
    item=log[0]
    args=dict(oid=item['oid'],kind=item['kind'],outcome='确认违规')
    write(t,'lab/risk-review','S03',code=403,**args)
    write(t,'lab/risk-review',ADMIN,**args)
    write(t,'lab/risk-review',ADMIN,code=409,**args)
    log2=t.get('/api/v1/credit',headers={'X-Demo-Actor':'S01'}).json()['risks']
    assert log2[0]['outcome']=='确认违规' and log2[0]['proof']==item['proof']

def test_new_categories(t):
    for text,kind in [('送交作业','送交作业'),('转交讲义','资料转交'),('借充电宝','数码配件'),('失物招领','失物招领'),('指路','校园指路')]:
        p=write(t,'lab/match',cmd='preview',text=text,zone=1,hour=12).json()
        assert p['kind']==kind and len(p['comparison'])==19 and p['comparison'][:3]==p['batch']
        assert p['cutoff']==p['comparison'][3]['score']
        for x in p['comparison']:
            assert abs(x['score']-(.3*x['near']+.35*x['free']+.2*x['want']+.15*x['credit']))<.006

def test_diary_six_by_six(t):
    assert len(styles)==6
    for n in range(6):
        variations=[write(t,'lab/diary',sample=n,previewStyle=k).json()['lines'] for k in styles]
        assert len({x[0]['text'] for x in variations})==6
        assert len(variations[0])==(4 if n<3 else 9)
        for lines in variations:
            assert [x['time'] for x in lines]==sorted(x['time'] for x in lines)
            for a,b in zip(lines,variations[0]):
                assert a['fact']==b['fact'] and a['who']==b['who']
                if a['role']!='self':assert a['text']==b['text']

