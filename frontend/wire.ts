import {space,uid,type Data} from './common'
export const ids=Array.from({length:20},(_,i)=>'S'+String(i+1).padStart(2,'0'))
export const rootFor=(s:string)=>s==='S01'?'':'/agents/'+s
export const cardFor=(s:string)=>rootFor(s)+'/.well-known/agent-card.json'
export const stateOf=(t?:Data)=>t?.status?.state?.replace('TASK_STATE_','')||''
export const responseOf=(t?:Data)=>t?.status?.message?.parts[0].text
export const taskNames:Data={WORKING:'等待主人决定',INPUT_REQUIRED:'请继续补充',COMPLETED:'已完成',REJECTED:'未获许可',CANCELED:'已撤回'}
const phaseTitles:Data={OWNER_REVIEW:'等待主人核对',ASK:'等待候选方答复',OFFER:'等待核对约定',ACTIVE:'互助进行中',DELIVERED:'已送达待确认',REVIEW:'等待双方评价',DONE:'已完成互评',DISPUTED:'等待人工核对',CANCELLED:'主人已取消',DECLINED:'主人已拒绝',EXPIRED:'委托已失效',REFUNDED_DISPUTE:'人工核对结束'}
export const taskLabel=(t?:Data)=>phaseTitles[t?.metadata?.phase]||taskNames[stateOf(t)]
export const handoffLink=(v:Data,binding='JSONRPC')=>'/demo/11?'+new URLSearchParams({proposal:v.id,actor:v.sender,binding})
export const asUser=(text:string,previous?:Data)=>({message:{messageId:uid(),role:'ROLE_USER',parts:[{text}],
 ...(stateOf(previous)==='INPUT_REQUIRED'?{taskId:previous?.id,contextId:previous?.contextId}:{})},configuration:{returnImmediately:true}})

export function download(name:string,content:any){
 const link=document.createElement('a')
 link.href=URL.createObjectURL(new Blob([JSON.stringify(content,null,2)],{type:'application/json'}))
 link.download=name+'.json';link.click()
 setTimeout(()=>URL.revokeObjectURL(link.href),1000)
}
export type Trace={binding:string,method:string,url:string,status:number,body?:Data,result:Data,ms:number}
export async function wire(peer:string,actor:string,binding:string,method:string,params:Data={},record?:(v:Trace)=>void){
 let url=rootFor(peer),body:Data|undefined
 const rpc=binding==='JSONRPC',id=uid()
 if(method==='AgentCard')url=cardFor(peer)
 else if(rpc){
  url+='/a2a'
  body={jsonrpc:'2.0',method,id,params}
 }else{
  url+='/rest'
  if(method==='SendMessage'){url+='/message:send';body=params}
  if(method==='GetTask')url+='/tasks/'+encodeURIComponent(params.id)
  if(method==='CancelTask'){url+='/tasks/'+encodeURIComponent(params.id)+':cancel';body=params}
  if(method==='ListTasks')url+='/tasks?'+new URLSearchParams(params)
 }
 const now=performance.now()
 const r=await fetch(url,{method:body?'POST':'GET',cache:'no-store',
  headers:{'Content-Type':'application/json','A2A-Version':'1.0','X-Demo-Actor':actor,...(space?{'X-Practice':space}:{})},body:JSON.stringify(body)})
 const result=await r.json()
 record?.({binding,method,url,status:r.status,body,result,ms:Math.round(performance.now()-now)})
 if(!r.ok||result.error)throw Error(result.error?.message||result.message||result.detail||'对方没有返回有效响应')
 if(method==='AgentCard'){
  if(!result.supportedInterfaces.some((x:Data)=>x.protocolBinding===binding&&x.protocolVersion==='1.0'&&new URL(x.url).pathname===rootFor(peer)+(rpc?'/a2a':'/rest')))throw Error('名片未声明这个接口')
  return result
 }
 if(rpc&&result.id!==id)throw Error('响应编号不匹配，请重新查询')
 return rpc?result.result:result
}

