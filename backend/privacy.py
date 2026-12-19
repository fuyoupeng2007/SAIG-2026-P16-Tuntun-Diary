"""Local owner dialogue, versioned policy changes and isolated visitor replies."""
import copy
import json
import re
import unicodedata
import uuid

from backend.main import check, IDS
from backend.modules import policy, student

FIELDS = {'building':'位置与楼栋','meet':'线下见面','points':'使用积分','name':'昵称',
          'hobby':'兴趣爱好','taste':'饮食口味','skill':'可帮事项','style':'沟通偏好','club':'社团方向'}
LOCKED={'building','meet','points'}
VALUES={'hobby':['羽毛球','摄影','阅读','绘画','音乐','跑步'],
        'taste':['清淡','微辣','不吃辣','喜甜','素食'],
        'skill':['带饭','借书','打印资料','取快递','借伞'],
        'style':['先发文字','简短直接','慢慢聊','留言即可'],
        'club':['运动类','艺术类','公益类','技术类','暂无']}

KINDS = {'building':'透露位置','meet':'见面','points':'使用积分'}
KINDS.update({k:'询问'+v for k,v in FIELDS.items() if k not in LOCKED})
DEFAULTS = dict(name=True, building=False, meet=True, points=True, scope={}, blocked=[], rate=5,
                **dict.fromkeys(VALUES,False),askfirst=[],values={k:v[0] for k,v in VALUES.items()},deny=[])
ALIASES = dict(name='昵称|名字|称呼', building='楼栋|楼号|位置|住哪|在哪栋|哪栋楼|定位|地址',
               meet='见面|碰面|面基|约见|当面|线下交接|约我|见个面', points='积分|花钱|扣分|付款|消费|支付|代付|垫付|付钱|买单|花费|付费|打赏|扣款|跑腿费',
               hobby='兴趣|爱好|喜欢做什么',taste='饮食|口味|吃辣|喜欢吃',skill='可帮|帮忙|擅长|能帮|互助项目',
               style='沟通|聊天方式|交流偏好',club='社团|社群')
SECRET = r'手机号?|宿舍号?|寝室|房号|门牌|课表|课程表|日程|联系方式|电话|微信|身份证|密码|验证码|实时定位'
CONFIRM = ('确认','确定','确认修改','确认更新','确认应用','好就这样','就这样改','确认保存','保存','同意修改')
CANCEL = ('取消','取消修改','算了','先不改','不要改','不改了','放弃','取消更改','暂不修改')
NUM = str.maketrans('一二三四五六七八九两','1234567892')

def normalize(t):
    check(isinstance(t,str) and 0<len(t.strip())<=240)
    return re.sub(r'[\s，。！？、,.?！!；;：:]+','',unicodedata.normalize('NFKC',t).upper())

def current(c,a,now):
    p = {**copy.deepcopy(DEFAULTS),'version':1,'history':[],'draft':None,'topic':None,'last':None,**policy(c,a)}
    p['pending'] = [x for x in p['pending'] if x['until']>now]
    if p['draft'] and p['draft']['until']<=now: p['draft']=None
    return p

def config(p):
    return copy.deepcopy({k:p[k] for k in DEFAULTS})

def scope(d,k):
    if not d[k]:return '不能说' if k not in LOCKED else '不接受申请'
    audience='、'.join(d['scope'].get(k,[])) or '所有人'
    return audience+('可申请，逐次确认' if k in LOCKED or k in d['askfirst'] else '可直接询问')

def allowed(d,k,u):
    return d[k] and u not in d['blocked'] and (not d['scope'].get(k) or u in d['scope'][k])

RELATED=(
 ('家庭情况','家庭','家境','父母','家人','爸妈','爸爸','妈妈','家里人','家庭收入'),
 ('考试成绩','成绩','考分','考了多少','考多少','排名','绩点','分数','考试分数'),
 ('恋爱','对象','感情','恋情','男朋友','女朋友','感情状况'),
 ('联系方式','电话','手机','微信','邮箱','联系地址'),
 ('位置','楼栋','住址','地址','定位','行踪','楼号'),
 ('兴趣','爱好','兴趣爱好'),('口味','饮食口味','饮食偏好','忌口'),
 ('花钱','支付','付款','使用积分','消费','付钱','积分','代付'),
 ('见面','约见','碰面','面基','线下交接'),
)
def denied(d,text):
    compact=re.sub(r'[^A-Z\u4e00-\u9fff]','',unicodedata.normalize('NFKC',text).upper())
    return any(tag in compact or any(tag in group and any(term in compact for term in group) for group in RELATED) for tag in d['deny'])

