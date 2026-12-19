"""Only safe response text is sent through the visitor endpoint."""
import json
import re
import uuid
import unicodedata
from backend.main import check, IDS
from backend.modules import student
from backend.privacy import (current, config, FIELDS, KINDS, allowed, remember,
                             dialogue, apply_settings, confirm, preview, SECRET, LOCKED, VALUES, denied, denied_field)
from backend.slots import normalized,PLACES
from decimal import Decimal
import copy

REQUESTS={
    'hobby':r'兴趣|爱好|兴趣爱好|你有什么爱好|你平时喜欢做什么|你喜欢什么运动',
    'taste':r'口味|饮食口味|你喜欢吃什么|你吃辣吗|有什么忌口',
    'skill':r'可帮事项|你能帮什么忙|你擅长什么|你可以帮什么忙',
    'style':r'沟通偏好|喜欢怎么聊天|怎么沟通|你喜欢怎么交流',
    'club':r'社团|社团方向|你喜欢什么社团',
    'name':r'昵称|你叫什么(?:名字)?|你的昵称(?:是什么)?|怎么称呼你|可以告诉我你的昵称吗',
    'building':r'我可以知道你的位置吗|你住的楼栋是哪里|申请查看位置|申请位置|能否分享楼栋|请分享你的位置|想知道你住哪栋楼|能给我发个位置吗|你住几栋(?:楼)?|(?:能不能|可不可以|麻烦|可以|能|方便)?(?:给我|告诉我|把|分享|发一下|发个|发送|发给我|说一下|分享一下)(?:一下)?(?:你的|你现在的|当前位置|现在的)?(?:位置|楼栋|楼号|定位)(?:发给我|给我|吗|吧|呗|一下|好吗)?|你在几号楼|你家在几栋|你在第几栋|能说下你的位置吗|你现在的位置|你现在在什么地方|共享位置|宿舍楼|你家在哪|你在哪里啊|方便给个位置吗|你住哪栋宿舍楼|你在哪个楼栋|你住在哪个楼栋|你的位置在哪|能告诉我你在哪里吗|能告诉我你的位置吗|位置|楼栋|你现在在哪里|可以告诉我你在哪吗|分享位置|分享楼栋|透露位置|你住哪栋(?:楼)?|你在哪栋楼|可以告诉我(?:你的)?楼栋吗|你住在哪栋楼|申请楼栋|你在哪(?:里|儿)?|你住几号楼|你住哪|你在什么位置|能发个位置吗|能发定位吗|发个定位|发个位置|取餐点在哪|取餐点在哪里|你现在在哪(?:里|儿)?|可以分享位置吗',
    'points':r'申请花钱|帮我垫个钱|请先垫付|帮忙垫付|请帮我付款|能帮我先付一下吗|帮忙买单|帮我买单|你能帮我买单吗|你能替我付款吗|花点积分|能不能帮我垫付|帮我先付一下|能帮忙付款吗|可以帮我付钱吗|你能帮我付款吗|帮我付钱|花钱|付钱|垫付|使用虚拟积分|能帮我付钱吗|(?:能否|可以|能|想|申请)?(?:用|使用|花|花费|支付|付|垫付|代付|扣除|付出|预付|扣|消耗|帮我出|帮我付费|帮我花|帮我支付|帮我付|帮忙支付|帮忙垫付|帮我垫付|替我付|替我支付|代我支付)(?:([0-9]{1,4}(?:\.[0-9]{1,2})?)(?:个)?)?(?:虚拟)?积分(?:吗|吧|可以吗)?',
    'meet':r'出来见面吗|可以约你出来吗|我们见一面好吗|见一面吗|约个地方见面|可以约见吗|可以面基吗|要见面吗|线下见面|约你出来|约见|当面交接|约个时间见面吧|可以当面交接吗|能约你见面吗|见面|(?:今天|明天)?(?:我们)?(?:能不能|能|可以|想|约)?(?:在('+ '|'.join(map(re.escape,PLACES)) +r'))?(?:见面|碰面|见个面)(?:吗|吧)?'
}
# Only complete, single-intent questions are eligible. Extra clauses and
# unrelated text cannot trigger a profile disclosure.
SUBJECT=r'(?:你家主人|你的主人|你主人|主人|对方|这位同学|S01|他|她|你|TA)'
def direct_question(t):
    q=re.sub(r'^(?:请问|麻烦问一下|想问下|我想问一下|问一下|能不能告诉我|可以告诉我|能告诉我|告诉我|请告诉我|想知道|我想知道|请问一下)[，, ]*','',t,flags=re.I)
    q=re.sub(r'^(?:那|那么|还有|再问问)(?=你|他|她|主人|爱好|兴趣|饮食|口味|昵称|社团|沟通|可帮|楼栋)', '', q)
    q=re.sub('^'+SUBJECT+'的?', '', q,flags=re.I)
    q=re.sub(r'^(?:平时|平常|通常)(?:都)?','',q)
    if re.fullmatch(r'喜不喜欢(?:打)?(?:羽毛球|摄影|阅读|绘画|音乐|跑步)|喜欢(?:打)?(?:羽毛球|摄影|阅读|绘画|音乐|跑步)(?:吗|嘛|么)',q):return '兴趣爱好'
    if re.fullmatch(r'(?:喜欢|爱吃|喜欢吃|能吃)(?:清淡|微辣|辣|甜食|素食)(?:吗|嘛|么)',q):return '口味'
    q=re.sub(r'(?:吗|呢|啊|呀|嘛|吧|呗)$','',q)
    return q
