import {useEffect,useState} from 'react'
import {api,localKey,useTask,Table,type Data} from './common'
import {Stage,Stat,Lead,useSaved} from './Stage'
import {TenReasons} from './Compare15'
import {samples} from './Match'
import {download} from './wire'
import Exchange from './Exchange'
import './demo15.css'
const fields=[['near','距离',30],['free','空闲',35],['want','意愿',20],['credit','信用',15]] as const
const period=(d:Data)=>d.kind+'　/　服务 '+d.zone+' 区　/　'+String(d.hour).padStart(2,'0')+' 时'
const labels:Data={ASK_OWNER:'等模拟主人决定',BUSY:'时段冲突',DECLINE:'意愿不足'}
const key=localKey('tuntun.match')
function Ranking({entry:x,n,pick,disabled}:{entry:Data,n:number,pick?:()=>void,disabled:boolean}){
 return <section className="rank15">
 <div className="between"><div><small>推荐　0{n}</small><h2>{x.id} 的豚豚</h2></div><b>{x.score.toFixed(2)}</b></div>
 {fields.map(([k,title,w])=><div className={'score-line field-'+k} key={k}><span>{title} {w}%</span><div><div style={{width:x[k]+'%'}}/></div><b>{x[k]}</b></div>)}
 <div className="box">{x.reason}</div><p className="formula">{fields.map(([k,,w])=>x[k]+'×'+w+'%').join(' + ')} ≈ {x.score.toFixed(2)}</p>
 {x.screen&&<div className="between gap"><span className="badge">{labels[x.screen]}</span>
 {pick&&x.screen==='ASK_OWNER'&&<button className="primary" disabled={disabled} onClick={pick}>让 {x.id} 模拟接单</button>}</div>}
 </section>
}
export default function Demo15(){
 const [text,edit]=useState('2区中午十二点，帮忙带一份午饭'),[zone,loc]=useState(2),[hour,time]=useState(12)
 const [preview,show]=useState<Data>(),[session,load]=useState<Data>(),[ten,bulk]=useState(false)
 const [question,type]=useState(samples.join('\n')),[report,results]=useState<Data>()
 const [proof,mark]=useSaved('15.finished',false)
 const [fault,warn]=useState('')
 const {busy,run,msg}=useTask()
 useEffect(()=>{
  const id=sessionStorage.getItem(key)
  if(id)api('lab/match','S01',{cmd:'get',id}).then(load).catch(e=>warn(e.message))
 },[])
 const history:Data[]=session?.history||[],last=history[history.length-1],out=session?.stage==='TAKEN',none=session?.stage==='EMPTY'
 const active=ten?4:out||none?3:history.length>1?2:last?1:0
 const inputs=question.split('\n').map(v=>v.trim()).filter(Boolean)
 const act=(cmd:string,extra:Data={})=>run(async()=>{
  warn('')
  const r=await api('lab/match','S01',{cmd,zone,hour,id:session?.id,version:session?.version,...extra})
  if(cmd==='preview'){show(r);return}
  if(cmd==='bench'){results({...r,inputs});mark(r.accepted===10&&r.peak<=3&&r.mean<=3);return}
  sessionStorage.setItem(key,r.id);load(r);show(undefined)
 })
 const clear=()=>{sessionStorage.removeItem(key);load(undefined);show(undefined);warn('');bulk(false)}
 const costs=history.flatMap(h=>h.exchanges||[])
 const count=report?.cases.flatMap((x:Data)=>x.exchanges||[]).length
 return <Stage code="15" step={active} done={ten&&!!report&&proof}>
 <div className="need15">
 {fault&&<div className="note">{fault}</div>}{msg}
 {ten?<><div className="stage-metrics">
 <Stat name="已模拟接单" value={(report?.accepted??'—')+' / 10'} note="不隐藏未接任务"/>
 <Stat name="平均轮次" value={report?.mean?.toFixed(2)??'—'} note={report&&report.mean==null?'未全部接单':'十条都接单后计算'}/>
 <Stat name="单轮最多" value={report?report.peak+' 人':'—'} note="同一求助不重复邀请"/>
 <Stat name="A2A 预筛回执" value={count??'—'} note="每位候选人一条"/>
 </div>
 <div className="stage-pair ten15"><section><Lead tag="现场输入　/　每行一条" title="换十条求助，重新测一次"><p>使用虚拟区域和时间。文字缺少信息时使用 {zone} 区、{hour} 时。每题只模拟意向，不发单或约人。</p></Lead>
 <textarea rows={10} aria-label="现场十题" maxLength={1200} value={question} onChange={e=>{type(e.target.value);results(undefined)}}/>
 <div className="row"><button className="primary" disabled={busy||inputs.length!==10} onClick={()=>act('bench',{prompts:inputs,wire:true})}>{busy?'正在逐题匹配…':'实测 '+inputs.length+' 条求助'}</button>
 <button disabled={busy} onClick={()=>{type('');results(undefined)}}>清空输入</button><button disabled={busy} onClick={()=>{type(samples.join('\n'));results(undefined)}}>载入样例</button></div>
 <button className="gap" disabled={busy} onClick={()=>bulk(false)}>← 返回单条求助</button></section>
 <section><div className="between"><h3>逐题结果</h3>{report&&<button onClick={()=>download('match-ten',report)}>导出十题及回执</button>}</div>
 {report?<><Table head="题目 类型 轮次 每轮人数 接单方" rows={report.cases.map((v:Data,i:number)=>['#'+(i+1),v.kind,v.rounds,v.batches.map((q:string[])=>q.length).join(' → '),v.winner||'未接'])}/>
 <TenReasons cases={report.cases} inputs={report.inputs}/><details className="gap"><summary>核对每轮人选和求助</summary>{report.cases.map((x:Data,i:number)=><div className="box" key={i}><b>{i+1}　{report.inputs[i]}</b><p>{x.batches.map((v:string[])=>v.join('、')).join(' → ')||'无符合人选'}</p></div>)}</details></>:<div className="box">测试后显示每道题的轮次、人数和模拟接单方。</div>}
 <p className="gap">先按意愿和接单时段筛选。虚拟主人只在意愿至少 68、时间可用且情境允许时模拟接单。结果不构成实际承诺。</p></section></div></>:
 <>
 {!session?<section className="seed15">
 <div className="between"><Lead tag="S01　/　只读预览" title="先看看谁可能顺路"><p>识别求助的类别、区域和时段。没写区域或时间时，使用下面的备选值。</p></Lead><button disabled={busy} onClick={()=>bulk(true)}>现场十题 →</button></div>
 <form className="row gap" onSubmit={e=>{e.preventDefault();act('preview',{text})}}><label style={{flex:3}}>一句求助<input aria-label="一句求助" value={text} maxLength={100} onChange={e=>{edit(e.target.value);show(undefined)}}/></label>
 <label>备选区域<select value={zone} onChange={e=>{loc(+e.target.value);show(undefined)}}>{[1,2,3,4,5].map(z=><option key={z} value={z}>{z} 区</option>)}</select></label>
 <label>备选时间<select value={hour} onChange={e=>{time(+e.target.value);show(undefined)}}>{Array.from({length:24},(_,h)=><option key={h} value={h}>{h} 时</option>)}</select></label>
 <button className="primary" disabled={busy||!text.trim()}>预览排序</button></form>
 <div className="row gap">{['二区下午三点借一把伞','去图书馆帮我借书','晚上七点去四区取快递','五区打印资料'].map(q=><button disabled={busy} key={q} onClick={()=>{edit(q);show(undefined)}}>{q}</button>)}</div>
 </section>:<div className="stage-metrics">
 <Stat name="已询问轮次" value={history.length} note={period(last)}/><Stat name="不同接收人" value={session.seen.length} note="同一求助不会重复派发"/>
 <Stat name="A2A 回执" value={costs.length} note={costs.every(x=>x.transport==='HTTP')?'本机 HTTP 交互':'进程内验证'}/>
 <Stat name="进度" value={out?session.winner+' 已接单':none?'本轮已结束':session.stage==='RETRY'?'待扩大':'等待答复'} note="虚拟主人模拟"/>
 </div>}
 {!session&&!preview&&<div className="stage-pair gap"><section><h3>如何选出第一轮三人</h3>
 {fields.map(([k,t,w],i)=><div className={'score-line field-'+k} key={k}><b>{t}</b><div><div style={{width:(w/35*100)+'%'}}/></div><span>{w}%</span></div>)}
 <p className="gap">先排除本人、双向拉黑和授权不符者。同分按虚拟编号排序。</p></section><section>
 <h3>什么时候可以问下一批？</h3><div className="roundlist">{['第一轮最多三位，只发类型、服务区和时段。','有同学愿意接就停止，不再发给其他人。','本轮没人接才扩大范围，前面问过的人自动跳过。'].map((t,i)=><div key={t}><b>0{i+1}　</b>{t}</div>)}</div></section></div>}
 {preview&&<div className="strip gap"><div><small>尚未发出　/　符合规则 {preview.eligible} 位</small><h3>{period(preview)}</h3><p>{preview.cutoff!=null?'第 4 名得分 '+preview.cutoff.toFixed(2)+'，暂不打扰。':'本轮已覆盖全部可询问人选。'}</p></div>
 <button disabled={busy||!preview.batch.length} onClick={()=>act('start',{text,audience:preview.batch.map((x:Data)=>x.id)})}>确认向这 {preview.batch.length} 位发起模拟预筛 →</button></div>}
 {session&&<section className="between"><div><small>第 {history.length} 轮　/　{period(last)}</small>
 <h2>{out?'已匹配 '+session.winner+'，停止继续询问':none?'没有更多可询问的人选':session.stage==='RETRY'?'本轮无人接，确认后再扩大':'当前只询问这 '+last.batch.length+' 位'}</h2>
 <p>{out?'结果只用于本次匹配演练，不创建订单。':'先由对方豚豚预筛，再模拟主人决定。'}</p></div>
 <div className="row">
 {session.stage==='ASK'&&<><button disabled={busy} onClick={()=>act('decline')}>{last.more?'本轮全拒，换下一批':'本轮全拒，结束'}</button><button className="primary" disabled={busy} onClick={()=>act('simulate')}>模拟主人答复</button></>}
 {session.stage==='RETRY'&&<button className="primary" disabled={busy} onClick={()=>act('next')}>询问下一批</button>}
 {(out||none)&&<button className="primary" disabled={busy} onClick={()=>bulk(true)}>现场十题 →</button>}
 <button disabled={busy} onClick={clear}>重新求助</button></div></section>}
 {(last||preview)&&<><div className="three gap">{(last||preview!).batch.map((x:Data,i:number)=><Ranking key={x.id} entry={x} n={i+1} pick={session?.stage==='ASK'?()=>act('choose',{winner:x.id}):undefined} disabled={busy}/>)}</div>
 <div className="callout">距离按公开志愿服务区计算，同区 100，每跨一区减 20。接单时段可用得 100，偏好匹配意愿加 12，封顶 100。信用取自本次互助记录。分项不使用私人楼栋和课表。</div></>}
 {session&&<div className="stage-pair"><section><h3>每一轮问过谁</h3><div className="roundlist">{history.map((h,i)=><div key={i} className="between"><b>第 {i+1} 轮　{h.batch.map((x:Data)=>x.id).join('、')||'无人'}</b><span>{h.decision==='NONE'?'无人接单':h.decision?h.decision+' 模拟同意':'等待答复'}</span></div>)}</div></section>
 <Exchange d={{id:session.id,exchanges:costs}}/></div>}
 </>}
 </div></Stage>
}

