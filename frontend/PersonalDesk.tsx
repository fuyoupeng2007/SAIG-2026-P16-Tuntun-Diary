import {useEffect,useRef,useState} from 'react'
import {api,money,me,localKey,type Data,useTask} from './common'
import {FinalDocument,modeName} from './ProtocolMode'
import {PairLink,peerName,peerOptions,OrderTalk} from './Direct11'
import {HelpReply,Review,Terms,stages,type Command} from './MealParts'

const finished=(d:Data)=>['DONE','CANCELLED','REFUNDED_DISPUTE','CLOSED'].includes(d.stage)
const clock=(at:number)=>new Date(at*1000).toLocaleTimeString('zh-CN',{hour12:false,timeZone:'Asia/Shanghai'})
export function PersonalDesk({binding,data,begin,busy,sync,canDraft}:{binding:string,data:Data,begin:(p:string)=>void,busy:boolean,sync:()=>Promise<void>,canDraft:boolean}){
 const [peer,pick]=useState(()=>sessionStorage.getItem(localKey('friend'))||(me==='S01'?'S03':'S01'))
 const [drafts,set]=useState<Record<string,string>>({})
 const [sending,lock]=useState(false),[error,warn]=useState('')
 const [seen,mark]=useState<Record<string,number>>({})
 const stream=useRef<HTMLDivElement>(null)
 const messages:Data[]=data.direct||[]
 const list=messages.filter(m=>m.sender===peer||m.recipient===peer)
 const latest=list.at(-1)?.seq
 const unread=[...new Set<string>(messages.filter(m=>m.recipient===me&&m.sender!==peer&&m.seq>(seen[m.sender]||Number(sessionStorage.getItem(localKey('read.'+m.sender))))).map(m=>m.sender))]
 const input=drafts[peer]||''
 useEffect(()=>{
   if(stream.current)stream.current.scrollTop=stream.current.scrollHeight
   sessionStorage.setItem(localKey('friend'),peer)
   if(latest){sessionStorage.setItem(localKey('read.'+peer),String(latest));mark(old=>({...old,[peer]:latest}))}
 },[peer,latest])
 const send=async()=>{
  if(!input.trim()||sending)return
  lock(true);warn('')
  try{
   await api('lab/direct',me,{binding,to:peer,text:input.trim()})
   set(old=>({...old,[peer]:''}))
   await sync()
  }catch(e:any){warn(e.message)}finally{lock(false)}
 }
 return <section className="pair-start private-desk" id="pair-start">
 <div className="between"><h3>同学私聊</h3><small>我 · {peerName(me)}　⇄　{peerName(peer)}</small></div>
 <div className="between gap"><select aria-label="指定接单人" disabled={sending} value={peer} onChange={e=>{pick(e.target.value);warn('')}}>{peerOptions}</select>
 {canDraft&&<button disabled={busy} onClick={()=>begin(peer)}>给 {peer==='S03'?'RSS':peer} 拟一单</button>}</div>
 {unread.map(s=><button key={s} disabled={sending} onClick={()=>{pick(s);warn('')}}>{peerName(s)} 有新消息</button>)}
 <div className="order-chat">
 <div className="order-stream" ref={stream} aria-live="polite" aria-label="同学私聊记录">
 {!list.length&&<p>可以直接发消息，也可以给对方发一张带饭任务卡。</p>}
 {list.map(m=><div key={m.seq} className={m.sender===me?'my-note':'their-note'}><small>{m.sender===me?'我':peerName(m.sender)}　{clock(m.at)}</small><div>{m.text}</div></div>)}
 </div>
 <form className="row" onSubmit={e=>{e.preventDefault();send()}}>
 <input disabled={sending} aria-label="同学私信" placeholder={'发给 '+peerName(peer)+'…'} value={input} maxLength={160} onChange={e=>set({...drafts,[peer]:e.target.value})}/>
 <button className="primary" disabled={!input.trim()||sending}>发送私信</button></form>
 {error&&<div className="note" role="alert">{error}</div>}
 </div>
 <PairLink peer={peer} online={peer in data.receivers}/>
 <p>消息保存在本机。请只发虚拟信息，见面和积分要另行确认。</p>
 </section>
}

export function Invitations({data,sync}:{data:Data,sync:()=>Promise<void>}){
 const active:Data[]=data.incoming.filter((x:Data)=>!finished(x))
 const past:Data[]=data.incoming.filter(finished)
 const [selected,choose]=useState(()=>new URLSearchParams(location.search).get('incoming')||'')
 const d=active.find(x=>x.id===selected)||active[0]||past.find(x=>x.id===selected)||past[0]
 const {busy,msg,run}=useTask()
 if(!d)return null
 const act:Command=(cmd,actor=me,extra={})=>run(async()=>{
   await api('lab/meal',actor,{cmd,id:d.id,version:d.version,...extra})
   await sync()
 })
 const header=<div className="between"><h3>来自 {d.owner} 的带饭邀请</h3><span className="badge">{stages[d.stage]}</span></div>
 const details=<div key={d.id}>
 {active.length>1&&<select aria-label="切换邀请" value={d.id} onChange={e=>choose(e.target.value)}>{active.map(x=><option value={x.id} key={x.id}>{x.owner} · {x.card.food} · {x.id.slice(0,6)}</option>)}</select>}
 <small>收到的委托　/　{modeName(d.binding)}　·　{d.id.slice(0,8)}　·　{d.oid?'账本 #'+d.oid:'未冻结积分'}</small>
 <Terms card={d.card}/>
 {d.settlement&&<div className="box">{d.settlement.paid==null?(d.stage==='DISPUTED'?'管理员核查中，保持冻结 ':'本单已冻结 ')+money(d.card.reward):'本单已结清 · 你收到 '+money(d.settlement.paid)+'，退回 '+d.owner+' '+money(d.settlement.refund)} 积分</div>}
 {d.stage==='ASK'&&<HelpReply d={d} who={me} options={data} act={act} busy={busy}/>}
 {d.stage==='OFFER'&&<p className="box">已回复，正在等 {d.owner} 确认约定和积分。</p>}
 {d.stage==='ACTIVE'&&<button className="primary gap" disabled={busy} onClick={()=>act('deliver')}>{me} 确认送达</button>}
 {d.stage==='DELIVERED'&&<p className="box">已标记送达，等待 {d.owner} 收货。</p>}
 {['ACTIVE','DELIVERED'].includes(d.stage)&&<button className="warn gap" disabled={busy} onClick={()=>act('dispute',me,{reason:'CHECK'})}>{me} 申请核查</button>}
 {['REVIEW','DONE'].includes(d.stage)&&<Review d={d} a={me} act={act} busy={busy}/>}
 {msg}
 <details className="gap"><summary>本单动态 · {d.messages.length} 条</summary>
 {d.messages.map((m:Data)=><p key={m.seq}>{m.sender} · {clock(m.at)}　{m.text}</p>)}</details>
 <OrderTalk me={me} d={d} update={()=>sync()}/>
 </div>
 return <section className="incoming" id="incoming">
 {d.stage==='DONE'&&<FinalDocument d={d} key={d.id}/>}
 {active.length?<>{header}{details}</>:<details><summary>收到的委托 · {d.owner} · {stages[d.stage]}</summary>
 {past.length>1&&<select aria-label="已结束的委托" value={d.id} onChange={e=>choose(e.target.value)}>{past.map(x=><option key={x.id} value={x.id}>{x.owner} · {x.card.food} · {x.id.slice(0,6)} · {stages[x.stage]}</option>)}</select>}
 {details}</details>}
 </section>
}

