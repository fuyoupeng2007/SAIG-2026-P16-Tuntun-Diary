import json
import re
import uuid
from backend.main import IDS, rows, number, check
from backend.credit import summary
from backend.slots import search_time_and_zone
from backend.actors import campus
from backend.a2a_peers import mesh
from backend.privacy import current, allowed, denied, denied_field

CATEGORIES=['带饭','借书','打印','快递','借伞','文具','运动','其他','送交作业','资料转交','数码配件','失物招领','校园指路']
# Detect what is requested, independently of a nearby venue or a direction.
# Strong actions such as "打印" win over the material (e.g. "两面读书笔记").
VENUES=re.compile(r'图书馆|食堂|餐厅|饭店|面馆|体育馆|快递站|快递柜|快递点|打印店|复印店|文具店|咖啡店|奶茶店')
TERMS=(
    (2,r'打印|复印|装订|印(?:一份|两份|资料|报告|文件|讲义)|双面印'),
    (3,r'快递|包裹|驿站|[取拿收寄领](?:一?个|一?下|一?份|[一二两三\d]个)?件'),
    (8,r'作业|习题册|练习册|实验本'),
    (9,r'讲义|课件|资料|文件袋|报名表|申请表|海报|社团材料|试卷|笔记(?!本)'),
    (10,r'充电宝|充电器|数据线|转接头|充电线|鼠标|耳机|优盘|U盘'),
    (11,r'失物|捡到|弄丢|招领|找回|遗失'),
    (12,r'带路|怎么走|指路|路线|问路'),
    (4,r'雨伞|伞|雨衣'),
    (1,r'(?:借|归还|还|拿|取|送|找|带).{0,7}书|图书|教材|借阅|课本|书籍|借.{0,3}小说'),
    (6,r'羽毛球|打球|球拍|篮球|足球|排球|乒乓|网球|跑步|陪跑|跳绳|锻炼|运动'),
    (5,r'文具|橡皮|尺子|直尺|中性笔|铅笔|圆珠笔|水笔|钢笔|签字笔|彩笔|胶带|订书机|笔记本(?!电脑)|笔(?!记|试|钱|画)'),
    (0,r'饭|餐|食物|零食|吃的|粥|米粉|酸辣粉|牛肉粉|螺蛳粉|豆浆|饺子|馄饨|包子|汉堡|麻辣烫|三明治|咖啡|奶茶|饮料|面包|面条|方便面|[拉烩炒拌凉汤干肉酱素蛋]面|(?:带|买|吃|拿|来|碗|份|盒)(?:点|个)?(?:面|粉)|^(?:面|粉)$')
)
def category(text):
    t=VENUES.sub('',re.sub(r'\s+','',text))
    return next((kind for kind,pattern in TERMS if re.search(pattern,t)),7)

def scores(c):
    return {m['id']:m['score'] for m in summary(c)['members']}

def policy_allows(c,a,s,now,paid=False,topic='',*,preview_owner=None):
    owner,peer=preview_owner if preview_owner is not None else current(c,a,now),current(c,s,now)
    fields=('meet','points') if paid else ('meet',)
    if topic and any(denied(d,topic) for d in (owner,peer)):return False
    return all(allowed(d,k,u) and not denied_field(d,k) for d,u in ((owner,s),(peer,a)) for k in fields)

