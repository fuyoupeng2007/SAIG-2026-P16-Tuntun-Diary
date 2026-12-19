"""Parse only supported virtual fields. Do not pass arbitrary user text to other actors."""
import re
import unicodedata
from decimal import Decimal

PLACES=['图书馆门口','一食堂门口','南门','北门','东门','西门','教学楼门口','公共取餐点','二食堂门口','体育馆门口','操场入口','实验楼门口','校门口','快递站','综合楼门口']
FOODS=['炸酱面','鸡肉卷','番茄牛腩饭','土豆牛肉饭','麻辣烫','小馄饨','素面','鸡蛋面','鸡汤面','麻辣香锅','麻婆豆腐饭','红烧肉饭','红烧牛肉面','鸡丝凉面','肉夹馍','酸辣粉','螺蛳粉','鸡肉饭','鸡腿饭','牛肉面','热干面','蛋炒饭','盖浇饭','素炒饭','番茄鸡蛋饭','黄焖鸡米饭','鱼香肉丝饭','宫保鸡丁饭','牛肉饭','鸡排饭','咖喱饭','排骨饭','煲仔饭','炒面','炒饭','凉面','牛肉粉','米粉','米线','馄饨','饺子','包子','汉堡','粥','三明治','沙拉','面包','豆浆','午饭','晚饭','盒饭','米饭','早餐','饭']
ALIASES={'图书馆':'图书馆门口','图书馆前':'图书馆门口','食堂门口':'一食堂门口','第一食堂':'一食堂门口','一食堂':'一食堂门口','二食堂':'二食堂门口','体育馆':'体育馆门口','操场':'操场入口','教学楼':'教学楼门口','实验楼':'实验楼门口','取餐点':'公共取餐点','校门':'校门口','综合楼':'综合楼门口'}
FOOD_ALIASES={'午餐':'午饭','中饭':'午饭','晚餐':'晚饭','早饭':'早餐','鸡腿套餐':'鸡腿饭','西红柿鸡蛋饭':'番茄鸡蛋饭','馄吞':'馄饨','水饺':'饺子','汉堡包':'汉堡','点外卖':'盒饭'}
CHARS='零〇一二两三四五六七八九十'
DIGITS=dict(zip(CHARS,[0,0,1,2,2,3,4,5,6,7,8,9,10]))

def numeral(m):
    s=m[0]
    if '十' in s:
        first,_,end=s.partition('十')
        return str(10*DIGITS.get(first,1)+DIGITS.get(end,0))
    return ''.join(str(DIGITS[k]) for k in s)

def normalized(text):
    t=re.sub(r'\s+','',unicodedata.normalize('NFKC',text))
    # Chinese fractional points are amounts, not a second appointment.
    t=re.sub('(['+CHARS+']{1,3})点(['+CHARS+']{1,2})(?=个?积分)',lambda m:re.sub('['+CHARS+']+',numeral,m[1])+'.'+re.sub('['+CHARS+']+',numeral,m[2]),t)
    t=re.sub('['+CHARS+']{1,3}(?=点|时|分(?!钟)|个?积分|区|号楼|刻)',numeral,t)
    t=re.sub('(?<=点)['+CHARS+']{1,3}',numeral,t)
    return t

def when(t):
    pattern=r'(?<![\d.])([01]?\d|2[0-3])(?:(?::([0-5]\d)(?!\d))|(?:点|时)(?:(半|1刻|3刻)|([0-5]?\d)(?!\d)分?|整)?(?!\d))'
    matches=list(re.finditer(pattern,t))
    if not matches:return ''
    m=matches[-1]
    hour=int(m[1])
    minute={'半':30,'1刻':15,'3刻':45}.get(m[3],int(m[2] or m[4] or 0))
    prefix=t[:m.start()]
    period=re.findall('早上|早晨|上午|中午|下午|晚上|傍晚|早|晚|凌晨',prefix)
    if period:
        p=period[-1]
        if (p in ['下午','晚上','傍晚','晚'] or (p=='中午' and hour<=4)) and 0<hour<12:hour+=12
        if p=='凌晨' and hour==12:hour=0
    return f'{hour:02}:{minute:02}'

def parse(text):
    t=normalized(text)
    # For an explicit correction, search the replacement before the discarded proposal.
    pieces=re.split(r'改成|改到|换成|换到|改为|换为|还是要|还是去|改在|改给',t)
    by=when(t)
    # Avoid interpreting the time in "十二点半" as points.
    amounts=list(re.finditer(r'(?<![\d.-])(\d{1,4}(?:\.\d{1,2})?)(?:个)?(?:虚拟)?积分',t))
    if not amounts:
        amounts=list(re.finditer(r'(?:积分(?:改为|改成|给|是|调到)?|奖励|酬谢|给你|预算)(\d{1,4}(?:\.\d{1,2})?)(?![\d.点时:])',t))
    def find(options,aliases):
        matches=[(i,len(v),part.rfind(v),aliases.get(v,v)) for i,part in enumerate(pieces) for v in [*options,*aliases] if v in part]
        if not matches:return ''
        # Longest matching dish keeps 鸡腿饭 from becoming a generic 饭.
        return max(matches)[3]
    food=find(FOODS,FOOD_ALIASES)
    if food=='饭' and re.search('不吃饭|不要饭',t):food=''
    return dict(food=food,place=find(PLACES,ALIASES),by=by,
                reward=int(Decimal(amounts[-1][1])*100) if amounts else 0)

def search_time_and_zone(text,zone,hour):
    t=normalized(text)
    m=re.search(r'(?<!\d)([1-5])(?:区|号楼)',t)
    by=when(t)
    place=parse(text)['place']
    return (int(m[1]) if m else (PLACES.index(place)%5+1 if place else zone),
            int(by[:2]) if by else hour)

