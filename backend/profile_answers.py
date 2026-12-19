"""Local read-only answers from the owner's saved, editable profile."""
import re
from backend.privacy import FIELDS,VALUES,SECRET,scope,withheld,allowed,normalize

TOPICS={
 'hobby':'兴趣|爱好|喜欢做什么|喜欢干什么|喜欢什么运动|喜欢什么球|喜欢打什么|平时喜欢什么|喜欢哪些运动|喜欢玩什么|喜欢干嘛',
 'taste':'口味|饮食|吃辣|喜欢吃|爱吃|忌口|偏好吃|能吃辣|吃什么|喜欢什么味',
 'skill':'可帮事项|能帮什么|可以帮什么|擅长|能做哪些互助',
 'club':'社团|社群',
 'style':'沟通|聊天方式|交流方式|怎么聊天',
 'name':'昵称|怎么称呼|豚豚叫',
}
def answer_profile(p,text,nickname,prior=None):
    t=normalize(text)
    if re.search(SECRET,t) or re.search('修改|更改|改成|改为|换成|换为|设为|设置成|更新为|设置为|变成|撤销|取消|只让|拉黑|先问我|不许|别说|不要|禁谈|帮我带|帮我买|带份|帮我送|帮我点|我要吃|想吃',t):return
    all_fields=t in ('我的资料','我的个人资料','我的虚拟资料','我的授权资料','我设置了什么','我的资料有哪些','我设置了哪些信息','我有哪些资料','我有哪些信息','我的个人信息','关于我你知道什么','你知道我什么','你记得我的哪些信息','我的信息','介绍一下我','我的偏好','我的喜好','我的资料和权限','我的资料是什么','我喜欢什么')
    all_fields=all_fields or bool(re.fullmatch(r'(?:请|帮我|让我|请帮我)?(?:看看|看一下|查询|查看|告诉我|列出|读一下|说说|回顾一下)?(?:我|我的)?(?:在)?(?:授权中心|个人主页|资料卡|档案)(?:里|中|里面)?(?:我)?(?:保存|设置|记录|填|填写)?(?:了|的)?(?:有哪些|有些什么|有什么|什么|哪些|都有哪些|全部|所有)?(?:信息|资料|个人资料|内容|项目|偏好|可以说的|信息可以说)?(?:呢|吗)?',t))
    if re.fullmatch('(?:我的?)?(?:喜欢|爱)(?:打|玩)?(?:羽毛球|摄影|阅读|绘画|音乐|跑步)(?:吗|嘛)',t):t='我的兴趣爱好是什么'
    ids=re.findall(r'S\d{2}',t)
    keys=[k for k,pattern in TOPICS.items() if re.search(pattern,t)]
    if not keys and isinstance(prior,str) and prior in TOPICS and re.fullmatch(r'(?:那|那么)?(?:S\d{2}|谁|别人|其他人|其他同学)(?:可以|能|可不可以)?(?:问|看到|知道|看|听|问到)?(?:这个|这项)?(?:呢|吗)?',t):
        keys=[prior]
    elif not keys and not all_fields and re.fullmatch('(?:那|那么)?(?:这个|这项|它)?(?:可以|能)(?:对别人|对外)?(?:公开|分享|说|透露)(?:吗|呢)',t) and isinstance(prior,str) and prior in TOPICS:keys=[prior]
    elif not all_fields:
        if not keys:return
        if not (re.search('什么|哪|谁|吗$|呢$|如何|怎么|能否|可不可以|是不是|有没有|能不能|你记得|告诉我|查一下|查看|看看|允许谁',t) or re.fullmatch(r'(?:我的?|那)?(?:兴趣爱好|兴趣|爱好|口味|饮食口味|偏好|社团|沟通偏好|可帮事项|昵称|社团方向|豚豚昵称)',t)):return
        if re.search('给我推荐|为什么|怎么改|怎么设|帮我写|如何设|如何改|公开给|不要|关闭|开启|禁止|隐藏',t):return
    if all_fields:keys=['name',*VALUES]
    if not keys:return
    if any(i=='S01' or not 2<=int(i[1:])<=20 for i in ids):return {'reply':'可核对 S02 到 S20 的访问范围。','source':'privacy'}
    rows=[]
    for k in keys:
        value=nickname if k=='name' else p['values'][k]
        if ids:
            status='，'.join(u+('暂时不能申请' if not allowed(p,k,u) or withheld(p,k) else '每次都得先问你' if k in p['askfirst'] else '可以直接问') for u in dict.fromkeys(ids))
        elif withheld(p,k) and p[k]:status='已被禁谈规则拦截'
        elif not p[k]:status='不能说'
        else:status=scope(p,k)+'，已拉黑者除外'
        rows.append(f"{FIELDS[k]}是{value}。{status}。")
    msg='按你已保存的第 '+str(p['version'])+' 版资料，'+'\n'.join(rows)
    if all_fields:
        msg+='\n'+ '。'.join(FIELDS[k]+('不接受申请' if withheld(p,k) else '需逐次问你') for k in ('building','meet','points'))+'。'
        msg+=f"每人每分钟最多 {p['rate']} 次。已拉黑 {len(p['blocked'])} 人，禁谈 {len(p['deny'])} 个话题。"
    if p['draft']:msg+=' 还有待确认的修改，尚未生效。'
    return dict(source='profile',reply=msg,link='/order-12',profileTopic=keys[0] if len(keys)==1 else None)

