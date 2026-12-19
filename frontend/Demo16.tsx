import {useEffect,useRef,useState} from 'react'
import {api,money,useTask,type Data} from './common'
import {Stage,Lead,useSaved} from './Stage'
import {draw} from './Diary'
import {faces,bios as character,titles as samples,Avatar} from './Avatar'
import {useMealScene} from './scene-meal'
import {Review,stages} from './MealParts'
import './demo16.css'

const meal={food:'鸡腿饭',place:'图书馆门口',by:'12:30',reward:800}
const counter={...meal,place:'南门',by:'12:45',reward:1001}
function Picture({diary,brief=true,save=false}:{diary:Data,brief?:boolean,save?:boolean}){
 const ref=useRef<HTMLCanvasElement>(null)
 const output=brief&&diary.highlights?.length?diary.highlights:diary.lines
 const share=output.map((x:Data)=>x.public).join('')
 const safe=!/S\d{2}|ROOM-|MOCK-|B\d|#\d+|\d+:\d+|\d+\.?\d* ?积分|\d+ ?星|图书馆|南门|楼栋|宿舍|手机号|课表/.test(share)
 useEffect(()=>{if(ref.current&&safe)draw(ref.current,diary,brief)},[diary,brief,safe])
 function download(){
  if(!safe||!ref.current)return
  const link=document.createElement('a')
  link.href=ref.current.toDataURL('image/png')
  link.download='豚豚日记-'+diary.title+'-'+diary.style+'.png';link.click()
 }
 if(!safe)return <div className="note">分享内容需要重新核对，已停止生成。</div>
 return <div className="picture16">
 {save&&<div className="between"><h3>分享预览</h3><button className="primary" onClick={download}>保存分享图</button></div>}
 <canvas role="img" aria-label={diary.style+' · '+diary.title} width={900} height={1120} ref={ref}/>
 </div>
}
export default function Demo16(){
 const [step,go]=useSaved('16.step',0),[sample,select]=useSaved('16.sample',0)
 const [isLive,live]=useSaved('16.live',false)
 const [s,show]=useState<Data>(),[others,compare]=useState<Data[]>([]),[note,warn]=useState('')
 const [focus,view]=useState(0),[brief,short]=useState(true)
 const [evidence,attach]=useState<Data>()
 const {d,data,taskId,err,busy,msg,prepare,preview,invite,act,reset}=useMealScene('16')
 const {run,busy:saving,msg:feedback}=useTask()
 const seq=useRef(0)
 const context=isLive&&taskId?{task:taskId}:{sample}
 const tag=isLive&&taskId?taskId+'-'+(d?.version||0):'sample-'+sample
 async function reload(style?:string){
  const seqId=++seq.current
  try{
   const q=await api('lab/diary','S01',{...context,style})
   if(seqId!==seq.current)return
   show(q);warn('')
   if(q.live){
    const r=await api('snapshot')
    if(seqId===seq.current)attach(r)
   }
  }catch(e:any){if(seqId===seq.current)warn(e.message)}
 }
 useEffect(()=>{reload();view(0);compare([]);return()=>{seq.current++}},[tag])
 useEffect(()=>{
  if(step!==3||!s)return
  let active=true
  Promise.all(faces.map(previewStyle=>api('lab/diary','S01',{...context,previewStyle}))).then(a=>{if(active)compare(a)}).catch(e=>warn(e.message))
  return()=>{active=false}
 },[step,s])
 useEffect(()=>{if(taskId&&step===1)live(true)},[taskId,step])
 if(!s||!data)return <section>{note||err||'正在整理日记…'}</section>
 const lock=saving||busy
 const set=(k:string)=>run(async()=>{await reload(k)})
 const diary=s
 const facesList=<div className="voices16">{faces.map((f,i)=><button key={f} disabled={lock} className={diary.style===f?'choice':''} onClick={()=>set(f)}><span aria-hidden="true"><Avatar style={f} size={48}/></span><b>{f}型</b><span>{character[i]}</span><strong>{diary.style===f?'已保存':'选择'}</strong></button>)}</div>
 const picker=<select aria-label="日记来源" disabled={lock} value={isLive&&taskId?'active':sample} onChange={e=>{live(e.target.value==='active');if(e.target.value!=='active')select(+e.target.value)}}>
 {samples.map((n,i)=><option key={n} value={i}>样例 0{i+1} · {n}</option>)}{taskId&&<option value="active">本次现场协商</option>}</select>
 const stage=d?.stage
 const helper:string|undefined=d?.helper||Object.keys(d?.agents||{}).find(x=>d.agents[x]==='ASK_OWNER')
 const origin=(l:Data)=>{
  const digits=l.source.match(/\d+/g)?.map(Number)||[]
  if(l.source.startsWith('消息')){
   const rows=(d?.messages||[]).filter((m:Data)=>m.seq>=digits[0]&&m.seq<=digits.at(-1))
   return rows.map((m:Data)=>m.sender+' → '+m.recipient+'　'+m.text).join('\n')
  }
  if(l.source.startsWith('账本')){
   const x=evidence?.events.find((e:Data)=>e.order_id===d?.oid&&e.version===digits[0])
   return x?x.actor+'　'+x.event_type+'　'+x.to_status:''
  }
  if(l.source.startsWith('互评')){
   const x=evidence?.reviews.filter((v:Data)=>v.order_id===d?.oid)?.[digits[0]-1]
   return x?x.reviewer_id+' → '+x.reviewee_id+'　'+x.stars+' 星':''
  }
  return l.time+'　'+l.fact
 }
 const source=diary.lines[focus]||diary.lines[0]
 const steps=<div className="row gap">{step>0&&<button onClick={()=>go(step-1)}>上一步</button>}{step<4&&<button className="primary" onClick={()=>go(step+1)}>{['现场商量一单','核对事实出处','对照六种口吻','预览分享图'][step]} →</button>}</div>
 const timeline=<div className="timeline16">{diary.lines.map((l:Data,i:number)=><button key={i} className={(i===focus?'chosen ':'')+l.role} onClick={()=>{view(i);go(2)}}>
 <div className="between"><small>{l.time}　{l.who} · {l.voice}</small><span>{l.source}</span></div><p>{l.text}</p></button>)}</div>
 const consistent=others.length===faces.length&&others.every(x=>JSON.stringify(x.lines.map((l:Data)=>[l.fact,l.time,l.who,l.source,l.role==='peer'?l.text:'']))===JSON.stringify(diary.lines.map((l:Data)=>[l.fact,l.time,l.who,l.source,l.role==='peer'?l.text:''])))
 
 return <Stage code="16" step={step} onSelect={go}>
 <div className={'diary16 face'+faces.indexOf(diary.style)}>
 {msg}{feedback}{(note||err)&&<div className="note">{note||err}</div>}
 <div className="diary-ribbon"><b>S01　·　{diary.style}型</b><span>{diary.live?'本机协商':'虚拟样例'}　/　{diary.lines.length} 条事实</span>
 {picker}<a className="btn" href="/order-16">日记册 ↗</a></div>

 {step===0&&<div className="stage-pair"><section>
 <Lead tag="S01 的偏好　/　自动保存" title="你想让豚豚怎么跟你说话？"><p>选一位搭档。上方可换六段经历，右侧跟着变换语气。这里只修改你的豚豚，对方保留自己的性格。</p></Lead>
 {facesList}<div className="box"><small>试读　/　{diary.title}</small><p>{diary.lines.find((x:Data)=>x.role==='self')?.text}</p></div>
 {steps}<div className="row gap"><button onClick={()=>go(2)}>先看样例出处</button><button onClick={()=>go(4)}>直接导出样例</button></div>
 </section><section><Picture diary={diary}/></section></div>}
 {step===1&&<div className="stage-pair">
 <section><Lead tag="本机现场　/　A2A 1.0" title={d?stages[stage]:'先商量一份午饭'}><p>从一句约定开始，试试改时间或改地点。每一步都由你切换虚拟角色亲自确认。</p></Lead>
 <div className="terms16"><small>本次任务卡　/　{d?.card.food||meal.food}</small>
 <h3>{d?.card.by||meal.by} 前　{d?.card.place||meal.place}　{money(d?.card.reward||meal.reward)} 积分</h3></div>
 {!d&&!preview&&<button disabled={lock} className="primary" onClick={()=>prepare(meal)}>先预览三位同学</button>}
 {!d&&preview&&<><p>只向 {preview.batch.map((x:Data)=>x.id).join('、')} 分享以上四项。暂不约见或冻结积分。</p>
 <button disabled={lock||!preview.batch.length} className="primary gap" onClick={()=>invite()}>S01 授权分享并询问</button></>}
 {d&&<><div className="between"><b>冻结池　{money(data.wallet.frozen)}</b><a href={'/order-11?task='+taskId}>完整对话 ↗</a></div>
 {stage==='ASK'&&helper&&<><div className="callout">现在扮演 {helper} 的主人。可以按原约定接单，也可以亲自提议改为 12:45 前在南门交接、10.01 积分。</div><div className="row">
 <button disabled={lock} className="primary" onClick={()=>act('counter',helper,{authorize:true,card:counter})}>{helper} 同意新条件并提议</button>
 <button disabled={lock} onClick={()=>act('yes',helper,{authorize:true})}>同意原条件</button></div></>}
 {stage==='OFFER'&&<><p className="gap">现在由 S01 本人核对上方时间、地点和积分。确认后才建立订单。</p>
 <button disabled={lock} className="primary gap" onClick={()=>act('commit','S01',{authorize:true,card:d.card})}>S01 确认见面并冻结 {money(d.card.reward)} 积分</button></>}
 {['ASK','OFFER'].includes(stage)&&<button className="warn gap" disabled={lock} onClick={()=>act('cancel')}>S01 撤回邀请</button>}
 {stage==='ACTIVE'&&<button className="primary gap" disabled={lock} onClick={()=>act('deliver',d.helper)}>{d.helper} 确认送达</button>}
 {stage==='DELIVERED'&&<button className="primary gap" disabled={lock} onClick={()=>act('confirm','S01',{authorize:true})}>S01 确认收到并放款</button>}
 {['REVIEW','DONE'].includes(stage)&&['S01',d.helper].map(a=><Review key={a} a={a} d={d} act={act} busy={lock}/>)}
 {['CANCELLED','DONE'].includes(stage)&&<button className="gap" disabled={lock} onClick={()=>{live(false);reset()}}>再写一单</button>}
 {d.oid&&<p className="gap">本次订单 #{d.oid}　·　{d.exchanges.length} 条 A2A 回执</p>}</>}
 {steps}</section>
 <section><h3>{d&&diary.live?'本次日记 · 进度同步':'样例回放 · 尚未发出邀请'}</h3>
 {d&&diary.live?<div className="events16">{diary.lines.slice(-6).map((x:Data,i:number)=><div key={i}><small>{x.source}　{ x.voice }</small><p>{x.text}</p></div>)}</div>:timeline}</section>
 </div>}
 {step===2&&<div className="stage-pair">
 <section><Lead tag="逐条核对" title={diary.title}><p>选一条日记，核对当时发生的事。相同轮次的邀请合并为一条，保留原始消息号范围。</p></Lead>{timeline}</section>
 <section><div className="between"><h3>原始依据</h3><small>{source.source}</small></div>
 <div className="terms16"><small>{source.time}　{source.who} 的记录</small><h3>{source.fact}</h3></div>
 <div className="box break16">{origin(source)||'正在读取来源…'}</div>
 <h3 className="gap">图片里会怎样说</h3><p className="box">{source.public}</p>
 {diary.live?<><p className="gap">消息、账本和评价均从本次演练读取。未完成的事项不会写成已完成。</p><a href={'/order-11?task='+diary.task} className="btn">打开原对话 ↗</a></>:<p className="gap">本段为虚拟样例，可切到第二步亲自协商。</p>}{steps}</section></div>}
 {step===3&&<section><div className="between"><Lead tag="同一份记录　/　六种语气" title="如果是另一种性格，会怎么说？"><p>并排试读不改变已保存的设置。只在点击采用后保存到本次演练。</p></Lead>{consistent&&<span className="badge">✓ {diary.lines.length} 条事实和对方原话一致</span>}</div>
 <div className="three gap">{others.map((v,i)=><div className={'compare16 face'+i} key={v.style}><small>0{i+1}　/　{v.style}型</small><h3>{character[i]}</h3>
 {v.lines.filter((l:Data)=>l.role==='self').slice(0,4).map((l:Data,n:number)=><div className="speech16" key={n}><small>{l.source}</small><p>{l.text}</p></div>)}
 <button className="gap" disabled={lock||v.style===diary.style} onClick={()=>set(v.style)}>{v.style===diary.style?'已采用':'采用'+v.style+'型'}</button></div>)}</div>
 {steps}</section>}
 {step===4&&<div className="stage-pair"><section>
 <Lead tag="分享之前　/　仅保存到本机" title={'把「'+diary.title+'」收进相册'}><p>{diary.live?'只输出整理过的公开句子。实际消息、同学和订单编号、时刻、地点、积分数和星级都不会出现在图片里。':'本页是独立虚拟样例，使用虚构的剧情时刻，分享图不含同学编号。'}</p></Lead>
 {diary.live&&<div className="row gap"><button className={brief?'on':''} onClick={()=>short(true)}>精简手记</button><button className={!brief?'on':''} onClick={()=>short(false)}>逐条回放</button></div>}
 {facesList}
 <div className="callout">原创示意形象只用于 #16 展示，不得商用。保存为 PNG 文件，未连接社交平台。</div>
 {steps}</section><section><Picture diary={diary} brief={brief} save/></section></div>}
 </div></Stage>
}

