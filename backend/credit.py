from backend.modules import *
from collections import defaultdict, deque
from decimal import Decimal,ROUND_HALF_UP
import random

def generate():
    rng=random.Random(1414)
    items=[]
    def add(r,h,t,done=True,s=5):
        items.append(dict(id='M%03d'%(len(items)+1),r=r,h=h,t=t,done=done,stars={r:s,h:4} if done else {}))
    for i in range(210):
        r,h=rng.sample(IDS,2)
        add(r,h,1700000000+i*43200,i%11!=0,rng.randint(3,5))
    for i in range(4):add('S03','S04',1710000000+i*3600)
    for i in range(4):add('S05',IDS[i+5],1711000000+i*90)
    for i in range(3):add(IDS[9+i],IDS[9+(i+1)%3],1712000000+i*3600)
    add('S01','S02',1713000000)
    items[-1]['stars']={}
    return items

def flag(items):
    # Equal timestamps use order insertion order. Never label the first three retroactively.
    paid=sorted((x for x in items if x["done"]),key=lambda x:x["t"])
    pairs=defaultdict(deque)
    senders=defaultdict(deque)
    edges=defaultdict(list)
    for x in items:
        x["flags"]=[]
        x["evidence"]={}
    for x in paid:
        r,h,t=x["r"],x["h"],x["t"]
        for window,span,label in [(pairs[tuple(sorted((r,h)))],604800,"重复配对"),
                                   (senders[r],600,"密集发单")]:
            while window and t-window[0]["t"]>span:window.popleft()
            window.append(x)
            if len(window)>=4:
                x["flags"].append(label)
                x["evidence"][label]=[v["id"] for v in list(window)[-4:]]
        if x["stars"].get(r)==5:edges[r,h].append(x)
    for x in paid:
        r,h,t=x["r"],x["h"],x["t"]
        if x["stars"].get(r)!=5:continue
        proof=next(([x["id"],v["id"],w["id"]] for z in IDS if z not in (r,h)
                    for v in edges[h,z] if abs(v["t"]-t)<=86400
                    for w in edges[z,r] if max(t,v["t"],w["t"])-min(t,v["t"],w["t"])<=86400),None)
        if proof:
            x["flags"].append("五星闭环")
            x["evidence"]["五星闭环"]=proof

def calc(items,s):
    relevant=[x for x in items if s in (x['r'],x['h']) and not x['flags']]
    tasks=[x for x in relevant if x['h']==s]
    done=sum(x['done'] for x in tasks)
    stars=[v for x in relevant for k,v in x['stars'].items() if k!=s]
    rate=Decimal(done)/len(tasks) if tasks else Decimal('0.8')
    avg=Decimal(sum(stars))/len(stars) if stars else Decimal(4)
    return dict(id=s,skipped=sum(1 for x in items if s in (x['r'],x['h']) and x['flags']),score=float((70*rate+6*avg).quantize(Decimal('.01'),rounding=ROUND_HALF_UP)),done=done,count=len(tasks),rate=float(rate),avg=float(avg),stars=sum(stars),votes=len(stars))

def probe(c,b):
    """Evaluate an isolated copy of one evidence window. No order, star or score changes."""
    kind=b.get('kind')
    windows={'重复配对':604800,'密集发单':600,'五星闭环':86400}
    check(isinstance(kind,str) and kind in windows)
    span=number(b.get('span'),0,windows[kind]*2)
    stars=number(b.get('rating',5),1,5)
    # Use a closed evidence group, so an unrelated order cannot create a different match.
    items=summary(c)['items']
    trigger=next((x for x in items if x['id']==b.get('order') and kind in x['flags']),None)
    check(trigger,'未找到对应复核证据',404)
    ids=trigger['evidence'][kind]
    selected=sorted([x for x in items if x['id'] in ids],key=lambda x:(x['t'],ids.index(x['id'])))
    for i,x in enumerate(selected):
        x['t']=selected[0]['t']+span*i//(len(selected)-1)
    if kind=='五星闭环':selected[-1]['stars'][selected[-1]['r']]=stars
    flag(selected)
    return {'kind':kind,'threshold':windows[kind],'span':span,'group':selected,'marked':[x['id'] for x in selected if kind in x['flags']]}

def credit(c,now,a,b):
    if b.get('cmd')=='trial':return probe(c,b)
    c.execute('CREATE TABLE IF NOT EXISTS sample_reviews(who TEXT PRIMARY KEY,stars INTEGER NOT NULL) STRICT')
    if 'stars' in b:
        check(a in IDS[:2],'FORBIDDEN',403)
        c.execute('INSERT INTO sample_reviews VALUES(?,?)',(a,number(b['stars'],1,5)))
    return summary(c)

def summary(c):
    """One live scoring source for reviews, matching and the local companion."""
    items=generate()
    if c.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='sample_reviews'").fetchone():
        items[-1]['stars']=dict(c.execute('SELECT who,stars FROM sample_reviews'))
    reviews=defaultdict(dict)
    for oid,author,stars in c.execute("SELECT order_id,reviewer_id,stars FROM reviews"):
        reviews[oid][author]=stars
    for x in rows(c,"SELECT * FROM mutual_orders WHERE helper_id IS NOT NULL AND helper_amount IS NOT NULL ORDER BY id"):
        items.append(dict(id='#'+str(x['id']),r=x['requester_id'],h=x['helper_id'],done=x['helper_amount']>0,t=x['updated_at'],stars=reviews[x['id']]))
    flag(items)
    return dict(items=items[::-1],members=[calc(items,s) for s in IDS])
