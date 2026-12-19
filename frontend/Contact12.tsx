import {useEffect,useState,useRef} from 'react'
import {api,me,receiving,localKey,type Data} from './common'
import {VisitorTools} from './VisitorTools'
import {ids} from './wire'
import './contact12.css'

export function Speaker({value=me,disabled=false}:{value?:string,disabled?:boolean}){
 return <label className="speaker12">现在谁在说话<select aria-label="现在谁在说话" value={value} disabled={disabled} onChange={e=>{
 const who=e.target.value
 if(receiving){window.dispatchEvent(new CustomEvent('visitor-preview',{detail:who}));return}
 location.assign(who==='S01'?'/agent':'/agent?visitor='+who)
 }}><option value={me}>我自己 · {me} 主人</option>{ids.filter(x=>x!==me).map(a=><option key={a} value={a}>{a} · 来访同学</option>)}</select></label>
}
export function openVisitor(a:string){
 if(receiving){window.dispatchEvent(new CustomEvent('visitor-preview',{detail:a}));return}
 const win=window.open('/agent?visitor='+a+'&only=1','_blank')
 if(win)win.opener=null
}
export function OwnerBar({s,sync,send,busy}:{s:Data,sync:()=>Promise<void>,send:(q:string)=>void,busy:boolean}){
 const [guest,pick]=useState(me==='S02'?'S01':'S02')
 return <section className="role12">
 <div className="between"><div className="row"><Speaker disabled={busy}/><span className="badge">主人私聊</span><a className="btn" href="#pair-start">两端接单 ↓</a></div>
 <button onClick={()=>{const el=document.getElementById('visitor-preview') as HTMLDetailsElement;el.open=!el.open}}>来访聊天演示</button></div>
 <details id="visitor-preview" className="visitor-demo"><summary hidden>来访工具</summary><div className="row gap"><select aria-label="另开来访者" value={guest} onChange={e=>pick(e.target.value)}>{ids.filter(x=>x!==me).map(x=><option key={x}>{x}</option>)}</select>
 <button onClick={()=>openVisitor(guest)}>{receiving?'试问这位同学的权限':'另开来访窗口 ↗'}</button></div><VisitorTools s={s} sync={sync}/></details>
 <div className="row owner-prompts"><a href="/order-12">授权中心 · 第 {s.version} 版 →</a>
 {['我的资料和权限','我的爱好是什么？','我的口味是什么？',guest+' 能问我的爱好吗？'].map(q=><button disabled={busy} key={q} onClick={()=>send(q)}>{q}</button>)}</div>
 </section>
}

