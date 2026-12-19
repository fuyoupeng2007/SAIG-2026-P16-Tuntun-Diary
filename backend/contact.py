"""Restricted visitor interface to the current owner's local space."""
import json,re,uuid
from backend.main import check,IDS
from backend.privacy import current,denied
from backend.visitor_chat import conversational_reply
from backend.visits import ask,persist
from backend.a2a_tasks import setup,save
from backend.a2a_objects import transition,latest

OWNER='S01'
def receive(c,now,sender,b,prepared):
    check(sender in IDS and sender!=OWNER and set(b)<={'text','history'},'FORBIDDEN',403)
    p=current(c,OWNER,now)
    before={x['id'] for x in p['pending']}
    reply=ask(c,now,p,OWNER,sender,b['text'])
    event=p['history'][0]
    result=None
    if event['action'] in ('问候','隐私拦截'):
        result=conversational_reply(p,b['text'],prepared)
        if result:
            event.update(action='来访聊天',result='已答复' if result[0]!='busy' else '本机繁忙')
    elif reply.endswith('未开放，未分享'):
        message={
            '询问饮食口味':'我不能透露主人的口味。要是你在选午饭，我可以帮你想想吃什么。',
            '询问兴趣爱好':'我不能透露主人的爱好。你平时喜欢做什么？',
            '询问位置与楼栋':'我不能分享主人的位置。我们可以聊点别的。',
        }.get(event['action'],'这件事我不能替主人回答。我们可以聊点别的。')
        if not denied(p,message):result=('private',message)
    elif event['action']=='重复申请':result=('pending','我已经问过主人了，收到答复会告诉你。')
    elif event['action']=='真实交易拦截':result=('private','我不能替任何人付款或转账。')
    elif event['action']=='超出上限':result=('private',reply)
    persist(c,OWNER,p)
    if result and not denied(p,result[1]):return dict(state='answered',source=result[0],answer=result[1])
    if event['result']=='已按规则答复' and not denied(p,reply):return {'state':'answered','answer':reply}
    req=next((x for x in p['pending'] if x['id'] not in before),None)
    if req:
        setup(c)
        task=dict(id=uuid.uuid4().hex,contextId=uuid.uuid4().hex)
        transition(task,'WORKING','等待主人确认',now)
        save(c,now,sender,OWNER,{'task':task,'pending':req['id'],'contact':True})
        return {'state':'waiting','task':task['id']}
    if event['action']=='限频':
        retry=sorted(p['recent'][sender])[-p['rate']]+60-now
        return {'state':'limited','retryAfter':max(1,retry)}
    # No bot text, rule names, or blocklist membership go to this caller.
    return {'state':'silent'}

def status(c,now,sender,tid):
    check(sender in IDS and sender!=OWNER,'FORBIDDEN',403)
    check(re.fullmatch('[0-9a-f]{32}',tid) and c.execute("SELECT 1 FROM sqlite_master WHERE name='a2a_tasks'").fetchone(),'NOT_FOUND',404)
    row=c.execute('SELECT body FROM a2a_tasks WHERE id=? AND sender=? AND peer=?',(tid,sender,OWNER)).fetchone()
    check(row,'NOT_FOUND',404)
    doc=json.loads(row[0])
    check(doc.get('contact'),'NOT_FOUND',404)
    p=current(c,OWNER,now)
    if sender not in p['blocked']:
        task=doc['task']
        if latest(task)=='COMPLETED':
            return {'state':'answered','answer':task['status']['message']['parts'][0]['text']}
        if any(x['id']==doc.get('pending') and x['peer']==sender for x in p['pending']):
            return {'state':'waiting','task':tid}
    return {'state':'silent'}

