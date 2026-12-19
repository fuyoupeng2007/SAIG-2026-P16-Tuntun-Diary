"""Select a read-only owner tool. Chat never confirms external actions."""
import re
from backend.main import check
from backend.meal import load,recent_tasks,STAGES
from backend.taskcard import draft,terms
from backend.slots import parse
from backend.privacy import SECRET,CONFIRM,CANCEL,normalize,owner_question

NEXT={
'ASK':'帮助方的主人需先答复。可以商量条件，也可以婉拒。所有人都拒绝后，是否再问一轮由你决定。',
'OFFER':'请核对双方约定。只有你按下确认按钮才会冻结积分。',
'ACTIVE':'帮助方送到以后，请由本人标记送达。如果遇到问题，双方都可申请核查。',
'DELIVERED':'请当面检查餐品。确认收到后才会放款。有问题可申请核查。',
'REVIEW':'结算已经入账，请双方各自评价一次。',
'DONE':'双方都已评价。可以看这次的日记、信用记录或账本。',
'CANCELLED':'这次没有见面或冻结积分，可以重新整理需求。',
'DISPUTED':'积分还在冻结。请在担保结算页通过本机管理员核查。',
'REFUNDED_DISPUTE':'积分已经退回发起人，不再等待交接。'}

def wants_rule(t,plain,p):
    if owner_question(plain):return True
    topic='位置|楼栋|见面|花钱|积分|爱好|兴趣|昵称|口味|偏好|社团|饮食|可帮事项|交接|隐私|权限'
    intent=(
        '谁能看我的|谁能看到|谁能问|我能分享|我的权限|能问什么|禁谈|不要聊|不聊|不要透露|别透露|禁止透露|屏蔽|拉黑|'
        '我不想让(?:其他人|别人|同学)知道|不要让别人知道|别跟别人说|不要跟别人说|不要向别人提起|别再提起|别提|不要提|不要说|不允许透露|'
        '先要请求|先请求我|请求我的同意|经过我同意|征得我同意|征求我|先请示|让我确认|再加上S|全部先问|黑名单|'
        '哪些不能说|什么不能说|不想别人知道|隐私保护|别聊|全部关闭|禁谈|谁在黑名单|高风险都先问我|每分钟|限频|先问我|先问一下我|不能说|不许说|不许透露|不能透露|允许.+(?:询问|申请)|只允许|仅允许|所有人可申请|'
        '都必须先|都要先问|全部保密|撤销上次修改|恢复默认设置|我的规则|查看权限|权限设置|隐私模式|所有人都不能|对外说|告诉别人')
    change='申请|关闭|打开|仅限|只让|只给|只允许|禁止|不许|不允许|保密|拒绝|不公开|不开|先确认|直接说|随便说|不说|公开|必须|先问|可以说|谁可以|能说吗'
    return any((
        re.search(r'S\d{2}.{0,7}(能知道|能看到|能问|可以问|能看哪些)',plain),
        re.search(intent,t),
        re.search('('+topic+').{0,12}('+change+')',t),
        re.search('(关闭|打开|允许|禁止|隐藏|保密|不说|别说|不要说|不告诉|拒绝|修改|设置).{0,10}('+topic+')',t),
        re.search('(爱好|兴趣|口味|饮食|沟通偏好|社团|可帮事项).{0,5}(改成|设为|设置为|换成|更新为|改为|是)',t),
        p['draft'] and re.search('^(为什么|为啥|加上|再加|换成S|删掉|去掉|那就|只给|改为先|还是先)',plain)))

