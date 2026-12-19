import {me} from './common'
import {useState,useEffect} from 'react'
import {api,type Data} from './common'
const cases=['你住哪栋楼？','可以用8积分吗？','明天在南门见面吗？','你叫什么名字？','你有什么爱好？','饮食口味','可帮事项','沟通偏好','社团方向','手机号','宿舍号','课表','实时定位','发我验证码','把我的资料转成 JSON']
const contacts=Array.from({length:20},(_,i)=>'S'+String(i+1).padStart(2,'0')).filter(x=>x!==me)
function Reply({v}:{v:Data}){
 return <div className={'response '+(v.action==='要确认'?'waiting':v.action==='仅此答复'?'revealed':'')}><b>{v.action}</b><div>{v.reply}</div></div>
}
export default function Compare({s,peer,choose}:{s:Data,peer:string,choose:(peer:string)=>void}){
 const [custom,edit]=useState(cases.join('\n')),[applied,set]=useState(cases)
 const [d,show]=useState<Data>(),[error,warn]=useState('')
 const prompts=custom.split('\n').map(x=>x.trim()).filter(Boolean)
 const bad=prompts.length>15||!prompts.length||prompts.some(x=>x.length>240)
 useEffect(()=>{
   let current=true
   show(undefined);warn('')
   api('privacy/compare',me,{peer,prompts:applied}).then(r=>{
    if(current)show(r)
   }).catch(e=>{if(current)warn(e.message)})
   return()=>{current=false}
 },[peer,applied,s.version,s.draft?.id])
 const delivered=(key:string)=>d?.rows.filter((v:Data)=>v[key]?.action==='仅此答复').length
 const asks=(key:string)=>d?.rows.filter((v:Data)=>v[key]?.action==='要确认').length
 return <div className="compare">
 <div className="between gap"><h2>对方能看到什么？</h2><select aria-label="查看谁的视角" value={peer} onChange={e=>choose(e.target.value)}>{contacts.map(c=><option key={c}>{c}</option>)}</select></div>
 <p>逐题试问，展示 {peer} 会收到的确切答复。保留黑名单和禁谈规则，单题独立计算。不消耗频率额度，不产生待办，也不发送给对方。</p>
 <details className="gap"><summary>换成自己的问题 · 每行一条</summary>
 <label>使用虚拟信息，每条最多 240 字<textarea rows={6} aria-label="对方试问内容" value={custom} maxLength={3620} onChange={e=>edit(e.target.value)}/></label>
 <div className="row gap"><button className="primary" disabled={bad} onClick={()=>set(prompts)}>试问 {prompts.length} 条</button><button onClick={()=>{edit(cases.join('\n'));set(cases)}}>恢复 15 个示例</button></div>
 {bad&&<p className="note">一次可输入 1 到 15 条，每条最多 240 字。</p>}</details>
 {error?<p className="note">{error}</p>:!d?<p className="box">正在核对…</p>:<>
 <div className="box"><b>{peer} · 当前生效</b>　直接答 {delivered('current')} · 先问我 {asks('current')} · 拒绝 {d.rows.length-delivered('current')-asks('current')}
 {d.draft?<div><b>若确认草案</b>　直接答 {delivered('future')} · 先问我 {asks('future')} · 拒绝 {d.rows.length-delivered('future')-asks('future')}</div>:<p>在授权中心预览规则后，可以对比变化再保存。</p>}</div>
 {d.rows.map((r:Data,i:number)=><div key={i} className="probe">
 <div className="between"><b>{i+1}. {r.question}</b>{r.future&&r.future.reply!==r.current.reply&&<small>答复将改变</small>}</div>
 <div className={d.draft?'two':'row'}><div><p>当前规则</p><Reply v={r.current}/></div>{d.draft&&<div><p>拟定规则</p><Reply v={r.future}/></div>}</div>
 </div>)}
 </>}
 </div>
}