def denied_field(d,k):
    if not d['deny']:return False
    # A blocked category covers its ordinary aliases, not just one spelling.
    return denied(d,FIELDS[k]) or any(re.fullmatch(ALIASES[k],tag.removeprefix('我的')) or tag in FIELDS[k] for tag in d['deny'])

def withheld(d,k):
    return not d[k] or denied_field(d,k) or denied(d,d['values'].get(k,''))

def owner_question(t):
    # Questions must never be treated as a request to add the word "什么" to the deny list.
    t=re.sub('^(请问|请告诉我|告诉我|帮我看看|我想知道|现在|目前|你|我|到底)+','',t)
    return bool(re.fullmatch(
        r'(?:可以设置|能设置|设置|有)?(?:什么|哪些|哪些信息|什么信息|哪些内容|什么内容|信息|内容|哪些事|哪些话|哪些话题)?'
        r'(?:可以说|可以告诉别人|可以对外说|不能对外说|不能说|不可以说|需要保密|不能透露|可以透露|必须先问我|要先问我|需要先问我|可以公开|禁止分享|是保密的)'
        r'(?:什么|的|呢|吗|给别人|给其他人)?',t) and ('什么' in t or '哪些' in t or t.startswith(('内容','信息')))) or t in (
            '禁谈清单','禁谈列表','禁谈了什么','有哪些禁谈话题','禁谈话题有哪些','查看禁谈话题','哪些信息能分享','什么能分享',
            '能说什么','可以分享什么','设了哪些禁谈话题','设置了哪些禁谈话题','哪些需要确认','不能说的有哪些','有什么不能说的')

def overview(p):
    groups=[[],[],[]]
    for k,v in FIELDS.items():
        if withheld(p,k):groups[2].append(v)
        else:
            who='、'.join(p['scope'].get(k,[]))
            groups[int(k in LOCKED or k in p['askfirst'])].append(v+('（仅 '+who+'）' if who else ''))
    direct,ask,locked=('、'.join(items) or '无' for items in groups)
    return ('按已保存规则，所有申请都先排除黑名单和禁谈话题。\n'
            f'可直接答复的有 {direct}。\n每次先问你的有 {ask}。\n已关闭或禁谈的有 {locked}。\n'
            '手机号、房间号、课表、实时定位始终保密。真实支付不能执行。自定禁谈话题为'+('、'.join(p['deny']) or '无')+'。'
            +('待确认草案还没有生效。' if p['draft'] else ''))

def audience_view(d,u):
    visible,ask,hidden=[],[],[]
    for k,v in FIELDS.items():
        if not allowed(d,k,u) or withheld(d,k):
            hidden.append(v)
        elif k in LOCKED or k in d['askfirst']:ask.append(v)
        else:visible.append(v)
    return f"{u} 按当前规则可直接问{'、'.join(visible) or '零项'}。需你逐次允许的有{'、'.join(ask) or '零项'}。已拒绝{'、'.join(hidden) or '零项'}。"

def changes(old,new):
    diff=[]
    for k,label in FIELDS.items():
        if scope(old,k)!=scope(new,k):
            diff.append(dict(field=label,before=scope(old,k),after=scope(new,k)))
    for k in VALUES:
        if old['values'][k]!=new['values'][k]:
            diff.append(dict(field=FIELDS[k]+'内容',before=old['values'][k],after=new['values'][k]))
    for k,label in [('deny','禁谈话题'),('rate','每人每分钟'),('blocked','黑名单')]:
        def fmt(d):return str(d[k])+' 次' if k=='rate' else '、'.join(d[k]) or '无'
        if old[k]!=new[k]:diff.append(dict(field=label,before=fmt(old),after=fmt(new)))
    return diff

def remember(p,now,who,action,result):
    p['history']=([dict(at=now,who=who,action=action,result=result)]+p['history'])[:40]

def apply_settings(p,d,now):
    diff=changes(p,d)
    if not diff:
        p['draft']=None
        return '当前已经是这套规则，没有改动。'
    p['last']=config(p)
    p.update(d)
    p['version']+=1
    p['draft']=None
    n=len(p['pending'])
    p['pending']=[]
    text='；'.join(x['field']+'改为'+x['after'] for x in diff)
    remember(p,now,'主人','更新规则',text)
    return f"已保存第 {p['version']} 版。{text}。"+(f'已取消 {n} 条旧申请，需要对方重新申请。' if n else '')