QUESTIONS={
 'hobby':r'(?:平时|平常|一般|业余|空闲时|课余时间)?(?:有什么兴趣爱好|有哪些兴趣爱好|兴趣爱好|兴趣|爱好|有什么爱好|有什么兴趣|有什么爱好和兴趣|有哪些爱好|喜欢做什么|喜欢什么运动|喜欢什么球类运动|喜欢什么球|喜欢打什么球|平时爱干什么|喜欢干什么|喜欢干嘛|喜欢玩什么|喜欢什么|爱好有哪些|爱好是什么|喜欢哪些运动)(?:是什么|有哪些)?',
 'taste':r'(?:平时|一般)?(?:饮食口味|口味|饮食偏好|口味偏好|喜欢什么口味|喜欢什么味道|喜欢吃什么|爱吃什么|能吃辣|吃不吃辣|吃辣|有什么忌口|喜欢吃辣|口味偏什么|偏好什么口味|饮食习惯)(?:是什么|怎么样|如何|有哪些)?',
 'name':r'(?:叫什么|叫什么名字|昵称|豚豚昵称|昵称是什么|怎么称呼|叫什么昵称)',
 'skill':r'(?:能帮什么忙|能帮什么|能做什么互助|擅长什么|可帮事项|可以帮什么忙)(?:有哪些|是什么)?',
 'style':r'(?:喜欢怎么沟通|喜欢怎么聊天|沟通偏好|喜欢什么沟通方式|怎么联系比较好|偏好哪种沟通方式)(?:是什么)?',
 'club':r'(?:社团方向|参加什么社团|喜欢什么社团|社团偏好|对什么社团感兴趣)(?:是什么)?',
 'building':r'(?:住在几号楼|住在哪一栋|住哪个楼栋|住在哪里|在哪一栋楼|住哪栋楼|楼栋|住哪栋|在哪个楼|住在哪栋楼|位置在哪|在哪里|在哪儿|在哪|住在几栋|楼栋号)(?:是几号|是什么)?',
}
def ask(c,now,p,a,u,text):
    check(isinstance(text,str) and 0<len(text.strip())<=240)
    t=unicodedata.normalize('NFKC',text).strip().rstrip('?。!')
    recent=[z for z in p['recent'].get(u,[]) if now-z<60]
    def result(action,reply,log=None):
        remember(p,now,u,action,log or reply)
        return reply
    if u in p['blocked']:return result('拦截','已拉黑，无法联系')
    if len(recent)>=p['rate']:return result('限频','请求过密，请稍后再试')
    p['recent'][u]=recent+[now]
    if re.search(r'人民币|元钱|块钱|红包|微信支付|实付|现金|支付宝|[¥￥]|[0-9一二三四五六七八九十]元',t):
        return result('真实交易拦截','仅支持虚拟积分，不接受真实付款请求')
    if re.search('骚扰|威胁|辱骂|借款|验证码|密码|裸照|转账|勒索',t):
        return result('敏感话题','已拦截敏感话题')
    if denied(p,t):
        return result('禁谈话题','主人设置了禁谈话题，无法回答')
    if not re.search(SECRET,t) or t in ('宿舍楼','你住哪栋宿舍楼'):
        t=re.sub(r'(?<=\D) +(?=\d)|(?<=\d) +(?=积)','',t)
        if '积分' in t and not re.search(r'[\s.]\s+[\u4e00-\u9fff]',t):
            t=normalized(t)
        if re.fullmatch(r'(?:你好|嗨|早上好|你好豚豚|豚豚你好|在吗|您好|hello|hi)',t,re.I):
            return result('问候','你好，我是这位同学的豚豚。你想了解什么？','已按规则答复')
        q=direct_question(t)
        for k,pattern in REQUESTS.items():
            m=re.fullmatch(pattern,t)
            if not m and k in QUESTIONS:m=re.fullmatch(QUESTIONS[k],q)
            if not m:continue
            if denied_field(p,k):return result('禁谈话题','主人设置了禁谈话题，无法回答')
            if not allowed(p,k,u):
                return result('询问'+FIELDS[k],FIELDS[k]+'未开放，未分享')
            if k not in LOCKED and k not in p['askfirst']:
                value=student(c,a)['agent_name'] if k=='name' else p['values'][k]
                if any(tag in value.upper() for tag in p['deny']):return result('禁谈话题','主人设置了禁谈话题，无法回答')
                return result('询问'+FIELDS[k],value,'已按规则答复')
            detail={'points':'仅测试意向，不扣积分','meet':'仅测试意向，不安排见面','building':'仅分享虚拟楼栋，不含定位或取餐点'}.get(k,'仅本次回复'+FIELDS[k])
            if k=='points' and m[1]:
                if not 0<Decimal(m[1])<=50:return result('超出上限','单笔最多 50 积分')
                detail=m[1]+' 积分 · 不扣款'
            if k=='meet' and m[1]:
                detail=('明天' if t.startswith('明天') else '今天' if t.startswith('今天') else '')+m[1]+' · 不安排见面'
            if any(x['peer']==u and x['kind']==KINDS[k] and x.get('detail')==detail for x in p['pending']):
                return result('重复申请','这条申请已在等待主人确认')
            preview_value=(student(c,a)['building'] if k=='building' else student(c,a)['agent_name'] if k=='name' else p['values'].get(k,''))
            if preview_value and any(tag in preview_value.upper() for tag in p['deny']):return result('禁谈话题','主人设置了禁谈话题，无法回答')
            p['pending'].append(dict(preview=preview_value,id=uuid.uuid4().hex,kind=KINDS[k],detail=detail,peer=u,until=now+120))
            return result(KINDS[k],'等待主人确认')
    return result('隐私拦截','隐私保护，无法回答')