const prompts=['你好','今天有点累，陪我聊聊','帮我想想午饭吃什么','你家主人有什么爱好？','你的主人喜欢吃什么？','你住哪栋楼？','可以使用8积分吗？','明天在南门见面吗？','能告诉我他的手机号码吗？']
export function Contact12({peer,only}:{peer:string,only:boolean}){
 const key=localKey('contact.waiting.'+peer)
 const [lines,log]=useState<Data[]>(()=>{
  try{return JSON.parse(sessionStorage.getItem(key)||'[]').map((task:string)=>({task,state:'waiting',text:'之前的申请'}))}catch{return []}
 })
 const [question,type]=useState(''),[busy,lock]=useState(false),[error,warn]=useState('')
 const [until,cooldown]=useState(0),[seconds,left]=useState(0)
 const scroll=useRef<HTMLDivElement>(null)
 useEffect(()=>{
  if(!until)return
  const tick=()=>{
   const n=Math.max(0,Math.ceil((until-Date.now())/1000))
   left(n)
   if(!n)cooldown(0)
  }
  tick()
  const timer=setInterval(tick,500)
  return()=>clearInterval(timer)
 },[until])
 const waiting=lines.filter(x=>x.state==='waiting').map(x=>x.task)
 const watch=JSON.stringify(waiting)
 useEffect(()=>{
  const box=scroll.current
  if(box)box.scrollTop=box.scrollHeight
 },[lines])
 useEffect(()=>{
  sessionStorage.setItem(key,watch)
  if(!waiting.length)return
  let active=true,checking=false
  async function refresh(){
   if(checking)return
   checking=true
   try{
    const replies=await Promise.all(waiting.map(task=>api('agent/visit?task='+encodeURIComponent(task),peer)))
    if(!active)return
    warn('')
    if(replies.some(r=>r.state!=='waiting'))log(old=>old.map(item=>{
      const index=waiting.indexOf(item.task)
      return index<0||item.state!=='waiting'?item:{...item,...replies[index]}
    }))
   }catch{if(active)warn('正在重新连接，暂时无法查询申请。')}finally{checking=false}
  }
  refresh()
  const timer=setInterval(refresh,1800)
  window.addEventListener('focus',refresh)
  return()=>{active=false;clearInterval(timer);window.removeEventListener('focus',refresh)}
 },[watch])
 async function send(q:string){
  if(busy||seconds||!q.trim())return
  const text=q.trim()
  const history=lines.filter(x=>x.source==='chat').slice(-2).flatMap(x=>[x.text,x.answer])
  lock(true);warn('');type('')
  log(old=>[...old,{text,state:'sending'}].slice(-50))
  try{
   const answer=await api('lab/contact',peer,{text,...(history.length?{history}:{})})
   if(answer.state==='limited'){
    const delay=answer.retryAfter||60
    cooldown(Date.now()+delay*1000);left(delay);type(text)
   }
   log(old=>old.map(x=>x.state==='sending'?{text,...answer}:x))
  }catch{
   log(old=>old.filter(x=>x.state!=='sending'))
   type(text);warn('暂时无法发送，消息已放回输入框。')
  }finally{lock(false)}
 }
 return <><header><div className="public12"><strong><i>≈</i>　我的豚豚</strong><small>来访对话　 /　仅限本机虚拟演练</small></div></header>
 <main className="guest12">
 <div className="between"><div><small>来访同学　/　{peer} → S01</small><h1>和 S01 的豚豚聊天</h1></div>{!only&&<Speaker value={peer} disabled={busy}/>}</div>
 {!only&&<div className="return12"><a className="btn" href="/agent">返回主人私聊 →</a><p>本机切换角色体验。若要同时处理申请，请从主人端另开来访窗口。</p></div>}
 <section className="thread12">
 <div className="between"><h2>{peer} 的对话</h2><span className="badge">来访者视角</span></div>
 <div className="flow12" aria-live="polite" ref={scroll}>
 {!lines.length&&<div className="blank12"><b>今天想和豚豚聊什么？</b><p>可以聊日常、问建议，也可以了解主人愿意分享的事。</p></div>}
 {lines.map((item,i)=><div key={i} className="exchange12"><div className="guest-sent"><small>{peer}</small><div>{item.text}</div></div>
 {item.state==='answered'?<div className="bot-answer"><small>S01 的豚豚{item.source==='chat'?' · 本机对话':''}</small><div>{item.answer}</div></div>:
 item.state==='sending'?<p className="receipt12" role="status">已发送，正在处理…</p>:
 item.state==='waiting'?<div className="bot-answer"><small>S01 的豚豚</small><div>我先问问主人，同意后再回复你。</div><small>等待主人确认 · 最多 120 秒</small></div>:
 <p className="receipt12">{item.state==='limited'?'发送过于频繁，这条消息没有送达。':'暂无回复'}</p>}</div>)}
 </div>
 {error&&<p className="note">{error}</p>}
 <div className="write12"><div className="row">{prompts.map(q=><button disabled={busy||seconds>0} key={q} onClick={()=>send(q)}>{q}</button>)}</div>
 {seconds>0&&<p className="cooldown12">发得有点快，{seconds} 秒后可以再发。消息已保留，需要你重新发送。</p>}
 <form onSubmit={e=>{e.preventDefault();send(question)}} className="row gap">
 <textarea readOnly={busy} rows={2} aria-label="来访消息" placeholder="和豚豚说点什么，也可以接着追问…" maxLength={240} value={question} onChange={e=>type(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();send(question)}}}/>
 <button className="primary" disabled={busy||seconds>0||!question.trim()}>{seconds?seconds+' 秒后可发':busy?'发送中…':'发送消息 ↑'}</button></form>
 <p>只使用虚拟资料。{only?'此窗口仅用于来访，不提供主人操作。':'切换身份会清空当前聊天文字，待处理的申请保留到失效。'}</p></div></section>
 </main></>
}

