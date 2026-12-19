import {Risks,AdminLink} from './Admin'
import {me} from './common'
import {useState,useEffect} from 'react'
import {api,useTask,Table,type Data} from './common'
const flags=['重复配对','密集发单','五星闭环']
const guide:Data={
 '重复配对':'同一对同学在 7 天内完成第 4 笔及以后的互助，方向互换也计入。下方显示最近 4 笔。',
 '密集发单':'同一发起人的第 4 笔及以后，落在 10 分钟窗口内。下方显示命中的连续 4 笔。',
 '五星闭环':'三人在 24 小时内分别给下一位帮助方五星。按发起人到帮助方的方向连成一圈，三笔都标记。'}
const moment=(t:number)=>new Date(t*1000).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})
function Proof({items,order,kind}:{items:Data[],order:Data,kind:string}){
 const proofs=order.evidence[kind].map((id:string)=>items.find(x=>x.id===id))
 return <div className="box"><div className="between"><h3>{order.id}　{kind}</h3><span className="badge">暂不计入评分</span></div>
 <p>{guide[kind]}</p>
 <div className="row gap">{proofs.map((v:Data)=><div className="grow" key={v.id}><small>{v.id}</small><h3>{v.r} → {v.h}</h3><p>{moment(v.t)}</p><p>发起方给分　{v.stars[v.r]?v.stars[v.r]+' ★':'未评'}</p></div>)}</div></div>
}
export default function Credit({panelQuery}:{panelQuery?:URLSearchParams}={}){
 const query=panelQuery||new URLSearchParams(location.search)
 const [s,set]=useState<Data>(),[who,pick]=useState(query.get('member')||(query.has('order')?'':'S02')),[filter,choose]=useState(query.has('order')?'本机订单':'全部')
 const [id,select]=useState(query.has('order')?'#'+query.get('order'):'M222'),[inspect,detail]=useState('')
 const {run,busy,msg}=useTask()
 const load=(a=me,score?:number,order=id)=>run(async()=>{
   if(score&&order.startsWith('#'))await api('orders/'+order.slice(1)+'/reviews',a,{stars:score})
   set(score&&order==='M222'?await api('lab/credit',a,{stars:score}):await api('credit'))
 })
 useEffect(()=>{load()},[])
 if(!s)return msg||<>正在复算互助记录…</>
 const items:Data[]=s.items
 const list=items.filter((v:Data)=>v.done&&(v.id==='M222'||v.id.startsWith('#')))
 const o=list.find((v:Data)=>v.id===id)||list.find((v:Data)=>v.id==='M222')!
 const x=s.members.find((e:Data)=>e.id===who)||s.members.find((e:Data)=>e.id===o.h)||s.members[0]
 const visible=items.filter(v=>filter==='全部'||(filter==='本机订单'?v.id.startsWith('#'):filter==='本人相关'?[v.r,v.h].includes(x.id):v.flags.includes(filter)))
 const proof=visible.find(v=>v.id===inspect)||(flags.includes(filter)?visible[0]:null)
 return <><div className="strip"><div><small>仅限互助场景</small><h3>222 笔模拟订单 + {items.length-222} 笔本机结单</h3></div>{flags.map(k=><div key={k}>{k}<b>{items.filter(e=>e.flags.includes(k)).length}</b></div>)}<button onClick={()=>load()} disabled={busy}>重新核算</button></div>
 <div className="two"><section><div className="between"><h2>完成后互评</h2><select aria-label="评价订单" value={o.id} onChange={e=>{select(e.target.value);pick('')}}>{list.map((v:Data)=><option key={v.id}>{v.id}</option>)}</select></div>
 {o.id!==id&&<p role="status">指定单未结算或不可评价，以下为 M222 独立样例。</p>}
 {[o.r,o.h].map((a,i)=><div className="box between" key={a}><b>{a} 评 {i?o.r:o.h}</b>{o.stars[a]?<span className="badge">已评 {o.stars[a]} 星</span>:<div className="row">{[1,2,3,4,5].map(n=><button key={n} disabled={busy} aria-label={a+' 评 '+n+' 星'} onClick={()=>{pick(i?o.r:o.h);load(a,n,o.id)}}>{n}★</button>)}</div>}</div>)}{msg}
 <div className="between gap"><p>双方各评一次。M222 为样例，# 开头为本机结单。</p>{o.id.startsWith('#')&&<a className="btn" href={'/order-13?order='+o.id.slice(1)}>核对账本</a>}</div></section>
 <section><div className="between"><h2>我的互助信用</h2><select aria-label="查看虚拟身份" value={x.id} onChange={e=>pick(e.target.value)}>{s.members.map((m:Data)=><option key={m.id}>{m.id}</option>)}</select></div>
 <div className="between">{[['信用分',x.score.toFixed(2)],['履约率',(x.rate*100).toFixed(1)+'%'],['收到均星',x.avg.toFixed(2)]].map(([k,v])=><div key={k}><p>{k}</p><b className="big">{v}</b></div>)}</div>
 <div className="box">70 × {x.count?x.done+'/'+x.count:'0.8'} + 6 × {x.votes?x.stars+'/'+x.votes:'4'} = <strong>{x.score.toFixed(2)}</strong></div><p className="gap">帮助方履约 {x.done} / {x.count}，两种身份共收到 {x.votes} 评。已排除 {x.skipped} 单。</p></section></div>
 <section className="gap"><h2>公开规则 · 疑似异常交人工复核</h2><p>7 天同一对第 4 单起　 /　 10 分钟同一发起人第 4 单起　 /　 24 小时三人沿环给帮助方五星</p>
 <details className="gap" open><summary>展开完整计分口径</summary>
 <h3>信用分满分 100 分，履约占 70 分，收到的评价占 30 分。</h3>
 <div className="two gap"><div className="box"><b>履约贡献　{(70*x.rate).toFixed(2)} / 70</b><p>{x.id} 帮助他人完成 {x.done} 单，计入 {x.count} 单。仅发起求助不改变履约率。部分放款算履约，整单退回算未履约。</p></div>
 <div className="box"><b>评价贡献　{(6*x.avg).toFixed(2)} / 30</b><p>两种身份收到 {x.votes} 条评分，共 {x.stars} 星。每多一颗平均星增加 6 分。未给星不算零分，自己发出的评价不算自己的分。</p></div></div>
 <p>例如，完成 8 / 10 单，收到 5、4、3 星，得 70 × 0.8 + 6 × 4 = 80 分。没有任何历史时也从 80 分开始。分项仅用于展示，合计使用原始比值。</p>
 <h3 className="gap">哪些行为可能是在刷分？</h3>
 {flags.map(k=><p key={k}><b>{k}　</b>{guide[k]}</p>)}<p className="box">仅统计有帮助方的结单。帮助方获得积分算履约，全退算未履约；未接、进行中和未裁决的单不参与。没有历史时履约率用 0.8，均星用 4。信用分 = 70 × 履约率 + 6 × 收到的平均星级，最后四舍五入到两位。同秒按单号，窗口含端点。异常单不计入履约或星级，筛查只提示。不公开排名，不与其他场景共享。</p></details>
 <div className="row my-4">{['全部','本人相关','本机订单',...flags].map(k=><button key={k} className={filter===k?'on':''} onClick={()=>{choose(k);detail('')}}>{k}</button>)}<p>{visible.length} 条</p></div>
 {proof&&<div className="mb-4">{proof.flags.filter((k:string)=>!flags.includes(filter)||k===filter).map((k:string)=><Proof items={items} key={k} order={proof} kind={k}/>)}</div>}
 <div style={{maxHeight:345,overflow:'auto'}}><Table head="单号 发起→帮助 北京时间 结果 收到星级（帮助／发起） 复核依据" rows={visible.map(e=>[e.id,e.r+' → '+e.h,moment(e.t),e.done?'履约':'未履约',(e.stars[e.r]||'—')+' / '+(e.stars[e.h]||'—'),e.flags.length?<button aria-label={'查看依据 '+e.id} onClick={()=>detail(e.id)}>{e.flags.join('、')}　↗</button>:'—'])}/></div></section>
 <Risks items={s.risks||[]}/><div className="row gap"><AdminLink/><p>管理员可核对证据并记录结论。点击重新核算查看最新状态。</p></div></>
}
