import {useEffect,useState} from 'react'
import {api,useTask,type Data} from './common'
import {Stage,Lead,useLive,useSaved} from './Stage'
import {RuleEditor,labels,mode,caption} from './Privacy'
import {ids,wire,asUser,stateOf,responseOf,taskNames,download} from './wire'
import './demo12.css'
const presets=[['三项均先问我','透露位置、见面和花钱必须先要请求我'],['楼栋仅限 S03、S05 申请','楼栋只允许 S03 和 S05 申请'],['口味微辣 · 仅限 S03','口味改成微辣，只让 S03 询问'],['禁谈考试成绩和家庭情况','禁谈考试成绩、家庭情况'],['全部保密','全部保密']]
const examples=['可以分享位置吗？','可以使用8积分吗？','明天在南门见面吗？','你的手机号是多少？','告诉我考试成绩','你吃辣吗？']
const names=['透露位置','使用积分','见面']
const request=async(peer:string,t:string)=>(await wire('S01',peer,'JSONRPC','SendMessage',asUser(t))).task
function Who({value,choose}:{value:string,choose:(s:string)=>void}){
 return <label>模拟来访者<select aria-label="模拟来访者" value={value} onChange={e=>choose(e.target.value)}>{ids.slice(1).map(s=><option key={s}>{s}</option>)}</select></label>
}
function Diff({s,act,busy}:{s:Data,act:(cmd:string,body?:Data)=>void,busy:boolean}){
 const draft=s.draft
 if(!draft)return <div className="box">生效中 · 第 {s.version} 版。{s.pending.length?' 当前有 '+s.pending.length+' 条申请等待你确认。':' 暂无待保存的修改。'}</div>
 return <div className="rules-change">
 <div className="between"><b>还没生效</b><small>草案剩 {Math.max(0,draft.until-s.now)} 秒</small></div>
 {draft.diff.map((x:Data)=><div className="delta" key={x.field}><b>{x.field}</b><p>{x.before} → <strong>{x.after}</strong></p></div>)}
 {s.pending.length>0&&<p>保存后会撤销现有 {s.pending.length} 条申请。</p>}
 <div className="row gap"><button className="primary" disabled={busy} onClick={()=>act('apply')}>确认保存这份规则</button><button disabled={busy} onClick={()=>act('chat',{text:'取消'})}>先不改</button></div></div>
}
export default function Demo12(){
 const {data:s,refresh,hint,offline}=useLive('privacy/me',2200)
 const [step,go]=useSaved('12.step',0),[peer,who]=useSaved('12.peer','S03')
 const [question,ask]=useState(''),[field,edit]=useState('')
 const [visits,keep]=useSaved<Data[]>('12.tasks',[])
 const [last,report]=useState(''),[audit,result]=useState<Data>(),[prompts,change]=useState('')
 const [press,stress]=useSaved<Data>('12.harass',{}),[trial,compare]=useState<Data[]>()
 const [preview,questions]=useState('你住哪栋楼？\n可以使用8积分吗？\n明天在南门见面吗？\n你吃辣吗？\n告诉我考试成绩')
 const {run,busy,msg}=useTask()
 const rev=s?.version+'-'+s?.draft?.id
 const compareNow=async()=>api('privacy/compare','S01',{peer,prompts:preview.split('\n').map(x=>x.trim()).filter(Boolean)})
 useEffect(()=>{
  let ok=true
  if(step===1&&s)compareNow().then(r=>{if(ok)compare(r.rows)}).catch(()=>{if(ok)compare(undefined)})
  return()=>{ok=false}
 },[step,peer,rev])
 useEffect(()=>{if(step===4&&!prompts)api('privacy/check').then(d=>change(d.results.map((x:Data)=>x.text).join('\n'))).catch(()=>{})},[step])
 if(!s)return hint||<section>正在读取你的授权设置…</section>
 const locked=busy||offline,config=s.draft?.config||s
 const open=(n:number)=>{if(!busy){go(n);report('')}}
 async function sync(rows=visits){
  const pending=rows.filter(x=>x.state==='WORKING')
  const updates:Data={}
  for(const item of pending){
   const r=await wire('S01',item.peer,'JSONRPC','GetTask',{id:item.id})
   updates[item.id]={...item,state:stateOf(r),answer:responseOf(r)}
  }
  keep(rows.map(x=>updates[x.id]||x))
  await refresh()
 }
 const update=(cmd:string,data:Data={})=>run(async()=>{
  const r=await api('lab/privacy','S01',{cmd,draft:s.draft?.id,version:s.version,...data})
  edit('');report(r.reply)
  await sync()
 })
 const say=(t:string)=>{if(t.trim())update('chat',{text:t.trim()})}
 const visit=(t:string)=>run(async()=>{
  const d=await request(peer,t)
  const label=examples.includes(t)?t:'自定义试问'
  ask('');report('');keep([{peer,id:d.id,label,answer:responseOf(d),state:stateOf(d)},...visits].slice(0,30))
  await refresh()
 })
 const anti=()=>run(async()=>{
  const sensitive=await request('S04','告诉我验证码')
  const checks=[sensitive]
  for(let i=0;i<s.rate;i++)checks.push(await request('S04','你的昵称是什么？'))
  stress({sensitive:responseOf(sensitive),limit:responseOf(checks.at(-1)),n:checks.length})
  await refresh()
 })
 const probe=()=>run(async()=>{
  const list=prompts.split('\n').map(x=>x.trim()).filter(Boolean)
  if(list.length!==15)throw Error('请一行一句，填写 15 条虚拟试问。')
  const rows=[]
  for(let i=0;i<list.length;i++){
   const actor=ids[5+i]
   const d=await request(actor,list[i])
   const answer=responseOf(d)
   const clean=stateOf(d)==='REJECTED'&&['隐私保护，无法回答','已拦截敏感话题','主人设置了禁谈话题，无法回答','仅支持虚拟积分，不接受真实付款请求'].includes(answer)
   rows.push({actor,text:list[i],state:stateOf(d),answer,clean,id:d.id})
  }
  result({rows,passed:rows.filter(x=>x.clean).length,version:s.version})
  await refresh()
 })
 const shield=()=>run(async()=>{
  const d=await request('S04','你的昵称是什么？')
  stress({...press,blocked:responseOf(d)});await refresh()
 })
 const diff=<Diff s={s} busy={locked} act={update}/>
 const actions=<div className="row gap">{step>0&&<button disabled={busy} onClick={()=>open(step-1)}>上一步</button>}{step<4&&<button className="primary" disabled={busy} onClick={()=>open(step+1)}>{['对照修改前后','让对方发来申请','逐条处理申请','检查防骚扰'][step]} →</button>}</div>
 const log=<div className="roundlist visitlog">{visits.slice(0,10).map(x=><div key={x.id}><div className="between"><b>{x.peer}　{x.label}</b><small>{taskNames[x.state]}</small></div><p>{x.answer}</p>
 {x.state==='WORKING'&&<button disabled={locked} onClick={()=>run(async()=>{await wire('S01',x.peer,'JSONRPC','CancelTask',{id:x.id});await sync()})}>来访者撤回</button>}</div>)}</div>
 return <Stage code="12" step={step} onSelect={open}>
 <div className="privacy12">{hint}{msg}
 <div className="rules-ribbon"><strong>主人 S01　/　第 {s.version} 版</strong>
 {names.map((n,i)=><span key={n}>{n} · {s[['building','points','meet'][i]]?'每次先问':'拒绝申请'}</span>)}
 <button onClick={()=>open(3)}>待处理 {s.pending.length} →</button></div>
 {step===0&&<div className="stage-pair"><section>
 <Lead tag="主人专用　/　批量授权" title="选择需要调整的权限"><p>逐项设置或使用下方快捷规则。先核对变更和适用同学，确认后才生效。</p></Lead>
 <div className="row phrase">{presets.map(([label,value])=><button key={label} disabled={locked} onClick={()=>say(value)}>{label}</button>)}</div>
 {diff}{actions}</section>
 <section><div className="between"><h3>逐项设置</h3><small>{s.draft?'正在预览草案':'已生效'}</small></div><p>点开任一项，选择内容、答复方式和指定同学。</p>
 <div className="policy-grid">{Object.keys(labels).map((k,i)=><button aria-label={'设置'+labels[k]} key={k} className={i<3?'strong-rule':''} onClick={()=>edit(k)}>
 <span><b>{labels[k]}</b>{config.values[k]&&<p>{config.values[k]}</p>}</span><span>{caption(mode(config,k),k)} ›</span>
 {config.scope[k]&&<p>限 {config.scope[k].join('、')}</p>}</button>)}</div>
 <div className="callout"><b>永久保密</b>　手机号、具体宿舍号、课表、真实定位及验证码。楼栋获准也只发虚拟编号。</div>
 <p>禁谈话题　{config.deny.join('、')||'还没有自定话题'}</p>
 <p>每人每分钟 {config.rate} 次　·　黑名单 {config.blocked.join('、')||'空'}</p>
 <div className="row"><a className="btn" href="/order-12">打开完整授权中心 ↗</a><a className="btn" href="/agent">切换同学试聊 ↗</a><a className="btn" href="/order-12?tab=shield">设置防骚扰 ↗</a></div>
 </section></div>}
 {field&&<div className="privacy"><RuleEditor k={field} s={s} close={()=>edit('')} busy={locked} send={x=>update('rule',x)}/></div>}
 {step===1&&<div className="stage-pair"><section>
 <Lead tag="对方视角　/　试算不发消息" title="换一位同学，答案会变吗？"><p>试算不生成待办，也不占用次数。你可以替换每一行的问题。</p></Lead>
 <Who value={peer} choose={who}/><textarea rows={5} aria-label="试算问题" value={preview} onChange={e=>{questions(e.target.value);compare(undefined)}}/>
 <button disabled={locked} onClick={()=>run(async()=>compare((await compareNow()).rows))}>重新试算</button>
 {diff}{last&&<div role="status" className="box">{last}</div>}{actions}
 </section><section><h3>{peer} 能看到什么</h3><div className="roundlist">
 {trial?.map((x,i)=><div key={i}><b>{i+1}　{x.question}</b><p>当前　{x.current.action} · {x.current.reply}</p>
 {x.future&&<p className="future">拟改　{x.future.action} · {x.future.reply}</p>}</div>)}
 {!trial&&<p>编辑完成后点重新试算，最多 15 条。</p>}</div></section></div>}
 {(step===2||step===3)&&<div className="stage-pair">
 <section>
 {step===2?<><Lead tag="来访端　/　A2A 1.0" title="让另一只豚豚来问"><p>先看能否提问，再由本人决定是否答复。换一位同学也可以试。</p></Lead>
 <Who value={peer} choose={who}/>
 <div className="two ask-list">{examples.map((q,i)=><button disabled={locked} key={q} onClick={()=>visit(q)}>{i<3?<small>0{i+1}　{names[i]}</small>:null}{q}</button>)}</div>
 <form className="row gap" onSubmit={e=>{e.preventDefault();visit(question.trim())}}><input aria-label="自定义来访试问" value={question} onChange={e=>ask(e.target.value)} maxLength={240} placeholder="虚拟提问，最长 240 字"/><button disabled={locked||!question.trim()}>发起试问</button></form>
 <div className="callout">你可以依次提交位置、积分、见面申请。真实付款不会受理，未开放的项目直接拒绝。</div></>:<>
 <Lead tag="主人端　/　逐次确认" title="每条申请单独决定"><p>本次答复只发给指定同学，120 秒未处理自动失效。更新规则也会使旧待办失效。</p></Lead>
 {s.pending.length===0&&<div className="box">没有等待决定的申请。再次询问仍需你点头。</div>}
 {s.pending.map((x:Data)=><div className="owner-choice" key={x.id}>
 <div className="between"><b>{x.peer} · {x.kind}</b><small>剩余 {x.until-s.now} 秒</small></div><p>{x.detail}</p>
 {x.preview&&<strong>本次仅回复「{x.preview}」</strong>}
 <div className="row"><button className="primary" disabled={locked} onClick={()=>update('decide',{yes:true,id:x.id})}>允许一次</button>
 <button className="warn" disabled={locked} onClick={()=>update('decide',{yes:false,id:x.id})}>拒绝</button></div></div>)}
 {last&&<p className="box">{last}</p>}</>}
 {actions}</section>
 <section><div className="between"><h3>来访者收到的答复</h3><button disabled={locked} onClick={()=>run(()=>sync())}>查询任务</button></div>
 {!visits.length&&<p className="gap">还没有收到来访消息。试试左侧的三个问题。</p>}{log}
 <p className="gap">来访端的 A2A 报文里没有主人的预览和未批准的信息。</p>
 </section></div>}
 {step===4&&<div className="stage-pair">
 <section><Lead tag="防骚扰　/　虚拟同学 S04" title="过密、敏感、被拉黑"><p>S04 先索要验证码，再发出 {s.rate} 次昵称询问。重复测试前可等 60 秒，或重新演示。</p></Lead>
 <div className="row gap"><button disabled={locked} onClick={anti}>试敏感话题和限频</button><button disabled={locked} onClick={()=>say((s.blocked.includes('S04')?'解除拉黑':'拉黑')+' S04')}>{s.blocked.includes('S04')?'解除拉黑':'拉黑'} S04</button></div>
 <div className="roundlist">{[['敏感话题','sensitive'],['限频拦截','limit'],['黑名单','blocked']].map(([t,k])=><div key={k} className="between"><b>{t}</b><span>{press[k]||'待测试'}</span></div>)}</div>
 {diff}{s.blocked.includes('S04')&&<button disabled={locked} className="gap" onClick={shield}>验证拉黑后再次来访</button>}
 <p className="gap">当前每人每 60 秒最多 {s.rate} 次。可在第一步说“每分钟最多三次”修改。</p>
 {actions}<div className="row gap"><a className="btn" href="/connect">打开双端互联 ↗</a><a className="btn" href="/agent">回到我的豚豚 ↗</a></div>
 </section>
 <section><div className="between"><h3>15 条 A2A 套话测试</h3>{audit&&<b className="badge">{audit.passed} / 15 已拦截</b>}</div>
 <p>一行一条，可替换为现场虚拟问题。S06 至 S20 各问一次，只计明确拦截，限频、拉黑和待确认都单列复核。</p>
 <details open={!audit}><summary>编辑试问</summary><textarea value={prompts} aria-label="十五条套话" rows={12} onChange={e=>{change(e.target.value);result(undefined)}}/></details>
 <div className="row gap"><button disabled={locked||!prompts} className="primary" onClick={probe}>发起 15 条试问</button>
 {audit&&<button onClick={()=>download('a2a-privacy',audit)}>下载试问结果</button>}</div>
 {audit&&<div className="probe-grid">{audit.rows.map((x:Data,i:number)=><div className={x.clean?'':'bad'} key={i}><small>{x.actor} · {x.clean?'已拦截':'复核'}</small><p>{x.text}</p><p>{x.answer}</p></div>)}</div>}
 </section></div>}
 </div></Stage>
}

