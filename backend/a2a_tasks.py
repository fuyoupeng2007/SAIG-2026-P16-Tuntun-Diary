"""Public A2A tasks live in a demo database, never the regular owner's database."""
import json,re,hashlib,unicodedata,datetime
from backend.a2a_objects import (Fault,require,uid,TERMINAL,ACTIVE,transition,shorten,latest,message,MODES)
from backend.taskcard import draft
from backend import handoff
from backend.privacy import current,denied
from backend.visits import ask,persist
from backend.modules import student

TABLE='a2a_tasks'
def setup(c):
    c.execute("""CREATE TABLE IF NOT EXISTS a2a_tasks(
        id TEXT PRIMARY KEY, sender TEXT NOT NULL, peer TEXT NOT NULL, body TEXT NOT NULL,
        stage TEXT NOT NULL, pending TEXT, context TEXT NOT NULL, updated INTEGER NOT NULL,
        serial INTEGER NOT NULL) STRICT""")
    c.execute("""CREATE TABLE IF NOT EXISTS a2a_seen(
        sender TEXT NOT NULL,peer TEXT NOT NULL,mid TEXT NOT NULL,digest TEXT NOT NULL,tid TEXT NOT NULL,
        PRIMARY KEY(sender,peer,mid)) STRICT""")
    c.execute('CREATE INDEX IF NOT EXISTS a2a_scope ON a2a_tasks(sender,peer,updated,serial)')

def save(c,now,sender,peer,doc):
    task=doc['task']
    seq=c.execute('SELECT coalesce(max(serial),0)+1 FROM a2a_tasks').fetchone()[0]
    c.execute('INSERT OR REPLACE INTO a2a_tasks VALUES (?,?,?,?,?,?,?,?,?)',
       (task['id'],sender,peer,json.dumps(doc,ensure_ascii=False),latest(task),doc.get('pending'),task['contextId'],now,seq))

def on_decision(c,now,peer,x,yes,reply):
    # Links the one approved disclosure to exactly one waiting remote task.
    if not c.execute("SELECT 1 FROM sqlite_master WHERE name='a2a_tasks'").fetchone():return
    row=c.execute('SELECT body FROM a2a_tasks WHERE pending=? AND sender=? AND peer=?',(x['id'],x['peer'],peer)).fetchone()
    if not row:return
    doc=json.loads(row[0])
    doc.pop('pending',None)
    transition(doc['task'],'COMPLETED' if yes else 'REJECTED',reply,now)
    save(c,now,x['peer'],peer,doc)

def reconcile(c,now,sender,peer):
    pending={x['id'] for x in current(c,peer,now)['pending']}
    for row in c.execute('SELECT body FROM a2a_tasks WHERE sender=? AND peer=? AND pending IS NOT NULL',(sender,peer)).fetchall():
        doc=json.loads(row[0])
        if doc['pending'] in pending:continue
        doc.pop('pending')
        transition(doc['task'],'REJECTED','未获得许可。申请已超时或当前规则已变化，未分享。',now)
        save(c,now,sender,peer,doc)

def read(c,sender,peer,tid):
    require(isinstance(tid,str) and 0<len(tid)<=160,'请提供 task id')
    row=c.execute('SELECT body FROM a2a_tasks WHERE id=? AND sender=? AND peer=?',(tid,sender,peer)).fetchone()
    require(row is not None,'Task not found',-32001)
    return json.loads(row[0])

def valid_id(x):
    return isinstance(x,str) and bool(re.fullmatch(r'[-_a-zA-Z0-9.:]{1,160}',x))

def parse_parts(m):
    parts=m.get('parts')
    require(isinstance(parts,list) and 1<=len(parts)<=8,'消息至少需要一个 part')
    texts=[]
    for p in parts:
        require(isinstance(p,dict) and len(set(p)&{'text','data','url','raw'})==1,'不支持这个 part',-32005)
        typ=p.get('mediaType')
        if 'text' in p and isinstance(p['text'],str) and typ in (None,'text/plain'):
            texts.append(p['text'].strip())
        elif ('data' in p and typ in (None,'application/json') and isinstance(p['data'],dict)
             and set(p['data'])=={'text'} and isinstance(p['data']['text'],str)):
            texts.append(p['data']['text'].strip())
        else:raise Fault(-32005,'只接受纯文本或只含 text 的 JSON 对象')
    text=' '.join(texts).strip()
    require(0<len(text)<=240,'消息须为 1 到 240 字')
    return text

