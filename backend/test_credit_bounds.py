from backend.credit import flag,calc,generate
from fractions import Fraction
import pytest

def item(i,r,h,t,star=5):
    return dict(id=i,r=r,h=h,t=t,done=True,stars={r:star})

@pytest.mark.parametrize('span,boundary,pair',[(604800,604800,True),(604801,604800,True),(600,600,False),(601,600,False)])
def test_edges(span,boundary,pair):
    x=[item(i,'S01','S02' if pair else 'S0'+str(i+2),t) for i,t in enumerate([0,5,10,span])]
    flag(x)
    label='重复配对' if pair else '密集发单'
    assert (label in x[-1]['flags'])==(span<=boundary)
    if span<=boundary:assert x[-1]['evidence'][label]==[0,1,2,3]

def test_equal_and_cycle():
    x=[item(i,'S01','S02',0) for i in range(4)]
    flag(x)
    assert all(not v['flags'] for v in x[:3]) and len(x[-1]['flags'])==2
    y=[item(0,'S01','S02',0),item(1,'S02','S03',40000),item(2,'S03','S01',86400)]
    flag(y)
    assert all(set(v['evidence']['五星闭环'])=={0,1,2} for v in y)
    y[-1]['t']+=1
    flag(y)
    assert not any(v['flags'] for v in y)

def test_each_score():
    data=generate()
    flag(data)
    for i in range(1,21):
        s=f'S{i:02}'
        tasks=[r for r in data if r['h']==s and not r['flags']]
        ratings=[v for r in data if not r['flags'] for who,v in r['stars'].items() if
                 (who==r['r'] and r['h']==s or who==r['h'] and r['r']==s)]
        exact=70*Fraction(sum(v['done'] for v in tasks),len(tasks))+6*Fraction(sum(ratings),len(ratings))
        assert calc(data,s)['score']==int(exact*100+Fraction(1,2))/100
