import {useEffect,useRef,useState,type ReactNode} from 'react'
import {api,localKey,type Data} from './common'
import {ThemeToggle,DemoGuideButton} from './theme'
import './stage.css'
export const program=['13','12','15','14','16','11']
export const scenes:Record<string,[string,string,string[],string]>={
 '13':['担保结算','12 积分从谁的账户出去，什么时候到账？',['发单冻结','收货放款','无人接单','人工裁决','核对账簿'],'冻结与退回 40　账本 25　限额 15　说明 20'],
 '12':['授权中心','让豚豚知道什么能说，哪些事必须先问你。',['设置权限','确认规则','来访试问','逐次决定','防骚扰'],'防套话 40　本人确认 25　防骚扰 20　说明 15'],
 '15':['需求匹配','如果第一轮没人接，下一轮该问哪三位？',['一句求助','选择人选','扩大一轮','接单结果','十题实测'],'十题平均轮次 35　人数上限 25　排序理由 20　说明 20'],
 '14':['互评信用','完成一单，算清双方的分数是怎么变的。',['样本底账','双方互评','复算信用','异常识别','查看依据'],'分数公式 35　异常识别 30　界面 15　说明 20'],
 '16':['豚豚日记','把同一场协商，讲成六种性格的故事。',['选性格','看协商','对照事实','切换语气','导出图片'],'性格一致 35　事实准确 30　分享图 15　说明 20'],
 '11':['带饭互助','说一句“谁能帮我带饭”，再和三只豚豚商量。',['多轮拟卡','三方询问','改约确认','交付放款','互评完成'],'全流程 35　主人确认 20　消息协议 20　对话进度 15　说明 10']
}
export function useSaved<T>(name:string,initial:T):[T,(v:T)=>void]{
 const key=localKey('stage.'+name)
 const [v,set]=useState<T>(()=>{try{return JSON.parse(sessionStorage.getItem(key)||'null')??initial}catch{return initial}})
 return [v,x=>{sessionStorage.setItem(key,JSON.stringify(x));set(x)}]
}
export function useLive(path:string,ms=0,actor='S01',sandbox?:string){
 const [data,set]=useState<Data>(),[error,warn]=useState('')
 const seq=useRef(0)
 async function refresh(){
  const tag=++seq.current
  try{const d=await api(path,actor,undefined,sandbox);if(tag===seq.current){set(d);warn('')}return d}
  catch(e:any){if(tag===seq.current)warn(e.message);return null}
 }
 useEffect(()=>{
  refresh()
  const t=ms?setInterval(()=>{if(!document.hidden)refresh()},ms):undefined
  return()=>{seq.current++;clearInterval(t)}
 },[path,ms,actor,sandbox])
 const hint=error?<div role="alert" className="note between">无法同步 · {error}<button onClick={refresh}>重新连接</button></div>:null
 return {data,refresh,hint,offline:!!error}
}
export function Stat({name,value,note}:{name:string,value:ReactNode,note?:ReactNode}){
 return <div className="stage-stat"><span>{name}</span><b>{value}</b>{note&&<p>{note}</p>}</div>
}
export function Lead({tag,title,children}:{tag:string,title:string,children?:ReactNode}){
 return <div className="stage-lead"><small>{tag}</small><h2>{title}</h2>{children}</div>
}
export function Stage({code,step,done=false,children,onSelect,embedded}:{embedded?:boolean,code:string,step:number,done?:boolean,children:ReactNode,onSelect?:(i:number)=>void}){
 const [title,sub,steps,score]=scenes[code]
 const next=program[program.indexOf(code)+1]
 return <div className={'stage stage-'+code}>
 {!embedded&&<div className="stage-caption"><div><small>现场 DEMO　 /　 T02　 ·　 #{code}</small><h1>{title}</h1><p>{sub}</p></div>
 <div className="stage-controls"><a href={'/order-'+code}>自由操作 ↗</a><a href={'/guide#'+code}>验收材料 ↗</a><a className="btn" href={'/demo/'+code+'?practice=new'}>重新演示</a></div></div>}
 <ol className="stage-track" aria-label="演示步骤">{steps.map((s,i)=><li key={s} className={onSelect?(i===step?'here':''):i<step||done?'complete':i===step?'here':''} aria-current={i===step&&!done?'step':undefined}>{onSelect?<button aria-label={'步骤 '+(i+1)+' '+s} onClick={()=>onSelect(i)}><span>{'0'+(i+1)}</span><b>{s}</b></button>:<><span>{i<step||done?'✓':'0'+(i+1)}</span><b>{s}</b></>}</li>)}</ol>
 {children}
 {!embedded&&<div className="stage-foot"><div><small>手册分值　/　由导师现场评定</small><p>{score}</p></div><div className="row"><a href="/demo" className="btn">六题目录</a>
 {next?<a className="btn primary" href={'/demo/'+next+'?practice=new'}>下一题　#{next} {scenes[next][0]} →</a>:<a className="btn primary" href="/guide#11">查看完整验收材料 →</a>}</div></div>}
 </div>
}
export function Top(){
 return <header className="showbar"><div><strong><a href="/demo"><i>≈</i> 豚豚互助</a></strong>
 <nav>{[['/demo','六题演示'],['/agent','我的豚豚'],['/connect','A2A 互联'],['/guide','验收指引']].map(([url,t])=><a href={url} key={t} className={url==='/demo'?'on':''}>{t}</a>)}</nav>
 <div className="header-tools"><DemoGuideButton/><ThemeToggle/></div></div></header>
}

