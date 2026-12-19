import {OrderTalk,peerName} from './Direct11'
import {useState,useEffect} from 'react'
import {inboxKey,cents,money,type Data} from './common'

export const stages:Data={ASK:'等待帮助方主人答复',OFFER:'等待发起方确认',ACTIVE:'已冻结 · 进行中',DELIVERED:'等待确认收到',REVIEW:'已结算 · 待互评',DONE:'互助已完成',CANCELLED:'邀请已取消',DISPUTED:'人工处理中',REFUNDED_DISPUTE:'裁决已退回',CLOSED:'本次邀请已结束'}
const voices:Data={ASK_OWNER:'等待主人答复',BUSY:'时间冲突',DECLINE:'本次婉拒',OFFER:'已提出约定',CLOSED:'已结束'}
export type Command=(cmd:string,a?:string,options?:Data)=>void
export const emptyCard={food:'',place:'',by:'',reward:0}
export const safe=(x:Data)=>!!(x.food&&x.place&&x.by&&x.reward>0&&x.reward<=5000)
export function Terms({card,original}:{card:Data,original?:Data}){
 const format=(c:Data,k:string)=>k==='by'?c[k]+' 前':k==='reward'?money(c[k])+' 积分':c[k]
 return <div className="task-terms">{['food','place','by','reward'].map((k,i)=>{
  const change=original&&original[k]!==card[k]
  return <div key={k} className={change?'changed':''}><p>{['餐品','公共交接点','最晚送达','跑腿费'][i]}</p>
  <strong>{format(card,k)}</strong>{change&&<del>{format(original,k)}</del>}</div>})}</div>
}

export function Editor({base,options,update,counter=false,resetKey=''}:{base:Data,options:Data,update:(v:Data)=>void,counter?:boolean,resetKey?:string}){
 const [raw,amount]=useState(base.reward?money(base.reward):'')
 useEffect(()=>{amount(base.reward?money(base.reward):'')},[resetKey])
 return <div className="task-editor">
 {['food','place'].map((k,i)=><label key={k}>{i?'公共交接点':'餐品'}
 <select disabled={counter&&!i} value={base[k]} onChange={e=>update({...base,[k]:e.target.value})}><option value="">请选择</option>
 {options[k+'s']?.map((v:string)=><option key={v}>{v}</option>)}</select></label>)}
 <label>最晚送达<input type="time" value={base.by} onChange={e=>update({...base,by:e.target.value})}/></label>
 <label>跑腿积分 · 最高 50<input type="text" inputMode="decimal" maxLength={9} placeholder="例如 8.00" value={raw} onChange={e=>{amount(e.target.value);update({...base,reward:cents(e.target.value)})}}/></label>
 {raw&&(!base.reward||base.reward>5000)&&<p style={{gridColumn:'1/-1',color:'#a24116'}}>请填 0.01 到 50，最多两位小数。</p>}
 </div>
}

export function HelpReply({d,who,options,act,busy}:{d:Data,who:string,options:Data,act:Command,busy:boolean}){
 const [propose,offer]=useState(false),[card,fill]=useState<Data>(d.card)
 const changed=['place','by','reward'].some(k=>card[k]!==d.card[k])
 return <>{propose?<div className="negotiation">
 <h3>由 {who} 提出新约定</h3><Editor options={options} base={card} counter update={fill}/>
 <p>本人同意按新条件交接。需等 {d.owner} 确认才会接单。</p>
 <div className="row"><button disabled={busy||!safe(card)||!changed} className="primary" onClick={()=>act('counter',who,{card,authorize:true})}>确认新条件并提议</button>
 <button disabled={busy} onClick={()=>{offer(false);fill(d.card)}}>返回</button></div>
 </div>:<div className="row gap">
 <button disabled={busy} className="primary" onClick={()=>act('yes',who,{authorize:true})}>{who} 同意接单和见面</button>
 <button disabled={busy} onClick={()=>offer(true)}>商量条件</button>
 <button disabled={busy} onClick={()=>act('no',who)}>婉拒</button></div>}</>
}

export function Review({a,d,act,busy}:{a:string,d:Data,act:Command,busy:boolean}){
 const [score,set]=useState(5)
 return <div className="box between"><b>{a} 评 {a===d.owner?d.helper:d.owner}</b>{d.reviews[a]?<strong>已评 {d.reviews[a]} 星</strong>:
 <div className="row"><select aria-label={a+' 评分'} value={score} onChange={e=>set(+e.target.value)}>{[5,4,3,2,1].map(i=><option value={i} key={i}>{i} 星</option>)}</select>
 <button className="primary" disabled={busy} onClick={()=>act('reviews',a,{stars:score})}>{a} 提交评价</button></div>}</div>
}