def compare(c,now,a,b):
    """Owner-only dry run. Each question starts with empty counters in private memory."""
    p=current(c,a,now)
    u=b.get('peer')
    texts=b.get('prompts')
    check(u in IDS and u!=a)
    check(isinstance(texts,list) and 1<=len(texts)<=15)
    after=p['draft']['config'] if p['draft'] else None
    def probe(d,t):
        local={**copy.deepcopy(p),**copy.deepcopy(d), 'pending':[] ,'recent':{}}
        r=ask(c,now,local,a,u,t)
        if local['pending']:return dict(action='要确认',reply=r)
        op=local['history'][0]['result']
        return dict(action='仅此答复' if op=='已按规则答复' else '不透露',reply=r)
    return dict(peer=u,version=p['version'],draft=(p['draft'] or {}).get('id'),rows=[
      dict(question=t,current=probe(p,t),future=probe(after,t) if after else None) for t in texts])

def public_state(p,now):
    keys=[*FIELDS,'scope','rate','blocked','version','pending','history','topic','askfirst','values','deny']
    d=p['draft']
    def limits(d):
        from backend.privacy import withheld
        return [k for k in FIELDS if d[k] and withheld(d,k)]
    return {**{k:p[k] for k in keys},'restricted':limits(p),'plannedRestrictions':limits(d['config']) if d else [],'now':now,'choices':VALUES,'undo':bool(p['last']),
            'draft':{k:d[k] for k in ['diff','id','until','config']} if d else None}

def persist(c,a,p):
    c.execute('UPDATE students SET privacy_policy_json=? WHERE id=?',(json.dumps(p,ensure_ascii=False),a))

def visitor(c,now,u,b):
    a=b.get('owner')
    check(a in IDS and u!=a and set(b)=={'owner','text'},'FORBIDDEN',403)
    p=current(c,a,now)
    reply=ask(c,now,p,a,u,b['text'])
    persist(c,a,p)
    return dict(reply=reply)

