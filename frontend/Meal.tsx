import {Avatar} from './Avatar'
import {useEffect,useRef,useState} from 'react'
import {api,me,taskURL,localKey,money,space,useTask,type Data} from './common'
import {Actions,Editor,emptyCard,stages,type Command} from './MealParts'
import './agent.css'
import Exchange from './Exchange'
import {ModeBar,FinalDocument,useProtocol} from './ProtocolMode'
import {PersonalDesk,Invitations} from './PersonalDesk'
import Recipients from './Recipients'
import {OwnerBar} from './Contact12'
import {Entry11,Live11} from './Live11'
import {handoffLink} from './wire'

const example='帮我带份鸡腿饭，12:30 前送到图书馆门口，愿意给 8 积分。'
const query=new URLSearchParams(location.search)
const guided=location.pathname==='/order-11'
const tags:Data={profile:'授权中心 · 已保存资料',model:'本机模型',status:'任务进度',match:'匹配依据',privacy:'授权中心',rules:'规则预览',suggest:'建议',wallet:'本机账本',credit:'互助信用',intro:'豚豚',guard:'操作保护',card:'带饭助手',diary:'日记',offline:'本机提示'}
const time=(ts:number)=>new Date((ts+28800)*1000).toISOString().slice(11,16)
const readDraft=()=>{
 try{return JSON.parse(sessionStorage.getItem(localKey('meal.draft'))||'null')}catch{return null}
}
const sessionID=()=>query.get('task')||sessionStorage.getItem(localKey('meal.current'))||localStorage.getItem(localKey('meal'))||''
export function RuleCard({s,update,busy}:{s:Data,update:(cmd:string,t:string,extra?:Data)=>void,busy:boolean}){
 const draft=s.draft
 return <div className="policy-panel" id="reviewPolicy">
 {draft&&<><div className="between"><strong>待确认的规则修改</strong><small>未生效</small></div>
 {draft.diff.map((x:Data)=><div className="rule-change" key={x.field}>{x.field}　{x.before} → <b>{x.after}</b></div>)}
 {s.pending.length>0&&<p>保存将取消原有的 {s.pending.length} 条申请。</p>}
 <div className="row gap"><button className="primary" disabled={busy} onClick={()=>update('apply','确认修改')}>确认修改</button><button disabled={busy} onClick={()=>update('chat','取消')}>先不改</button></div></>}
 {s.pending.map((v:Data)=><div className="box" key={v.id}><div className="between"><b>{v.peer} · {v.kind}</b><small>{v.until-s.now} 秒内有效</small></div>
 <p>{v.detail}{v.preview?'。本次只回复「'+v.preview+'」':''}</p><div className="row gap">{[true,false].map(yes=><button key={String(yes)} className={yes?'primary':'warn'} disabled={busy} onClick={()=>update('decide',v.peer+(yes?' 允许一次':' 拒绝'),{id:v.id,yes})}>{yes?'允许一次':'拒绝'}</button>)}</div></div>)}
 </div>
}
function Protocol({d}:{d:Data}){
 const body=JSON.stringify(d.messages,null,2)
 function download(){
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([body],{type:'application/json'}));link.download='tuntun-'+d.id.slice(0,8)+'.json';link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),1000)
 }
 return <section><div className="between"><div><h3>协商记录 · {d.messages.length} 条</h3><p>tuntun/1　·　{d.id.slice(0,8)}</p></div><button onClick={download}>仅导出业务事件 JSON</button></div>
 <details className="gap"><summary>查看 JSON 协议消息</summary><pre className="scroll business-log">{body}</pre></details></section>
}
export default function Meal(){
 const protocol=useProtocol()
 const [data,store]=useState<Data>(),[engine,status]=useState<Data>(),[policy,rule]=useState<Data>()
 const [lines,log]=useState<Data[]>([]),[text,type]=useState(''),[mode,choose]=useState('auto')
 const [draft,fill]=useState<Data|null>(readDraft),[revision,revise]=useState(0),[preview,show]=useState<Data>()
 const [target,selectTarget]=useState(()=>sessionStorage.getItem(localKey('meal.target'))||'all')
 const changeTarget=(s:string)=>{selectTarget(s);sessionStorage.setItem(localKey('meal.target'),s)}
 const [requested,request]=useState(0)
 const [error,warn]=useState(''),[pending,wait]=useState(false)
 const id=useRef(sessionID()),seq=useRef(0),stream=useRef<HTMLDivElement>(null)
 const {run,msg,busy}=useTask()
 const d=data?.task,stage=d?.stage
 const scrollKey=[lines.length,d?.id,d?.messages.length,pending].join('-')
 const push=(...ls:Data[])=>log(old=>[...old,...ls.map(l=>({anchor:d?.version||0,...l}))].slice(-60))
 const saveDraft=(card:Data|null,reset=false)=>{
  if(card)sessionStorage.setItem(localKey('meal.draft'),JSON.stringify(card));else sessionStorage.removeItem(localKey('meal.draft'))
  if(!card){request(0);changeTarget('all')}
  fill(card);show(undefined);if(reset)revise(n=>n+1)
 }
 function remember(tid:string){
  id.current=tid
  if(tid)sessionStorage.setItem(localKey('meal.current'),tid);else sessionStorage.removeItem(localKey('meal.current'))
  localStorage.removeItem(localKey('meal'))
  history.replaceState(null,'',taskURL(tid))
 }
 async function refresh(task=id.current){
  const tag=++seq.current
  try{
   const [r,e,s]=await Promise.all([api('agent/desk'+(task?'?task='+encodeURIComponent(task):'')),api('agent/status'),api('privacy/me')])
   if(tag!==seq.current)return
   store(r);status(e);rule(s);warn('')
  }catch(e:any){if(tag===seq.current)warn(e.message)}
 }
 useEffect(()=>{
  refresh()
  const sync=()=>{if(!document.hidden||!guided&&location.pathname!=='/live-11')refresh()}
  const ticker=setInterval(sync,1000)
  window.addEventListener('focus',sync)
  document.addEventListener('visibilitychange',sync)
  return()=>{seq.current++;clearInterval(ticker);document.removeEventListener('visibilitychange',sync);window.removeEventListener('focus',sync)}
 },[d?.id])
 useEffect(()=>{const el=stream.current;if(el)el.scrollTop=el.scrollHeight},[scrollKey])
 function switchTask(tid:string){
  remember(tid);log([]);type('');show(undefined);choose('auto')
  if(!tid){store(old=>({...old,task:null}));saveDraft(null,true)}
  refresh(tid)
 }
 const direct=(peer:string)=>{
  switchTask('')
  changeTarget(peer)
  saveDraft({food:'鸡腿饭',by:'12:30',place:'图书馆门口',reward:800},true)
  push({source:'card',txt:peer==='near'?'已按公共交接点筛选附近同学。先核对任务卡和名单，同意后才会发送。':'已给 '+(peer==='S03'?'RSS · S03':peer)+' 拟好一张示例卡。先核对四项，点同意后才会发邀请。'})
  requestAnimationFrame(()=>document.getElementById('recipients')?.closest('section')?.scrollIntoView({block:'start'}))
 }
 const action:Command=(cmd,a=me,extra={})=>run(async()=>{
  const r=await api('lab/meal',a,{cmd,...(cmd==='open'?{binding:protocol.value}:{}),id:d?.id,version:d?.version,...extra})
  if(!d)saveDraft(null,true)
  show(undefined);remember(r.id)
  await refresh(r.id)
 })
 const previewCard=()=>run(async()=>{
  const r=await api('lab/meal',me,{cmd:'preview',id:d?.id,card:d?.card||draft})
  show(r)
 })
 const updatePolicy=async(cmd:string,t:string,extra:Data={})=>{
  const s=await api('lab/privacy',me,{cmd,version:policy?.version,draft:policy?.draft?.id,...(cmd==='chat'?{text:t}:{}),...extra})
  rule(s);show(undefined)
  push({source:'privacy',txt:s.reply,link:'/order-12'})
  await refresh()
 }
 const send=(raw:string,how=mode)=>run(async()=>{
  const t=raw.trim()
  if(!t)return
  type('');wait(true);push({user:true,txt:t})
  try{
   const history=lines.filter(x=>x.source==='model'||x.user).slice(-4).map(x=>(x.user?'我：':'豚豚：')+x.txt.slice(0,160))
   const answer=await api('agent/chat',me,{workspace:true,mode:how,text:t,history,screen:target,profileTopic:lines.at(-1)?.profileTopic,task:d?.id,draft:!d?draft:undefined})
   if(answer.preview){await updatePolicy('chat',answer.ruleText||t);return}
   if(answer.card){
    const address=t.toUpperCase().match(/RSS|S(?:0[1-9]|1[0-9]|20)(?!\d)/)
    if(address&&!answer.estimate&&(address[0]==='RSS'?'S03':address[0])!==me)changeTarget(address[0]==='RSS'?'S03':address[0])
    saveDraft(answer.card,true);choose('auto')
    if(answer.estimate)request(n=>n+1)
   }
   push({...answer,txt:answer.reply})
   await refresh()
  }finally{wait(false)}
 })
 const requestPolicy=async()=>{
  await send('见面和积分都先问我','rules')
  requestAnimationFrame(()=>document.getElementById('reviewPolicy')?.scrollIntoView({block:'center'}))
 }
 if(!data||!policy)return <section>{error||'正在连接本机豚豚…'}{error&&<div className="row gap"><button onClick={()=>refresh()}>重试</button><button onClick={()=>switchTask('')}>返回我的豚豚</button></div>}</section>
 const w=data.wallet
 const ready=engine?.status==='ready'
 const activeOrder=d?.oid
 const rows:Data[]=[...lines,...(d?.messages||[]).map((m:Data)=>({anchor:m.seq,wire:true,...m}))].sort((a,b)=>a.anchor-b.anchor||Number(!!b.wire)-Number(!!a.wire))
 const names=['拟卡','询问','约定','交接','收货','互评','完成']
 const progress=({ASK:1,OFFER:2,ACTIVE:3,DELIVERED:4,REVIEW:5,DONE:6} as Data)[stage]??0
 const todo=policy.pending.length||policy.draft
 const chips=d?['目前进度','为什么推荐','我的余额','互助日记']:draft?['谁能接单？','图书馆门口，十二点半，给八积分','改成鸡腿饭']:['谁能帮我带份饭','我的余额','我的规则','鼓励我一下']
 const mobile:Data={'谁能帮我带份饭':'带份饭','我的余额':'余额','我的规则':'权限','鼓励我一下':'鼓励我','图书馆门口，十二点半，给八积分':'补全示例','改成鸡腿饭':'换鸡腿饭','目前进度':'进度','为什么推荐':'推荐理由','互助日记':'日记'}
 const welcome=({元气:'来啦！今天想一起搞定什么小任务？',诗意:'小本子翻到新的一页了。有什么事想让我记下？',沉稳:'我在。先说说情况，我们一步一步来。',温柔:'我在呢。今天有什么想一起解决的事？',爽快:'来啦！今天想让我帮什么忙？',严谨:'你好。请告诉我需求，我会列出下一步。'} as Data)[data.style]
 if(location.pathname==='/live-11')return <Live11 protocol={protocol} data={data} engine={engine} act={action} busy={busy} sync={()=>refresh()} error={error} msg={msg}/>
 return <div className="agent">
 {guided?<Entry11 d={d}/>:<OwnerBar s={policy} sync={()=>refresh()} busy={busy} send={q=>send(q,'auto')}/>} 
 <div className="agent-state"><div className="row"><span className={'signal '+(ready?'ready':'')}/><b>{ready?'本机模型已就绪':engine?.status==='loading'?'正在加载本机模型':'模型未就绪 · 规则可用'}</b><small>LFM2.5 1.2B　/　CPU</small></div>
 <a href="/connect">A2A 互联 · {space?'当前演练':'共用演练'} · {engine?.peers?.length||0} 位虚拟同学在线 →</a><a href="/order-13">可用 {money(w.available)}　·　冻结 {money(w.frozen)}</a><a href="/order-12?tab=pending">授权待办　{policy.pending.length}　→</a></div>
 <ModeBar mode={protocol} d={d} busy={busy} online={data.receivers} nearby={!d||['DONE','CANCELLED','REFUNDED_DISPUTE'].includes(stage)?()=>{
   if(draft&&!d){changeTarget('near');request(n=>n+1);document.getElementById('recipients')?.scrollIntoView({block:'start'})}
   else direct('near')
 }:undefined}/>
 {stage==='DONE'&&<FinalDocument key={d.id} d={d}/>}
 {error&&<div className="note between">{error}<button onClick={()=>refresh()}>同步</button><button onClick={()=>switchTask('')}>回到首页</button></div>}
 {msg&&<div className="between">{msg}<button onClick={()=>{show(undefined);refresh()}}>重新同步</button></div>}
 {!guided&&data.incoming.some((x:Data)=>!['DONE','CANCELLED','REFUNDED_DISPUTE'].includes(x.stage))&&<a className="inbox-tip" href="#incoming">收到带饭委托 · 查看并答复 ↓</a>}
 <div className="agent-grid">
 <div className="stack"><section className="conversation">
 <div className="between agent-title"><div className="row"><a href="/order-16" aria-label="选择豚豚形象和性格"><Avatar style={data.style} size={56}/></a><div><h2>和豚豚说说</h2><small>{me}　·　{data.style}型　·　对话留在本机</small></div></div>
 <div className="row"><button disabled={busy} onClick={()=>switchTask('')}>新对话</button><button disabled={busy} onClick={()=>refresh()}>同步进度</button></div></div>
 <div className="messages" aria-label="与豚豚的对话" aria-live="polite" ref={stream}>
 {!d&&<div className="turn"><small>我的豚豚</small><div>{welcome}<br/>你可以说“帮我带份鸡腿饭”，接着补时间和地点，也可以直接聊聊天。分享、见面和用积分都要你点头。</div></div>}
 {rows.map((l,i)=>l.wire?<div className={'turn wire '+(l.sender===me?'mine':'')} key={'p'+l.seq}><small>{l.sender===me?'我的豚豚':l.sender+' 的豚豚'} → {l.recipient==='GROUP'?'本轮同学':l.recipient}　#{l.seq}　{time(l.at)}</small><div>{l.text}</div></div>:
 <div className={'turn '+(l.user?'mine':'')} key={'c'+i}><small>{l.user?'我':tags[l.source]||'我的豚豚'}{l.ms!=null?'　·　'+(l.ms/1000).toFixed(1)+' 秒':''}</small>
 <div>{l.txt}{l.link&&<a className="turn-link" href={l.link}>{l.link==='#workspace'?'到本页任务卡筛选 ↓':l.link.startsWith('/order-15?category=')?'查看同类候选与排序':'查看详情'}</a>}</div></div>)}
 {pending&&<div className="turn writing" role="status">豚豚正在本机回复…</div>}
 </div>
 <div className="compose"><div className="row shortcuts">{chips.map(t=><button disabled={busy} key={t} onClick={()=>send(t,'auto')} aria-label={t}><span className="long-chip">{t}</span><span className="short-chip">{mobile[t]||t}</span></button>)}</div>
 <textarea aria-label="给豚豚发消息" maxLength={240} rows={2} value={text} placeholder={d?'问问这单的进度，或说点别的…':draft?'接着补充，或说“改到南门，给 10 积分”…':'告诉我你的需求，或问问你的授权规则…'} onChange={e=>type(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();if(!busy)send(text)}}}/>
 <div className="between"><select aria-label="交互方式" value={mode} onChange={e=>choose(e.target.value)}><option value="auto">自动识别</option><option value="chat">随便聊聊</option>{!d&&<option value="card">整理带饭卡</option>}<option value="rules">管理授权</option></select>
 <button className="primary send" disabled={busy||!text.trim()} onClick={()=>send(text)}>发送 ↑</button></div>
 <p>只填虚拟信息。聊天不代替确认，刷新会清除闲聊内容。</p>
 {(todo||draft||d)&&<a className="jump btn" href="#workspace">{todo?'查看授权详情':d?'去处理任务':'去核对任务卡'} ↓</a>}</div></section>
 {d&&<details className="exchange-more"><summary>查看 A2A 通信与导出记录</summary><a className="btn gap" href="/protocol-11.pdf" download="豚豚带饭-A2A协议.pdf">下载协议 PDF ↓</a><Exchange d={d}/><Protocol d={d}/></details>}</div>
 <div className="stack" id="workspace" data-task={d?.id} data-order={d?.oid} data-helper={d?.helper} data-stage={stage}>
 {data.proposals?.length>0&&<section className="policy-panel"><h3>A2A 来访委托 · {data.proposals.length} 份待核对</h3>
 {data.proposals.map((v:Data)=><div key={v.id} className="box"><div className="between"><b>{v.sender}　{v.card.food} · {money(v.card.reward)} 积分</b><small>{Math.max(0,v.until-data.now)} 秒内有效</small></div>
 <p>{v.card.by} 前送至{v.card.place}。核对后才可邀请其他同学。</p>
 <div className="row gap"><a className="btn primary" href={handoffLink(v)}>核对这份委托 →</a>
 <button disabled={busy} className="warn" onClick={()=>run(async()=>{await api('lab/meal',me,{cmd:'decline-proposal',handoff:v.id});await refresh()})}>拒绝委托</button></div>
 </div>)}</section>}
 {!guided&&<PersonalDesk binding={protocol.value} data={data} begin={direct} busy={busy} sync={()=>refresh()} canDraft={!draft&&(!d||['DONE','CANCELLED','REFUNDED_DISPUTE'].includes(stage))}/>}
 {!guided&&<Invitations data={data} sync={()=>refresh()}/>}
 {todo?<RuleCard s={policy} busy={busy} update={(cmd,t,x)=>run(()=>updatePolicy(cmd,t,x))}/>:null}
 {(d||draft)&&<section className="routebar"><div className="between"><h2>{stages[stage]||'请核对任务卡'}</h2><small>{d?'第 '+d.round+' 轮 · 已询问 '+d.seen.length+' 位':'未发送'}</small></div>
 {(!d||stage in {ASK:1,OFFER:1,ACTIVE:1,DELIVERED:1,REVIEW:1,DONE:1})&&<div className="ticks">{names.map((n,i)=><span key={n} className={i<progress?'past':i===progress?'here':''}>{n}</span>)}</div>}</section>}
 {!data.permitted&&!activeOrder&&!draft&&<div className="note restricted">当前已关闭{!policy.meet?'见面':''}{!policy.points&&!policy.meet?'和':''}{!policy.points?'积分申请':''}。可以先看人选，邀请会被拦住。
 <div className="row gap">{!policy.draft&&<button disabled={busy} onClick={requestPolicy}>预览改为先问我</button>}<a className="btn" href="/order-12">核对授权</a></div></div>}
 {!d&&!draft&&<section className="starter">
 <small>带饭互助　 /　 01</small><h2>从一句话开始</h2><div className="sample">{example}</div>
 <div className="row"><button className="primary" disabled={busy} onClick={()=>send(example,'card')}>{guided?'生成任务卡':'用这句话试试'}</button><button disabled={busy} onClick={()=>saveDraft(emptyCard,true)}>手动填卡</button></div>
 <hr/>{['先核对餐品、交接点、时间和积分','授权后，每轮只问最多三位同学','两位主人确认约定，才冻结积分','收货后再放款，互评并生成日记'].map((v,i)=><div className="mini-step" key={v}><b>0{i+1}</b>{v}</div>)}
 </section>}
 {!d&&draft&&<section className="task-block"><div className="between"><h2>带饭任务卡</h2><button className="tiny" disabled={busy} onClick={()=>saveDraft(null,true)}>清空草稿</button></div>
 <Editor options={data} base={draft} resetKey={String(revision)} update={saveDraft}/>
 <p className="gap">可以继续对话，或直接修改这四项。修改后会重新筛选。</p>
 <Recipients binding={protocol.value} screen={target} filter={changeTarget} receivers={data.receivers||{}} card={draft} policy={policy} busy={busy} act={action} requested={requested} ask={requestPolicy}/></section>}

 {d&&<Actions key={d.id+'-'+d.stage+'-'+d.round} d={d} busy={busy} options={data} act={action} preview={preview} prepare={previewCard}/>}
 {data.tasks.length>0&&<section><div className="between"><h3>历史会话</h3><small>共 {data.tasks.length} 笔</small></div><select className="w-full gap" aria-label="切换历史会话" disabled={busy} value={d?.id||''} onChange={e=>switchTask(e.target.value)}><option value="">查看另一笔…</option>{data.tasks.map((v:Data)=><option key={v.id} value={v.id}>{v.oid?'#'+v.oid:v.id.slice(0,5)} · {v.card.food} · {v.card.by} · {stages[v.stage]}</option>)}</select></section>}
 {!d&&!draft&&<section className="quick-links"><div className="between"><h3>你来定边界</h3><a href="/order-12">授权中心 →</a></div>
 <p>手机号、宿舍号、课表和实时定位始终保密。可以告诉我“以后不要聊考试成绩”。</p><div className="row gap"><button disabled={busy} onClick={()=>send('我的规则','rules')}>看我的规则</button>
 <a className="btn" href="/order-16">换个性格</a><a className="btn" href="/order-15">看匹配方法</a></div></section>}
 </div></div></div>
}

