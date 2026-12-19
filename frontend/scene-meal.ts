import {useEffect,useRef,useState} from 'react'
import {api,localKey,useTask,type Data} from './common'
import {useSaved} from './Stage'
export function useMealScene(key:string){
 const [taskId,remember]=useSaved<string>(key+'.id','')
 const [data,update]=useState<Data>(),[err,warn]=useState(''),[preview,show]=useState<Data>()
 const seq=useRef(0)
 const {run,busy,msg}=useTask()
 const d=data?.task
 async function sync(id=taskId){
  const current=++seq.current
  try{
   const x=await api('tasks'+(id?'?task='+encodeURIComponent(id):''))
   if(seq.current===current){update(x);warn('')}
   return x
  }catch(e:any){if(seq.current===current)warn(e.message)}
 }
 useEffect(()=>{
  sync()
  const t=setInterval(()=>{if(!document.hidden)sync()},taskId?2300:6500)
  return()=>{seq.current++;clearInterval(t)}
 },[taskId])
 function current(id:string){
  remember(id)
  if(id)sessionStorage.setItem(localKey('meal.current'),id)
  else sessionStorage.removeItem(localKey('meal.current'))
 }
 const prepare=(card:Data)=>run(async()=>{
  const r=await api('lab/meal','S01',{cmd:'preview',id:d?.id,card})
  show({...r,card})
 })
 const act=(cmd:string,a='S01',extra:Data={})=>run(async()=>{
  const x=await api('lab/meal',a,{cmd,id:d?.id,version:d?.version,...extra})
  show(undefined)
  if(x.id!==taskId)current(x.id)
  await sync(x.id)
 })
 const invite=(extra:Data={})=>{
  if(!preview?.batch.length)return
  return act(d?'next':'open','S01',{...extra,authorize:true,card:preview.card,audience:preview.batch.map((v:Data)=>v.id)})
 }
 const reset=()=>{current('');show(undefined);update(x=>({...x,task:null}));sync('')}
 return {d,data,taskId,err,busy,msg,sync,prepare,preview,hide:()=>show(undefined),act,invite,reset}
}

