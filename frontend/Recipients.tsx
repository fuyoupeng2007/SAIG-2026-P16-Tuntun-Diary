import {useEffect,useState} from 'react'
import {modeName} from './ProtocolMode'
import {api,me,money,type Data} from './common'
import {PairLink,peerOptions,peerName} from './Direct11'
import {safe,type Command} from './MealParts'

const filters=[['all','综合推荐'],['free','有空且愿意帮忙'],['near','顺路优先'],['credit','信用 90 分以上']]
export default function Recipients({binding,screen,filter,receivers,card,policy,busy,act,ask,requested}:{binding:string,screen:string,filter:(s:string)=>void,receivers:Data,card:Data,policy:Data,busy:boolean,act:Command,ask:()=>void,requested:number}){
 const [omit,exclude]=useState<string[]>([])
 const [retry,reload]=useState(0),[result,set]=useState<Data>(),[error,warn]=useState('')
 const valid:Data={...card,reward:card.reward>0&&card.reward<=5000?card.reward:0}
 const key=JSON.stringify([valid,screen,policy.version,retry,requested])
 const info=result?.key===key?result:null
 const [auto,enable]=useState(false)
 const active=auto||safe(valid)||requested>0||screen.startsWith('S')
 useEffect(()=>{
  if(!active)return
  let live=true
  warn('')
  const timer=setTimeout(()=>{
   api('agent/candidates',me,{card:valid,screen}).then(r=>{
    if(live)set({...r,key})
   }).catch(e=>{if(live)warn(e.message)})
  },140)
  return()=>{live=false;clearTimeout(timer)}
 },[key,active])
 const audience=info?.people.map((p:Data)=>p.id)||[]
 const selected=audience.filter((id:string)=>!omit.includes(id))
 const needed=[!valid.food&&'餐品',!valid.place&&'公共交接点',!valid.by&&'送达时间',!valid.reward&&'有效积分'].filter(Boolean)
 return <div className="recipients" id="recipients" data-screen={screen}>
 <div className="between"><h3>谁能接单</h3><button disabled={busy} onClick={e=>{enable(true);reload(i=>i+1);e.currentTarget.closest('.recipients')?.scrollIntoView({block:'start'})}}>预览人选 · 暂不发送</button></div>
 <div className="row gap"><label>指定一位同学　<select aria-label="只邀请指定同学" value={screen.startsWith('S')?screen:''} disabled={busy} onChange={e=>{filter(e.target.value||'all');exclude([]);enable(true)}}><option value="">按条件推荐</option>{peerOptions}</select></label></div>
 {screen==='near'&&<p>附近按公共交接点和服务区域估算，优先选择顺路、有空且愿意帮忙的同学。无需实时定位。</p>}
 {screen.startsWith('S')&&<PairLink key={screen} peer={screen} online={screen in receivers}/>}
 {needed.length>0&&<p className="gap">还缺{needed.join('、')}。可以先预览，补齐后才能邀请。</p>}
 {active&&<><div className="row gap">{filters.map(([k,label])=><button disabled={busy} className={k===screen?'on':''} aria-pressed={k===screen} key={k} onClick={()=>{filter(k);exclude([])}}>{label}</button>)}</div>
 {error?<p role="alert" className="note">预览失败，{error}。可以重新预览。</p>:!info?<p className="gap" role="status">正在本机筛选…</p>:<>
 {info.missing.length>0&&<div className="box">仅作估算，未填项用示例补足。当前按 {info.basis.food} · {info.basis.place} · {info.basis.by} · {money(info.basis.reward)} 积分试算，未改动任务卡。</div>}
 {audience.length>0&&<><p className="gap">{screen.startsWith('S')?'定向邀请由本人决定，评分只作参考。':'按服务区域、时间、意愿和信用推荐。'}尚未联系同学，接单要等对方确认。</p>
 {info.people.map((x:Data)=><label key={x.id} className="candidate check-person">
 <input type="checkbox" aria-label={'询问 '+x.id} checked={selected.includes(x.id)} disabled={busy} onChange={e=>exclude(e.target.checked?omit.filter(s=>s!==x.id):[...omit,x.id])}/>
 <span><span className="between"><b>{screen.startsWith('S')?peerName(x.id):x.id}　{Number(x.score).toFixed(2)} 分</b><small>{x.available?'预计可接':x.free?'意愿较低':'时间冲突'}</small></span>
 <span className="muted">{x.reason} · 信用 {x.credit}{x.id in receivers?' · 主页在线':''}</span></span></label>)}
 <div className="between gap"><b>确认本轮收件人</b><strong>{selected.join('、')||'请勾选同学'}</strong></div></>}
 {info.reason&&<div className="note">{info.reason} <a href="/order-12">核对授权</a></div>}
 {!!info.closed.length&&<div className="note">已关闭{info.closed.join('和')}申请。可先核对修改，把见面和积分设为每次先问你。确认修改后仍需单独发送邀请。
 {policy.draft?<a className="btn gap" href="#reviewPolicy">核对待确认的修改 ↑</a>:<button className="primary gap" disabled={busy} onClick={ask}>核对授权，改为逐次询问</button>}</div>}
 {info.canInvite&&selected.length>0&&<><p className="gap">通过 {modeName(binding)} 发送。只分享卡片四项，不含原话、宿舍和个人位置。询问不会约见或冻结积分。</p>
 <button className="primary gap" disabled={busy||info.version!==policy.version} onClick={()=>act('open',me,{authorize:true,card,audience,selected,screen,policyVersion:info.version})}>主人同意分享任务卡并询问</button></>}
 </>}</>}
 </div>
}

