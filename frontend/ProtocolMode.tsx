import {useEffect,useState} from 'react'
import {api,localKey,me,type Data} from './common'
import {download} from './wire'
import './protocolMode.css'

export const modeName=(b?:string)=>b==='HTTP+JSON'?'HTTP+JSON':'JSON-RPC'
export const eventMessage=(e:Data)=>(e.request.params||e.request).message
export function useProtocol(){
 const key=localKey('a2a.binding')
 const [value,set]=useState(()=>(new URLSearchParams(location.search).get('binding')||sessionStorage.getItem(key))==='HTTP+JSON'?'HTTP+JSON':'JSONRPC')
 return {value,change:(mode:string)=>{sessionStorage.setItem(key,mode);set(mode)}}
}
export function ModeBar({mode,d,busy,nearby,online}:{mode:ReturnType<typeof useProtocol>,d?:Data,busy:boolean,nearby?:()=>void,online?:Data}){
 const peers=Object.keys(online||{}).filter(x=>x!==me).sort()
 return <div className="mode-panel">
 <div className="between"><div className="row">
 <label>A2A 1.0 · 协议模式 <select aria-label="协议模式" value={mode.value} disabled={busy} onChange={e=>mode.change(e.target.value)}>
 <option value="JSONRPC">JSON-RPC 2.0</option><option value="HTTP+JSON">HTTP+JSON</option></select></label>
 {online&&<small className="online-desks">主页在线　{[me,...peers].join(' · ')}</small>}</div>
 {nearby&&<button className="primary" disabled={busy} onClick={nearby}>预览附近同学 · 最多 3 位</button>}</div>
 <p>{d?'这单使用 '+modeName(d.binding)+'。切换只影响新邀请和私信。':'发送后，本单的协商、交接和互评沿用同一模式。'}{mode.value==='HTTP+JSON'?'　POST /rest/message:send':'　POST /a2a · SendMessage'}</p>
 </div>
}
export function FinalDocument({d}:{d:Data}){
 const [file,show]=useState<Data>(),[error,report]=useState(''),[retry,again]=useState(0)
 useEffect(()=>{
  let active=true
  report('');show(undefined)
  api('agent/document?task='+encodeURIComponent(d.id)).then(result=>{
   if(active)show(result)
  }).catch(e=>{if(active)report(e.message)})
  return()=>{active=false}
 },[d.id,retry])
 if(error)return <div className="note" role="alert">读取订单 JSON 失败 · {error} <button onClick={()=>again(n=>n+1)}>重试</button></div>
 if(!file||file.task!==d.id)return <p>正在读取互评记录…</p>
 return <div className="final-document" data-export={file.task}>
 <div className="between"><div><strong>双方已互评 · 本单 JSON 已生成</strong>
 <p>#{file.order}　{file.owner} → {file.helper}　·　{modeName(file.binding)}　·　{file.messages.length} 条事件 / {file.exchanges.length} 次收发</p></div>
 <button className="primary" onClick={()=>download('A2A-'+file.task+(me===file.owner?'':'-'+me),file)}>导出本单 JSON ↓</button></div>
 <details><summary>预览消息格式 · {file.viewer===file.owner?'发起人记录':'仅与我有关的记录'}</summary>
 <pre className="scroll">{JSON.stringify(file,null,2)}</pre></details>
 </div>
}