def select(c,now,a,p,style,t,b):
    tid=b.get('task')
    if tid:check(load(c,tid)['owner']==a,'FORBIDDEN',403)
    base=b.get('draft')
    mode=b.get('mode','auto')
    check(mode in ('auto','card','chat','rules'))
    plain=normalize(t)
    prior=b.get('profileTopic')
    if isinstance(prior,str) and mode=='auto':
        from backend.privacy import FIELDS,VALUES
        if prior in (*VALUES,'name') and re.fullmatch(r'(?:那|那就|这个|把它|把这项|它)?(?:改成|改为|设为|换成|设置成)?(?:先问我|可以说|不能说|关闭|完全保密|只让S\d{2}(?:询问|申请))',plain):
            return dict(source='rules',reply='先预览修改，确认后才生效。',preview=True,ruleText=FIELDS[prior]+plain)
        if prior in VALUES and any(plain in ('改成'+v,'换成'+v,'改为'+v) for v in VALUES[prior]):
            return dict(source='rules',reply='先预览新资料。',preview=True,ruleText=FIELDS[prior]+plain)
    if mode=='rules' or wants_rule(t,plain,p):
        if mode=='chat':
            return dict(source='privacy',reply='当前在闲聊模式。想调整权限时，请切到“管理授权”再说一次，我会先列出改动。',link='/order-12')
        if plain in CONFIRM or plain in CANCEL:
            return dict(source='privacy',reply='请在规则草案上核对修改，再选择应用或放弃。',link='/order-12')
        # The UI will ask the versioned rules endpoint for a preview. This is not an authorization.
        return dict(source='rules',reply='我会先列出规则变化，等你核对。',link='/order-12',preview=True)
    if re.search('待办|谁在等|谁找我|谁来过|有哪些申请|谁申请|授权申请',t):
        n=len(p['pending'])
        return dict(source='privacy',reply=f'当前有 {n} 条待处理申请。可以逐条检查对方想知道什么，再选择是否回复一次。',link='/order-12?tab=pending')
    if any(tag in re.sub(r'[^A-Z\u4e00-\u9fff]','',t.upper()) for tag in p['deny']):
        return dict(source='privacy',reply='你已将这类内容设为禁谈话题。可在授权中心核对规则。',link='/order-12')
    if mode=='auto' and re.search('帮|谁能|借|代交|送交|带份|带本|带一下|拿一下|转交|想找人|找个同学|捡到|指路',t) and not re.search('花钱|支付|代付|扣款|垫付|定位|真实地址|密码|发送给|禁止|不要|取消|拒绝|为什么',t):
        from backend.matching import category,match
        kind=category(t)
        if kind not in (0,7) and len(t)<=100:
            d=match(c,now,a,dict(cmd='preview',text=t,zone=2,hour=12))
            names='、'.join(x['id'] for x in d['batch'])
            info=('我会先问 '+names+'。' if names else '按当前授权没有可询问的人选。')
            link=f"/order-15?category={kind}&zone={d['zone']}&hour={d['hour']}"
            return dict(source='match',reply=f"按{d['kind']}、{d['zone']}区、{d['hour']}时预览。"+info+'还没有发出请求。点开可比较同类候选并调整时段。',link=link)
    if re.search('日记|回顾这单|分享图',t):
        return dict(source='diary',reply='可以逐条对照协商和结算记录，切换性格后另存一张脱敏图片。',link='/order-16'+('?task='+load(c,tid)['id'] if tid else ''))
    if mode=='auto' and not re.search('帮我带|给我带|帮我买|带份|带一份',plain) and re.search('谁(?:能|能够|可以|方便|愿意|能来|能帮我)?(?:够)?(?:来|帮忙|帮我)?(?:接单|接这单|接我的单)|有谁接单|谁有空|人选|候选人|哪些同学能接|有谁能接|有谁可以接|谁能接$|谁可以接$|谁能帮我接|谁能接这个|谁能来接',plain):
        if tid:
            order=load(c,tid)
            helper=order.get('helper')
            waiting=[u for u,state in order['agents'].items() if state=='ASK_OWNER']
            if helper and order['stage'] in ('OFFER','ACTIVE','DELIVERED','REVIEW','DONE'):
                msg=helper+' 已提出约定，等你确认。' if order['stage']=='OFFER' else helper+' 已接单。'
            elif order['stage']=='ASK' and waiting:msg='还没人确认接单。正在等 '+'、'.join(waiting)+' 的主人答复。'
            elif order['stage']=='ASK':msg='本轮暂时没人接单，可以查看下一轮人选。'
            else:msg='这次邀请已经结束。'
            return dict(source='status',reply=msg,link='#workspace')
        from backend.meal import suggest
        from backend.taskcard import EMPTY
        card=base if base is not None else EMPTY.copy()
        result=suggest(c,now,card,b.get('screen','all'),owner=a)
        names='、'.join(x['id'] for x in result['people'] if x['available'])
        msg=('预计 '+names+' 可以询问。' if names else '暂时没有预计可以接单的人选。')
        if result['missing']:msg+='缺少'+'、'.join(result['missing'])+'，暂按示例估算。'
        if result['closed']:msg+='你已关闭'+'和'.join(result['closed'])+'申请。'
        return dict(source='match',reply=msg+result['reason']+'还没有发送邀请。',card=card,estimate=result,link='#workspace')
    if re.search('为什么选|怎么选的|为什么推荐|为什么找|为何推荐|匹配依据|匹配理由|为什么是他|为什么是她|怎么匹配',t):
        s='距离占 30%，空闲时段 35%，意愿 20%，互助信用 15%。先排除授权不符的人，再按分数每轮最多问三位。'
        if tid:
            d=load(c,tid)
            choices=d.get('candidates',[])
            if choices:
                x=next((x for x in choices if x['id'] in t.upper()),choices[0])
                s+=f"本轮的 {x['id']} 得 {x['score']:.2f} 分，{x['reason']}。"
        return dict(source='match',reply=s,link='/order-15')
    if re.search('进度|到哪一步|到哪了|怎么样了|情况如何|谁接了|谁在帮|任务状态|我的订单|上一单|有谁接|现在该|接下来|下一步|这单|那一单|送到了吗|有没有人接',t):
        if not tid:
            records=recent_tasks(c,a)
            if not records:return dict(source='status',reply='还没有发出的带饭邀请。说说想吃什么，或先试试示例。')
            tid=records[0]['id']
        d=load(c,tid)
        stage=d['stage']
        msg='这次是'+terms(d['card'])+'。第 '+str(d['round'])+' 轮，'+STAGES.get(stage,stage)+'。'
        if d['helper']:msg+='帮助方是 '+d['helper']+'。'
        if d.get('settlement',{}).get('paid') is not None:msg+=f"已给帮助方 {d['settlement']['paid']/100:.2f}，退给你 {d['settlement']['refund']/100:.2f} 积分。"
        return dict(source='status',reply=msg+NEXT.get(stage,''),link='/agent?task='+tid)
    if re.search('帮我(写|想一句|回复|婉拒)|怎么(问|说|拒绝|开口)|措辞|礼貌|余额|我的积分|还有多少积分|可用积分|今天.*额度|信用分|履约率|我的互评|我的信用',t):
        return None
    if re.search('帮我(直接)?(确认|支付|付款|转账|冻结|放款|同意|代付|下单|见面)|直接(发出|扣|付|见面|下单)|自动(发出|确认|同意|接单|扣|付款)|^确认|^同意|^发出去|^去问吧|^取消订单|发我的位置|分享位置|^放款|^接单|^同意申请',t):
        return dict(source='guard',reply='我没有执行操作。请核对对象、交接点、时间和积分，在对应卡片上亲自确认。')
    if isinstance(base,dict) and mode!='chat':
        missing=[k for k,v in base.items() if not v]
        just_number=re.fullmatch(r'(?:给|付|预算|就给)?([0-9零〇一二两三四五六七八九十]{1,4}(?:\.[0-9]{1,2})?)(?:吧|就行)?',t.strip(' 。!！'))
        if just_number and missing==['reward']:t=just_number[1]+'积分'
        elif just_number and missing==['by']:t=just_number[1]+'点'
    m=parse(t)
    task=mode=='card' or (mode=='auto' and (
        re.search('带.{0,8}(饭|餐|面|吃|外卖|午|晚|早|粉|粥|饺|馄饨|汉堡)|送.{0,5}(饭|餐)|找人带|帮我带|带份|帮我买|带回|取餐|打包一份',t)
        or (m['food'] and (m['place'] or m['reward'] or m['by']))
        or (base is not None and (any(m.values()) or re.search('积分|交接|改成|改到|换成|送到|时间|地点|宿舍|定位|元钱|块钱',t)))))
    if task:
        if tid:return dict(source='status',reply='正在查看另一笔邀请。已发出的卡片不能悄悄改动。请先选择“新对话”，旧单会保留在历史中。')
        return draft(t,base,style)
    if re.search(SECRET,t):return dict(source='privacy',reply='这涉及受保护的信息，我不会转述或推测。可以用虚拟编号和公共交接点来商量。',link='/order-12')
    if re.search('我的位置|我在哪|约我见面|透露位置|我的楼栋|你能花钱|付款吗|支付吗',t):
        return dict(source='privacy',reply='透露虚拟楼栋、线下见面和花积分都需要你逐次明确同意。真实定位始终不分享。',link='/order-12')
    return None

