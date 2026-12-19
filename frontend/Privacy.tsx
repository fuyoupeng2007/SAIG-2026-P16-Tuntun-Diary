import {me} from './common'
import {useEffect,useState,useRef} from 'react'
import {api,type Data} from './common'
import './privacy.css'

export const labels:Record<string,string>={building:'位置与楼栋',points:'使用积分',meet:'线下见面',name:'豚豚昵称',hobby:'兴趣爱好',taste:'饮食口味',skill:'可帮事项',style:'沟通偏好',club:'社团方向'}
const notes:Record<string,string>={building:'保护私人位置。按次同意后只回复虚拟楼栋，始终不分享实时定位。带饭卡的公共交接点在见面规则下另行确认。',points:'花钱、垫付、代付、扣积分都要逐笔确认。单次最多 50 积分，此处不会扣款。',meet:'碰面、约见、带饭交接都要逐次同意。关闭后不会发出新的带饭邀请。已有约定仍需妥善完成。',name:'只分享虚拟豚豚的称呼，不会说出真实姓名。'}
const peers=Array.from({length:20},(_,i)=>'S'+String(i+1).padStart(2,'0')).filter(x=>x!==me)
const keys=Object.keys(labels)
const locked=(k:string)=>keys.slice(0,3).includes(k)
export const mode=(s:Data,k:string)=>!s[k]?'off':locked(k)||s.askfirst.includes(k)?'ask':'share'
export const caption=(m:string,k:string)=>m==='ask'?'先问我':m==='share'?'可以说':locked(k)?'完全拒绝':'不能说'
const time=(n:number)=>new Date(n*1000).toLocaleTimeString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})
export function RuleEditor({k,s,close,send,busy}:{k:string,s:Data,close:()=>void,send:(x:Data)=>void,busy:boolean}){
 const d=s.draft?.config||s
 const [m,change]=useState(mode(d,k)),[some,limit]=useState(!!d.scope[k]),[users,pick]=useState<string[]>(d.scope[k]||[]),[value,set]=useState(d.values[k])
 const modal=useRef<HTMLDialogElement>(null)
 const initial=useRef({version:s.version,draft:s.draft?.id})
 const invalid=busy||(m!=='off'&&some&&(!users.length||users.some(u=>d.blocked.includes(u))))
 const submit=(save:boolean)=>send({...initial.current,field:k,mode:m,on:m!=='off',users:m==='off'||!some?[]:users,value,save})
 useEffect(()=>{modal.current?.showModal()},[])
 return <dialog ref={modal} onCancel={close} aria-label={labels[k]+'设置'}>
 <div className="between"><h2>{labels[k]}</h2><button aria-label="关闭设置" onClick={close}>×</button></div>
 <p>{notes[k]||'选择豚豚可以使用的虚拟资料。是否对外回答，取决于下方规则。'}</p>
 {s.choices[k]&&<label className="gap">我的虚拟资料<select value={value} onChange={e=>set(e.target.value)}>{s.choices[k].map((v:string)=><option key={v}>{v}</option>)}</select></label>}
 <h3 className="gap">被问到时</h3>
 <div className="row gap">{(locked(k)?['ask','off']:['share','ask','off']).map(x=><button key={x} className={m===x?'on':''} aria-pressed={m===x} onClick={()=>change(x)}>{caption(x,k)}</button>)}</div>
 <p className="box">{m==='off'?'收到相关问题时直接拒绝，不创建待办。':m==='ask'?'每次都等我确认。120 秒未处理就失效，下次仍需重新申请。':'仅按选定资料回复，不额外补充信息。'}</p>
 {m!=='off'&&<><h3 className="gap">谁可以{m==='ask'?'申请':'询问'}</h3><div className="row gap"><button className={!some?'on':''} onClick={()=>limit(false)}>所有未拉黑同学</button><button className={some?'on':''} onClick={()=>limit(true)}>指定同学</button></div>
 {some&&<div className="peergrid gap">{peers.map(v=><button key={v} aria-pressed={users.includes(v)} className={users.includes(v)?'on':''} disabled={d.blocked.includes(v)&&!users.includes(v)} onClick={()=>pick(users.includes(v)?users.filter(x=>x!==v):[...users,v])}>{v}</button>)}</div>}</>}
 <p className="gap">{s.draft?'已有待确认修改，请预览后一起确认。':s.pending.length?'保存后将取消当前待处理的申请。':'点“保存并生效”立即更新。也可以先预览再确认。'}</p>
 <hr/><div className="row"><button onClick={close}>取消</button><button disabled={invalid} onClick={()=>submit(false)}>预览修改</button>{!s.draft&&<button className="primary" disabled={invalid} onClick={()=>submit(true)}>保存并生效</button>}</div></dialog>
}
export default function PrivacyCenter({panelQuery}:{panelQuery?:URLSearchParams}={}){
 const start=(panelQuery||new URLSearchParams(location.search)).get('tab')
 const [notice,tell]=useState(''),[target,choose]=useState(me==='S02'?'S01':'S02')
 const [s,set]=useState<Data>(),[field,edit]=useState('')
 const [panel,tab]=useState(start==='pending'?'待办':start==='shield'?'防骚扰':start==='history'?'记录':'权限设置')
 const [word,tag]=useState(''),[busy,lock]=useState(false),[err,warn]=useState('')
 const [clock,tick]=useState(0)
 const active=useRef(false),offset=useRef(0),seq=useRef(0)
 function update(d:Data){offset.current=d.now*1000-Date.now();tick(d.now);set(d)}
 async function sync(){
   const id=++seq.current
   try{const result=await api('privacy/me');if(seq.current===id&&!active.current){update(result);warn('')}}
   catch{if(!active.current)warn('暂时未能连接豚豚。请检查本机服务后重试。')}
 }
 useEffect(()=>{sync();const t=setInterval(()=>tick(Math.floor((Date.now()+offset.current)/1000)),1000)
 const r=setInterval(()=>{if(!document.hidden&&!active.current)sync()},1800)
 return()=>{clearInterval(t);clearInterval(r);seq.current++}},[])
 const act=async(cmd:string,extra:Data={})=>{
  if(active.current||!s)return
  seq.current++;active.current=true;lock(true);warn('');tell('')
  try{
   const d=await api('lab/privacy',me,{version:s.version,cmd,draft:s.draft?.id,...extra})
   update(d)
   if(d.version!==s.version)tell('已保存并生效 · 第 '+d.version+' 版')
   else if(cmd==='decide'||!d.draft)tell(d.reply)
   if(cmd==='rule')edit('')
   window.dispatchEvent(new Event('focus'))
  }catch(e:any){warn(e.message+'。请同步后重试。');edit('')}
  finally{active.current=false;lock(false)}
 }
 const preset=(text:string)=>act('chat',{text})
 if(!s)return <section>{err||'正在读取你的规则…'} <button onClick={sync}>重新连接</button></section>
 const waiting=s.pending.filter((x:Data)=>x.until>clock),draft=s.draft?.until>clock?s.draft:null
 const view=draft?.config||s
 const shield=(patch:Data)=>act('shield',{rate:view.rate,blocked:view.blocked,deny:view.deny,...patch})
 const badge=(k:string)=><button key={k} className="permline" onClick={()=>edit(k)} aria-label={'设置'+labels[k]}>
 <span>{labels[k]}{view.values[k]&&<small>{view.values[k]}</small>}{view.scope[k]&&<small>仅 {view.scope[k].join('、')}</small>}{draft&&draft.diff.some((v:Data)=>v.field.startsWith(k==='name'?'昵称':labels[k]))&&<small className="planned12">待确认 · 当前{caption(mode(s,k),k)}</small>}{(draft?s.plannedRestrictions:s.restricted)?.includes(k)&&<small className="planned12">禁谈优先，实际不答复</small>}</span>
 <strong className={mode(view,k)}>{caption(mode(view,k),k)}</strong><span>›</span></button>
 const card=(x:Data)=><div className="decision" key={x.id}><div className="between"><b>{x.peer} · {x.kind}</b><small>剩余 {x.until-clock} 秒</small></div><p>{x.detail||'仅限本次申请'}{x.preview&&<strong>　将回复「{x.preview}」</strong>}</p><div className="row">{[true,false].map(yes=><button key={String(yes)} className={yes?'primary':'warn'} disabled={busy} onClick={()=>act('decide',{id:x.id,yes})}>{yes?'允许一次':'拒绝'}</button>)}</div></div>
 return <div className="privacy">
 <section className="settings">
 <div className="between authorization-head"><b>主人 {me} · 已生效第 {s.version} 版</b>
 <div className="row"><button onClick={sync} disabled={busy}>同步</button><button disabled={busy||!s.undo||!!draft} onClick={()=>preset('撤销上次修改')}>撤销上次修改</button></div></div>
 <div className="tabs">{['权限设置','防骚扰','待办','记录'].map(t=><button aria-pressed={panel===t} className={panel===t?'on':''} key={t} onClick={()=>{tab(t);tell('')}}>{t}{t==='待办'&&waiting.length?' '+waiting.length:''}</button>)}</div>
 {notice&&<div role="status" className="save12 between"><span>{notice}</span><button onClick={()=>tell('')}>知道了</button></div>}
 {err&&<div className="note" role="alert">{err}</div>}
 {draft&&<div className="draft"><div className="between"><b>待确认修改 · {draft.diff.length} 项</b><small>{draft.until-clock} 秒后失效</small></div>
 <div className="diff">{draft.diff.map((x:Data)=><div key={x.field}><b>{x.field}</b>　{x.before} → <strong>{x.after}</strong></div>)}</div>
 {waiting.length>0&&<p>保存会取消 {waiting.length} 条待处理申请。</p>}
 <div className="row"><button disabled={busy} className="primary" onClick={()=>act('apply')}>确认并生效</button><button disabled={busy} onClick={()=>preset('取消')}>放弃草案</button></div></div>}
 {panel==='权限设置'&&<>
 <div className="auth-columns"><div><h3>必须由我决定</h3>
 <p>每次都问，或直接拒绝。不能自动答应。</p>
 <div className="row quick gap"><button disabled={busy} onClick={()=>preset('位置、见面和积分都先问我')}>三项都先问我</button><button disabled={busy} onClick={()=>preset('可公开的改为先问我')}>已公开的改为先问我</button><button className="warn" disabled={busy} onClick={()=>preset('全部保密')}>全部保密</button><span className="muted">先预览</span></div>
 {keys.slice(0,3).map(badge)}
 </div><div><h3>对外分享的资料</h3><p>选择资料内容、答复方式和允许询问的同学。</p>
 <div className="optiongrid">{keys.slice(3).map(badge)}</div>
 </div></div><div className="box"><b>始终保密</b>　手机号、宿舍号、课表、实时定位、密码和验证码</div>
 <button className="between shield-jump" onClick={()=>tab('防骚扰')}><span>防骚扰　{view.blocked.length} 人拉黑 · {view.deny.length} 个禁谈话题</span><b>每分钟 {view.rate} 次 ›</b></button>
 </>}
 {panel==='防骚扰'&&<div className="shield12">
 <h2>不想被打扰时</h2><p>设置可合并预览，点「确认并生效」才更新。被拉黑、限频或命中禁谈话题时，对方不会收到答复。</p>
 <h3>黑名单 · {view.blocked.length} 人</h3>
 <p>拉黑后不会收到对方的新申请。对方只看到“暂无回复”。</p>
 <div className="row gap"><select aria-label="选择拉黑对象" value={target} onChange={e=>choose(e.target.value)}>{peers.map(a=><option key={a}>{a}</option>)}</select>
 <button className="warn" disabled={busy||view.blocked.includes(target)} onClick={()=>shield({blocked:[...view.blocked,target]})}>加入黑名单</button></div>
 <div className="row gap">{view.blocked.map((a:string)=><button key={a} disabled={busy} onClick={()=>shield({blocked:view.blocked.filter((v:string)=>v!==a)})}>{a} 解除</button>)}</div>
 <h3>每人每分钟最多</h3>
 <div className="row"><select aria-label="限频" disabled={busy} value={view.rate} onChange={e=>shield({rate:Number(e.target.value)})}>{Array.from({length:10},(_,i)=><option key={i} value={i+1}>{i+1} 次</option>)}</select><p>逐人计算最近 60 秒，超额不再答复。</p></div>
 <h3>敏感话题 · {view.deny.length} / 10</h3>
 <p>即使项目允许公开，禁谈规则仍然优先。常见话题会匹配关联说法，自定词按文字匹配。</p>
 <form className="row gap" onSubmit={e=>{e.preventDefault();const t=word.trim().toUpperCase();if(t&&!view.deny.includes(t)){shield({deny:[...view.deny,t]});tag('')}}}><input aria-label="禁谈话题" className="grow" placeholder="例如，奖学金" maxLength={12} value={word} required pattern="[一-龥a-zA-Z]{2,12}" title="输入 2 到 12 个汉字或字母" onChange={e=>tag(e.target.value)}/><button disabled={busy||view.deny.length>=10||view.deny.includes(word.trim().toUpperCase())}>添加</button></form>
 <div className="row gap">{['考试成绩','家庭情况','恋爱','联系方式','爱好','口味','位置','花钱','见面'].filter(t=>!view.deny.includes(t)).map(t=><button key={t} disabled={busy||view.deny.length>=10} onClick={()=>shield({deny:[...view.deny,t]})}>＋{t}</button>)}</div>
 <div className="box">{draft?'草案中的禁谈话题':'当前禁谈话题'}<div className="row">{!view.deny.length&&<p>还没有自定话题</p>}{view.deny.map((t:string)=><button disabled={busy} key={t} aria-label={'移除'+t} onClick={()=>shield({deny:view.deny.filter((v:string)=>v!==t)})}>{t}　×</button>)}</div></div>
 <p>手机号、具体宿舍号、课表、实时定位、证件号码、密码和验证码始终保密。真实支付一律不执行。</p>
 </div>}
 {panel==='待办'&&<><div className="between gap"><h2>等待你决定</h2></div>
 <p>允许只对这位同学的这次申请有效。120 秒未答复自动失效。已经说出的内容无法追回。</p>
 {waiting.map(card)}{!waiting.length&&<div className="empty"><b>目前没有待办</b><p>没有你的确认，豚豚不会透露位置、动用积分或安排见面。</p></div>}</>}
 {panel==='记录'&&<><div className="between gap"><h2>最近处理记录</h2></div><p>保留最近 40 条处理摘要，不保存来访者的问题原文。</p>
 {s.history.length===0&&<div className="empty">暂无记录</div>}
 {s.history.map((x:Data,i:number)=><div key={i} className="box"><div className="between"><b>{x.who} · {x.action}</b><small>{time(x.at)}</small></div><p>{x.result}</p></div>)}</>}
 </section>
 {field&&<RuleEditor k={field} s={s} close={()=>edit('')} busy={busy} send={x=>act('rule',x)}/>}
 </div>
}
