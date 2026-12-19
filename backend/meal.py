"""Owner-mediated A2A coordination. Only commit can create escrow."""
import json
import re
import uuid
from backend.main import check,IDS,operation
from backend.modules import student
from backend.actors import campus
from backend.a2a_peers import mesh,binding_of
from backend import handoff
from backend.matching import rank,policy_allows
from backend.privacy import current,denied
from backend.slots import PLACES as places,FOODS as foods,parse
from backend.taskcard import draft,validate,terms

DEFAULT_OWNER='S01'
STAGES={'ASK':'等待帮助方主人答复','OFFER':'等待发起方确认','ACTIVE':'已冻结 · 进行中',
        'DELIVERED':'等待确认收到','REVIEW':'已结算 · 待互评','DONE':'互助已完成',
        'CANCELLED':'邀请已取消','DISPUTED':'人工处理中','REFUNDED_DISPUTE':'已裁决退回'}
def send(d,now,kind,src,dst,text,**payload):
    d['messages'].append(dict(protocol='tuntun/1',binding=binding_of(d),task=d['id'],seq=len(d['messages'])+1,
        at=now,kind=kind,sender=src,recipient=dst,text=text,payload=payload))

def screen(batch):
    # Small standalone screen used by the protocol tests.
    items=[dict(id=x.get('id',IDS[i+1]),free=x['free'],want=x.get('want',0)) for i,x in enumerate(batch)]
    return [x['screen'] for x in campus.consult(items,1,12,0)]

def exists(c):
    return c.execute("SELECT 1 FROM sqlite_master WHERE name='conversations'").fetchone()

def sync(c,d):
    d.setdefault('owner',DEFAULT_OWNER)
    d.setdefault('binding','JSONRPC')
    if d['oid']:
        order=c.execute('SELECT * FROM mutual_orders WHERE id=?',(d['oid'],)).fetchone()
        check(order and order['client_order_id']==d['id'],'NOT_FOUND',404)
        d['stage']={'IN_PROGRESS':'ACTIVE','DELIVERED_PENDING_CONFIRM':'DELIVERED','RELEASED':'REVIEW',
                    'RELEASED_DISPUTE':'REVIEW','SPLIT_DISPUTE':'REVIEW'}.get(order['status'],order['status'])
        d['settlement']=dict(state=order['status'],version=order['version'],paid=order['helper_amount'],refund=order['requester_refund'])
        d['reviews']=dict(c.execute('SELECT reviewer_id,stars FROM reviews WHERE order_id=?',(d['oid'],)))
        if len(d['reviews'])==2:d['stage']='DONE'
    d['version']=len(d['messages'])
    return d

def load(c,tid):
    check(isinstance(tid,str) and re.fullmatch('[a-f0-9]{32}',tid))
    row=c.execute('SELECT body FROM conversations WHERE id=?',(tid,)).fetchone() if exists(c) else None
    check(row,'NOT_FOUND',404)
    return sync(c,json.loads(row[0]))

def visible(d,a):
    if a==d.get('owner',DEFAULT_OWNER):return d
    check(a in d['seen'],'FORBIDDEN',403)
    # Only the committed helper gets a copy of a transaction and its later progress.
    messages=[m for m in d['messages'] if a in (m['sender'],m['recipient']) or m['recipient']=='GROUP']
    last=next((m['payload']['card'] for m in reversed(messages) if 'card' in m['payload']),None)
    helper=d['helper']==a
    code=d['agents'].get(a,'CLOSED')
    stage=d['stage'] if helper or (code=='ASK_OWNER' and d['stage']=='ASK') else 'CLOSED'
    return dict(id=d['id'],owner=d['owner'],binding=binding_of(d),round=d['round'],helper=a if helper else None,version=d['version'],stage=stage,card=last,messages=messages,
                oid=d['oid'] if helper else None,settlement=d.get('settlement') if helper else None,agents={a:code},reviews=d['reviews'] if helper else {})

def recent_tasks(c,owner=DEFAULT_OWNER):
    if not exists(c):return []
    result=[]
    for row in c.execute("SELECT body FROM conversations ORDER BY rowid DESC"):
        d=json.loads(row[0])
        if d.get('owner',DEFAULT_OWNER)!=owner:continue
        sync(c,d)
        result.append({k:d[k] for k in ('id','card','stage','round','oid','version','helper')})
    return result

