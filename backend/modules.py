import json,re,uuid,unicodedata
from backend.main import check,IDS,number,rows,operation

def student(c,a):
    return c.execute('select * from students where id=?',(a,)).fetchone()

def policy(c,a):
    return dict(name=True,building=False,blocked=[],pending=[],recent={}) | json.loads(c.execute('SELECT privacy_policy_json FROM students WHERE id=?',(a,)).fetchone()[0])

def handle(c,now,a,topic,b):
    if topic in ('privacy','visit'):
        from backend.visits import privacy, visitor
        return (privacy if topic=='privacy' else visitor)(c,now,a,b)
    if topic=='preview-visit':
        from backend.visits import visitor
        check(b.get('peer') in IDS and a!=b['peer'])
        return visitor(c,now,b['peer'],dict(owner=a,text=b.get('text')))
    if topic=='match':
        from backend.matching import match
        return match(c,now,a,b)
    if topic=='credit':
        from backend.credit import credit
        return credit(c,now,a,b)
    if topic=='diary':
        from backend.diary import diary
        return diary(c,now,a,b)
    if topic=='direct':
        from backend.desk import direct
        return direct(c,now,a,b)
    if topic=='meal':
        from backend.meal import meal
        return meal(c,now,a,b)
    check(False,'NOT_FOUND',404)