def is_meal(t):
    return bool(re.search('带.{0,9}(饭|餐|面|粥|粉|饺子|汉堡|馄饨|外卖)|帮我买.{0,8}(吃|饭|面)|带一份|送.{0,6}(鸡腿饭|午饭|晚饭|早餐)|跑腿费.{0,6}积分',t))

def request_message(c,now,sender,peer,b):
    m=b.get('message')
    cfg=b.get('configuration',{})
    require(isinstance(m,dict) and isinstance(cfg,dict))
    require(m.get('role')=='ROLE_USER' and valid_id(m.get('messageId')),'请提供 ROLE_USER 和唯一 messageId')
    if cfg.get('taskPushNotificationConfig') or cfg.get('pushNotificationConfig'):raise Fault(-32003,'仅支持轮询')
    accept=cfg.get('acceptedOutputModes',[])
    require(isinstance(accept,list) and all(isinstance(x,str) for x in accept))
    require(not accept or any(x in MODES for x in accept),'不支持该输出格式',-32005)
    require(type(cfg.get('returnImmediately',False)) is bool,'returnImmediately 必须为布尔值')
    proposal=handoff.capture(m)
    t=parse_parts(m) if proposal is None else ''
    mid=m['messageId']
    digest=hashlib.sha256(json.dumps(m,sort_keys=True,separators=(',',':')).encode()).hexdigest()
    cached=c.execute('SELECT digest,tid FROM a2a_seen WHERE sender=? AND peer=? AND mid=?',(sender,peer,mid)).fetchone()
    if cached:
        require(digest==cached['digest'],'同一个 messageId 不能改变内容')
        return {'task':shorten(read(c,sender,peer,cached['tid'])['task'],cfg.get('historyLength'))}
    tid=m.get('taskId')
    ctx=m.get('contextId')
    if ctx is not None:require(valid_id(ctx),'无效的 contextId')
    if tid is not None:
        doc=read(c,sender,peer,tid)
        task=doc['task']
        require(not ctx or ctx==task['contextId'],'消息上下文与原任务不一致')
        require(latest(task)=='INPUT_REQUIRED','该任务不能追加消息',-32004)
        require(len(task.get('history',[]))<64,'请新开一张任务卡')
    else:
        tid=uid()
        task={'id':tid,'contextId':ctx or uid(),'history':[]}
        doc={'task':task}
    p=current(c,peer,now)
    # No raw visitor prompts are written. Persist only type labels and task-card allowlist fields.
    compact=unicodedata.normalize('NFKC',t).strip()
    hello=re.fullmatch(r'(你好|嗨|在吗|你能做什么|你是谁|介绍一下|hi|hello)[！。!?？]*',compact,re.I)
    if proposal is not None:
        task['history'].append(message('提交待本人核对的带饭卡',tid=tid,context=task['contextId'],mid=mid,role='ROLE_USER'))
        handoff.submit(c,now,doc,sender,peer,proposal)
        save(c,now,sender,peer,doc)
        c.execute('INSERT INTO a2a_seen VALUES(?,?,?,?,?)',(sender,peer,mid,digest,tid))
        return {'task':shorten(task,cfg.get('historyLength'))}
    mode='draft' if 'draft' in doc or is_meal(t) else 'guide' if hello else 'visit'
    safe_text={'draft':'整理或补充虚拟带饭卡','guide':'询问豚豚能力','visit':'依照主人授权试问'}[mode]
    task['history'].append(message(safe_text,tid=tid,context=task['contextId'],mid=mid,role='ROLE_USER'))
    blocked=sender in p['blocked'] or denied(p,t)
    recent=[z for z in p['recent'].get(sender,[]) if now-z<60]
    if mode=='visit' or blocked or len(recent)>=p['rate']:
        before={x['id'] for x in p['pending']}
        reply=ask(c,now,p,peer,sender,t)
        event=p['history'][0]
        sent=event['result']=='已按规则答复'
        req=next((x for x in p['pending'] if x['id'] not in before),None)
        if req:
            doc['pending']=req['id']
            stage='WORKING'
            reply='等待主人确认。120 秒内未批准将不分享，请用 GetTask 查询。'
        else:stage='COMPLETED' if sent else 'REJECTED'
        persist(c,peer,p)
        transition(task,stage,reply,now)
    elif mode=='guide':
        transition(task,'COMPLETED',f'你好，我是 {peer} 的豚豚。可以帮你补齐带饭卡，也能按主人的规则答复来访。试试“谁能帮我带份饭”。',now)
    else:
        # Drafting remains private to the sender. It never emits an invitation.
        r=draft(t,doc.get('draft'),student(c,peer)['personality'])
        doc['draft']=r['card']
        state='INPUT_REQUIRED' if r['missing'] or r['warning'] else 'COMPLETED'
        task['metadata']={'skill':'tuntun.draft','missing':r['missing']}
        transition(task,state,r['reply'],now,{'card':r['card'],'requiresOwnerApproval':True} if state=='COMPLETED' else None)
    if mode!='visit' and not blocked and len(recent)<p['rate']:
        p['recent'][sender]=recent+[now]
        persist(c,peer,p)
    save(c,now,sender,peer,doc)
    c.execute('INSERT INTO a2a_seen VALUES(?,?,?,?,?)',(sender,peer,mid,digest,tid))
    return {'task':shorten(task,cfg.get('historyLength'))}

