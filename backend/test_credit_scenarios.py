import pytest
from backend.test_orders import t,write

@pytest.mark.parametrize('name,t0,num',[('重复配对',604800,1),('密集发单',600,1),('五星闭环',86400,3)])
def test_review_window_only(t,name,t0,num):
    headers={'X-Demo-Actor':'S01'}
    before=t.get('/api/v1/credit',headers=headers).json()
    item=next(x for x in before['items'] if name in x['flags'])
    def what(span,stars=5):
        return write(t,'lab/credit',cmd='trial',kind=name,order=item['id'],span=span,rating=stars).json()
    assert len(what(t0)['marked'])==num
    assert what(t0+1)['marked']==[]
    if num==3:assert not what(1,4)['marked']
    assert t.get('/api/v1/credit',headers=headers).json()==before
    write(t,'lab/credit',cmd='trial',kind=name,order='M222',span=t0,code=404)
    write(t,'lab/credit',cmd='trial',kind=name,order=item['id'],span=-1,code=422)

