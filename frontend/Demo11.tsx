import {useState,useRef,useEffect} from 'react'
import {api,localKey,money,sharedRoom,useTask,type Data} from './common'
import {Stage,Lead,Stat,useSaved,useLive} from './Stage'
import {useMealScene} from './scene-meal'
import {Editor,Terms,Actions,stages,safe} from './MealParts'
import {RuleCard} from './Meal'
import Exchange from './Exchange'
import {Entry11} from './Live11'
import {eventMessage,ModeBar,FinalDocument,useProtocol,modeName} from './ProtocolMode'
import {download,handoffLink} from './wire'
import './demo11.css'
const example='谁能帮我带份饭'
const supplement='鸡腿饭，图书馆门口，十二点半前，给八积分'
const full='帮我带份鸡腿饭，12:30 前送到图书馆门口，愿意给 8 积分'
const sources:Data={model:'本机模型',wallet:'账本',status:'当前进度',privacy:'授权提醒',rules:'授权中心',card:'任务卡',guard:'操作保护',match:'匹配说明'}
const start=new URLSearchParams(location.search).get('proposal')||''
const phases:Data={ASK:1,OFFER:2,ACTIVE:3,DELIVERED:3,REVIEW:4,DONE:4,CANCELLED:1,DISPUTED:3,REFUNDED_DISPUTE:4}
const hints:Data={
 ASK:'请由收到邀请的同学亲自决定。可以打开独立窗口，也可以在本页切换角色。',
 OFFER:'核对修改过的条件。发起方确认后才会冻结积分。',
 ACTIVE:'双方已同意约定，积分已冻结。交付后由帮助方标记送达。',
 DELIVERED:'请先核对餐品。确认收到才放款，有疑问可以发起争议。',
 REVIEW:'积分已结清。现在请双方各自评价一次。',
 DONE:'这次互助已完成，可以对照账本、信用和日记。',
 DISPUTED:'正在等待人工裁决，冻结积分暂不放款。',
 CANCELLED:'本轮邀请已结束，没有创建订单。',
 REFUNDED_DISPUTE:'裁决已完成，积分已退回。'}