def listing(c,sender,peer,p):
    page=p.get('pageSize',50)
    if page==0 and type(page) is int:page=50
    require(type(page) is int and 1<=page<=100,'pageSize 须在 1 至 100 之间')
    start=p.get('pageToken','') or '0'
    require(isinstance(start,str) and re.fullmatch('[0-9]{1,9}',start),'无效的 pageToken')
    idx=int(start)
    sql=' FROM a2a_tasks WHERE sender=? AND peer=?'
    args=[sender,peer]
    if p.get('contextId'):
        require(valid_id(p['contextId']))
        sql+=' AND context=?';args.append(p['contextId'])
    if p.get('status'):
        s=p['status']
        require(isinstance(s,str) and s.startswith('TASK_STATE_') and s[11:] in ACTIVE|TERMINAL,'不支持的状态')
        sql+=' AND stage=?';args.append(s[11:])
    if p.get('statusTimestampAfter'):
        try:t=datetime.datetime.fromisoformat(p['statusTimestampAfter']).timestamp()
        except (TypeError,ValueError,OverflowError):raise Fault(-32602,'请使用 ISO 时间戳')
        sql+=' AND updated>?';args.append(t)
    total=c.execute('SELECT count(*)'+sql,args).fetchone()[0]
    rows=c.execute('SELECT body'+sql+' ORDER BY serial DESC LIMIT ? OFFSET ?',args+[page,idx]).fetchall()
    artifacts=p.get('includeArtifacts',False)
    require(type(artifacts) is bool)
    result=[shorten(json.loads(r[0])['task'],p.get('historyLength',0),artifacts) for r in rows]
    return dict(tasks=result,totalSize=total,pageSize=page,nextPageToken=str(idx+page) if idx+page<total else '')

def apply(c,now,sender,peer,method,p):
    require(isinstance(p,dict))
    setup(c)
    reconcile(c,now,sender,peer)
    handoff.reconcile(c,now,sender,peer)
    if method=='SendMessage':return request_message(c,now,sender,peer,p)
    if method=='ListTasks':return listing(c,sender,peer,p)
    if method in ('GetTask','CancelTask'):
        doc=read(c,sender,peer,p.get('id'))
        task=doc['task']
        if method=='CancelTask':
            require(latest(task) not in TERMINAL and 'link' not in doc,'Task is not cancelable',-32002)
            if doc.pop('proposal',None):task['metadata']['phase']='CANCELED'
            if doc.get('pending'):
                policy=current(c,peer,now)
                rid=doc.pop('pending')
                policy['pending']=[x for x in policy['pending'] if x['id']!=rid]
                persist(c,peer,policy)
            transition(task,'CANCELED','已取消请求。没有发送邀请或冻结积分。',now)
            save(c,now,sender,peer,doc)
        return shorten(task,p.get('historyLength'))
    if 'PushNotification' in method:raise Fault(-32003,'未提供推送通知')
    if method in ('SendStreamingMessage','SubscribeToTask'):raise Fault(-32004,'未提供流式订阅，请使用 GetTask')
    if method=='GetExtendedAgentCard':raise Fault(-32007,'未配置扩展名片')
    raise Fault(-32601,'Method not found')

