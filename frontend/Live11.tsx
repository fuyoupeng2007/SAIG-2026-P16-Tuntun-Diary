import {useEffect,useRef,useState} from 'react'
import {api,money,space,type Data} from './common'
import {HelpReply,Review,Terms,stages,safe,type Command} from './MealParts'
import {eventMessage,ModeBar,FinalDocument,useProtocol} from './ProtocolMode'
import {download} from './wire'
import Exchange from './Exchange'
import './live11.css'

const sample='帮我带份鸡腿饭，12:30 前送到图书馆门口，愿意给 8 积分'
const previewUrl='/protocol-11.html'
export function DocumentLinks({d}:{d?:Data}){
 return <div className="row doc11">
  <a href={previewUrl} target="_blank" rel="noreferrer" className="btn">预览协议文档 ↗</a>
  <a href="/protocol-11.pdf" download="豚豚带饭-A2A协议.pdf" className="btn">下载协议 PDF ↓</a>
  {d?.stage==='DONE'?null:d?<button onClick={()=>download('A2A-'+d.id.slice(0,8),{stage:d.stage,exchanges:d.exchanges||[],messages:d.messages})}>导出本单 JSON ↓</button>
   :<a className="btn" href="/protocol-11.html#wire" target="_blank" rel="noreferrer">看 JSON 样例 ↗</a>}
 </div>
}
export function Entry11({d}:{d?:Data}){
 return <div className="entry11 between">
 <div><a className="btn primary" href={d?'/live-11?task='+d.id:'/live-11?practice=new'}>{d?'同屏查看本单':'三只豚豚同屏演示'} →</a>
 <span>{d?'同步这笔邀请和各自的收件箱':'新建独立演练，三位同学分别答复'}</span></div>
 <DocumentLinks d={d}/></div>
}

