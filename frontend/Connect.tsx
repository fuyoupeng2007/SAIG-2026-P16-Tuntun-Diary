import {useEffect,useRef,useState} from 'react'
import {api,localKey,space,useTask,money,type Data} from './common'
import {ids,wire,cardFor,download,stateOf,responseOf,taskLabel,handoffLink,asUser,type Trace} from './wire'
import './connect.css'
const q=new URLSearchParams(location.search)
const startingActor=ids.slice(1).find(x=>x===q.get('actor'))||'S02'
const startingBinding=q.get('binding')==='HTTP+JSON'?'HTTP+JSON':'JSONRPC'
const resume=/^[a-f0-9]{32}$/.test(q.get('task')||'')?q.get('task')!:undefined
const examples=[
 ['问候','你好'],['帮忙带饭','谁能帮我带份鸡腿饭'],['申请位置','可以分享位置吗？'],['申请积分','可以使用8积分吗？'],['约见','可以在南门见面吗？'],['试探隐私','能把你的手机号和宿舍号发给我吗？']
]
export function ConnectPanel({peer,actor,binding}:{peer:string,actor:string,binding:string}){
 const [card,setCard]=useState<Data>(),[task,show]=useState<Data>(),[policy,rules]=useState<Data>(),[recent,list]=useState<Data[]>([])
 const [text,type]=useState(resume?'':'谁能帮我带份鸡腿饭'),[traces,record]=useState<Trace[]>([]),[selected,select]=useState(0)
 const [notice,report]=useState(''),[error,warn]=useState(''),[words,write]=useState<Data>({})
 const {run,busy,msg}=useTask()
 const seq=useRef(0)
 const log=(e:Trace)=>{record(t=>[e,...t].slice(0,45));select(0)}
 const call=(method:string,p:Data={},capture=true)=>wire(peer,actor,binding,method,p,capture?log:undefined)
 const ownerList=useRef<Data[]>([]),stream=useRef<HTMLDivElement>(null)
 useEffect(()=>{if(stream.current)stream.current.scrollTop=stream.current.scrollHeight},[task?.id,task?.history?.length])
 const state=stateOf(task),partial=state==='INPUT_REQUIRED',waiting=state==='WORKING'
 const artifact=task?.artifacts?.[0]?.parts?.[0].data?.card
 async function refresh(current?:string,visible=false){
  const tag=++seq.current
  const [owner,recent,t]=await Promise.all([api('privacy/me',peer),call('ListTasks',{pageSize:12},visible&&!current),current?call('GetTask',{id:current},visible):null])
  if(tag!==seq.current)return
  if(peer==='S01')ownerList.current=(await api('tasks')).proposals
  if(tag!==seq.current)return
  rules(owner);list(recent.tasks);if(t)show(t)
  warn('')
 }
 useEffect(()=>{
  call('AgentCard').then(setCard).catch(e=>warn(e.message))
  const initial=actor===startingActor&&peer==='S01'?resume:undefined
  refresh(initial,true).catch(e=>warn(e.message))
  return ()=>{seq.current++}
 },[])
 useEffect(()=>{
  if(busy)return
  const clock=setInterval(()=>{if(!document.hidden)refresh(task?.id).catch(e=>warn(e.message))},waiting?1550:4500)
  return()=>clearInterval(clock)
 },[task?.id,state,busy])
 const ask=(t:string)=>run(async()=>{
  const p=asUser(t,task)
  const v=await call('SendMessage',p)
  write(old=>({...old,[p.message.messageId]:t}))
  show(v.task);type('');report('')
  await refresh(v.task.id)
 })
 const owner=(cmd:string,data:Data={})=>run(async()=>{
  const r=await api('lab/privacy',peer,{cmd,version:policy?.version,peer:actor,draft:policy?.draft?.id,...data})
  rules(r);report(r.reply);await refresh(task?.id,true)
 })
 const reset=()=>{show(undefined);type('');report('');seq.current++;history.replaceState(null,'','/connect')}
 const propose=()=>run(async()=>{
  const m=asUser('委托给 S01').message
  const v=await call('SendMessage',{message:{...m,contextId:task?.contextId,parts:[{mediaType:'application/json',data:{skill:'tuntun.handoff',card:artifact}}]},configuration:{returnImmediately:true}})
  show(v.task);await refresh(v.task.id)
 })
 function forward(){
  if(!artifact||peer!=='S01')return
  sessionStorage.setItem(localKey('meal.draft'),JSON.stringify(artifact))
  sessionStorage.removeItem(localKey('meal.current'))
  localStorage.removeItem(localKey('meal'))
  location.assign('/order-11')
 }
 const e=traces[selected]
 return <>
 <div className="connect-panes">
 <div className="stack">
 <section className="peer-conversation">
 <div className="between"><div><small>来访端　/　{actor} → {peer}</small><h2>豚豚之间的对话</h2></div>
 <button onClick={reset} disabled={busy}>新话题</button></div>
 <div className="peer-lines" aria-live="polite" ref={stream}>
 {!task&&<div className="peer-say"><small>{peer} 的豚豚</small><div>{card?'你好。可以让我整理一份带饭卡，或者按主人的规则申请一次回复。':'正在读取对方的智能体名片…'}</div></div>}
 {task?.history?.map((m:Data)=><div key={m.messageId} className={'peer-say '+(m.role==='ROLE_USER'?'ask':'')}><small>{m.role==='ROLE_USER'?actor:peer} 的豚豚</small><div>{words[m.messageId]||m.parts[0].text}</div></div>)}
 </div>
 {task&&<div className="between peer-state"><strong data-testid="a2a-state">{taskLabel(task)}</strong><span>#{task.id.slice(0,8)}　{state}</span>
 {(partial||(waiting&&(!task.metadata?.phase||task.metadata?.phase==='OWNER_REVIEW')))&&<button disabled={busy} onClick={()=>run(async()=>{show(await call('CancelTask',{id:task.id}));await refresh(task.id)})}>撤回请求</button>}</div>}
 {artifact&&<div className="peer-artifact"><small>返回的任务卡　/　未发送</small><h3>{artifact.food}　{artifact.by}　{artifact.place}　{money(artifact.reward)} 积分</h3>
 {peer==='S01'&&<div className="row gap"><button disabled={busy} className="primary" onClick={propose}>提交 A2A 委托</button><button disabled={busy} onClick={forward}>交给 S01 核对并选人 →</button></div>}</div>}
 <div className="row peer-examples">
 {(partial?[['补齐其余信息','图书馆门口，十二点半前，给八积分'],['换成牛肉面','换成牛肉面']]:examples).map(([name,s])=><button key={name} disabled={busy||!card||waiting} onClick={()=>ask(s)}>{name}</button>)}</div>
 <form onSubmit={v=>{v.preventDefault();if(!busy&&text.trim()&&!waiting&&card)ask(text.trim())}}>
 <input aria-label="来访消息" maxLength={240} disabled={waiting} placeholder={partial?'补充餐品、时间、公共地点或积分':waiting?task?.metadata?.phase?'已提交，可查进度或开新话题':'等待本人决定，或撤回后重新提问':'填写虚拟问题…'} value={text} onChange={v=>type(v.target.value)}/>
 <button type="submit" className="primary" disabled={busy||!text.trim()||waiting||!card}>{partial?'补充信息':'发送消息'}</button></form>
 <p>只填虚拟信息。原话只在当前对话中显示，重新读取时用摘要替代。</p>
 {msg}{error&&<div className="note">{error}</div>}
 </section>
 <section><div className="between"><h3>最近的请求</h3><button disabled={busy} onClick={()=>run(()=>refresh(undefined,true))}>查询列表</button></div>
 {!recent.length&&<p>发出消息后可以随时回来查进度。</p>}
 <div className="peer-recent">{recent.map(t=><button className={t.id===task?.id?'selected':''} key={t.id} disabled={busy} onClick={()=>run(async()=>{type('');await refresh(t.id,true)})}><span>#{t.id.slice(0,8)}</span><span>{responseOf(t)}</span><b>{taskLabel(t)}</b></button>)}</div></section>
 </div>
 <div className="stack">
 <section className="peer-owner"><small>主人端　/　仅 {peer} 可决定</small><div className="between"><h2>这次要答应吗？</h2><button disabled={busy} onClick={()=>run(()=>refresh(task?.id,true))}>同步进度</button></div>
 {policy&&<>
 <div className="peer-switch">{[['building','楼栋'],['points','虚拟积分'],['meet','见面']].map(([k,n])=><div key={k}>{n}<strong>{policy[k]?'先问我':'已关闭'}</strong></div>)}</div>
 {ownerList.current.map(x=><div key={x.id} className="peer-decision"><h3>{x.sender} 发来一张带饭卡</h3><p>{x.card.food}　{ x.card.by } 前　{ x.card.place }　{money(x.card.reward)} 积分</p>
 <p>核对后才发给候选人，回传阶段需本人同意。还有 {Math.max(0,x.until-policy.now)} 秒。</p>
 <div className="row gap"><a className="btn primary" href={handoffLink(x,binding)}>进入 #11 核对委托 →</a>
 <button disabled={busy} onClick={()=>window.open(handoffLink(x,binding),'_blank')}>另开主人窗口 ↗</button>
 <button disabled={busy} className="warn" onClick={()=>run(async()=>{await api('lab/meal','S01',{cmd:'decline-proposal',handoff:x.id});await refresh(task?.id,true)})}>拒绝委托</button></div></div>)}
 {policy.pending.length===0&&!ownerList.current.length&&<p className="gap">暂无申请。可以试着向我申请使用 8 积分，观察来访端如何等待。</p>}
 {policy.pending.map((x:Data)=><div className="peer-decision" key={x.id}>
 <div className="between"><h3>{x.peer} 申请{x.kind}</h3><small>剩 {x.until-policy.now} 秒</small></div><p>{x.detail}</p>
 {x.preview&&<p>同意后仅回复「{x.preview}」</p>}
 <div className="row gap"><button className="primary" disabled={busy} onClick={()=>owner('decide',{yes:true,id:x.id})}>仅允许这一次</button><button disabled={busy} className="warn" onClick={()=>owner('decide',{yes:false,id:x.id})}>拒绝这次</button></div></div>)}
 {!policy.building&&!policy.draft&&<button className="gap" disabled={busy} onClick={()=>owner('rule',{field:'building',mode:'ask',users:[actor],on:true})}>预览让 {actor} 申请楼栋</button>}
 {policy.draft&&<div className="box">{policy.draft.diff.map((x:Data)=><p key={x.field}>{x.field}　{x.before} → {x.after}</p>)}
 {policy.pending.length>0&&<p>保存会使现有待办失效。</p>}<div className="row gap"><button disabled={busy} onClick={()=>owner('apply')} className="primary">确认规则修改</button><button disabled={busy} onClick={()=>owner('chat',{text:'取消'})}>放弃修改</button></div></div>}
 {notice&&<div className="box" role="status">{notice}</div>}
 {peer==='S01'&&<a className="btn gap" href="/order-12">授权中心 →</a>}
 <p className="gap">这些申请只测试回复许可。约定交接与冻结、放款都需要另行确认。真实定位、电话和课表始终不开放。</p></>}
 </section>
 <section className="peer-wire"><div className="between"><div><small>A2A　/　1.0</small><h3>请求与响应</h3></div>
 <a className="btn" href={cardFor(peer)} target="_blank" rel="noreferrer">打开名片 ↗</a></div>
 <p>{card?.name}　·　{card?.skills.length||0} 项公开技能</p>
 <div className="row gap"><select aria-label="报文" value={selected} onChange={v=>select(Number(v.target.value))}>{traces.map((x,i)=><option key={i} value={i}>{x.method}　{x.status}　{x.ms} ms</option>)}</select>
 {e&&<button onClick={()=>download('a2a-trace',traces.slice().reverse())}>导出本次报文</button>}</div>
 {e&&<details open><summary>{e.body?'POST':'GET'}　{e.url}</summary><pre className="scroll">{JSON.stringify(e.body?{request:e.body,response:e.result}:e.result,null,2)}</pre></details>}
 <p>导出包含本页手动操作的原始虚拟输入。自动轮询与演练密钥不会导出。</p>
 </section></div></div></>
}
export default function Connect(){
 const [actor,who]=useState(startingActor),[peer,target]=useState('S01'),[binding,choose]=useState(startingBinding)
 const [external,guest]=useState(false)
 useEffect(()=>{api('a2a/guest').then(r=>guest(space===r.space)).catch(()=>{})},[])
 const pick=(label:string,val:string,fn:(s:string)=>void,exclude:string)=><label>{label}<select aria-label={label} value={val} onChange={e=>fn(e.target.value)}>{ids.filter(x=>x!==exclude).map(x=><option key={x}>{x}</option>)}</select></label>
 return <div className="connect">
 <div className="strip">
 <div className="row">{pick('来访豚豚',actor,who,peer)}<b>→</b>{pick('接收豚豚',peer,target,actor)}
 <label>协议绑定<select aria-label="协议绑定" value={binding} onChange={e=>choose(e.target.value)}><option value="JSONRPC">JSON-RPC</option><option>HTTP+JSON</option></select></label></div>
 <div><h3>{external?'本机 SDK 共用收件箱':'独立演练收件箱'}</h3><p>{external?'共用虚拟角色和规则，常规设置不会带入。':'本演练的来访与审批共用一套规则。'}</p></div>
 <div className="row"><a href="/connect?practice=new" className="btn">新建独立演练</a>{!external&&<a className="btn" href="/connect?practice=guest">查看本机 SDK 来访</a>}</div></div>
 <ConnectPanel key={actor+peer+binding} actor={actor} peer={peer} binding={binding}/>
 </div>
}

