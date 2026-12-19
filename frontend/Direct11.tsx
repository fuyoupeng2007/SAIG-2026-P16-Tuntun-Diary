import {useState,useEffect,useRef} from 'react'
import {api,space,me,receiving,type Data} from './common'
import {ids} from './wire'
import './direct11.css'

export const peerName=(peer:string)=>peer==='S03'?'RSS · S03':peer
export const peerOptions=ids.filter(x=>x!==me).map(x=><option key={x} value={x}>{peerName(x)}</option>)

export function PairLink({peer,online,received=false}:{peer:string,online:boolean,received?:boolean}){
 const [link,set]=useState(''),[copied,flash]=useState(''),[error,warn]=useState('')
 useEffect(()=>{
  let active=true
  const base=location.origin+(peer==='S01'?'/agent':'/respond?peer='+peer+'&live=1')
  set('');warn('');flash('')
  if(!space)set(base)
  else if(!receiving)api('agent/pair?peer='+peer).then(x=>{if(active)set(base+'#inbox='+x.key)}).catch(e=>{if(active)warn(e.message)})
  return()=>{active=false}
 },[peer])
 const ready=peer==='S01'?link.endsWith('/agent'):link.includes('peer='+peer+'&')
 return <div className="pair-link">
 <div className="row"><span className={'pair-status '+(online?'paired':'')}>{received?'对方已收到':online?'对方在线':'等待对方上线'}</span>
 {ready&&<><a href={link} target="_blank" rel="noopener noreferrer" className="btn">打开对方的豚豚 ↗</a>
 <button onClick={async()=>{try{await navigator.clipboard.writeText(link);flash('已复制，在另一个浏览器中粘贴即可。')}catch{flash(link)}}}>复制对方链接</button></>}</div>
 {(copied||error)&&<p role="status">{error||copied}</p>}
 </div>
}

export function OrderTalk({d,me,receivers={},update}:{d:Data,me:string,receivers?:Data,update:(r:Data)=>void}){
 const owner=me===d.owner
 const peers:string[]=!owner?[d.owner]:d.stage==='ASK'?Object.keys(d.agents).filter(x=>d.agents[x]==='ASK_OWNER'):d.helper?[d.helper]:[]
 const [picked,pick]=useState(''),[input,type]=useState(''),[busy,lock]=useState(false),[error,warn]=useState('')
 const box=useRef<HTMLDivElement>(null)
 const to=peers.includes(picked)?picked:peers[0]
 const chat=d.messages.filter((m:Data)=>m.kind==='NOTE'&&[m.sender,m.recipient].includes(to))
 const active=to&&['ASK','OFFER','ACTIVE','DELIVERED'].includes(d.stage)
 useEffect(()=>{if(box.current)box.current.scrollTop=box.current.scrollHeight},[chat.length,to])
 useEffect(()=>{type('');warn('')},[d.id,to])
 if(!active)return null
 const seen=receivers[to]||0
 const pending=d.messages.filter((m:Data)=>m.recipient===to&&['REQUEST','NOTE'].includes(m.kind)).at(-1)
 const send=async()=>{
  if(!input.trim()||busy)return
  lock(true);warn('')
  try{
   const r=await api('lab/meal',me,{cmd:'note',id:d.id,version:d.version,text:input.trim(),to})
   type('');update(r)
  }catch(e:any){warn(e.message)}finally{lock(false)}
 }
 return <div className="order-chat">
 <div className="between"><h3>本单留言</h3>{peers.length===1?<b>发给 {peerName(to)}</b>:<select aria-label="留言收件人" disabled={busy} value={to} onChange={e=>pick(e.target.value)}>{peers.map(x=><option key={x} value={x}>{peerName(x)}</option>)}</select>}</div>
 {owner&&<PairLink key={to} peer={to} online={to in receivers} received={!!pending&&seen>=pending.seq}/>}
 <div className="order-stream" ref={box} aria-live="polite">
 {!chat.length&&<p>只发给 {peerName(to)}。可以商量餐品、时间或公共交接点。</p>}
 {chat.map((m:Data)=><div key={m.seq} className={me===m.sender?'my-note':'their-note'}><small>{me===m.sender?'我':peerName(m.sender)}　{new Date(m.at*1000).toLocaleTimeString('zh-CN',{hour12:false,timeZone:'Asia/Shanghai'})}</small><div>{m.text}</div></div>)}
 </div>
 <form className="row" onSubmit={e=>{e.preventDefault();send()}}>
 <input aria-label="本单留言" maxLength={160} value={input} disabled={busy} onChange={e=>type(e.target.value)} placeholder={owner?'比如，方便帮我带这份饭吗？':'比如，可以，到了我告诉你。'}/>
 <button className="primary" disabled={busy||!input.trim()}>{busy?'发送中…':'发送留言'}</button></form>
 {error&&<div role="alert" className="note">{error}</div>}
 <p>留言保存在本单记录里。请勿输入隐私。接单、改约和结算请点对应按钮。</p>
 </div>
}