export function Actions({d,act,busy,options,preview,prepare}:{d:Data,act:Command,busy:boolean,options:Data,preview?:Data,prepare:()=>void}){
 const stage=d.stage,helper=d.helper,want=Object.values(d.agents).includes('ASK_OWNER')
 const [reason,code]=useState('MISSING')
 const st=d.settlement
 const paired=(who:string)=>d.direct||!!options.receivers?.[who]
 return <section className="task-block">
 <div className="between"><h2>带饭任务卡</h2><span className="badge">{d.oid?'账本 #'+d.oid:'尚未冻结'}</span></div>
 <Terms card={d.card} original={d.original}/>
 <OrderTalk d={d} me={d.owner} receivers={options.receivers} update={()=>act('get')}/>
 {stage==='ASK'&&<><h3 className="gap">本轮并发响应 · {Object.keys(d.agents).length} 位</h3>
 <p>{Object.keys(d.agents).some(paired)?'对方在自己的豚豚里操作。收到答复后这里会自动更新。':'可以在此模拟答复，或将上方链接交给对应同学操作。'}</p>
 {Object.entries(d.agents).map(([a,k]:[string,any])=>{
 const x=d.candidates?.find((v:Data)=>v.id===a)
 return <div className="candidate" key={a}>
 <div className="between"><strong>{a} · {voices[k]}</strong>{!d.direct&&!inboxKey&&k==='ASK_OWNER'&&<details><summary>独立收件演示</summary><button className="tiny" disabled={busy} onClick={()=>window.open('/respond?task='+d.id+'&peer='+a,'_blank')}>单独打开 {a} ↗</button></details>}</div>
 {x&&<div className="muted">{x.reason} · {x.score.toFixed(2)} 分</div>}
 {k==='ASK_OWNER'&&(paired(a)?<p className="pair-status paired">已发给 {peerName(a)}，等待本人答复</p>:<HelpReply who={a} d={d} options={options} act={act} busy={busy}/>)}</div>})}
 {!want&&<div className="note"><p>本轮无人接单。未产生任何积分变动。</p>{!preview?<button disabled={busy} onClick={prepare}>看下一轮人选</button>:preview.batch.length?
 <><p>只问 {preview.batch.map((x:Data)=>x.id).join('、')}，发送原任务卡四项。</p>
 <button disabled={busy} className="primary gap" onClick={()=>act('next',d.owner,{authorize:true,audience:preview.batch.map((x:Data)=>x.id)})}>同意扩大一轮询问</button></>:<p>暂时没有更多可询问的同学。</p>}</div>}</>}
 {stage==='OFFER'&&<><h3 className="gap">{helper} 的主人已同意上方条件</h3>
 <p>{d.original?'浅橙色标出与原邀请不同的部分。':''}确认后在公共地点交接，并将等额积分转入冻结池。收货前不会放款。</p>
 <div className="row gap"><button className="primary" disabled={busy} onClick={()=>act('commit',d.owner,{authorize:true,card:d.card})}>确认见面并冻结 {money(d.card.reward)} 积分</button>
 <button disabled={busy} onClick={()=>act('pass')}>不接受，继续等其他人</button></div></>}
 {['ASK','OFFER'].includes(stage)&&<button className="warn gap" disabled={busy} onClick={()=>act('cancel')}>取消邀请</button>}
 {st&&<div className="box"><div className="between"><b>担保结算 · #{d.oid}</b><strong>{['ACTIVE','DELIVERED','DISPUTED'].includes(stage)?'冻结中':'已结清'}</strong></div><p>{['ACTIVE','DELIVERED','DISPUTED'].includes(stage)?'本单已冻结 '+money(d.card.reward)+' 积分。发起人确认收货后才会放款。':'已放款 '+money(st.paid)+' 积分，退回 '+d.owner+' '+money(st.refund)+' 积分。'}</p></div>}
 {stage==='ACTIVE'&&<><h3 className="gap">{helper} 正在带饭</h3><p>请由帮助方主人在实际交接后标记送达。积分仍在冻结池中。</p>
 {paired(helper)?<p className="pair-status paired">等待 {peerName(helper)} 确认送达</p>:<button className="primary gap" disabled={busy} onClick={()=>act('deliver',helper)}>{helper} 确认送达</button>}</>}
 {stage==='DELIVERED'&&<><h3 className="gap">请核对餐品和交接情况</h3><p>确认后会给 {helper} 放款 {money(d.card.reward)} 积分。</p>
 <button disabled={busy} className="primary gap" onClick={()=>act('confirm',d.owner,{authorize:true})}>{d.owner} 确认收到并放款</button></>}
 {['DELIVERED','ACTIVE'].includes(stage)&&<details className="gap"><summary>遇到问题，申请人工核查</summary>
 <p>核查期间保持冻结，双方都能申请，由本机演示管理员在结算页处理。</p>
 <div className="row gap"><select aria-label="核查原因" value={reason} onChange={e=>code(e.target.value)}><option value="MISSING">未收到</option><option value="MISMATCH">内容不符</option><option value="DELAY">时间不符</option><option value="CHECK">需要核对</option></select>
 {(paired(helper)?[d.owner]:[d.owner,helper]).map(a=><button key={a} className="warn" disabled={busy} onClick={()=>act('dispute',a,{reason})}>{a} 申请核查</button>)}</div></details>}
 {stage==='DISPUTED'&&<p className="note">已暂停放款，等待管理员在担保结算中核查。</p>}
 {stage==='CANCELLED'&&<p className="box">邀请已结束，没有约见或冻结积分。</p>}
 {stage==='DONE'&&<p className="gap">双方已互评，可以在本页查看信用和本次互助日记。</p>}
 {['REVIEW','DONE'].includes(stage)&&<><h3 className="gap">双方互评</h3>{[d.owner,helper].map(a=>a===helper&&paired(a)&&!d.reviews[a]?<p key={a} className="box">等待 {peerName(a)} 评价</p>:<Review key={a} a={a} d={d} act={act} busy={busy}/>)}</>}
 <div className="row gap">
 {d.oid&&<a className="btn" href={'/order-13?order='+d.oid}>核对账本</a>}
 {['REVIEW','DONE'].includes(stage)&&<a className="btn" href={'/order-14?order='+d.oid+'&member='+helper}>查看信用</a>}
 <a className="btn" href={'/order-16?'+(d.oid?'order='+d.oid:'task='+d.id)}>去看日记</a></div>
 </section>
}