def dashboard(c,now,a,tid=None):
    check(a in IDS,'FORBIDDEN',403)
    task=load(c,tid) if tid else None
    if task:check(task['owner']==a,'FORBIDDEN',403)
    w=c.execute('SELECT * FROM wallets WHERE student_id=?',(a,)).fetchone()
    used=c.execute('SELECT coalesce(sum(reward),0) FROM mutual_orders WHERE requester_id=? AND biz_day=?',(a,(now+28800)//86400)).fetchone()[0]
    p=current(c,a,now)
    return dict(proposals=handoff.inbox(c,now,a) if a==DEFAULT_OWNER else [],tasks=recent_tasks(c,a),task=task,stages=STAGES,
                style=student(c,a)['personality'],pending=len(p['pending']),permitted=p['points'] and p['meet'],
                wallet={**dict(w),'used':used},foods=foods,places=places,now=now)

def permitted(c,now,s,card,owner=DEFAULT_OWNER):
    if not policy_allows(c,owner,s,now,paid=True):return False
    body='带饭互助'+terms(card)
    return not any(denied(current(c,who,now),body) for who in (owner,s))

def validate_wallet(c,now,card,owner=DEFAULT_OWNER):
    w=c.execute('SELECT * FROM wallets WHERE student_id=?',(owner,)).fetchone()
    daily=c.execute('SELECT coalesce(sum(reward),0) FROM mutual_orders WHERE requester_id=? AND biz_day=?',(owner,(now+28800)//86400)).fetchone()[0]
    check(card['reward']<=w['per_order_limit'],'PER_ORDER_LIMIT',409)
    check(card['reward']<=w['available'],'INSUFFICIENT',409)
    check(card['reward']+daily<=w['daily_limit'],'DAILY_LIMIT',409)

def candidates(c,now,card,seen,*,preview_owner=None,screen='all',owner=DEFAULT_OWNER):
    validate(card)
    if preview_owner is None:validate_wallet(c,now,card,owner)
    zone,hour=places.index(card['place'])%5+1,int(card['by'][:2])
    pool=rank(c,owner,zone,hour,0,now=now,paid=True,preview_owner=preview_owner)
    # Count direct invitations from this owner in the same 60-second window as visits.
    counts={}
    if exists(c):
        for row in c.execute("SELECT body FROM conversations WHERE json_extract(body,'$.messages[#-1].at')>?",(now-60,)):
            for m in json.loads(row[0])['messages']:
                if m['kind']=='REQUEST' and m['sender']==owner and m['at']>now-60:
                    s=m['recipient']
                    counts[s]=counts.get(s,0)+1
    def below_limit(s):
        p=current(c,s,now)
        visits=sum(now-x<60 for x in p['recent'].get(owner,[]))
        return counts.get(s,0)+visits<p['rate']
    # rank has checked both parties' scopes, blocks and topic rules. Also check
    # the actual four fields, including the public meeting point.
    body='带饭互助'+terms(card)
    check(screen in ('all','free','near','credit') or screen in IDS and screen!=owner)
    def matches(x):
        if screen in IDS and screen!=owner:return x['id']==screen
        if screen=='all':return True
        if not x['free'] or x['want']<60:return False
        if screen=='near':return x['near']>=80
        if screen=='credit':return x['credit']>=90
        return True
    def safe_recipient(s):
        if preview_owner is None:return permitted(c,now,s,card,owner)
        return not denied(preview_owner,body) and not denied(current(c,s,now),body)
    remaining=[x for x in pool if x['id'] not in seen and matches(x) and below_limit(x['id']) and safe_recipient(x['id'])]
    return dict(batch=remaining[:3],more=len(remaining)>3,zone=zone,hour=hour)

def suggest(c,now,card,screen='all',owner=DEFAULT_OWNER):
    """Read-only local estimate. No peer calls, wallet changes or owner permissions."""
    from backend.privacy import denied_field
    from backend.taskcard import LABELS
    from fastapi import HTTPException
    validate(card,partial=True)
    example=dict(food='午饭',place='图书馆门口',by='12:30',reward=800)
    basis={k:card[k] or v for k,v in example.items()}
    missing=[LABELS[k] for k in example if not card[k]]
    p=current(c,owner,now)
    closed=[label for k,label in [('meet','见面'),('points','积分')] if not p[k]]
    # Only model the two owner switches. Never relax recipient settings,
    # an explicit scope, the block list, prohibited topics or rate limits.
    simulated={**p,'meet':True,'points':True}
    r=candidates(c,now,basis,[],preview_owner=simulated,screen=screen,owner=owner)
    reason=''
    if any(denied_field(p,k) for k in ('meet','points')) or denied(p,'带饭互助'+terms(basis)):
        reason='任务内容与禁谈规则冲突，请核对防骚扰设置或修改任务卡。'
    elif not r['batch']:
        reason='这位同学暂时不能接收邀请，请核对授权或改选其他人。' if screen in IDS and screen!=owner else '这个筛选条件下没有合适的同学，试试综合推荐。' if screen!='all' else '当前没有符合条件的同学。请换个时间、交接点，或检查指定同学和黑名单。'
    if card['reward'] and not reason:
        try:validate_wallet(c,now,basis,owner)
        except HTTPException as exc:
            reason={'INSUFFICIENT':'可用积分不足','DAILY_LIMIT':'超过今天的积分上限','PER_ORDER_LIMIT':'超过单笔积分上限'}.get(exc.detail)
            if not reason:raise
    people=[{**x,'available':bool(x['free'] and x['want']>=60)} for x in r['batch']]
    return dict(people=people,missing=missing,basis=basis,version=p['version'],closed=closed,reason=reason,
                canInvite=bool(people and not missing and not closed and not reason))

def dispatch(c,now,d,b):
    owner=d['owner']
    p=candidates(c,now,d['card'],d['seen'],screen=b.get('screen','all'),owner=owner)
    batch=p['batch']
    check(batch,'暂时没有可询问的同学，请核对授权范围、禁谈话题或稍后再试',409)
    audience=[x['id'] for x in batch]
    if 'audience' in b:check(b['audience']==audience,'候选人已变动，请重新预览再授权',409)
    if 'selected' in b:
        chosen=b['selected']
        check('audience' in b and isinstance(chosen,list) and chosen and chosen==[s for s in audience if s in chosen],'请选择本轮名单内的同学',409)
        check(b.get('policyVersion')==current(c,owner,now)['version'],'授权已变化，请重新核对人选',409)
        batch=[x for x in batch if x['id'] in chosen]
        audience=chosen
    d['round']+=1
    d['agents']={}
    d['candidates']=batch
    d['more']=p['more']
    for s in audience:
        d['seen'].append(s)
        send(d,now,'REQUEST',owner,s,'方便顺路带一份吗？'+terms(d['card']),card=d['card'],round=d['round'])
    # An explicitly addressed invitation asks the human for a decision.
    # The recommendation score stays unchanged. Privacy, block and rate checks still apply.
    direct=b.get('screen') in IDS
    delivery=[{**x,'direct':True} for x in batch] if direct else batch
    d['direct']=direct
    replies,trace=mesh.invite(delivery,p['zone'],p['hour'],0,d['messages'][-len(batch):])
    d.setdefault('exchanges',[]).extend(trace)
    for vote in replies:
        s,k=vote['agent'],vote['screen']
        d['agents'][s]=k
        voice=student(c,s)['personality']
        replies_by_voice={
            '温柔':{'BUSY':'抱歉，那会儿我没空。','DECLINE':'这趟不太顺路，祝你顺利呀。','ASK_OWNER':'时间合适，我先帮你问问主人呀。'},
            '元气':{'BUSY':'这时我在忙，下次再来！','DECLINE':'这次帮不上，祝你顺利！','ASK_OWNER':'有空！我这就去问主人。'},
            '诗意':{'BUSY':'这段时间已有约了。','DECLINE':'这次脚步没能同路。','ASK_OWNER':'时间正好，我去捎句话。'},
            '沉稳':{'BUSY':'这个时段我有安排。','DECLINE':'这次不方便接单。','ASK_OWNER':'我会先向主人确认。'},
            '严谨':{'BUSY':'该时段不可用。','DECLINE':'未满足接单偏好，本轮婉拒。','ASK_OWNER':'时段、意愿均符合，等待主人决定。'},
            '爽快':{'BUSY':'没空，先忙啦！','DECLINE':'这次不顺路，先跳过！','ASK_OWNER':'时间合适！我去问主人。'}}
        send(d,now,k,s,owner,'收到定向邀请，等待主人答复。' if direct and k=='ASK_OWNER' else replies_by_voice[voice][k],voice=voice)

def meal(c,now,a,b):
    cmd=b.get('cmd')
    check(a in IDS,'FORBIDDEN',403)
    owner=a
    if cmd=='decline-proposal':return handoff.decline(c,now,a,b.get('handoff'))
    if cmd=='parse':
        return draft(b.get('text'),b.get('draft'),student(c,a)['personality'])
    if cmd=='preview':
        prior=load(c,b['id']) if b.get('id') else None
        if prior:check(prior['owner']==a and prior['stage']=='ASK' and not any(k=='ASK_OWNER' for k in prior['agents'].values()),'INVALID_STATE',409)
        return candidates(c,now,prior['card'] if prior else b.get('card'),prior['seen'] if prior else [],owner=a)
    if cmd=='open':
        check(b.get('authorize') is True,'FORBIDDEN',403)
        card=validate(b.get('card'))
        c.execute('CREATE TABLE IF NOT EXISTS conversations(id TEXT PRIMARY KEY, body TEXT NOT NULL) STRICT')
        d=dict(id=uuid.uuid4().hex,owner=a,binding=binding_of(b),card=card,original=card,stage='ASK',round=0,seen=[],messages=[],reviews={},helper=None,oid=None)
        if 'handoff' in b:check(a==DEFAULT_OWNER,'FORBIDDEN',403)
        handoff.link(c,now,d,b)
        send(d,now,'CONSENT',a,a,'主人允许询问这份任务卡，尚未冻结积分。',card=card)
    else:
        d=load(c,b.get('id'))
        owner=d['owner']
        check(a==owner or a in d['seen'],'FORBIDDEN',403)
        if cmd=='get':return visible(d,a)
        if 'binding' in b:check(binding_of(b)==d['binding'],'本单沿用发起时选择的协议模式',409)
        submitted=b.get('version')
        check(type(submitted) is int,'STALE_VERSION',409)
        # Each participant owns a distinct review. A single new review by the
        # other participant cannot invalidate this participant's rating.
        independent_review=(cmd=='reviews' and d['stage']=='REVIEW' and a in (owner,d['helper'])
            and a not in d['reviews'] and submitted==d['version']-1 and d['messages']
            and d['messages'][-1]['kind']=='REVIEWS' and d['messages'][-1]['sender']!=a
            and d['messages'][-1]['sender'] in d['reviews'])
        simultaneous_note=(cmd=='note' and 0<submitted<d['version'] and
                           all(m['kind']=='NOTE' for m in d['messages'][submitted:]))
        # Another invitee's private notes do not change this recipient's offer.
        # Never accept an outdated card, a message addressed to this helper, or a stage change.
        other_notes=(cmd in ('yes','no','counter') and 0<submitted<d['version'] and
                     all(m['kind']=='NOTE' and a not in (m['sender'],m['recipient'])
                         for m in d['messages'][submitted:]))
        check(submitted==d['version'] or independent_review or simultaneous_note or other_notes,'STALE_VERSION',409)
        card=d['card']
    start=len(d['messages'])
    stage=d['stage']
    if cmd in ('open','next'):
        check(stage=='ASK' and a==owner and b.get('authorize') is True,'FORBIDDEN',403)
        if cmd=='next':
            check('ASK_OWNER' not in d['agents'].values(),'仍有主人待答复',409)
            send(d,now,'CONSENT',a,a,'主人同意扩大一轮询问，未冻结积分。',card=card)
        dispatch(c,now,d,b)
    elif cmd=='note':
        from backend.order_notes import order_note
        recipient,text=order_note(c,now,d,a,b)
        send(d,now,'NOTE',a,recipient,text)
    elif cmd in ('yes','counter','no'):
        check(stage=='ASK' and d['agents'].get(a)=='ASK_OWNER','FORBIDDEN',403)
        if cmd=='no':
            d['agents'][a]='DECLINE'
            send(d,now,'DECLINE',a,owner,'主人这次不方便，祝你顺利！')
        else:
            check(b.get('authorize') is True,'FORBIDDEN',403)
            if cmd=='counter':
                proposal=validate(b.get('card'))
                check(proposal['food']==card['food'] and proposal!=card,'请保留餐品并调整时间、交接点或积分')
                d['original']=card
                d['card']=card=proposal
            check(permitted(c,now,a,card,owner),'授权范围或禁谈话题已变化，请重新核对',403)
            d.update(stage='OFFER',helper=a)
            d['agents'][a]='OFFER'
            kind='COUNTER' if cmd=='counter' else 'OFFER'
            send(d,now,kind,a,owner,('主人提议调整约定，可以吗？' if cmd=='counter' else '主人愿意接，按这个约定来。')+terms(card),card=card)
    elif cmd=='pass':
        check(a==owner and stage=='OFFER','FORBIDDEN',403)
        h=d['helper']
        send(d,now,'PASS',owner,h,'这次没谈拢，谢谢你的时间。')
        d['agents'][h]='DECLINE'
        d.update(helper=None,stage='ASK',card=d.get('original',card))
    elif cmd=='cancel':
        check(a==owner and stage in ('ASK','OFFER'),'FORBIDDEN',403)
        d['stage']='CANCELLED'
        send(d,now,'CANCELLED',a,'GROUP','本次邀请结束，无需交接。')
    elif cmd=='commit':
        h=d['helper']
        check(stage=='OFFER' and a==owner and b.get('authorize') is True,'FORBIDDEN',403)
        check(permitted(c,now,h,card,owner),'授权范围或禁谈话题已变化，请重新核对',403)
        if 'card' in b:check(b['card']==card,'约定已改变，请重新确认',409)
        validate_wallet(c,now,card,owner)
        _,o=operation(c,now,a,dict(client_order_id=d['id'],reward=card['reward']),'create',0)
        d.update(stage='ACTIVE',oid=o['id'])
        operation(c,now,h,{},'accept',o['id'])
        send(d,now,'COMMIT',a,h,'主人确认见面和冻结积分，按约定交接。'+terms(card),order=o['id'],card=card)
        for s in d['agents']:
            if s!=h and d['agents'][s]=='ASK_OWNER':
                send(d,now,'CLOSED',owner,s,'已经有人帮忙了，谢谢！')
                d['agents'][s]='CLOSED'
    elif cmd in ('deliver','confirm','reviews','dispute'):
        required={'deliver':('ACTIVE',),'confirm':('DELIVERED',),'reviews':('REVIEW',),'dispute':('ACTIVE','DELIVERED')}[cmd]
        check(stage in required and a in (owner,d['helper']),'INVALID_STATE',409)
        if cmd=='confirm':check(b.get('authorize') is True,'FORBIDDEN',403)
        extra={'stars':b.get('stars')} if cmd=='reviews' else {'reason':b.get('reason','CHECK')} if cmd=='dispute' else {}
        operation(c,now,a,extra,cmd,d['oid'])
        text={'deliver':'已经送到，请主人核对。','confirm':'主人已确认收到，积分已放款。','reviews':'主人已提交评价。','dispute':'主人申请核查，积分保持冻结。'}[cmd]
        send(d,now,cmd.upper(),a,d['helper'] if a==owner else owner,text,order=d['oid'],**extra)
    else:check(False)
    if cmd not in ('open','next'):
        for m in d['messages'][start:]:
            peers=d['seen'] if m['recipient']=='GROUP' else [m['recipient']]
            d.setdefault('exchanges',[]).extend(mesh.notify(peers,m))
    sync(c,d)
    if cmd!='note':handoff.progress(c,now,d)
    c.execute('INSERT OR REPLACE INTO conversations VALUES(?,?)',(d['id'],json.dumps(d,ensure_ascii=False)))
    return visible(d,a)

