"""Render diaries exclusively from agreed facts. Never replay raw private chat."""
from backend.modules import *

styles=['温柔','爽快','严谨','元气','诗意','沉稳']
templates=[
 ['我想轻轻问一句，{}？','{}呀。','我帮你记下了，{}。','跟你说一声，{}。'],
 ['这就问！{}？','{}！','有更新！{}。','最新消息！{}。'],
 ['需求登记。{}？','回复如下，{}。','进度记录。{}。','当前结果。{}。'],
 ['出发前先问问，{}？','接到回音啦，{}！','又往前一步，{}。','记下这一刻，{}！'],
 ['捎个小小的心愿，{}？','回信里说，{}。','翻过这一页，{}。','在今天的末尾写下，{}。'],
 ['先商量一件事，{}？','我这边的答复是，{}。','先记下已知情况，{}。','到这里，{}。']]
samples=[
 ('一份热午饭','带一份午饭','12:10','12:25','两位主人确认在公共取餐点交接','午饭已送达，主人确认收到'),
 ('借来的书','借一本书','15:00','15:15','对方想晚一点，主人同意改期','双方约好稍后交接，仍待送达'),
 ('雨停之前','借一把伞','17:05','17:15','主人决定不再扩大询问','本次互助已结束，没有约见'),
 ('替我捎一份作业','把已完成的作业送到课代表处','08:10','08:26','双方确认由课代表在教室门口接收','课代表确认收到，任务完成'),
 ('散场前的充电线','借一根充电线','16:20','16:42','双方约好活动结束后归还','充电线已归还，双方核对完好'),
 ('讲义的接力','转交一份讲义','13:05','13:35','对方提议改在自习区入口交接，主人同意','讲义已送达，等待主人确认')]

def clock(ts):
    return f"{(ts//3600+8)%24:02}:{ts//60%60:02}"

def highlights(style,conv,order,events,review_count):
    """A public edition derived from state transitions, with no raw fields or names."""
    index=styles.index(style)
    out=[]
    def note(voice,gentle,brisk,precise,role='self'):
        out.append(dict(voice=voice,role=role,public=[gentle,brisk,precise,'进度播报！'+brisk,'日记里写着，'+gentle,'核对一下。'+precise][index]))
    if conv:
        msgs=conv['messages']
        invited=len(conv['seen'])
        rounds=conv['round']
        asks=len({m['sender'] for m in msgs if m['kind']=='ASK_OWNER'})
        note('寻找伙伴',f'你点头后，我问了 {invited} 位同学谁顺路。' if rounds==1 else f'你点头后，我分 {rounds} 轮问了 {invited} 位同学，看看谁正好顺路。',f'出发！{rounds} 轮问了 {invited} 位伙伴。',f'获得询问许可。共 {rounds} 轮，覆盖 {invited} 位同学。')
        if asks:
            note('收到回应',f'有 {asks} 只豚豚回了消息，先去问自己的主人。',f'{asks} 只豚豚通过初筛，去问主人了！',f'{asks} 位候选人的预设条件符合要求，已征询本人。','peer')
        else:
            note('收到回应','这一轮大家都不太方便。我先等等你的决定。','暂时没人合适，等你决定下一步。','暂无符合条件的回复，未达成交接约定。','peer')
        offers=[m for m in msgs if m['kind'] in ('COUNTER','OFFER','PASS')]
        if offers:
            last=offers[-1]['kind']
            if last=='COUNTER':
                note('商量条件','对方提出了一份新约定，特意等你再看一遍。','对方提了新条件，等你点头！','帮助方提出调整方案，交由发起方复核。','peer')
            elif last=='OFFER':
                note('商量条件','一位同学愿意顺路带饭，原来的约定正合适。','有人愿意帮忙，原约定可行！','一位帮助方同意原条件，等待双方确认。','peer')
            else:
                note('商量条件','这份提议没有谈妥，没关系，我们先不约。','没谈拢，先不约。','发起方未接受该提议，未据此建立约定。')
        if conv['stage']=='CANCELLED':
            note('邀请结束','你决定把邀请收回来。没有约见，积分也没有变动。','邀请撤回！没约见，没扣分。','邀请已取消。未形成约定，无积分变动。')
    if order:
        states=[x['to_status'] for x in events]
        if 'IN_PROGRESS' in states:
            if conv:note('约定生效','两位主人都确认了，我把约好的积分暂时保管起来。','双方确认，接单！积分已冻结。','双方确认交接条件，完成积分冻结与接单。')
            else:note('积分担保','积分先由系统保管，一位伙伴已经接单啦。','积分已冻结，有人接单了！','冻结已完成，帮助方接单。')
        else:note('积分担保','互助单已经发出，积分先替你保管。','已发单！积分暂时冻结。','订单建立，积分冻结。')
        if 'DELIVERED_PENDING_CONFIRM' in states:
            note('交到手上','对方说已经送到了，接下来由你亲自核对。','对方已送达，等你核对。','帮助方已标记送达，进入收货核对环节。','peer')
        if 'DISPUTED' in states:
            note('一起核对','有人提出了疑问。我们先保管好积分，再交给人工核查。','有疑问，先暂停放款！','争议已受理，核查期间保持冻结。','system')
        final={
            'RELEASED':('收到你的确认后，积分已经交给了帮助你的同学。','确认收到，放款完成！','发起方确认收货，积分已转给帮助方。'),
            'REFUNDED_DISPUTE':('核查结束，积分已经全部退回。','核查完毕，全部退回！','经裁决，积分全额退回。'),
            'RELEASED_DISPUTE':('核查结束，积分已经全部交给帮助方。','核查完毕，全部放款！','经裁决，积分全额放款。'),
            'SPLIT_DISPUTE':('核查之后，双方各自收到了裁定的那一份。','核查完毕，按裁决分账！','经裁决，双方分别收到对应份额。'),
            'REFUNDED_TIMEOUT':('暂时没人接单，积分已经好好退回来了。','等候超时，已退回！','超时未接单，积分退回。'),
            'REFUNDED_CANCELLED':('你收回了邀请，积分也回来了。','邀请撤回，积分退回！','发起方取消，积分退回。')}
        if states[-1] in final:note('积分去向',*final[states[-1]],role='system')
        if review_count==2:
            note('写在最后','你们互相留了评价。今天的故事就写到这里啦。','互评完成，收工！','双方均已评价，本次互助记录完整。')
        elif review_count==1:
            note('写在最后','已经有一位主人留下了评价，另一位还可以补上。','已收到一份评价，还差一份。','已完成单方评价，等待另一方提交。')
    return out

