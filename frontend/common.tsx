import {useState} from 'react'
export type Data=Record<string,any>
export {money,cents} from './math.mjs'
export const uid=()=>crypto.randomUUID()
const params=new URLSearchParams(location.search)
export const receiving=location.pathname==='/respond'
export const fixedInvitation=receiving&&!params.has('live')?params.get('task'):null
if(fixedInvitation){
 params.set('incoming',fixedInvitation);params.delete('task')
 history.replaceState(null,'',location.pathname+'?'+params)
}
export const me=receiving?(params.get('peer')||''):'S01'
const supplied=receiving?new URLSearchParams(location.hash.slice(1)).get('inbox'):null
const slot='tuntun.inbox.'+me
if(supplied)sessionStorage.setItem(slot,supplied)
export const inboxKey=supplied||(receiving&&params.has('paired')?sessionStorage.getItem(slot):null)
export const missingRoom=receiving&&params.has('paired')&&!inboxKey
if(supplied){
 params.set('paired','1')
 history.replaceState(null,'',location.pathname+'?'+params)
}
if(location.pathname==='/admin'){
 const token=new URLSearchParams(location.hash.slice(1)).get('practice')
 if(token!==null){
  if(!/^[a-f0-9]{32}$/.test(token))throw Error('无效的管理端演练链接')
  sessionStorage.setItem('tuntun.practice',token)
  history.replaceState(null,'',location.pathname+location.search)
 }
}
export const space=receiving&&params.has('live')?(inboxKey||''):(sessionStorage.getItem('tuntun.practice')||'')
export function taskURL(tid:string){
 const q=new URLSearchParams(receiving?location.search:'')
 if(tid)q.set('task',tid);else q.delete('task')
 return location.pathname+(q.size?'?'+q:'')
}
export const sharedRoom=!!space&&space===sessionStorage.getItem('tuntun.sdkRoom')
export const localKey=(name:string)=>(me==='S01'?name:name+'.'+me)+(space?'-'+space:'')
export const labels:Data={SPLIT_TOO_SMALL:'双方至少分到 0.01 积分，请选择全退或全放',INVALID_STATE:'订单已更新，请先同步进度',NOT_FOUND:'未找到对应记录',IDEMPOTENCY_CONFLICT:'请求内容已变化，请重新确认',DAILY_LIMIT:'超过每日上限',PER_ORDER_LIMIT:'超过单笔上限',INSUFFICIENT:'可用积分不足',INVALID_INPUT:'请检查输入范围',ORDER_EXPIRED:'已超时退回',CONFLICT:'重复提交或状态冲突',FORBIDDEN:'请核对当前身份',STALE_VERSION:'记录已更新，请刷新',BAD_REVIEW:'当前不可评价'}
export async function api(path:string,actor=me,body?:Data,sandbox?:string){
 if(sandbox!==undefined&&!(path==='practice'?sandbox==='new':/^[a-f0-9]{32}$/.test(sandbox)))throw Error('沙盒失效，请重新演练')
 if(!sandbox&&receiving&&path==='snapshot')path='agent/ledger'
 if(receiving&&path==='agent/chat')path='agent/mine'
 if(receiving&&path==='agent/candidates')path='agent/estimate'
 const r=await fetch('/api/v1/'+path,{method:body?path==='me/limits'?'PUT':'POST':'GET',headers:{...(sandbox?(path==='practice'?{}:{'X-Practice':sandbox}):receiving&&params.has('live')?(inboxKey?{'X-Inbox-Key':inboxKey}:{}):space&&path!=='practice'?{'X-Practice':space}:{}),'Content-Type':'application/json','X-Demo-Actor':actor,'Idempotency-Key':uid()},body:JSON.stringify(body)})
 const v=await r.json()
 if(!r.ok)throw Error(labels[v.detail]||v.detail||'服务暂不可用')
 return v
}
export function useTask(){
 const [note,set]=useState(''),[busy,lock]=useState(false)
 async function run(fn:()=>Promise<any>){if(busy)return;lock(true);set('');try{set(await fn()||'')}catch(e:any){set('操作未执行 · '+e.message)}finally{lock(false)}}
 return {run,busy,msg:note&&<div role="status" className="note">{note}</div>}
}
export function Table({head,rows}:{head:string,rows:any[][]}){return <div className="scroll"><table><thead><tr>{head.split(' ').map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{rows.map((row,i)=><tr key={i}>{row.map((v,j)=><td key={j}>{v}</td>)}</tr>)}</tbody></table>{!rows.length&&<p>还没有记录</p>}</div>}
