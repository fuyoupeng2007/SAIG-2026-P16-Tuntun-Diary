import {AdminLink} from './Admin'
import {me,localKey,receiving} from './common'
import {useState,useEffect,useRef} from 'react'
import {api,money,cents,Table,uid,useTask,type Data} from './common'

import {Graph,state} from './LedgerGraph'
import Demo13 from './Demo13'
const reasons:Data={CHECK:'双方需核对',MISSING:'尚未收到',MISMATCH:'内容不符',DELAY:'未按时送达'}
const fmt=(n:number)=>new Date(n*1000).toLocaleTimeString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})
const admin='DEMO_ADMIN'
export default function Settlement({panelQuery}:{panelQuery?:URLSearchParams}={}){
 const key=localKey('settlement.sandbox')
 const query=panelQuery||new URLSearchParams(location.search)
 const [room,setRoom]=useState(()=>sessionStorage.getItem(key)||'')
 const [trial,open]=useState(()=>query.get('sandbox')==='1'||(!query.has('order')&&sessionStorage.getItem(key+'.view')==='trial'))
 const [error,warn]=useState(''),[busy,wait]=useState(false)
 const creating=useRef(false)
 async function start(){
  if(creating.current)return
  creating.current=true;wait(true);warn('')
  try{
   const {space}=await api('practice','S01',{},'new')
   if(!/^[a-f0-9]{32}$/.test(space))throw Error('未取得独立沙盒')
   sessionStorage.setItem(key,space);setRoom(space)
  }catch(e:any){warn(e.message)}
  finally{creating.current=false;wait(false)}
 }
 useEffect(()=>{if(trial&&!room)start()},[trial,room])
 function switchView(active:boolean){
  sessionStorage.setItem(key+'.view',active?'trial':'ledger')
  if(!panelQuery){
   const u=new URL(location.href)
   if(active)u.searchParams.set('sandbox','1')
   else u.searchParams.delete('sandbox')
   history.replaceState(history.state,'',u)
  }
  warn('');open(active);window.scrollTo(0,0)
 }
 return <div className="settlement-view">
 <section className="between trial-choice">
 <div><h2>{trial?'三单沙盒':'体验担保结算'}</h2>
 <p>{trial?'独立账本 · 20 位虚拟同学各 200 积分 · 演练不影响我的订单':'先冻结发起方积分，确认收到后放给帮助方。未接超时会退回，争议期间继续冻结，交管理员核实。'}</p></div>
 <div className="row">{(!trial||room)&&<AdminLink room={trial?room:undefined}/>}{trial?<><button onClick={()=>switchView(false)}>返回我的账本</button><button disabled={busy} onClick={start}>重新演练</button></>:<button className="primary" onClick={()=>switchView(true)}>{room?'继续三单沙盒':'进入三单沙盒'}</button>}</div>
 </section>
 {error&&<div role="alert" className="note">{error}，请重新演练。</div>}
 {trial?(room?<Demo13 key={room} sandbox={room}/>:busy&&<section>正在创建独立账本…</section>):<Ledger panelQuery={panelQuery}/>}
 </div>
}