const codes:Data={BUSY:'时段冲突',DECLINE:'已婉拒',ASK_OWNER:'等本人决定',OFFER:'已提议',CLOSED:'邀请已结束'}
const tips:Data={ASK:'请扮演一位帮助方主人。可以直接同意，也可以点「商量条件」改时间、地点和积分。',OFFER:'请 S01 核对约定。确认后只选定一人，其他待答邀请会自动结束。',ACTIVE:'请由选定的帮助方确认送达。送达后积分仍冻结，需 S01 确认收到才放款。',DELIVERED:'请 S01 核对餐品，确认收到后再放款。',REVIEW:'请在发起方和帮助方各评一次。',DONE:'本单已结清。可核对下方通信记录，或在上方导出本单 JSON。',CANCELLED:'这次邀请已撤回，没有冻结积分。',DISPUTED:'本单已进入人工核查。',REFUNDED_DISPUTE:'本单已裁决退回。'}
export function Live11({protocol,data,engine,act,busy,sync,error,msg}:{protocol:ReturnType<typeof useProtocol>,data:Data,engine?:Data,act:Command,busy:boolean,sync:()=>void,error:string,msg:React.ReactNode}){
 const d=data.task,stage=d?.stage
 const [text,change]=useState(sample),[plan,show]=useState<Data>(),[loading,wait]=useState(false),[note,say]=useState('')
 const [boxes,set]=useState<Data>({})
 const ticket=useRef(0)
 async function preview(t:string){
  const seq=++ticket.current
  wait(true);say('');show(undefined)
  try{
   const card=d?.card||(await api('lab/meal','S01',{cmd:'parse',text:t})).card
   if(!safe(card))throw Error('请写全餐品、公共交接点、时间和积分，或到对话页分次补充。')
   const r=await api('lab/meal','S01',{cmd:'preview',card,id:d?.id})
   if(ticket.current===seq)show({...r,card,version:d?.version})
  }catch(e:any){if(ticket.current===seq)say(e.message)}
  finally{if(ticket.current===seq)wait(false)}
 }
 useEffect(()=>{
  show(undefined);say('');wait(false)
  if(!d)preview(sample)
  return()=>{ticket.current++}
 },[d?.id,d?.round])
 const batch:Data[]=d?.candidates||plan?.batch||[]
 const ids=batch.map(x=>x.id)
 const selected=ids.join(',')
 const ver=d?[d.id,d.version,stage].join('/'):''
 useEffect(()=>{
  if(!ver)return
  let active=true
  async function read(){
   const entries=await Promise.all(ids.map(async a=>{
    try{
     const {task}=await api('inbox?task='+encodeURIComponent(d.id),a)
     return [a,{task,ver}]
    }catch{return [a,{failed:true,ver}]}
   }))
   if(active)set(Object.fromEntries(entries))
  }
  read()
  const timer=setInterval(()=>{if(!document.hidden)read()},3800)
  return()=>{active=false;clearInterval(timer)}
 },[ver,selected])
 const available=(a:string)=>!error&&!!engine?.peers?.includes(a)
 const round:Data[]=(d?.exchanges||[]).filter((x:Data)=>x.kind==='REQUEST'&&eventMessage(x).parts[1].data.round===d.round)
 const concurrent=round.length>1&&Math.min(...round.map(x=>x.finished))>=Math.max(...round.map(x=>x.started))
 const remaining=stage==='ASK'&&Object.values(d.agents).includes('ASK_OWNER')
 const locked=busy||!!error||loading
 const canPreview=!d||stage==='ASK'&&!remaining
 const guess=plan?.version===d?.version?plan:undefined
 const count=ids.filter(available).length
 const held=['ACTIVE','DELIVERED','DISPUTED'].includes(stage)?d.card.reward:0
 const announce=(v:Data)=>act(d?'next':'open','S01',{authorize:true,card:v.card,audience:v.batch.map((x:Data)=>x.id)})
 return <div className="agent live11">
 <div className="between bar11"><div><small>本机 A2A　/　{space?'演练空间':'常规数据'}</small><h2>三只豚豚同屏演示</h2></div>
 <DocumentLinks d={d}/></div>
 <div className="strip live-status">
 <div><small>发起方　/　S01</small><h3>{stage?stages[stage]:loading?'正在预览':'等待授权邀请'}</h3></div>
 <div><small>{d?'本轮受邀方':'候选方'}在线</small><h3>{count} / {ids.length} 位</h3></div>
 <div><small>A2A 邀请回执</small><h3>{!d?'尚未发送':concurrent?round.length+' 位并发回复':round.length+' 次收到回复'}</h3></div>
 <div><small>本单冻结</small><h3>{money(held)} 积分</h3></div>
 <button onClick={sync} disabled={busy}>同步进度</button>
 </div>
 {error&&<p className="note">连接中断，暂不能操作。{error}</p>}{msg}
 <ModeBar mode={protocol} d={d} busy={locked}/>
 {stage==='DONE'&&<FinalDocument d={d}/>}
 <section className="owner11">
 <div className="between"><h3>我的豚豚 · S01</h3>
 <div className="row"><a href={d?'/order-11?task='+d.id:'/order-11'}>去对话页 →</a><a href="/live-11?practice=new">新开演练 ↗</a></div></div>
 {!d&&<form className="row gap" onSubmit={e=>{e.preventDefault();preview(text)}}>
 <input aria-label="带饭需求" maxLength={200} value={text} disabled={locked} onChange={e=>{change(e.target.value);show(undefined);say('')}}/>
 <button disabled={locked||!text.trim()}>重新预览人选</button></form>}
 {note&&<p className="note">{note}</p>}
 {(d||guess)&&<Terms card={d?.card||guess?.card} original={d?.original}/>}
 {canPreview?<div className="between">
 {guess?.batch.length?<><p>只向 {guess.batch.map((x:Data)=>x.id).join('、')} 分享以上四项。预览不会发邀请或冻结积分。</p>
 <button className="primary" disabled={locked||!data.permitted} onClick={()=>announce(guess)}>S01 同意向这 {guess.batch.length} 位发出邀请</button></>:
 guess?<p className="note">没有可邀请的同学。请检查授权、限频或换个时段。</p>:d?<button disabled={locked} onClick={()=>preview(text)}>无人接单，预览下一轮</button>:<p>{loading?'正在匹配可用时段和意愿…':'编辑后请重新预览人选。'}</p>}
 {!data.permitted&&<a href="/order-12" className="note">主人已关闭积分或见面申请，核对授权 →</a>}
 </div>:<p className="tip11">{tips[stage]}</p>}
 {d&&<div className="row actions11">
 {stage==='OFFER'&&<><button className="primary" disabled={locked} onClick={()=>act('commit','S01',{authorize:true,card:d.card})}>S01 确认与 {d.helper} 见面并冻结 {money(d.card.reward)} 积分</button>
 <button disabled={locked} onClick={()=>act('pass')}>不接受，继续等其他人</button></>}
 {['ASK','OFFER'].includes(stage)&&<button className="warn" disabled={locked} onClick={()=>act('cancel')}>取消邀请</button>}
 {stage==='DELIVERED'&&<button className="primary" disabled={locked} onClick={()=>act('confirm','S01',{authorize:true})}>S01 确认收到并放款</button>}
 {['REVIEW','DONE'].includes(stage)&&<Review a="S01" d={d} act={act} busy={locked}/>}
 {d.oid&&<a className="btn" href={'/order-13?order='+d.oid}>核对账本 #{d.oid}</a>}
 {held>0&&<a href={'/order-11?task='+d.id}>有争议，去申请核查 →</a>}
 {stage==='DONE'&&<><a className="btn" href={'/order-16?order='+d.oid}>看互助日记</a><b>已放款 {money(d.settlement.paid)} 积分</b></>}
 </div>}
 </section>
 <div className="between head11"><h3>{d?'本轮独立收件箱':'预计邀请名单'}　{d&&<small>第 {d.round} 轮 · {d.id.slice(0,8)}</small>}</h3><p>{d?'每栏单独读取本人的收件箱。可切换角色操作，或单独开窗。':'由 S01 授权后才发出邀请。每轮最多三位，最终一人接单。'}</p></div>
 <div className="three peers11">
 {batch.map((x,i)=>{
  const a=x.id,box=boxes[a]?.ver===ver?boxes[a]:undefined
  const v=box?.task,code=d?.agents[a],isHelper=d?.helper===a
  const ready=v&&v.version===d.version
  const label=!d?'未邀请':isHelper?stages[stage]:stage==='CANCELLED'?'已撤回':stage==='OFFER'&&code==='ASK_OWNER'?'等待 S01 选定':codes[code]||'本轮已结束'
  const trace=round.find(e=>e.peer===a)
  const latest=v?.messages.at(-1)
  return <section className={'peer11'+(isHelper?' picked11':'')} key={a} aria-label={a+' 的收件箱'}>
   <div className="between"><div className="row"><b className="rank11">0{i+1}</b><h3>{a} 的豚豚</h3></div><small className={available(a)?'on11':'off11'}>{available(a)?'● 在线':'未连接'}</small></div>
   <div className="between gap"><b>{label}</b>{trace&&<small>HTTP · {trace.finished-trace.started} ms</small>}</div>
   {!d?<p className="box">{x.reason}</p>:box?.failed?<div className="note">暂时读不到收件箱，将自动重试。</div>:!ready?<p>正在同步收件箱…</p>:<>
    <div className="box"><small>{latest?.sender}　/　{latest?.kind}</small><p>{latest?.text}</p></div>
    {stage==='ASK'&&v.stage==='ASK'&&code==='ASK_OWNER'&&<HelpReply d={v} who={a} act={act} busy={locked} options={data}/>}
    {isHelper&&stage==='ACTIVE'&&<button className="primary gap" disabled={locked} onClick={()=>act('deliver',a)}>{a} 确认送达</button>}
    {isHelper&&['REVIEW','DONE'].includes(stage)&&<Review a={a} d={v} act={act} busy={locked}/>}
    <details className="history11"><summary>本人的 {v.messages.length} 条消息</summary>{v.messages.map((m:Data)=><p key={m.seq}>{m.sender} · {m.text}</p>)}</details>
    {['ASK','OFFER','ACTIVE','DELIVERED','REVIEW','DONE'].includes(v.stage)&&<button className="open11" onClick={()=>window.open('/respond?task='+d.id+'&peer='+a,'_blank')}>单独打开 {a} ↗</button>}
   </>}
  </section>
 })}
 </div>
 {d&&<div className="gap"><Exchange d={d} key={d.id}/></div>}
 {round.length>0&&<details className="timing11"><summary>核对本轮并发时间和请求编号</summary>
 <p>同一轮多个请求的时间段有交集时显示并发，时间为本机记录的毫秒时间戳。</p>
 {round.map(e=><p key={e.peer}>{e.peer}　{e.started} → {e.finished}　{e.request.id||eventMessage(e).messageId}</p>)}</details>}
 </div>
}

