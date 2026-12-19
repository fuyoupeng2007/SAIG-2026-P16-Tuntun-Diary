"""A typed, owner-only draft. No invitation or wallet operation is available here."""
import re
from backend.slots import parse,PLACES,FOODS,normalized
from backend.main import check,number
from backend.privacy import SECRET

LABELS={'food':'餐品','place':'公共交接点','by':'最晚时间','reward':'跑腿积分'}
EMPTY={'food':'','place':'','by':'','reward':0}
SAFE_TIME=r'(?:[01][0-9]|2[0-3]):[0-5][0-9]'

def validate(card,partial=False):
    check(isinstance(card,dict) and set(card)==set(EMPTY))
    check(card['food'] in FOODS or (partial and card['food']==''))
    check(card['place'] in PLACES or (partial and card['place']==''))
    check(isinstance(card['by'],str) and (re.fullmatch(SAFE_TIME,card['by']) or (partial and card['by']=='')))
    number(card['reward'],0 if partial else 1,5000)
    return card

def terms(card):
    return f"{card['food']}，{card['by']} 前到{card['place']}，{card['reward']/100:.2f} 积分"

def draft(text,base=None,style='温柔'):
    check(isinstance(text,str) and 1<=len(text.strip())<=240)
    t=normalized(text)
    card=validate(base if base is not None else EMPTY,True).copy()
    change=parse(text)
    warning=''
    if re.search(SECRET+r'|寝室|住址|\d{6,}|[a-z0-9._-]+@\w+|经纬度|\d+号楼|房间号|微信|定位|坐标|真实姓名',t,re.I):
        change=EMPTY.copy()
        warning='这句可能有私人信息，我没有提取。只用虚拟餐品、公共交接点、时间和积分即可。'
    elif re.search('实付|现金|人民币|元钱|块钱|红包|转账|微信支付|支付宝|[¥￥]|[0-9一二三四五六七八九十]元',t):
        warning='这里仅使用虚拟积分。要重新填写积分后才能邀请。'
        change['reward']=card['reward']=0
    elif re.search('不发|不要发|不要问|不要约|先别发|先别问|不想发|取消|别约',t):
        change=EMPTY.copy()
        warning='我先停在草稿，没有发出邀请。可以继续改，或点清空草稿。'
    elif change['reward']>5000 or (re.search(r'积分',t) and not change['reward']):
        warning='积分请写成 0.01 到 50 之间的数，最多两位小数。'
        change['reward']=card['reward']=0
    if not warning:
        if re.search(r'\d+[:点时]',t) and not change['by']:
            warning='请核对时间，按 24 小时制填写，例如 12:30。'
            card['by']=''
        if re.search(r'送到|送至|地点改|地点换|改到|放在|送往',t) and not change['place'] and not change['by']:
            warning='没有找到这个公共交接点，请从任务卡里选一个。'
            card['place']=''
    for k,v in change.items():
        if v:card[k]=v
    validate(card,True)
    missing=[LABELS[k] for k,v in card.items() if not v]
    if warning:reply=warning
    elif missing:
        known=[str(v) if k!='reward' else f'{v/100:.2f} 积分' for k,v in card.items() if v]
        prefix={'温柔':'我记下了','爽快':'收到，','严谨':'当前记录为','元气':'记好啦！','诗意':'写到小本上，','沉稳':'逐项核对，'}[style]
        reply=(prefix+'、'.join(known)+'。' if known else '我们一起补一张带饭卡。')+'还缺'+'、'.join(missing)+'。'
        reply+=('可以说“图书馆门口，十二点半前，给八积分”。' if len(missing)>1 else {
           '餐品':'你想吃什么？','公共交接点':'在图书馆门口、南门还是其他公共地点？','最晚时间':'几点前送到？','跑腿积分':'你愿意给多少虚拟积分？'}[missing[0]])
    else:
        prefix={'温柔':'我帮你整理好了，','爽快':'任务卡就绪！','严谨':'请核对这四项。','元气':'准备好啦！一起检查吧。','诗意':'把小小的心愿写成了任务卡。','沉稳':'整理好了，请逐项确认。'}[style]
        reply=prefix+terms(card)+'。还没发给任何人。你可以继续改，也可以核对后授权询问。'
    return dict(source='card',card=card,missing=missing,reply=reply,warning=warning,places=PLACES,foods=FOODS)

