import {me} from './common'
import {useEffect,useState} from 'react'
import {api,localKey,Table,useTask,type Data} from './common'
import {banks,Comparison,TenReasons} from './Compare15'
import {download} from './wire'
export const samples=banks[0]
const factors=['near','free','want','credit'], names=['距离','空闲','意愿','信用'],weights=[30,35,20,15]
const presets=['送交写完的作业','转交一份讲义','借充电宝','帮我指路','帮取包裹','借一把伞','借球拍']
const key=localKey('tuntun.match')
function Candidate({x,choose,disabled}:{x:Data,choose:()=>void,disabled:boolean}){
 return <section><div className="between"><h2>豚豚 {x.id}</h2><b className="big">{x.score.toFixed(2)}</b></div>
 {factors.map((k,i)=><div key={k} className="row gap"><p>{names[i]}</p><div className="grow rounded bg-slate-100"><div style={{width:x[k]+'%',height:8,borderRadius:10,background:['#47b3a3','#16877e','#eba554','#5a849c'][i]}}/></div><b>{x[k]}</b></div>)}
 <div className="box">{x.reason}</div>
 <details className="gap"><summary>为什么是这个分数？</summary><p>{factors.map((k,i)=>x[k]+' × '+weights[i]+'%').join(' + ')} ≈ {x.score.toFixed(2)}</p></details>
 <button className="gap w-full" disabled={disabled||x.screen!=='ASK_OWNER'} onClick={choose}>{x.screen==='BUSY'?'时段冲突，未询问主人':x.screen==='DECLINE'?'意愿不足，已婉拒':'模拟 '+x.id+' 主人同意'}</button></section>
}
export default function Match({panelQuery}:{panelQuery?:URLSearchParams}={}){
 const params=panelQuery||new URLSearchParams(location.search)
 const initial=['','借书','打印','取快递','借伞','借文具','运动','','送交作业','资料转交','借充电宝','失物招领','校园指路'][Number(params.get('category'))]
 const startZone=initial?Number(params.get('zone')):2,startHour=initial?Number(params.get('hour')):12
 const [ranking,preview]=useState<Data>()
 const [text,edit]=useState(initial||'帮忙带一份午饭'),[zone,loc]=useState(startZone),[hour,time]=useState(startHour)
 const [d,set]=useState<Data>(),[stats,report]=useState<Data>(),[bulk,typing]=useState(samples.join('\n')),[show,toggle]=useState(false)
 const {run,msg,busy}=useTask()
 function send(cmd:string,extra:Data={}){
  run(async()=>{
   const r=await api('lab/match',me,{cmd,zone,hour,id:d?.id,version:d?.version,...extra})
   if(cmd==='preview'){preview(r);return}
   if(cmd==='bench'){report({...r,prompts:extra.prompts});toggle(false);return}
   preview(undefined);sessionStorage.setItem(key,r.id);set(r);report(undefined);toggle(false)
  })
 }
 useEffect(()=>{const id=sessionStorage.getItem(key);if(initial)send('preview',{text:initial});else if(id)send('get',{id})},[])
 const history:Data[]=d?.history||[],last=history.at(-1)
 const qs=bulk.split('\n').map(x=>x.trim()).filter(Boolean)
 return <><div className="strip"><div><small>匹配权重</small><h3>按可用时间和就近程度优先</h3></div>{names.map((t,i)=><strong key={t}>{t} {weights[i]}%</strong>)}</div>
 <section><div className="row"><label style={{flex:3}}>{me} 的求助<input maxLength={100} value={text} onChange={e=>{edit(e.target.value);preview(undefined)}}/></label><label>服务区域<select value={zone} onChange={e=>{loc(+e.target.value);preview(undefined)}}>{[1,2,3,4,5].map(x=><option value={x} key={x}>{x} 区</option>)}</select></label><label>需要时间<select value={hour} onChange={e=>{time(+e.target.value);preview(undefined)}}>{Array.from({length:24},(_,i)=><option value={i} key={i}>{i} 时</option>)}</select></label><button className="primary gap" disabled={busy||!text.trim()} onClick={()=>send('start',{text})}>发起新求助</button><button disabled={busy||!text.trim()} onClick={()=>send('preview',{text})}>仅预览排序</button><button className="gap" disabled={busy} onClick={()=>send('bench',{prompts:samples,wire:true})}>测 10 条样例</button><button className="gap" onClick={()=>toggle(!show)}>现场十题</button></div>{msg}
 <p className="muted gap">识别求助里的区域和时间，缺少的用上方设置。仅派发类别、虚拟服务区和时段。距离与空闲按志愿服务区及接单时段计算，不读宿舍、课表。信用只在互助内使用。</p>
 {ranking&&<><h2>预览排序 · 尚未询问</h2><Comparison data={ranking}/></>}
 {show&&<div className="gap"><div className="row">{['校园综合','作业与资料','日常互助'].map((k,i)=><button key={k} onClick={()=>typing(banks[i].join('\n'))}>{k} 10 题</button>)}</div><label>每行一条，共 10 条。请输入虚拟地点和需求。<textarea aria-label="十条现场求助" value={bulk} rows={10} maxLength={1200} onChange={e=>typing(e.target.value)}/></label><div className="row gap"><button className="primary" disabled={busy||qs.length!==10} onClick={()=>send('bench',{prompts:qs,wire:true})}>开始现场测试</button><button onClick={()=>typing('')}>清空输入框</button><p>已填 {qs.length} / 10</p></div></div>}</section>
 {stats&&!show&&<section className="gap"><div className="between"><h2>模拟接单　{stats.accepted} / 10</h2><b className="badge">{stats.mean!==null?'平均 '+stats.mean.toFixed(1)+' 轮':'有未接任务，暂不计算均值'}　·　单轮最多 {stats.peak} 人</b><button onClick={()=>report(undefined)}>收起结果</button></div>
 <Table head="序号 虚拟需求 区域与时间 分类 轮数 接单方 逐轮询问人数" rows={stats.cases.map((x:Data,i:number)=>[i+1,String(stats.prompts[i]).slice(0,32),x.zone+' 区 · '+x.hour+' 时',x.kind,x.rounds,x.winner||'未接单',x.batches.map((v:string[])=>v.length).join(' → ')||'—'])}/>
 <TenReasons cases={stats.cases} inputs={stats.prompts}/><button onClick={()=>download('match-details',stats)}>导出十题排序与回执</button><p className="gap">模拟主人按意愿和时段回复。这里只验证派单效果，不创建担保订单。</p></section>}
 {!stats&&!show&&last&&d?<><div className="heading"><h2>第 {history.length} 轮　<span className="badge">{last.kind} · {last.zone} 区 · {last.hour} 时</span></h2><p>已问 {d.seen.length} 人 · 同一求助不重复邀请</p></div>
 <div className="three">{last.batch.map((x:Data)=><Candidate key={x.id} x={x} disabled={busy||d.stage!=='ASK'} choose={()=>send('choose',{winner:x.id})}/>)}</div>
 <details className="box"><summary>展开本轮排序与同类候选</summary><Comparison data={last}/></details>
 <section className="gap between">
 {d.stage==='EMPTY'?<b>没有更多合适的同学。请调整时段或检查见面权限。</b>:d.winner?<b>已接单 · {d.winner}　停止邀请</b>:d.stage==='RETRY'?<><b>本轮无人接单</b><button disabled={busy} onClick={()=>send('next')}>继续下一轮</button></>:<>
 <button className="primary" disabled={busy} onClick={()=>send('simulate')}>查看模拟回复</button>
 <button disabled={busy} onClick={()=>send('decline')}>{last.more?'本轮全拒，扩大范围':'本轮全拒，停止询问'}</button></>}
 <p>{history.map((r,i)=>'第 '+(i+1)+' 轮 '+r.batch.map((x:Data)=>x.id).join(' / ')).join('　')}</p></section></>:null}
 {!stats&&!show&&!last&&<div className="three gap"><section><small>01　/　求助</small><h2>试一条校园任务</h2><div className="row">{presets.map(x=><button key={x} onClick={()=>{edit(x);preview(undefined)}}>{x}</button>)}</div></section>
 <section><small>02　/　筛选</small><h2>最多询问三位</h2><p>先排除自己、双向拉黑和见面权限不符的同学。按加权得分排序，同分按编号。每位豚豚先核对主人的空闲和意愿。</p></section>
 <section><small>03　/　回应</small><h2>有人愿意就停止</h2><p>可以指定一位模拟主人同意，或查看这组的模拟回复。只有本轮全拒，才继续问另外一组。想走正式交接，请进入带饭互助。</p></section></div>}</>
}