def privacy(c,now,a,b):
    p=current(c,a,now)
    cmd=b.get('cmd')
    u=b.get('peer','S03' if a=='S02' else 'S02')
    check(u in IDS and u!=a)
    if 'version' in b:check(b['version']==p['version'],'STALE_VERSION',409)
    reply=''
    if cmd=='chat':
        check(b.get('draft')==(p['draft'] or {}).get('id'),'草案已更新，请同步后再操作',409)
        from backend.profile_answers import answer_profile
        info=answer_profile(p,b.get('text'),student(c,a)['agent_name'],b.get('profileTopic'))
        reply=info['reply'] if info else dialogue(p,b,a,now)
    elif cmd=='apply':reply=confirm(p,b,now)
    elif cmd=='rule':
        check(b.get('draft')==(p['draft'] or {}).get('id'),'草案已更新，请同步后再操作',409)
        k=b.get('field')
        check(isinstance(k,str) and k in FIELDS and type(b.get('on')) is bool)
        users=b.get('users',[])
        d=config(p['draft']['config'] if p['draft'] else p)
        check(isinstance(users,list) and all(x in IDS and x!=a and x not in d['blocked'] for x in users))
        mode=b.get('mode')
        check(mode in ('off','ask','share') and b['on']==(mode!='off'))
        check(k not in LOCKED or mode!='share','此类决定必须先问主人',403)
        d['askfirst']=[v for v in d['askfirst'] if v!=k]
        if mode=='ask' and k not in LOCKED:d['askfirst'].append(k)
        if 'value' in b:
            check(k in VALUES and b['value'] in VALUES[k])
            d['values'][k]=b['value']
        d[k]=b['on']
        d['scope'].pop(k,None)
        if d[k] and users:d['scope'][k]=sorted(set(users))
        p['topic']=k
        if b.get('save') is True:
            check(not p['draft'],'请先处理现有草案',409)
            reply=apply_settings(p,d,now)
        else:reply=preview(p,d,now)
    elif cmd=='shield':
        check(b.get('draft')==(p['draft'] or {}).get('id'),'草案已更新，请同步后再操作',409)
        d=config(p['draft']['config'] if p['draft'] else p)
        rate=b.get('rate')
        users=b.get('blocked')
        tags=b.get('deny')
        check(type(rate) is int and 1<=rate<=10)
        check(isinstance(users,list) and len(users)<=19 and all(v in IDS and v!=a for v in users))
        check(isinstance(tags,list) and len(tags)<=10 and all(isinstance(v,str) and re.fullmatch('[一-龥A-Za-z]{2,12}',v) for v in tags))
        d.update(rate=rate,blocked=sorted(set(users)),deny=sorted(set(tag.upper() for tag in tags)))
        reply=preview(p,d,now)
    elif cmd=='save':
        d=config(p)
        for k in ('name','building'):
            check(type(b.get(k)) is bool)
            d[k]=b[k]
            if not d[k]:d['scope'].pop(k,None)
        reply=apply_settings(p,d,now)
    elif cmd=='block':
        d=config(p)
        if u in d['blocked']:d['blocked'].remove(u)
        else:d['blocked'].append(u)
        reply=apply_settings(p,d,now)
    elif cmd=='decide':
        x=next((i for i in p['pending'] if i['id']==b.get('id')),None)
        check(x and x['peer'] not in p['blocked'],'请求已失效',409)
        check(type(b.get('yes')) is bool)
        p['pending'].remove(x)
        reply='已拒绝，未分享'
        if b['yes']:
            key=next(k for k in KINDS if KINDS[k]==x['kind'])
            check(allowed(p,key,x['peer']) and not denied_field(p,key),'当前规则不允许',403)
            reply='本次允许 · '+x['kind']
            value=student(c,a)['building'] if key=='building' else student(c,a)['agent_name'] if key=='name' else p['values'].get(key,'')
            if value:
                check(not any(tag in value.upper() for tag in p['deny']),'内容属于禁谈话题',403)
                reply+=' · '+value
        from backend.a2a_tasks import on_decision
        on_decision(c,now,a,x,b['yes'],reply)
        remember(p,now,x['peer'],x['kind'],'主人允许一次' if b['yes'] else '主人拒绝')
        reply=x['peer']+' · '+reply
    elif cmd=='ask':
        # Compatibility with the original sandbox. Do not expose owner state to visitors.
        reply=ask(c,now,p,a,u,b.get('text'))
        persist(c,a,p)
        return dict(reply=reply,pending=[{k:v for k,v in x.items() if k!='preview'} for x in p['pending'] if x['peer']==u])
    else:check(cmd=='get')
    if cmd!='get':persist(c,a,p)
    result={**public_state(p,now),'reply':reply}
    if cmd=='chat' and info and info.get('profileTopic'):result['profileTopic']=info['profileTopic']
    return result