def preview(p,d,now):
    diff=changes(p,d)
    if not diff:
        p['draft']=None
        return '当前规则已经符合你的要求，未保存的草案已清除。'
    p['draft']=dict(id=uuid.uuid4().hex,until=now+300,config=d,diff=diff)
    return '我准备把'+'、'.join(x['field']+'改为“'+x['after']+'”' for x in diff)+'。确认前仍按原规则处理。'

def confirm(p,b,now):
    draft=p['draft']
    check(draft and draft['id']==b.get('draft'),'草案已过期或被替换，请重新核对',409)
    return apply_settings(p,draft['config'],now)

def explain(p,k):
    d=p['draft']['config'] if p['draft'] else p
    label='草案里' if p['draft'] else '目前'
    why={'building':'楼栋可能暴露生活范围。我只会在你单次同意后回复楼栋，不会给出房间号。',
         'meet':'见面涉及线下安排。我会先问你，拒绝或超时都不算同意。',
         'points':'使用积分要你逐笔决定。这里仅演示授权，不会动用账户积分。',
         'name':'昵称只指虚拟豚豚的称呼，不包含主人的真实姓名。'}
    if k in FIELDS and d[k] and withheld(d,k):return label+FIELDS[k]+'命中禁谈话题，来访者无法获得答复。'
    if k in FIELDS:return label+FIELDS[k]+'的规则是“'+scope(d,k)+'”。'+why.get(k,'允许后只会回答你选的虚拟资料，不会推断其他信息。')
    return label+'，'+'；'.join(v+'为“'+scope(d,key)+'”' for key,v in FIELDS.items())+f"。每人每分钟最多 {d['rate']} 次，拉黑优先。"

