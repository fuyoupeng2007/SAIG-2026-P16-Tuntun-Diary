from backend.test_orders import t,write,delivered
def test_diary(t):
    for i,style in enumerate(['温柔','爽快','严谨']):
        r=write(t,'lab/diary',style=style,sample=i).json()
        assert len(r['lines'])==4
        for x in r['lines']:
            assert x['fact'] in x['text']
            if x['who']=='S01':assert x['voice']==style
        assert write(t,'lab/diary').json()['style']==style
    p=delivered(t)
    write(t,p+'dispute')
    d=write(t,'lab/diary',order=1).json()
    assert d['lines'][-1]['fact']=='转交人工处理'
    write(t,'lab/diary','S03',order=1,code=403)
