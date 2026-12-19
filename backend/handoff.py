"""Opt-in bridge from an A2A proposal to a separate, owner-operated local meal.
The caller can suggest a card, never send invitations, handle points or approve meetings.
Only coarse progress is returned after the owner enables it for this proposal.
"""
import json
from backend.a2a_objects import require,latest,transition
from backend.taskcard import validate,terms
from backend.privacy import current,allowed,denied,denied_field,remember
from backend.visits import persist
from backend.main import check
from backend.practice import selected

SKILL='tuntun.handoff'
REPLIES={
 'ASK':'主人已授权询问，等待候选方答复。',
 'OFFER':'已收到方案，等待主人核对约定。',
 'ACTIVE':'双方已经确认，互助进行中。',
 'DELIVERED':'帮助方已交付，等待本人确认。',
 'REVIEW':'本次互助已结算，等待双方评价。',
 'DONE':'互助已结清，双方均已评价。',
 'DISPUTED':'本次互助转人工核对。',
 'CANCELLED':'主人已结束邀请。',
 'REFUNDED_DISPUTE':'经核对此次互助已经结束。'
}

def capture(m):
    parts=m.get('parts')
    if not isinstance(parts,list) or len(parts)!=1 or not isinstance(parts[0],dict):return None
    part=parts[0]
    data=part.get('data')
    if not isinstance(data,dict) or data.get('skill')!=SKILL:return None
    require(set(part)<={'mediaType','data'} and part.get('mediaType') in (None,'application/json'))
    require(set(data)=={'skill','card'} and 'taskId' not in m,'请用新的消息委托，且只传 skill 和 card')
    # Struct/Value in the official SDK emits JSON numbers as doubles. Accept only
    # integral hundredths in the existing range. The ledger always receives an int.
    card=data['card']
    if isinstance(card,dict) and type(card.get('reward')) is float:
        x=card['reward']
        require(x.is_integer() and 1<=x<=5000,'积分须为 1 到 5000 个百分之一积分')
        card={**card,'reward':int(x)}
    return validate(card)

def permitted(c,now,sender,card):
    p=current(c,'S01',now)
    return (all(allowed(p,k,sender) and not denied_field(p,k) for k in ('meet','points'))
            and not denied(p,'带饭互助'+terms(card)))

def submit(c,now,doc,sender,peer,card):
    require(peer=='S01','此豚豚没有开启代拟任务入口',-32004)
    p=current(c,peer,now)
    recent=[z for z in p['recent'].get(sender,[]) if now-z<60]
    task=doc['task']
    if sender in p['blocked'] or len(recent)>=p['rate'] or not permitted(c,now,sender,card):
        transition(task,'REJECTED','当前无法接收这份委托。没有发出邀请。',now)
    else:
        p['recent'][sender]=recent+[now]
        doc['proposal']=dict(card=card,until=now+300,version=p['version'])
        task['metadata']={'skill':SKILL,'phase':'OWNER_REVIEW'}
        transition(task,'WORKING','等待主人核对任务卡。5 分钟内没有确认会自动拒绝。',now)
    remember(p,now,sender,'带饭委托',task['status']['message']['parts'][0]['text'])
    persist(c,peer,p)

def active(c,now,sender,doc):
    prop=doc.get('proposal')
    return bool(prop and latest(doc['task'])=='WORKING' and prop['until']>now
                and prop['version']==current(c,'S01',now)['version'] and permitted(c,now,sender,prop['card']))

def update_doc(c,now,sender,doc,stage):
    from backend.a2a_tasks import save
    task=doc['task']
    if task['metadata'].get('phase')==stage:return
    task['metadata']['phase']=stage
    status={'DONE':'COMPLETED','REFUNDED_DISPUTE':'COMPLETED','CANCELLED':'CANCELED'}.get(stage,'WORKING')
    transition(task,status,REPLIES[stage],now)
    save(c,now,sender,'S01',doc)

def reconcile(c,now,sender,peer):
    if peer!='S01':return
    from backend.a2a_tasks import save
    from backend.meal import load
    for row in c.execute("SELECT body FROM a2a_tasks WHERE sender=? AND peer=? AND stage='WORKING' AND json_extract(body,'$.task.metadata.skill')=?",(sender,peer,SKILL)).fetchall():
        doc=json.loads(row[0])
        if 'link' in doc:
            update_doc(c,now,sender,doc,load(c,doc['link'])['stage'])
        elif not active(c,now,sender,doc):
            doc.pop('proposal',None)
            doc['task']['metadata']['phase']='EXPIRED'
            transition(doc['task'],'REJECTED','等待已到期或授权已变化，未发出邀请。',now)
            save(c,now,sender,peer,doc)

def inbox(c,now,a):
    check(a=='S01','FORBIDDEN',403)
    if selected.get() is None or not c.execute("SELECT 1 FROM sqlite_master WHERE name='a2a_tasks'").fetchone():return []
    items=[]
    for r in c.execute("SELECT sender,body FROM a2a_tasks WHERE peer='S01' AND stage='WORKING' AND json_extract(body,'$.proposal') IS NOT NULL ORDER BY serial DESC"):
        doc=json.loads(r['body'])
        if active(c,now,r['sender'],doc):
            items.append(dict(id=doc['task']['id'],sender=r['sender'],card=doc['proposal']['card'],until=doc['proposal']['until']))
    return items

def proposal(c,now,a,tid):
    check(a=='S01' and selected.get() is not None,'FORBIDDEN',403)
    check(isinstance(tid,str) and any(x['id']==tid for x in inbox(c,now,a)),'委托已失效，请让对方重新发来',409)
    row=c.execute('SELECT sender,body FROM a2a_tasks WHERE id=?',(tid,)).fetchone()
    return row['sender'],json.loads(row['body'])

def decline(c,now,a,tid):
    from backend.a2a_tasks import save
    sender,doc=proposal(c,now,a,tid)
    doc.pop('proposal')
    doc['task']['metadata']['phase']='DECLINED'
    transition(doc['task'],'REJECTED','主人未接受本次委托，没有发出邀请。',now)
    save(c,now,sender,'S01',doc)
    return dict(declined=True)

def link(c,now,d,b):
    if 'handoff' not in b:return
    sender,doc=proposal(c,now,'S01',b['handoff'])
    check(b.get('shareProgress') is True and b.get('audience') and d['card']==doc['proposal']['card'],
          '请核对原任务卡和阶段回传权限',403)
    doc.pop('proposal')
    d['handoff']=doc['task']['id']
    doc['link']=d['id']
    update_doc(c,now,sender,doc,'ASK')

def progress(c,now,d):
    if 'handoff' not in d:return
    row=c.execute('SELECT sender,body FROM a2a_tasks WHERE id=?',(d['handoff'],)).fetchone()
    if row:update_doc(c,now,row['sender'],json.loads(row['body']),d['stage'])

