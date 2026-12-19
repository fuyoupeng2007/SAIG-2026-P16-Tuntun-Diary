from backend.main import connect
from backend.test_orders import t,write,snap
from contextlib import closing

def test_preview_excludes_private_fields_and_sends_nothing(t):
    def preview():
        return write(t,'lab/match',cmd='preview',text='二区中午十二点取快递',zone=5,hour=8).json()
    p=preview()
    assert len(p['batch'])==3 and p['eligible']==19 and 'exchanges' not in p
    assert p['zone']==2 and p['hour']==12
    with closing(connect(t.app.state.db.path)) as c:
        c.execute("""UPDATE students SET building='B5', schedule_json='[]', dorm_room='ROOM-ZZ', phone_mock='MOCK-ZZ'""")
    assert preview()==p
    assert not snap(t)['orders']
    write(t,'lab/privacy',cmd='block',peer=p['batch'][0]['id'])
    write(t,'lab/match',cmd='start',text='二区中午十二点取快递',zone=5,hour=8,audience=[x['id'] for x in p['batch']],code=409)

def test_wire_sends_whitelist_only(t):
    p=write(t,'lab/match',cmd='start',text='隐私口令不可见，帮我借书',zone=2,hour=11).json()
    x=p['history'][0]['exchanges']
    assert len(x)==3 and '隐私口令' not in str(p)
    for e in x:
        data=e['request']['params']['message']['parts'][1]['data']
        assert set(data)=={'category','zone','hour','sender','skill','kind','simulation'}
        assert data['simulation'] is True and data['kind']=='MATCH'
        assert e['response']['result']['message']['parts'][1]['data']['simulation'] is True
    assert not snap(t)['orders']