function Ledger({panelQuery}:{panelQuery?:URLSearchParams}={}){
 const [s,set]=useState<Data>(),[id,pick]=useState(()=>{const query=panelQuery||new URLSearchParams(location.search);return query.has('order')?(Number(query.get('order'))||-1):0}),[tab,view]=useState(0)
 const [actor,role]=useState(me),[amount,edit]=useState('12.00'),[ttl,delay]=useState('600')
 const [why,reason]=useState('CHECK'),[focus,only]=useState(false),[offline,lost]=useState(false)
 const {run,busy,msg}=useTask(),counter=useRef(0)
 async function refresh(){
  const token=++counter.current
  try{const data=await api('snapshot');if(counter.current===token){set(data);lost(false)}}catch{lost(true)}
 }
 useEffect(()=>{refresh();const t=setInterval(()=>{if(!document.hidden)refresh()},1000);return()=>clearInterval(t)},[])
 if(!s)return <section>{offline?'无法读取账本，请检查本机服务。':'正在核账…'}</section>
 const {orders,events,legs,wallets,audit:a}=s,o=id?orders.find((r:Data)=>r.id===id):orders[0]
 const wallet=(v:string)=>wallets.find((r:Data)=>r.student_id===v)
 const w=wallet(actor),e=events.filter((r:Data)=>r.order_id===o?.id),part=legs.filter((r:Data)=>r.order_id===o?.id)
 const linked=o&&/^[a-f0-9]{32}$/.test(o.client_order_id)
 const helper=actor!==o?.requester_id?actor:(actor==='S01'?'S02':'S01')
 function openOrder(n:number){pick(n);if(!panelQuery)history.replaceState(null,'',location.pathname+'?order='+n)}
 const action=(act:string,who:string,b:Data={})=>run(async()=>{
 const r=await api(act==='new'?'orders':act==='limit'?'me/limits':'orders/'+o.id+'/'+act,who,act==='new'?{reward:cents(amount),ttl_seconds:+ttl,client_order_id:uid(),...b}:act==='limit'?b:{version:o.version,...b})
 await refresh();if(r.id)openOrder(r.id)
 return (who===admin?'管理员':who)+' · '+(state[r.status]||'限额已保存')})
 const btn=(text:string,act:string,who:string,b?:Data)=><button className={act==='dispute'||act==='cancel'?'warn':'primary'} disabled={busy||offline} onClick={()=>action(act,who,b)}>{text}</button>
 const list=(v:Data[])=>focus?v.filter(x=>x.order_id===o?.id):v
 return <div className="settle">
 {id!==0&&!o&&<div role="alert" className="note between">未找到指定订单，请核对演练空间和订单号。<a className="btn" href="/order-13">返回结算首页</a></div>}
 {offline&&<div role="alert" className="note">连接已中断，以下是最后一次读到的记录。重连后可操作。</div>}
 <div className="strip"><div>总积分<b>{money(a.total)}</b></div><div>冻结池<b>{money(a.pool)}</b></div>{['balanced','per_order','replay'].map((k,i)=><span key={k}>{a[k]?'✓':'异常'}　{['总账守恒','逐单平衡','历史重放'][i]}</span>)}<small>{events.length} 事件 / {legs.length} 分录</small></div>
 <div className="cols"><section><div className="between"><h2>积分账户</h2><select aria-label="账户身份" value={actor} onChange={e=>role(e.target.value)}>{wallets.map((x:Data)=><option key={x.student_id}>{x.student_id}</option>)}</select></div>
 <p>可用积分</p><b className="big">{money(w.available)}</b>
 <div className="between"><p>冻结 {money(w.frozen)}</p><p>今日已用 {money(w.daily_used)}</p></div>
 <div className="meter"><span style={{width:Math.min(100,w.daily_used/w.daily_limit*100)+'%'}}/></div>
 <p>今日还能用 {money(Math.max(0,w.daily_limit-w.daily_used))}</p><hr/>
 <form key={actor+'-'+w.limit_version} onSubmit={ev=>{ev.preventDefault();const d=new FormData(ev.currentTarget);action('limit',actor,{per_order_limit:cents(d.get('one')),daily_limit:cents(d.get('day')),limit_version:w.limit_version})}}><div className="row"><label>单笔 ≤ 50<input name="one" inputMode="decimal" required defaultValue={money(w.per_order_limit)}/></label><label>每日 ≤ 300<input name="day" inputMode="decimal" required defaultValue={money(w.daily_limit)}/></label></div><button disabled={busy||offline} className="gap w-full">保存限额</button></form><p className="muted gap">北京时间零点刷新。退回的积分不恢复当日额度。</p></section>
 <section><div className="between"><h2>订单路径　{o?'#'+o.id:'待发起'}</h2><span className="badge">{o?money(o.reward)+' 积分 · '+state[o.status]:'实时更新'}</span></div><Graph events={e}/><div className="box">{!o?'选择右侧场景，或自定义积分发单。':o.helper_amount!=null?'帮助方 +'+money(o.helper_amount)+'　发起方退回 '+money(o.requester_refund):o.status==='OPEN'?'等待接单 · 还剩 '+Math.max(0,o.expires_at-s.server_now)+' 秒':e.map((m:Data)=>state[m.to_status]).join(' → ')}</div>
 {o&&<div className="between gap"><small>{o.requester_id} → {o.helper_id||'待接单'}</small><p>{e.length} 个事件 · {part.length} 条分录</p></div>}</section>
 <section><div className="between"><h2>三单演示</h2><small>{me} 发起</small></div>
 <div className="stack gap" style={{gap:7}}>{['①　正常放款　12.00','②　10 秒退回　8.00','③　争议分账　10.01'].map((v,i)=><button key={v} disabled={busy||offline} onClick={()=>{role(me);action('new',me,{reward:[1200,800,1001][i],ttl_seconds:i===1?10:600})}}>{v}</button>)}</div>
 <div className="row gap"><label>积分<input value={amount} inputMode="decimal" onChange={e=>edit(e.target.value)}/></label><label>有效秒数<input value={ttl} inputMode="numeric" onChange={e=>delay(e.target.value)}/></label></div><button className="gap w-full" disabled={busy||offline} onClick={()=>action('new',actor)}>{actor} 发单并冻结</button>{msg}</section></div>
 {o&&<section className="gap between"><div><b>#{o.id}　{state[o.status]}</b><p>{o.dispute_code?reasons[o.dispute_code]:'操作按下方角色执行'}</p></div><div className="row">{o.status==='OPEN'&&<>{btn('接单 · '+helper,'accept',helper)}{btn('取消 · '+o.requester_id,'cancel',o.requester_id)}</>}
 {o.status==='IN_PROGRESS'&&(!linked||me===o.helper_id)&&<><small>{o.helper_id} 帮助方</small>{btn('确认交付','deliver',o.helper_id)}</>}
 {o.status==='DELIVERED_PENDING_CONFIRM'&&(!linked||me===o.requester_id)&&<><small>{o.requester_id} 发起方</small>{btn('确认收到并放款','confirm',o.requester_id)}</>}
 {['IN_PROGRESS','DELIVERED_PENDING_CONFIRM'].includes(o.status)&&<><select aria-label="争议原因" value={why} onChange={ev=>reason(ev.target.value)}>{Object.keys(reasons).map(k=><option value={k} key={k}>{reasons[k]}</option>)}</select>{btn('发起争议','dispute',linked?me:o.requester_id,{reason:why})}</>}
 {o.status==='DISPUTED'&&(linked||receiving)&&<><span>保持冻结，等待管理端人工裁决</span><AdminLink order={o.id}/></>}
 {o.status==='DISPUTED'&&!linked&&!receiving&&<>人工裁决 · {['REFUND','RELEASE','SPLIT'].map((k,i)=><span key={k}>{btn(['全退','全放','分账 50%'][i],'resolve',admin,{decision_code:k,helper_bps:5000})}</span>)}</>}
 {o.helper_amount!=null&&<p>本单已结清　·　{[o.requester_id,o.helper_id].filter(v=>v&&wallet(v)).map(v=>v+' 可用 '+money(wallet(v).available)).join('　')}</p>}</div></section>}
 <section className="gap"><div className="between mb-4"><div className="row">{['全部订单','时间线','复式分录','对账'].map((k,i)=><button className={tab===i?'on':''} key={k} onClick={()=>view(i)}>{k}</button>)}</div>
 {o&&(tab===1||tab===2)&&<button aria-pressed={focus} onClick={()=>only(!focus)}>{focus?'查看全部':'只看 #'+o.id}</button>}</div>
 {tab===0?<Table head="订单 发起人 帮助方 积分 当前状态 放款 退回" rows={orders.map((x:Data)=>[<button className={o?.id===x.id?'on':''} onClick={()=>openOrder(x.id)}>#{x.id} 查看</button>,x.requester_id,x.helper_id||'—',money(x.reward),state[x.status],...['helper_amount','requester_refund'].map(k=>x[k]==null?'—':money(x[k]))])}/>:tab===1?<Table head="时间 订单 版本 操作者 事件 到达状态" rows={list(events).map((x:Data)=>[fmt(x.created_at),x.order_id,x.version,x.actor,x.event_type,state[x.to_status]])}/>:tab===2?<><p className="mb-2">本页变动净额 {money(list(legs).reduce((sum,x)=>sum+x.delta,0))} 积分</p><Table head="订单 版本 阶段 账户 栏位 变动" rows={list(legs).map((x:Data)=>[x.order_id,x.version,x.phase==='HOLD'?'冻结':'结清',x.student_id,x.bucket==='available'?'可用':'冻结',<strong style={{color:x.delta>0?'#067163':'#b45a22'}}>{x.delta>0?'+':''}{money(x.delta)}</strong>])}/></>:<><div className="box mb-3">20 人 × 200.00 = {money(a.total-a.pool)} 可用 + {money(a.pool)} 冻结。逐笔比对预期分录，并从初始余额重放所有事件。</div><Table head="检查 异常数 明细" rows={['missing','extra','history_errors','wallet_errors'].map((k,i)=>[['缺失分录','多余分录','路径错误','余额差异'][i],a[k].length,a[k].length?JSON.stringify(a[k]):'通过'])}/></>}</section></div>
}
