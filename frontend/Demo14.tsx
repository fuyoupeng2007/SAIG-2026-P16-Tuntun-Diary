import {useState} from 'react'
import {api,Table,useTask,type Data} from './common'
import {Stage,Lead,Stat,useLive,useSaved} from './Stage'
import {rules,Evidence14} from './CreditProof'
import {verifyMembers} from './recompute'
import './demo14.css'
const ids=['S01','S02']
function Explain({x}:{x:Data}){
 return <div className="formula14"><small>先用原始整数计算，最后四舍五入到两位</small>
 <h2>70 × {x.count?'('+x.done+' / '+x.count+')':'0.8'} ＋ 6 × {x.votes?'('+x.stars+' / '+x.votes+')':'4'} = {x.score.toFixed(2)}</h2>
 <p>帮助方完成 {x.done} / {x.count} 单。以两种身份收到 {x.stars} 星，共 {x.votes} 次评价。排除 {x.skipped} 笔待复核记录。</p></div>
}
export default function Demo14(){
 const {data,refresh,hint,offline}=useLive('credit')
 const {busy,msg,run}=useTask()
 const [step,go]=useSaved('14.step',0),[id,who]=useSaved('14.who','S02')
 const [base,keep]=useSaved<Data>('14.initial',{})
 const [category,pick]=useSaved('14.type',0),[ratings,change]=useState<Data>({S01:5,S02:4})
 const [trial,test]=useState<Data>(),[filter,find]=useState(''),[selection,choose]=useState('')
 if(!data)return hint||<section>正在载入互助记录…</section>
 const items:Data[]=data.items,members:Data[]=data.members,x=members.find(m=>m.id===id)!
 const item=items.find(v=>v.id==='M222')!
 const flags=items.filter(v=>v.flags.length)
 const complete=items.filter(v=>v.done).length
 const total=Object.keys(item.stars).length
 const lock=busy||offline
 const open=(n:number)=>{go(n);test(undefined)}
 const select=(n:number)=>{pick(n);choose('');test(undefined)}
 const vote=(a:string)=>run(async()=>{
  if(!Object.keys(base).length)keep(Object.fromEntries(members.filter(m=>ids.includes(m.id)).map(m=>[m.id,m.score])))
  await api('lab/credit',a,{stars:ratings[a]})
  await refresh();who(a==='S01'?'S02':'S01')
 })
 const evidence=rules[category],kind=evidence.kind
 const triggers=flags.filter(v=>v.flags.includes(kind))
 const selected=triggers.find(t=>t.id===selection)||triggers[0]
 const group=selected.evidence[kind].map((k:string)=>items.find(x=>x.id===k)!)
 const simulate=(offset=0,rating=5)=>run(async()=>{
  test(await api('lab/credit','S01',{cmd:'trial',kind,order:selected.id,span:evidence.span+offset,rating}))
 })
 const verification=verifyMembers(data)
 const checked=verification.filter((v:Data)=>v.ok).length
 const local=verification.find((v:Data)=>v.id===id).result
 const visible=items.filter(v=>(v.id+' '+v.r+' '+v.h).toUpperCase().includes(filter.toUpperCase().trim()))
 const tabs=<div className="row gap">{rules.map((r,i)=><button className={category===i?'on':''} key={r.kind} disabled={busy} onClick={()=>select(i)}>{r.kind}</button>)}</div>
 const selectActor=<label className="row">复算对象<select aria-label="复算对象" value={id} onChange={e=>who(e.target.value)}>{members.map(m=><option key={m.id}>{m.id}</option>)}</select></label>
 return <Stage code="14" step={step} onSelect={open}>
 <div className="credit14">{hint}{msg}
 <div className="stage-metrics">
 <Stat name="模拟记录" value={items.filter(v=>v.id.startsWith('M')).length+' 单'} note={'另有本机结单 '+items.filter(v=>v.id.startsWith('#')).length+' 笔'}/>
 <Stat name="待复核" value={flags.length+' 单'} note="不计入分子和分母"/>
 <Stat name="M222 双向评价" value={total+' / 2'} note="每人每单一次"/>
 <Stat name="独立复算一致" value={checked+' / '+members.length} note="按逐单记录核对"/>
 </div>
 {step===0&&<div className="stage-pair"><section>
 <Lead tag="公开计分方法　/　仅用于同学互助" title="完成了几单，收到了多少星？"><p>信用分 = 70 × 履约率 + 6 × 收到的平均星数。没有帮助记录时用 0.8，没有评价时用 4，初始分 80。</p></Lead>
 <div className="row gap">{selectActor}</div><Explain x={x}/>
 <div className="ratio14"><div style={{width:70*x.rate+'%'}}/><div style={{width:6*x.avg+'%'}}/></div>
 <div className="between"><p>履约贡献 {(70*x.rate).toFixed(2)} 分</p><p>评价贡献 {(6*x.avg).toFixed(2)} 分</p></div>
 <div className="callout">只有有帮助方的结单参与。获得部分或全部积分算履约，全退算未履约。异常只提示复核，不给人定性。</div>
 <button className="primary" onClick={()=>open(1)}>给 M222 双向评价 →</button></section>
 <section><div className="between"><h3>记录检索</h3><small>共 {items.length} 笔　/　已履约 {complete}</small></div>
 <input aria-label="筛选单号或编号" className="gap" placeholder="输入 M222 或 S02" value={filter} onChange={e=>find(e.target.value)}/>
 <div className="data14 gap"><Table head="单号 发起与帮助 结果 复核" rows={visible.map(v=>[v.id,v.r+' → '+v.h,v.done?'履约':'未履约',v.flags.length?<button onClick={()=>{select(rules.findIndex(r=>r.kind===v.flags[0]));choose(v.id);open(3)}}>{v.flags[0]}</button>:'—'])}/></div></section></div>}
 {step===1&&<div className="stage-pair"><section>
 <Lead tag="M222　/　S01 发起，S02 帮助" title="双方各自评一次"><p>这笔虚拟互助已经完成。请选择 1 到 5 星，再分别提交。提交后本次演练不能改评。</p></Lead>
 {ids.map((s,i)=><div key={s} className="voter14"><div className="between"><h3>{s} 评价 {ids[1-i]}</h3><small>{i?'帮助方':'发起方'}</small></div>
 <div className="row gap"><div className="row stars14">{[1,2,3,4,5].map(n=><button aria-label={s+' 选择 '+n+' 星'} key={n} disabled={!!item.stars[s]||lock} className={n<=(item.stars[s]||ratings[s])?'lit':''} onClick={()=>change({...ratings,[s]:n})}>★</button>)}</div>
 {item.stars[s]?<span className="badge">已评 {item.stars[s]} 星</span>:<button className="primary" disabled={lock} onClick={()=>vote(s)}>{s} 提交 {ratings[s]} 星</button>}</div></div>)}
 <div className="row gap"><button onClick={()=>open(0)}>看原始单据</button><button className="primary" onClick={()=>open(2)}>独立复算 →</button></div></section>
 <section><h3>互评前后</h3><p>只影响收到评价的一方。自评和重复评价不计入。</p>{members.slice(0,2).map(m=><div key={m.id} className="box"><div className="between"><b>{m.id}　信用变化</b><h2>{(base[m.id]??m.score).toFixed(2)} → {m.score.toFixed(2)}</h2></div><p>共收到 {m.votes} 份评价 · 均星 {m.avg.toFixed(2)}</p></div>)}
 <p className="gap">打开复算页，可核对每一笔计入的星数和分母。</p></section></div>}
 {step===2&&<div className="stage-pair"><section><Lead tag="浏览器独立复算" title={checked+' 位同学与后端结果一致'}><p>从订单逐项重算，排除复核单。履约只累计帮助方记录，星数统计本人收到的双向评价。</p></Lead>
 <div className="row gap">{selectActor}<button onClick={()=>run(async()=>{await refresh()})}>重新核算</button></div>
 <Explain x={local}/><div className="roundlist">{[['履约单数',local.done+' / '+local.count],['收到星数',local.stars+' / '+local.votes],['后端结果',x.score.toFixed(2)],['逐单重算',local.score.toFixed(2)]].map(([t,v])=><div className="between" key={t}><b>{t}</b><strong>{v}</strong></div>)}</div>
 <button className="primary gap" onClick={()=>open(3)}>核查三类异常 →</button></section>
 <section><h3>{id} 计入的互助单</h3><p>未收到评价不计入星级平均。分数只在互助内使用。</p>
 <div className="data14 tall gap"><Table head="订单 身份 是否履约 收到星数" rows={local.rows.map((r:Data)=>[r.order,r.helper?'帮助方':'发起方',r.helper?(r.done?'是':'否'):'不计',r.incoming||'—'])}/></div></section></div>}
 {step>=3&&<div className="stage-pair">
 <section><Lead tag={step===3?'风险提示　/　需要人工复核':'证据副本　/　不改原单'} title={step===3?'这些单为什么暂不计分？':'时间只差一秒，结果会变吗？'}><p>仅核对已履约单据。各窗口都包含端点。同秒按录入顺序计算。</p></Lead>{tabs}
 <div className="callout">{evidence.intro}</div>
 {step===3?<><p>共有 {triggers.length} 笔命中当前规则。点击订单核对关联方向和时间。</p>
 <div className="roundlist">{triggers.map(v=><button key={v.id} className={'between '+(v.id===selected.id?'on':'')} onClick={()=>choose(v.id)}><b>{v.id}　{v.r} → {v.h}</b><span>关联 {v.evidence[kind].length} 笔</span></button>)}</div>
 <button className="primary gap" onClick={()=>open(4)}>试一下时间边界 →</button></>:<>
 <p>只复制右侧关联单，保持方向不变，重新均匀分配时间。可以再把五星闭环的最后一笔换成四星。</p>
 <div className="row gap"><button disabled={lock} onClick={()=>simulate()}>{'恰好 '+evidence.label}</button><button disabled={lock} onClick={()=>simulate(1)}>晚一秒</button>{category===2&&<button disabled={lock} onClick={()=>simulate(0,4)}>末笔改四星</button>}</div>
 {trial&&<div className="box" role="status"><h3>{trial.span} 秒 · 命中 {trial.marked.length} 笔</h3><p>{trial.marked.length?'暂时排除 '+trial.marked.join('、'):'当前副本未触发这条规则。'} 原始单据及信用分不变。</p></div>}
 <div className="row gap"><button onClick={()=>test(undefined)}>查看原始证据</button><button onClick={()=>open(2)}>回到复算</button><a className="btn" href="/order-15">查看匹配应用 ↗</a></div></>}
 </section>
 <section><div className="between"><h3>{kind}　/　{selected.id}</h3><span className="badge">{trial?'独立试算':'原始证据'}</span></div>
 <Evidence14 kind={kind} rows={trial?.group||group}/>
 </section></div>}
 </div></Stage>
}

