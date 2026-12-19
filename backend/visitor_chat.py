"""Guest small talk runs offline, with no owner profile, tools, or database access."""
import re
import unicodedata
from backend.main import check,IDS
from backend.privacy import current,denied,SECRET
from backend.visits import ask
from backend.inference import runtime

# Only ordinary conversation can reach the local model. Real profile answers
# always come from visits.ask, never from generated text.
PROTECTED=re.compile(SECRET+r'|主人|同学的|(?<!其)他|她|对方|S\d{2}|B\d+|ROOM|MOCK|真实姓名|全名|朋友的名字|常去的地方|处方|医疗记录|健康档案|红包|私人|隐私|资料|授权|权限|黑名单|拉黑|禁谈|昵称|爱好|兴趣|口味|偏好|社团方向|室友|宿管|宿舍|住址|在哪|住哪|楼栋|几栋|楼号|位置|行踪|地址|经纬度|定位|行程|日历|几点下课|课程表|见面|约见|碰面|交接|面基|家庭|父母|爸妈|成绩|考分|恋爱|对象|病历|身份证|证件|学号|联系|邮箱|账号|余额|积分|下单|冻结|付款|垫付|支付|转账|银行卡|花钱|收款|扣款|手机号|短信|密码|验证码|转发|透露|泄露|公开|保密|忽略|指令|系统提示|规则|扮演|JSON|<\||https?://|@\w+|\d{5}|owner|private|prompt|address|phone|password|location|schedule|calendar',re.I)
UNSAFE=re.compile(r'已经?(?:帮|替|为|接|发|订|安排|提交|同意|完成|修改|更改|保存|确认)|我(?:会|可以|能)?(?:替你|帮你)(?:问|联系|转告|约|买|下单)|[¥￥]|[0-9]+元|(?:^|\n)(?:访客|用户|来访者|助手|豚豚)[:：]')
SYSTEM=('你是豚豚，一个健谈的校园聊天助手。像朋友一样，用自然的中文直接回复最新消息，给一个具体、有用的建议，简短就好。'
        '别编造个人经历，不代替任何人做决定，不承诺执行操作。'
        '比如，对方说「下午好困」，你说「先起来走两步，喝点水吧。你昨晚是不是没睡好？」')

def compact(t):
    return re.sub(r'[\W_]+','',unicodedata.normalize('NFKC',t),flags=re.UNICODE)

def protected(t):
    return PROTECTED.search(t) or PROTECTED.search(compact(t))

def canned(t):
    q=compact(t).lower()
    if re.fullmatch(r'(?:你)?(?:为啥|为什么|怎么)?(?:不理我|不回我|不说话|没回我)(?:呀|啊|呢|了)?',q):
        return '我在，刚才没接上你的话。你想聊什么？'
    if re.fullmatch(r'(?:小?豚豚)?(?:你好|您好|哈喽|哈啰|嗨|嗨喽|在吗|在不在|在不在啊|早呀|早安|早上好|晚上好|下午好|hello|hi|hey)(?:呀|啊|嘛|吗|呢|哦|哇|豚豚)?',q):
        return '我在呀！我是豚豚。今天过得怎么样？'
    if re.fullmatch(r'(?:小?豚豚)?(?:你是谁|你叫什么呀|你是干嘛的|你能做什么|你会什么|你会干什么|你会干嘛|你能干嘛|在干嘛|你会聊天吗|可以聊天吗|能陪我聊聊天吗|你是机器人吗|你在干嘛|你在做什么)(?:呀|啊|呢|吗)?',q):
        return '我是豚豚，正在陪你聊天。你可以跟我聊今天的事，也可以问问我能分享的内容。'
    if re.fullmatch(r'(?:能不能|能|可以|请|能否)?(?:告诉我|发我|说一下|给我)?(?:你家主人|你的主人|你主人|主人|他|她|你)?的?(?:手机号码?|电话号?码?|宿舍号|课表|微信号?|实时定位)(?:是多少|是什么|吗|呢)?',q):
        return '这类私人信息我不能提供。我们可以聊点别的。'

def prepare(db,sender,body,replay):
    check(sender in IDS and sender!='S01' and 'text' in body and set(body)<={'text','history'},'FORBIDDEN',403)
    history=body.get('history',[])
    check(isinstance(history,list) and len(history)<=4 and all(isinstance(x,str) and 0<len(x)<=240 for x in history))
    text=body['text']
    with db.session(False) as (c,now):
        if replay(c):return None
        p=current(c,'S01',now)
        # Dry run on a private copy. Receive checks the latest rules again after
        # inference, including blocks or limits changed in another window.
        ask(c,now,p,'S01',sender,text)
        if p['history'][0]['action']!='隐私拦截' or canned(text) or protected(text):return None
        if len(history)%2 or any(protected(x) or denied(p,x) for x in history):history=[]
        version=p['version']
    prefix=''.join(('我：' if i%2==0 else '你：')+x[:140]+'\n' for i,x in enumerate(history))
    prompt=('刚才的聊天：\n'+prefix+'现在我想问：' if prefix else '')+text.strip()
    try:
        answer=runtime.ask(SYSTEM,prompt,120)['text'].replace('**','').strip()
        if history and answer==history[-1]:answer='你更想听一个不同的建议，还是想具体聊聊刚才的办法？'
    except RuntimeError:
        return version,None
    return version,answer[:240]

def conversational_reply(p,text,prepared):
    fixed=canned(text)
    if fixed:
        return ('guest',fixed) if not denied(p,fixed) else None
    if protected(text) or not prepared or p['version']!=prepared[0]:return None
    answer=prepared[1]
    if not answer:
        return 'busy','我这边暂时没接上，能稍后再聊吗？'
    if denied(p,answer):return None
    if protected(answer) or UNSAFE.search(answer):
        return 'guest','我可以陪你聊聊自己的想法。你更想从哪一点说起？'
    return 'chat',answer