export default function Demo11(){
 const key=start?'11.'+start:'11'
 const room=useMealScene(key)
 const {d,data,err,busy,msg,sync,prepare,preview,invite,reset,hide,act}=room
 const {data:engine,hint:engineHint}=useLive('agent/status',9000)
 const {data:policy,refresh:readRules,hint:ruleHint}=useLive('privacy/me',3000)
 const {run,busy:pending,msg:error}=useTask()
 const [draft,edit]=useSaved<Data|null>(key+'.draft',null),handoff=start
 const [lines,log]=useState<Data[]>([]),[text,input]=useState(''),[revision,revise]=useState(0)
 const [initiative,approve]=useState(false)
 const stream=useRef<HTMLDivElement>(null)
 const stage=d?.stage,lock=busy||pending
 const proposal=data?.proposals?.find((x:Data)=>x.id===handoff)
 const card=proposal?.card||draft
 const push=(...x:Data[])=>log(v=>[...v,...x.map(line=>({anchor:d?.messages?.length||0,...line}))].slice(-40))
 const mark=(v:Data|null)=>{edit(v);hide();approve(false)}
 const rule=async(cmd:string,t:string,extra:Data={})=>{
  if(!policy)throw Error('正在同步授权状态，请稍后重试')
  const r=await api('lab/privacy','S01',{cmd,version:policy.version,draft:policy.draft?.id,...(cmd==='chat'?{text:t}:{}),...extra})
  hide();approve(false);push({source:'rules',txt:r.reply})
  await readRules();await sync()
 }
 const ask=(t:string,mode='auto')=>run(async()=>{
  const q=t.trim()
  if(!q)return
  input('');push({user:true,txt:q})
  const r=await api('agent/chat','S01',{workspace:true,mode,text:q,task:d?.id,draft:!d&&!proposal?draft||undefined:undefined,history:lines.filter(x=>x.user||x.source==='model').slice(-4).map(x=>(x.user?'我：':'豚豚：')+x.txt.slice(0,160))})
  if(r.preview){await rule('chat',q);return}
  if(r.card){
   if(proposal){push({txt:'来访委托只能核对原卡。如果要修改，请先切回自己的草稿。'});return}
   mark(r.card);revise(x=>x+1)
  }
  push({txt:r.reply,source:r.source,ms:r.ms,link:r.link})
  await sync()
 })
 function newTask(){
  if(start){location.assign('/demo/11');return}
  reset();mark(null);log([]);input('');revise(x=>x+1)
  history.replaceState(null,'','/demo/11')
 }
 function chooseProposal(x?:Data){
  location.assign(x?handoffLink(x):'/demo/11')
 }
 const protocol=useProtocol()
 const invitePeople=()=>invite({...(d?{}:{binding:protocol.value}),...(proposal?{handoff:proposal.id,shareProgress:initiative}:{})})
 const route=new URLSearchParams(location.search)
 const visitor='/connect?'+new URLSearchParams({task:d?.handoff||handoff,actor:route.get('actor')||proposal?.sender||'S02',binding:route.get('binding')||'JSONRPC'})
 const peerLog=d?.messages||[]
 const scrollKey=[d?.id,peerLog.length,lines.length,pending].join('-')
 useEffect(()=>{if(stream.current)stream.current.scrollTop=stream.current.scrollHeight},[scrollKey])
 useEffect(()=>{if(d?.id){sessionStorage.removeItem(localKey('meal.draft'));hide()}},[d?.id])
 if(!data||!engine||!policy)return <section>{engineHint||ruleHint||err||'正在连接本机豚豚…'}</section>
 const w=data.wallet
 const rows:Data[]=[...lines,...peerLog.map((m:Data)=>({...m,anchor:m.seq,peer:true}))].sort((a,b)=>a.anchor-b.anchor||Number(!!b.peer)-Number(!!a.peer))
 const ready=engine.status==='ready',unread=policy.pending.length||policy.draft
 const quick=d?['目前进度','为什么推荐','我的余额','互助日记']:proposal?['我的规则','我的余额']:card?[supplement,'改成牛肉面','我的余额']:[example,'我的余额','我的规则','上台有点紧张，鼓励我一下']
 const trace:Data[]=d?.exchanges||[]
 const batch=trace.filter(x=>x.kind==='REQUEST'&&eventMessage(x).parts[1].data.round===d.round)
 const overlap=batch.length>1&&Math.max(...batch.map(e=>e.started))<=Math.min(...batch.map(e=>e.finished))
 return <Stage code="11" step={phases[stage]||0} done={stage==='DONE'}>
 <div className="agent meal11">
 <Entry11 d={d}/>
 <ModeBar mode={protocol} d={d} busy={lock}/>
 {stage==='DONE'&&<FinalDocument d={d}/>}
 {sharedRoom&&<div className="note">本机 SDK 共用演练。确认前请核对虚拟来访者和任务卡。如要单独练习，请点重新演示。</div>}
 <div className="stage-metrics">
 <Stat name={ready?'本机模型就绪':'本机模型'+(engine.status==='loading'?'加载中':'不可用')} value={'在线 '+engine.peers.length+' 位'} note="LFM2.5 1.2B · CPU"/>
 <Stat name={'A2A 1.0　/　'+modeName(d?.binding||protocol.value)} value={d?trace.length+' 次收发':'尚未发出'} note={overlap?'本轮 '+batch.length+' 位并发回复':'每轮最多 3 位'}/>
 <Stat name="S01 可用" value={money(w.available)} note={'单笔上限 '+money(w.per_order_limit)}/>
 <Stat name="S01 冻结" value={money(w.frozen)} note="确认收货后放款"/></div>
 {msg}{error}{ruleHint}{engineHint}{err&&<div className="note">{err}</div>}
 {d&&<div className="between current11"><div><b>{stages[stage]||stage}　·　第 {d.round} 轮</b><p>{hints[stage]}</p></div>
 <button disabled={lock} onClick={()=>sync()}>同步进度</button></div>}
 {d?.handoff&&<div className="box">本单由 A2A 来访者委托，已获准回传阶段。<a href={visitor}>回到来访端查询 ↗</a></div>}
 <div className="stage-pair">
 <div className="stack">
 <section className="conversation">
 <div className="between agent-title"><div className="row"><span className="monogram">≈</span><div><h2>S01 的豚豚</h2><small>{data.style}型　/　只在本机处理</small></div></div>
 <a className="btn" href="/connect">双端互联 ↗</a></div>
 <div className="messages" ref={stream} aria-live="polite">
 <div className="turn"><small>豚豚</small><div>{d?'我会同步每一条协商和结算消息。随时可以问我进展。':proposal?'你收到一张待核对的带饭卡。只有你本人才能决定是否发出。':'你想让谁帮忙带什么？告诉我餐品、公共交接点、最晚时间和跑腿积分，不完整也没关系。'}</div></div>
 {rows.map((x,i)=>x.peer?<div className={'turn wire '+(x.sender==='S01'?'mine':'')} key={x.task+x.seq}>
 <small>{x.sender} → {x.recipient==='GROUP'?'本轮同学':x.recipient}　/　#{x.seq}　{ x.kind }</small><div>{x.text}</div></div>:
 <div className={'turn '+(x.user?'mine':'')} key={'m'+i}><small>{x.user?'我':sources[x.source]||'我的豚豚'}{x.ms!=null?'　·　'+(x.ms/1000).toFixed(1)+' 秒':''}</small><div>{x.txt}{x.link&&<a className="turn-link" href={x.link}>查看 ↗</a>}</div></div>)}
 {pending&&<div className="turn writing">豚豚正在本机回复…</div>}
 </div>
 <div className="compose"><div className="row quick11">{quick.map(q=><button key={q} disabled={lock} onClick={()=>ask(q)}>{q}</button>)}</div>
 <textarea maxLength={240} rows={2} aria-label="与我的豚豚对话" value={text} onChange={e=>input(e.target.value)} placeholder={d?'目前进度怎么样？':'谁能帮我带份饭？'} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();if(!lock)ask(text)}}}/>
 <div className="between"><a href="/order-12">设置哪些话不能说 ↗</a><button className="primary" disabled={lock||!text.trim()} onClick={()=>ask(text)}>发送给豚豚 ↑</button></div></div>
 </section>
 {d&&<Exchange d={d}/>}
 {d&&<div className="row"><button onClick={()=>download('events-'+d.id.slice(0,8),d.messages)}>导出业务事件</button><a href={'/agent?task='+d.id} className="btn">我的豚豚 ↗</a>
 {['DONE','CANCELLED','REFUNDED_DISPUTE'].includes(stage)&&<button disabled={lock} onClick={newTask}>{start?'返回自己的任务':'再来一单'}</button>}</div>}
 </div>
 <div className="stack">
 {unread?<RuleCard s={policy} busy={lock} update={(cmd,t,x)=>run(()=>rule(cmd,t,x))}/>:null}
 {!d&&data.proposals.length>0&&!proposal&&<section><h3>待核对的 A2A 委托</h3>{data.proposals.map((v:Data)=><button className="gap" key={v.id} onClick={()=>chooseProposal(v)}>{v.sender}　{v.card.food}　{v.card.by} 前 →</button>)}</section>}
 {!d&&handoff&&!proposal&&<div className="note">委托已过期、撤回或处理。请查看来访端。<button onClick={()=>chooseProposal()}>返回自己的草稿</button></div>}

 {!d&&!data.permitted&&<div className="note">主人已关闭见面或积分申请。可继续聊天和填卡。<a href="/order-12">检查授权范围 ↗</a></div>}
 {!d&&!card&&!handoff&&<section className="starter">
 <Lead tag="从一句话开始" title="先拟卡，再问同学"><p>试着只说餐品，让我追问还缺的内容。也可以直接把这句话发给我。</p></Lead>
 <div className="sample">{full}</div>
 <div className="row"><button className="primary" disabled={lock} onClick={()=>ask(full,'card')}>用完整例句</button>
 <button disabled={lock} onClick={()=>mark({food:'',by:'',place:'',reward:0})}>手动填卡</button></div>
 <hr/><h3>需要你亲自决定的事</h3>
 {['确认分享的四项内容和收件人','帮助方先同意，发起方再确认见面与积分','收到餐品后确认放款，再由双方互评'].map((s,i)=><div key={s} className="mini-step"><b>0{i+1}</b>{s}</div>)}
 </section>}
 {!d&&card&&(!handoff||proposal)&&<section>
 <div className="between"><h2>{proposal?proposal.sender+' 的来访委托':'带饭任务卡'}</h2><button disabled={lock} onClick={()=>proposal?chooseProposal():mark(null)}>{proposal?'返回自己的草稿':'清空草稿'}</button></div>
 {proposal?<Terms card={card}/>:<Editor base={card} update={mark} options={data} resetKey={String(revision)}/>}
 {!preview?<><p>{safe(card)?'预览只查询匹配结果，不会发消息。':'补全餐品、公共交接点、时间和积分，再查看人选。'}</p>
 <button className="primary gap" disabled={lock||!safe(card)||!data.permitted} onClick={()=>prepare(card)}>预览附近人选</button></>:
 <><h3>核对这次的收件人</h3>
 {preview.batch.map((x:Data)=><div className="candidate" key={x.id}><div className="between"><b>{x.id}　·　信用 {x.credit}</b><strong>{Number(x.score).toFixed(2)} 分</strong></div><p>{x.reason}</p></div>)}
 {preview.batch.length?<><p className="gap">只分享上方四项。原话和个人位置留在本机。发出邀请不会冻结积分，也不代表同意见面。</p>
 {proposal&&<label className="allow11"><input type="checkbox" checked={initiative} onChange={e=>approve(e.target.checked)}/>允许向 {proposal.sender} 回传本单阶段，直至本单结束。不回传人选、改约细节、评价或余额。</label>}
 <button className="primary gap" disabled={lock||!data.permitted||!!proposal&&!initiative} onClick={invitePeople}>S01 同意向这 {preview.batch.length} 位发出邀请</button></>:<p className="note">暂时没有合适的同学，请核对禁谈范围或换个时间。</p>}</>}
 </section>}
 {d&&<Actions key={d.id+'-'+d.version} d={d} act={act} busy={lock} options={data} preview={preview} prepare={()=>prepare(d.card)}/>}
 {d&&stage==='DONE'&&<section className="receipt11"><small>本单结清　/　已互评</small><h2>谢谢 {d.helper} 送来{d.card.food}</h2>
 <p>本单共记录 {peerLog.length} 条协商与履约消息。可下载真实协议报文，也能打开这笔账和日记逐条核对。</p></section>}
 </div></div></div></Stage>
}
