import {useState} from 'react'
import {eventMessage,modeName} from './ProtocolMode'
import {download} from './wire'
import type {Data} from './common'
export default function Exchange({d}:{d:Data}){
 const trace=d.exchanges||[]
 const [i,pick]=useState(0)
 const e=trace[i]
 if(!e)return null
 const reqs=trace.filter((x:Data)=>x.kind==='REQUEST')
 const round=reqs.length?eventMessage(reqs[0]).parts[1].data.round:null
 const first=reqs.filter((x:Data)=>eventMessage(x).parts[1].data.round===round)
 const overlap=first.length>1&&Math.max(...first.map((x:Data)=>x.started))<=Math.min(...first.map((x:Data)=>x.finished))
 return <section className="exchange">
 <div className="between"><h3>A2A 1.0 通信记录</h3><button onClick={()=>download('a2a-'+d.id.slice(0,8),trace)}>下载 A2A 报文</button></div>
 <p>{e.transport==='HTTP'?'本机 HTTP · '+modeName(e.binding):'进程内测试'}　/　{trace.length} 次收发{overlap?'　/　首轮 '+first.length+' 位并发':''}</p>
 <details><summary>核对请求与回执</summary>
 <select aria-label="选择消息编号" value={i} onChange={v=>pick(+v.target.value)}>{trace.map((x:Data,n:number)=><option key={n} value={n}>{n+1}　{x.sender} → {x.peer}　{x.kind}</option>)}</select>
 <p>POST {e.url}　·　{e.finished-e.started} ms</p>
 <pre className="scroll">{JSON.stringify({request:e.request,response:e.response},null,2)}</pre></details>
 </section>
}

