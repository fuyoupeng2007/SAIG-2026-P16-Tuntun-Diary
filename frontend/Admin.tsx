import {useState} from 'react'
import {api,space,me,money,Table,useTask,type Data} from './common'
import {Graph,state} from './LedgerGraph'
import {useLive} from './Stage'
import {ThemeToggle,DemoGuideButton} from './theme'
import {download} from './wire'
const actor='DEMO_ADMIN'
const reason:Data={CHECK:'双方需核对',MISSING:'未收到',MISMATCH:'内容不符',DELAY:'未按时送达'}
const labels:Data={WAIT:'保持冻结',REFUND:'全额退回',SPLIT:'按比例分账',RELEASE:'全部放款'}
const at=(t:number)=>new Date(t*1000).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})
export function AdminLink({room=space,order}:{room?:string,order?:number}){
 if(me!=='S01')return null
 return <a className="btn" target="_blank" rel="noreferrer" href={'/admin'+(order?'?order='+order:'')+(room?'#practice='+room:'')}>打开管理端 ↗</a>
}
function Decision({order:o,sync,disabled}:{order:Data,sync:()=>Promise<any>,disabled:boolean}){
 const [finding,find]=useState('NONE'),[basis,set]=useState(''),[decision,pick]=useState(''),[percent,adjust]=useState('50')
 const {run,msg,busy}=useTask()
 const advice=o.options[finding]
 const paid=decision==='SPLIT'?Math.floor(o.reward*Number(percent)/100):decision==='RELEASE'?o.reward:0
 const invalid=decision==='SPLIT'&&(!Number.isInteger(Number(percent))||paid<1||paid>=o.reward)
 return <section><h2>结算豚豚的建议</h2><p>本机规则智能体只读取本单事件和你的核实结果。不会读取私聊或自行决定积分去向。</p>
 <div className="box">{advice.evidence} {advice.question}</div>
 <label className="gap">人工核实结果<select value={finding} onChange={e=>{find(e.target.value);pick('');set('')}}>{Object.entries(o.options).map(([k,v]:any)=><option key={k} value={k}>{v.finding}</option>)}</select></label>
 <p role="status" className="box"><b>建议{labels[advice.suggestion]}</b>　{advice.reason}</p>
 {finding!=='NONE'&&<><label>裁决依据<select value={basis} onChange={e=>set(e.target.value)}><option value="">请选择已核对的依据</option>{['双方确认','交付凭据','双方协商','核对改约记录'].map(k=><option key={k}>{k}</option>)}</select></label>
 <div className="row gap">{['REFUND','SPLIT','RELEASE'].map(k=><button key={k} className={decision===k?'on':''} onClick={()=>pick(k)}>{labels[k]}</button>)}</div>
 {decision==='SPLIT'&&<label className="gap">帮助方比例（1 至 99%）<input type="number" min="1" max="99" value={percent} onChange={e=>adjust(e.target.value)}/></label>}
 {decision&&<div className="box">{invalid?'请填写有效整数比例，双方至少各得 0.01 分':<><b>{o.helper_id} 获得 {money(paid)}　·　{o.requester_id} 退回 {money(o.reward-paid)}</b><p>确认后立即结清，本单不能再次裁决。{decision!==advice.suggestion?'当前选择与建议不同，请再次核对。':''}</p></>}
 <button className="primary" disabled={invalid||!basis||busy||disabled} onClick={()=>run(async()=>{
 await api('orders/'+o.id+'/resolve',actor,{version:o.version,decision_code:decision,helper_bps:Number(percent)*100,finding,basis,confirmed:true})
 await sync()
 })}>确认裁决并结算</button></div>}</>}{msg}</section>
}
export function Risks({items,refresh}:{items:Data[],refresh?:()=>Promise<any>}){
 const [filter,choose]=useState('全部记录'),[search,edit]=useState('')
 const {run,busy,msg}=useTask()
 const filtered=items.filter(x=>(filter==='全部记录'||x.kind===filter||x.outcome===filter)&&(!search||x.proof.some((p:Data)=>[p.id,p.r,p.h].includes(search.trim().toUpperCase()))))
 return <section className="gap"><div className="between"><h2>刷分风险与违规记录</h2><button onClick={()=>download('risk-log',filtered)}>导出筛选记录</button></div>
 <p>刷分是用重复或串通互助来抬高信用。以下是规则命中的订单，需人工核实。复核结论单独存档，评分始终按公开公式排除命中单。</p>
 <div className="row gap"><select aria-label="筛选风险记录" value={filter} onChange={e=>choose(e.target.value)}>{['全部记录','重复配对','密集发单','五星闭环','待复核','确认违规','未认定违规'].map(k=><option key={k}>{k}</option>)}</select><input placeholder="查单号或同学，如 S03" value={search} onChange={e=>edit(e.target.value)}/><b>{filtered.length} 条</b></div>{msg}
 {filtered.map(x=><details key={x.kind+x.oid} className="box"><summary>{x.oid}　{x.kind}　·　{x.outcome}</summary>
 <p>首次记录 {at(x.seen)}　{x.checked?'本机管理员复核于 '+at(x.checked):'等待管理员核查'}</p>
 <Table head="证据单号 发起→帮助 结单时间 发起方给星" rows={x.proof.map((v:Data)=>[v.id,v.r+' → '+v.h,at(v.t),v.stars[v.r]||'未评'])}/>
 {refresh&&x.outcome==='待复核'&&<div className="row gap">{['确认违规','未认定违规'].map(outcome=><button key={outcome} disabled={busy} onClick={()=>run(async()=>{
 await api('lab/risk-review',actor,{oid:x.oid,kind:x.kind,outcome});await refresh();return x.oid+' 复核已存档'
 })}>{outcome}</button>)}</div>}</details>)}</section>
}
export default function Admin(){
 const {data:s,refresh,hint,offline}=useLive('admin/queue',1800,actor)
 const [id,pick]=useState(Number(new URLSearchParams(location.search).get('order'))),[filter,choose]=useState(id?'全部订单':'待处理')
 if(!s)return hint||<main>正在核对本机流水…</main>
 const pending=s.orders.filter((x:Data)=>x.status==='DISPUTED')
 const options=filter==='待处理'?pending:filter==='已裁决'?s.orders.filter((x:Data)=>x.decision_code):s.orders
 const o=s.orders.find((x:Data)=>x.id===id)||options[0]
 const events=s.events.filter((x:Data)=>x.order_id===o?.id),legs=s.legs.filter((x:Data)=>x.order_id===o?.id)
 const ruling=s.decisions[o?.id],net=legs.reduce((n:number,x:Data)=>n+x.delta,0)
 const disabled=offline||!s.audit.balanced||!s.audit.per_order||!s.audit.replay||net!==0
 return <><header><div className="admin-bar"><strong>豚豚互助　/　管理端</strong><div className="header-tools"><span className="muted" style={{color:'#bee7d7',fontSize:13}}>{space?'独立演练':'常规沙盒'}</span><DemoGuideButton/><ThemeToggle/></div></div></header>
 <main>{hint}<div className="heading"><h1>担保结算与复核</h1><button onClick={refresh}>刷新队列</button></div>
 <div className="strip"><div>待处理争议<b>{pending.length}</b></div><div>冻结池<b>{money(s.audit.pool)}</b></div><div>总积分<b>{money(s.audit.total)}</b></div><strong>{disabled?'暂停裁决，请检查连接和账本':'逐单平衡 · 重放一致'}</strong></div>
 <div className="row gap">{['待处理','全部订单','已裁决','信用复核'].map(t=><button key={t} className={filter===t?'on':''} onClick={()=>{choose(t);pick(0)}}>{t}</button>)}</div>
 {filter==='信用复核'?<Risks items={s.risks} refresh={refresh}/>:<>
 <div className="row gap">{options.map((x:Data)=><button key={x.id} className={x.id===o?.id?'on':''} onClick={()=>pick(x.id)}>#{x.id}　{x.requester_id} → {x.helper_id||'待接'}　{state[x.status]}</button>)}</div>
 {!o?<section className="gap"><h2>当前队列为空</h2><p>S01 或 S03 在「我的豚豚」申请人工核查后，对应订单会自动出现在这里。选择「全部订单」跟踪冻结、放款与退回。</p></section>:
 <div className="two gap"><section><div className="between"><h2>#{o.id}　{state[o.status]}</h2><b>{money(o.reward)} 积分</b></div>
 <p>{o.requester_id} 发起　→　{o.helper_id||'等待接单'}　{reason[o.dispute_code]}</p>
 <Graph events={events}/><Table head="时间 操作者 状态" rows={events.map((x:Data)=>[at(x.created_at),x.actor,state[x.to_status]])}/>
 </section><div className="stack">
 {o.status==='DISPUTED'&&<Decision key={o.id} order={o} disabled={disabled} sync={async()=>{pick(o.id);choose('已裁决');await refresh()}}/>}
 <section><div className="between"><h2>账目流水</h2><button onClick={()=>download('settlement-'+o.id,{order:o,events,legs,ruling,net,unit:'0.01 积分'})}>导出本单</button></div>
 {ruling&&<div className="box">管理员核实　{ruling.advice.finding} · {ruling.basis}<p>豚豚建议{labels[ruling.advice.suggestion]}　人工决定{labels[ruling.decision]}</p></div>}
 <p>{o.helper_amount==null?'本单仍冻结 '+money(o.reward):'放款 '+money(o.helper_amount)+' · 退回 '+money(o.requester_refund)}　净额 {money(net)}</p>
 <Table head="版本 账户 栏位 变动" rows={legs.map((x:Data)=>[x.version,x.student_id,x.bucket==='available'?'可用':'冻结',money(x.delta)])}/></section></div></div>}</>}</main></>
}