def rank(c,a,zone,hour,kind,*,now=0,paid=False,credit_map=None,preview_owner=None):
    credit_map=scores(c) if credit_map is None else credit_map
    result=[]
    for u in rows(c,'SELECT id,willingness FROM students ORDER BY id'):
        s=u['id']
        if s==a or not policy_allows(c,a,s,now,paid,CATEGORIES[kind],preview_owner=preview_owner):continue
        # Volunteer service area and duty windows are separate from the private dorm and schedule.
        i=IDS.index(s)
        service_area=1+(i*2+1)%5
        dist=abs(zone-service_area)
        near=100-dist*20
        free=100 if (hour//2+i*3+2)%5 else 0
        preferred=(int(s[1:])%7==kind if kind<8 else (i+2)%5==kind-8)
        want=min(100,u['willingness']+(12 if preferred else 0))
        credit=credit_map[s]
        score=round(.30*near+.35*free+.20*want+.15*credit,2)
        reason='、'.join(['同一区域' if near==100 else '相邻区域' if near==80 else '距离稍远',
                           '时段可用' if free else '时间冲突',
                           '偏好这类互助' if preferred else ('意愿较高' if want>=68 else '意愿一般')])
        result.append(dict(id=s,score=score,near=near,free=free,want=want,credit=credit,reason=reason))
    return sorted(result,key=lambda x:(-x['score'],x['id']))

def params(b):
    text=b.get('text')
    check(isinstance(text,str) and 0<len(text.strip())<=100)
    check(not re.search(r'\d{7,}|手机号|微信号|身份证|宿舍号|验证码',text),'只填写虚拟任务，不要输入私人信息')
    zone,hour=search_time_and_zone(text,number(b.get('zone'),1,5),number(b.get('hour'),0,23))
    return zone,hour,category(text)

def roll(c,now,a,zone,hour,kind,seen,credit_map=None,context=None,audience=None):
    pool=rank(c,a,zone,hour,kind,now=now,credit_map=credit_map)
    remaining=[x for x in pool if x['id'] not in seen]
    batch=remaining[:3]
    if audience is not None:check(audience==[x['id'] for x in batch],'人选或授权已变化，请重新预览',409)
    record=dict(comparison=remaining,batch=batch,more=len(remaining)>3,kind=CATEGORIES[kind],zone=zone,hour=hour)
    if context and batch:
        events=[dict(task=context,seq=i+len(seen)+1,sender=a,kind='MATCH',text='虚拟互助匹配预筛，不代表接单或约见。',
                   payload=dict(category=CATEGORIES[kind],zone=zone,hour=hour,simulation=True)) for i in range(len(batch))]
        votes,trace=mesh.invite(batch,zone,hour,kind,events)
        record['exchanges']=trace
    else:votes=campus.consult(batch,zone,hour,kind)
    for x,vote in zip(batch,votes):
        x.update(screen=vote['screen'],accept=vote['accept'])
    return record

def bench(c,now,a,b):
    prompts=b.get('prompts')
    check(isinstance(prompts,list) and len(prompts)==10,'请填写十条独立的虚拟求助')
    cards=[]
    credit=scores(c)
    for text in prompts:
        zone,hour,kind=params({**b,'text':text})
        history=[]
        traces=[]
        ranking=[]
        context=uuid.uuid4().hex
        seen=[]
        who=None
        for _ in range(7):
            step=roll(c,now,a,zone,hour,kind,seen,credit,context if b.get('wire') is True else None)
            traces.extend(step.get('exchanges',[]))
            candidates=step['batch']
            if not ranking:ranking=step['comparison']
            else:
                by_id={x['id']:x for x in ranking}
                for x in candidates:by_id[x['id']].update(x)
            if not candidates:break
            ids=[x['id'] for x in candidates]
            history.append(ids)
            seen+=ids
            who=next((x['id'] for x in candidates if x['accept']),None)
            if who or not step['more']:break
        record=dict(comparison=ranking,kind=CATEGORIES[kind],zone=zone,hour=hour,batches=history,winner=who,rounds=len(history))
        if b.get('wire') is True:record['exchanges']=traces
        cards.append(record)
    success=sum(bool(x['winner']) for x in cards)
    return dict(cases=cards,accepted=success,mean=sum(x['rounds'] for x in cards)/10 if success==10 else None,
                peak=max((len(batch) for card in cards for batch in card['batches']),default=0))

def match(c,now,a,b):
    cmd=b.get('cmd')
    if cmd=='bench':return bench(c,now,a,b)
    if cmd=='preview':
        zone,hour,kind=params(b)
        pool=rank(c,a,zone,hour,kind,now=now)
        return dict(zone=zone,hour=hour,kind=CATEGORIES[kind],eligible=len(pool),comparison=pool,batch=pool[:3],
            cutoff=pool[3]['score'] if len(pool)>3 else None)
    if not cmd:
        # Single-round compatibility call for the original simulation tests.
        zone,hour,kind=params(b)
        n=number(b.get('round'),1,7)
        seen=b.get('seen',[])
        check(isinstance(seen,list) and len(seen)==3*(n-1) and all(x in IDS for x in seen) and len(set(seen))==len(seen))
        return roll(c,now,a,zone,hour,kind,seen)
    c.execute("CREATE TABLE IF NOT EXISTS match_runs(id TEXT PRIMARY KEY, owner TEXT NOT NULL, body TEXT NOT NULL) STRICT")
    if cmd=='start':
        zone,hour,kind=params(b)
        d=dict(id=uuid.uuid4().hex,version=0,zone=zone,hour=hour,kind=kind,history=[],seen=[],stage='ASK',winner=None)
    else:
        check(isinstance(b.get('id'),str))
        row=c.execute('SELECT body FROM match_runs WHERE id=? AND owner=?',(b['id'],a)).fetchone()
        check(row,'NOT_FOUND',404)
        d=json.loads(row[0])
        if cmd=='get':return d
        check(b.get('version')==d['version'],'STALE_VERSION',409)
        zone,hour,kind=d['zone'],d['hour'],d['kind']
        last=d['history'][-1]
        if cmd=='next':
            check(d['stage']=='RETRY','INVALID_STATE',409)
        else:
            check(d['stage']=='ASK' and cmd in ('decline','simulate','choose'),'INVALID_STATE',409)
            batch=last['batch']
            winner=None
            if cmd=='choose':
                winner=b.get('winner')
                check(any(x['id']==winner and x['screen']=='ASK_OWNER' for x in batch),'候选人未通过预筛',403)
            elif cmd=='simulate':
                winner=next((x['id'] for x in batch if x['accept'] and policy_allows(c,a,x['id'],now,topic=CATEGORIES[kind])),None)
            if winner:check(policy_allows(c,a,winner,now,topic=CATEGORIES[kind]),'当前授权已改变',409)
            last['decision']=winner or 'NONE'
            d.update(winner=winner,stage='TAKEN' if winner else 'RETRY' if last['more'] else 'EMPTY')
    if cmd in ('start','next') or (cmd=='decline' and d['stage']=='RETRY'):
        result=roll(c,now,a,zone,hour,kind,d['seen'],context=d['id'],audience=b.get('audience'))
        d['seen']+= [x['id'] for x in result['batch']]
        d['history'].append(result)
        d['stage']='ASK' if result['batch'] else 'EMPTY'
    d['version']+=1
    c.execute('INSERT OR REPLACE INTO match_runs VALUES(?,?,?)',(d['id'],a,json.dumps(d)))
    return d