def dialogue(p,b,a,now):
    t=normalize(b.get('text'))
    if owner_question(t):return overview(p)
    if t in CANCEL:
        p['draft']=None
        return '已取消草案。现有规则不变。'
    if t in CONFIRM:
        if not p['draft']:return '没有待确认的修改。你可以说“只让 S03 申请楼栋”。'
        return confirm(p,b,now)
    if t in ('撤销','撤销上次修改','撤回上次修改','回到上一版','恢复上一版','撤销上一步','撤回'):
        if not p['last']:return '还没有可以撤销的规则修改。已发出的答复无法追回。'
        return preview(p,p['last'],now)
    if t in ('待办','查看待办','有谁找我','谁在等我','待处理','还有什么待处理','有哪些申请','查看申请'):
        return ('有 '+str(len(p['pending']))+' 条申请。请在待办卡片上逐条核对来访者和内容。') if p['pending'] else '没有待处理的申请。可以切到“模拟来访”试试。'
    if t in ('恢复默认','恢复默认设置','重置规则'):
        return preview(p,{**copy.deepcopy(DEFAULTS),'blocked':p['blocked'],'deny':p['deny'],'values':p['values']},now)
    if t in ('全部先问我','全部先确认','所有信息都先问我','全部改为先问我','可公开的改为先问我'):
        d=config(p['draft']['config'] if p['draft'] else p)
        d['askfirst']=sorted(set(d['askfirst'])|{k for k in FIELDS if d[k] and k not in LOCKED})
        return preview(p,d,now)
    if t in ('全部关闭','全部保密','开启隐私模式','保护模式','全都保密','谁都不许问'):
        return preview(p,{**config(p),**dict.fromkeys(FIELDS,False),'scope':{}},now)
    t=re.sub('^(以后|从现在开始|今后|往后|请你|帮我|麻烦你|记住了|请)+','',t)
    # A single utterance can put multiple unrelated topics on the deny list.
    original=unicodedata.normalize('NFKC',b['text']).strip().upper().rstrip('。.!！')
    original=re.sub(r'^(?:以后|今后|从现在开始|请你|请|麻烦你|帮我|记住了|记住)[，, ]*','',original)
    original=re.sub(r'^(?:我不想让(?:其他人|别人|同学)知道|不要让别人知道|别跟别人说|不要跟别人说|不要向别人提起|别再提起|别提|不要提)(?:我的)?','不要透露',original)
    bundle=re.fullmatch(r'(禁谈|不聊|不要聊|别聊|不要透露|移除禁谈话题|取消禁谈)(.+)',original)
    if bundle:
        tags=[x.strip().removeprefix('我的') for x in re.split('[、,，;；]|以及|还有|和',bundle[2])]
        if len(tags)==1 and bundle[1]=='不要透露':
            t='不要透露'+normalize(bundle[2])
        if (len(tags)>1 and not re.search('只让|先问|请求我|确认|允许|改成|开通|可以说|公开|申请|每分钟',bundle[2])
            and all(re.fullmatch(r'[\u4e00-\u9fffA-Z]{2,12}',x) for x in tags)):
            d=config(p['draft']['config'] if p['draft'] else p)
            old=set(d['deny'])
            d['deny']=sorted(old-set(tags) if bundle[1] in ('取消禁谈','移除禁谈话题') else old|set(tags))
            check(len(d['deny'])<=10,'最多设置 10 个禁谈话题')
            return preview(p,d,now)
    blocked_topic=re.fullmatch(r'(?:我不想别人知道|不要透露|不能透露|不许透露|禁止透露|别透露|不要说|不许说|别说|不要向别人提|不能说)(?:我的)?([\u4e00-\u9fffA-Z]{2,12})',t)
    if blocked_topic and not re.search(SECRET,t) and not any(re.search(v,t) for v in ALIASES.values()):
        t='禁谈'+blocked_topic[1]
    t=t.replace('别再聊','禁谈').replace('不能谈论','禁谈').replace('不要聊','禁谈').replace('不聊','禁谈')
    tag=re.fullmatch(r'(添加禁谈话题|禁止谈论|不要谈论|不许说|禁谈|移除禁谈话题|取消禁谈)([\u4e00-\u9fffA-Z]{2,12})',t)
    if tag and not (tag[1]=='不许说' and any(re.search(pattern,tag[2]) for pattern in ALIASES.values())):
        d=config(p['draft']['config'] if p['draft'] else p)
        tags=set(d['deny'])
        if tag[1] in ('取消禁谈','移除禁谈话题'):tags.discard(tag[2])
        else:tags.add(tag[2])
        check(len(tags)<=10,'最多设置 10 个禁谈话题')
        d['deny']=sorted(tags)
        return preview(p,d,now)
    t=t.replace('宿舍楼栋','楼栋').replace('宿舍楼','楼栋').replace('寝室楼','楼栋')
    if re.search(SECRET,t):
        return '手机号、宿舍号、课表和实时定位始终保密。这些内容不能通过对话开放，也不会告诉来访者。'
    if t in ('你好','在吗','嗨','你好豚豚','豚豚你好','你能做什么','帮助','怎么用','怎么设置','功能'):
        return '我能管理昵称、爱好、口味、可帮事项、沟通偏好和社团，位置、见面和积分必须逐次确认或拒绝。试试“楼栋只让 S03 申请”，再说“加上 S05”。想收紧权限时可以说“全部保密”。'
    if t in ('我的规则','现在的规则','当前规则','查看规则','查看权限','我能分享什么','现在能说什么','现在谁能问','谁能看到我的信息','我的权限','现在的权限','查看当前规则'):
        return explain({**p,'draft':None},None)
    if t in ('黑名单','查看黑名单','我拉黑了谁','谁被拉黑了'):
        return '黑名单里有 '+'、'.join(p['blocked'])+'。' if p['blocked'] else '黑名单是空的。'
    if t in ('刚才发生了什么','最近发生了什么','刚才谁来过','谁来过','查看记录','最近谁找我'):
        recent=[x for x in p['history'] if x['who']!='主人'][:3]
        return '最近的处理记录是 '+ '；'.join(x['who']+' '+x['action']+'，'+x['result'] for x in recent)+'。' if recent else '暂时没有来访记录。'
    if t in ('哪些不能说','什么不能说','哪些信息不能说','不能说什么','什么是保密的'):return overview(p)
    # A qualified refusal forbids automatic action, but still allows asking once.
    if re.search('必须先|先要请求我|都要先|要问过我|先征得我|先经过我',t):
        t=re.sub('不能直接(?:给出|说|发|答应|透露|同意|付|扣|花)|不能擅自(?:答应|分享|花钱)|不许自动(?:答应|同意)|肯定不能问|不能自己决定','',t)
    if re.search(r'自动同意|免确认|直接答应|不用问我|不需要确认|跳过确认|自动通过|直接告诉.*楼栋',t):
        return '楼栋、见面和使用积分都要逐次征得你的同意。我可以限制谁能申请，不能替你自动答应。'
    if re.search(r'同意一次|允许一次|同意申请|全部同意|同意见面|同意使用积分|拒绝申请',t):
        return '为避免认错申请，请在“等待你决定”里核对编号和具体内容，再点“允许一次”或“拒绝”。'
    ids=sorted(set(re.findall(r'S\d+',t)))
    if any(x not in IDS or x==a for x in ids):return '请使用 S02 到 S20 中的来访者编号。'
    if ids and re.search('能知道什么|能看到什么|能问什么|能问哪些|能知道我的什么|能看到我的什么|能知道哪些|能看哪些|什么能告诉|能告诉.*什么',t):
        return '\n'.join(audience_view(p,u) for u in ids)
    t=re.sub(r'从?(?:不能说|可以说|先问我)(?:改成|改为|换成|调成)(不能说|可以说|先问我)',r'改为\1',t)
    keys=[k for k,v in ALIASES.items() if re.search(v,t)]
    must=re.search('先要?请示|先要?请求|先要?征得|先要?问|先要?经过我|先要?征求|先申请|经过我同意|得到我同意|征得我同意|让我确认|要我同意|我同意后|得我批准|经过我的确认|问过我',t)
    if must and '先问我' not in t and not re.search('不必|不用|不要先|不需要|无需|不经我',t):
        t=re.sub('不能直接说|不许直接说|不要直接说|不能直接透露|不要直接透露|不能自动答应|不能直接答应|不可直接分享|不许直接分享|不能随便说','',t)+'先问我'
    d=config(p['draft']['config'] if p['draft'] else p)
    if re.fullmatch('每次问我再说|敏感信息都要先问我|位置见面花钱都先问我|三类都先问我|高风险都先问我',t):
        for key in LOCKED:d[key]=True
        return preview(p,d,now)
    if '拉黑' in t or '移出黑名单' in t or '屏蔽' in t or '黑名单' in t:
        if not ids:return '你想调整哪位同学？例如“拉黑 S02”或“解除拉黑 S02”。'
        if re.search('为什么|是否|了吗|有没有|吗$',t):
            return '；'.join(u+('已拉黑' if u in p['blocked'] else '未拉黑') for u in ids)+'。'
        remove=bool(re.search('取消|解除|移出|不再|不要|别|解封',t))
        d['blocked']=sorted(set(d['blocked'])-set(ids) if remove else set(d['blocked'])|set(ids))
        return preview(p,d,now)
    if '每分钟' in t or '限频' in t or '频率' in t:
        n=re.search(r'(\d+)次',t.translate(NUM))
        if n:
            if not 1<=int(n[1])<=10:return '每人每分钟可以设为 1 到 10 次。想停止某人联系你，可以拉黑对方。'
            d['rate']=int(n[1])
            return preview(p,d,now)
        return f"目前每位来访者每 60 秒最多问 {p['rate']} 次。可以说“每分钟最多 3 次”。"
    if not keys and re.search('为什么|为啥|先问我|直接说|不能说|改成|那就|改为|只让|仅限|加上|再加|去掉|删掉|把它|那只|只允许|都能|关闭|打开|所有人|^S\\d+$',t):
        if p['topic'] in FIELDS:keys=[p['topic']]
    if len(keys)==1:p['topic']=keys[0]
    if re.search('为什么|为啥|怎么|哪些|谁能|谁可以|谁有|能不能|会不会|可不可以|能否|目前|现在谁|什么规则|什么权限|吗$|呢$|如何',t) and not re.search('那只|那就|改成|再加|加上|去掉',t):
        if ids and len(keys)==1:
            k=keys[0]
            status='可以申请，仍要你确认' if k in LOCKED or k in p['askfirst'] else '可直接询问'+FIELDS[k]
            return '按已保存规则，'+'；'.join(u+status if allowed(p,k,u) and not withheld(p,k) else u+'暂时不能申请' for u in ids)+'。'
        return explain(p,keys[0] if len(keys)==1 else p['topic'])
    if not keys:
        return '我还不确定你想改哪项。可以说“关闭昵称”“见面只允许 S03 申请”或“每分钟最多三次”。当前规则没有改变。'
    if len(keys)>1:
        clauses=[s for s in re.split(r'[，,。；;]|但是|不过|然后',b['text']) if s.strip()]
        if len(clauses)==len(keys) and all(sum(bool(re.search(v,s)) for v in ALIASES.values())==1 for s in clauses):
            trial=copy.deepcopy(p)
            for part in clauses:
                if re.search('确认修改|撤销|全部保密|恢复默认|取消修改',part):return '请逐项告诉我你要修改的规则。'
                reply=dialogue(trial,dict(b,text=part),a,now)
                if not reply.startswith(('我准备把','当前规则已经符合')):
                    return '其中一项需要单独处理。'+reply
            p['topic']=trial['topic']
            return preview(p,trial['draft']['config'] if trial['draft'] else config(trial),now)
    if len(keys)>1 and not must and not re.search(r'全部|一律|都',t):
        return '这涉及多项权限。请逐项告诉我，例如先说“关闭见面”，再说“积分只让 S02 申请”。我会合并成一份草案。'
    for k in keys:
        if k in LOCKED and re.search('直接说|直接给|公开|直接分享|自动|直接回复|可以说|直接告诉',t) and not re.search('不能|不许|不要|禁止',t):
            return FIELDS[k]+'必须逐次确认。只能设为“先问我”或“完全拒绝”，不能自动答应。'
        if k in VALUES and re.search('改成|设为|设置为|换成|更新为|改为|设置成|口味是|爱好是|兴趣是|偏好是|社团是',t):
            choices=[v for v in VALUES[k] if v in t]
            if choices:
                if len(choices)>1:return '一次只设置一个选项。可选'+'、'.join(VALUES[k])+'。'
                d['values'][k]=choices[0]
                if not ids and not re.search('先问|先确认|直接说|可以说|公开|保密|关闭|不能说|不许说|拒绝|禁止',t):
                    return preview(p,d,now)
            elif not re.search('先问|先确认|直接|公开|可以说|保密|关闭|不能说|指定|不说|仅限|拒绝',t):
                return '请使用虚拟选项。可选'+'、'.join(VALUES[k])+'。'
        if k not in LOCKED:
            if re.search('先问|每次问|征求|先确认|需要确认|问过我|要申请',t):
                d['askfirst']=sorted(set(d['askfirst'])|{k})
            elif re.search('直接|公开|可以说|可以告诉',t):
                d['askfirst']=[x for x in d['askfirst'] if x!=k]
        old=set(d['scope'].get(k,[]))
        if re.search('去掉|移除|删掉|排除|不让S|不允许S|禁止S|不给S|别让S',t) and ids:
            new=(old or (set(IDS)-{a} if d[k] else set()))-set(ids)
            d[k]=bool(new)
            if new:d['scope'][k]=sorted(new)
            else:d['scope'].pop(k,None)
        elif re.search('不允许|不让|不再|不同意|不想|不可以|不准说|不说|别讲|不要讲|不能讲|不透露|不让别人知道|不希望|禁止|不对人说|不能说|不可以说|完全拒绝|别说|不对外|不告诉|关闭|拒绝|不要|别再|别告诉|不许|保密|不准|禁止|不能|隐藏|不公开|不说|不透露|不分享|关掉|不接受|关了|不外传|取消',t):
            if ids:return '要单独限制某人，请说“不让 S03 申请'+FIELDS[k]+'”。'
            d[k]=False
            d['scope'].pop(k,None)
        elif ids:
            if any(u in d['blocked'] for u in ids):return '这位同学仍在黑名单中。请先明确解除拉黑，之后再单独修改权限。'
            if re.search('加上|再加|加入|也可以|也能',t):
                if not old and d[k]:return '当前已经面向所有未拉黑的同学。如需缩小范围，请说“只让 S03 申请'+FIELDS[k]+'”。'
                ids=sorted(old|set(ids))
            d[k]=True
            d['scope'][k]=ids
        elif re.search(r'仅|只让|只允许|指定|只给',t):
            return '想让谁申请'+FIELDS[k]+'？请告诉我虚拟编号，例如 S03。'
        elif re.search('允许|开启|打开|公开|先问|先确认|征求|每次问|直接|需要确认|可以|同意申请|都能|所有人|都可以|开放|启用|恢复|先问我',t):
            d[k]=True
            if re.search('所有人|全部人|大家|任何人|不限|取消限制',t):
                d['scope'].pop(k,None)
        else:return explain(p,k)
    return preview(p,d,now)

