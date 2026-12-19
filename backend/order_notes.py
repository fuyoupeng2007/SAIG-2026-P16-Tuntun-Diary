"""A typed message between two participants. It cannot change a card or accept an order."""
import re,unicodedata
from backend.main import check,IDS
from backend.privacy import current,denied,SECRET
from backend.visits import persist

PRIVATE=re.compile(SECRET+r'|房间号|住址|家庭地址|经纬度|坐标|定位|私聊账号|银行卡|支付码|收款码|转账|红包|现金|支付宝|人民币|真实姓名|邮箱|学号|楼栋|[0-9一二三四五六七八九十]+号?楼|B\d+|MOCK|ROOM|https?://|@|[¥￥]|\d+元|[0-9零一二三四五六七八九〇]{6,}',re.I)

def order_note(c,now,d,a,b):
    target=b.get('to')
    owner=d.get('owner','S01')
    check(target in IDS and a!=target and owner in (a,target),'FORBIDDEN',403)
    peer=target if a==owner else a
    stage=d['stage']
    active=(stage=='ASK' and d['agents'].get(peer)=='ASK_OWNER') or (
        stage in ('OFFER','ACTIVE','DELIVERED') and d['helper']==peer)
    check(active,'当前无法继续给这位同学发消息',409)
    return target,checked_text(c,now,a,target,b.get('text'))

def checked_text(c,now,a,target,text):
    check(isinstance(text,str) and 0<len(text.strip())<=160)
    original=text.strip()
    text=unicodedata.normalize('NFKC',original)
    compact=re.sub(r'[\W_]+','',text)
    check(len(text)<=160 and not PRIVATE.search(text) and not PRIVATE.search(compact),
          '消息含受保护信息，请只讨论虚拟餐品和公共交接安排',403)
    sender,receiver=current(c,a,now),current(c,target,now)
    check(target not in sender['blocked'] and a not in receiver['blocked'] and
          not denied(sender,text) and not denied(receiver,text),'当前规则不允许发送这条消息',403)
    recent=[v for v in receiver['recent'].get(a,[]) if now-v<60]
    check(len(recent)<receiver['rate'],'消息过于频繁，请稍后再发',429)
    receiver['recent'][a]=recent+[now]
    persist(c,target,receiver)
    return original