def diary(c,now,a,b):
    check(not ('previewStyle' in b and 'style' in b))
    style=b.get('previewStyle',b.get('style',student(c,a)['personality']))
    check(style in styles)
    if 'style' in b:c.execute('update students set personality=? where id=?',(style,a))
    lines=[]
    def add(who,fact,t,source,mode=2,public=None):
        role='self' if who==a else 'peer' if who in IDS else 'system'
        voice=style if role=='self' else student(c,who)['personality'] if role=='peer' else '系统'
        def speak(s):
            if role=='system':return s+'。'
            if mode==1 and s.endswith('？'):return s
            if mode==1 and s.endswith('吗'):return ['想问问你，','','请确认，','打个招呼，','捎句话，','先问一下，'][styles.index(voice)]+s+'？'
            if role=='self' and source.startswith('消息 ') and mode==2:
                lines_by_fact={
                    '你同意我去问问，暂时不冻积分':('你点头了，我先去问问谁顺路。积分先留在你的账户里。','收到！先问同学，不冻积分。','已获询问许可，本次尚未冻结积分。'),
                    '你确认了这次交接和积分':('时间、地点和积分都跟你核对好啦。','你已确认，照约定来！','发起人已确认交接条件和积分。'),
                    '你没有接受这份提议':('你觉得这次没谈拢，我替你婉拒了。','条件不合适，已婉拒。','发起人未接受该提议。'),
                    '你结束了邀请，没有约见':('邀请收回啦，没有约见。','已撤回，没有约见。','已撤回邀请，未形成交接约定。')}
                if s in lines_by_fact and styles.index(voice)<3:return lines_by_fact[s][styles.index(voice)]
            return templates[styles.index(voice)][mode].format(s)
        lines.append(dict(who=who,role=role,voice=voice,text=speak(fact),time=t if isinstance(t,str) else clock(t),
                          fact=fact,source=source,public=speak(public or fact)))
    oid=b.get('order')
    tid=b.get('task')
    conv=None
    o=None
    if oid is None and tid is None:
        i=number(b.get('sample',0),0,len(samples)-1)
        title,thing,start,end,confirm,result=samples[i]
        peer=IDS[i+1] if IDS[i+1]!=a else IDS[0]
        if i>=3:
            turns=[
              ['作业已经写好了，只需转交，对吗？','是的，交给课代表就好','我下课会经过教室，能在门口交接吗？','好，我去确认课代表的时间','我已拿到作业，正在去教室','已经交给课代表，请核实'],
              ['需要哪种接口呢？','两端都是 Type-C','我有一根备用的，活动结束可以还我吗？','没问题，我们在活动台见','已经借给你了，试试能否充电','能用，谢谢！我用完就还给你'],
              ['我可以带，原来的地点人有点多','你想在哪里交接？','自习区入口可以吗？','可以，我等你过来','我已到入口，交给了值班同学','值班同学已代收，麻烦再确认一下']
            ][i-3]
            facts=[f'能帮我{thing}吗',*turns[:4],confirm,*turns[4:],result]
            for j,f in enumerate(facts):
                speaker=[a,peer,a,peer,a,'SYSTEM',peer,a if i==4 else peer,'SYSTEM'][j]
                when=start if not j else end if j==8 else start[:3]+str(int(start[3:])+2*j).zfill(2)
                add(speaker,f,when,f'样例 {j+1}',0 if j==0 else 1 if speaker==peer else 2)
            return dict(lines=lines,title=title,style=style,peer=peer,live=False)
        facts=[f'能帮我{thing}吗',['可以，我顺路','可以，晚一点行吗','抱歉，我现在走不开'][i],confirm,result]
        times=[start,start[:3]+str(int(start[3:])+1).zfill(2),start[:3]+str(int(start[3:])+2).zfill(2),end]
        for j,f in enumerate(facts):add(peer if j==1 else a,f,times[j],f'样例 {j+1}',j)
        return dict(lines=lines,title=title,style=style,peer=peer,live=False)
    check(oid is None or tid is None)
    def lookup(key):
        if not c.execute("SELECT 1 FROM sqlite_master WHERE name='conversations'").fetchone():return
        row=c.execute("SELECT body FROM conversations WHERE id=?",(key,)).fetchone()
        if row:return json.loads(row[0])
    if tid is not None:
        check(isinstance(tid,str) and re.fullmatch('[a-f0-9]{32}',tid))
        conv=lookup(tid)
        check(conv and conv.get('owner','S01')==a,'FORBIDDEN',403)
        oid=conv.get('oid')
    if oid is not None:
        oid=number(oid,1,2**63-1)
        o=c.execute('SELECT * FROM mutual_orders WHERE id=? AND requester_id=?',(oid,a)).fetchone()
        check(o,'FORBIDDEN',403)
        if conv is None:
            linked=lookup(o['client_order_id'])
            if linked and linked.get('oid')==oid:conv=linked
    peer=o['helper_id'] if o else conv['helper']
    title='带饭这件小事' if conv else '一场小互助'
    if conv:
        msgs=conv['messages']
        tid=conv['id']
        for m in msgs:
            k=m['kind']
            seq=m['seq']
            src=m['sender']
            payload=m['payload']
            at=m['at']
            ref='消息 '+str(seq)
            if k=='REQUEST':
                r=payload['round']
                ids=[x['seq'] for x in msgs if x['kind']=='REQUEST' and x['payload']['round']==r]
                if seq!=min(ids):continue
                add(src,f"第 {r} 轮，能请 {len(ids)} 位同学看看谁顺路吗",at,f'消息 {seq}–{max(ids)}',0)
            elif k=='COUNTER':
                proposed=payload['card']
                add(src,f"主人提议改为 {proposed['by']} 前到{proposed['place']}，{proposed['reward']/100:.2f} 积分",at,ref,1,'主人提议调整约定，等你确认')
            elif k in ('CONSENT','BUSY','DECLINE','ASK_OWNER','OFFER','CANCELLED','COMMIT','PASS'):
                facts={'CONSENT':'你同意我去问问，暂时不冻积分','BUSY':'我这会儿没空','DECLINE':'这次不方便帮忙',
                       'ASK_OWNER':'我先问问主人','OFFER':'主人同意按原约定带饭','CANCELLED':'你结束了邀请，没有约见',
                       'COMMIT':'你确认了这次交接和积分','PASS':'你没有接受这份提议'}
                add(src,facts[k],at,ref,1 if src!=a else 2)
    events=[]
    reviews=[]
    if o:
        events=rows(c,"SELECT * FROM a2a_messages WHERE order_id=? ORDER BY version",(oid,))
        for e in events:
            k=e['to_status']
            src=e['actor']
            names={'OPEN':'发起互助，积分已冻结','IN_PROGRESS':'我已接单，按约交接','DELIVERED_PENDING_CONFIRM':'我已送达，等主人核对',
                   'RELEASED':'主人确认收到，积分已放款','DISPUTED':'转交人工处理','SPLIT_DISPUTE':'已裁决，积分分别结算给双方',
                   'REFUNDED_DISPUTE':'裁决后积分已退回','RELEASED_DISPUTE':'裁决后积分已放款','REFUNDED_CANCELLED':'邀请已取消，积分已退回',
                   'REFUNDED_TIMEOUT':'无人接单，积分超时退回'}
            add(src,names[k],e['created_at'],f"账本 v{e['version']}",3 if k.startswith(('RE','SPLIT')) else 2)
        reviews=rows(c,"SELECT * FROM reviews WHERE order_id=? ORDER BY created_at,rowid",(oid,))
        for i,x in enumerate(reviews):
            add(x['reviewer_id'],f"主人给了对方 {x['stars']} 星",x['created_at'],f'互评 {i+1}',3,'主人已提交评价')
    return dict(lines=lines,title=title,style=style,peer=peer,order=oid,task=tid,live=True,highlights=highlights(style,conv,o,events,len(reviews)))

