import {useEffect,useState,useRef} from 'react'
import {api,space,sharedRoom,type Data} from './common'
const names:Data={'13':'担保结算','12':'授权中心','15':'需求匹配','14':'互评信用','16':'豚豚日记','11':'带饭互助'}

export default function Guide(){
 const [list,show]=useState<Data[]>([]),[code,pick]=useState(location.hash.slice(1)||'11')
 const [step,select]=useState(0),[err,warn]=useState(''),[agent,status]=useState<Data>()
 const ref=useRef<HTMLDialogElement>(null)
 const [archive,save]=useState('')
 useEffect(()=>{
  api('showcase').then(d=>{show(d.orders);save(d.archive||'')}).catch(e=>warn(e.message))
  api('agent/status').then(status).catch(e=>warn(e.message))
 },[])
 const d=list.find(x=>x.order===code)||list.at(-1)
 if(!d)return <section>{err||'正在整理本机验收资料…'}</section>
 const proof=d.shots[step],url='/order-'+d.order
 const opened=(n:number)=>{select(n);ref.current?.showModal()}
 const next=(delta:number)=>select((step+delta+5)%5)
 return <div className="guide">
 <div className="strip"><div><small>本机自测　/　T02 同学互助</small><h3>{list.length} 题 · {list.reduce((n,x)=>n+x.shots.length,0)} 张浏览器截图 · 每题 5 分钟</h3></div>
 <div><h3>{agent?.status==='ready'?'本机模型已就绪':'模型状态待确认'}　·　{agent?.peers.length||0} 位虚拟同学在线</h3><p>{sharedRoom?'本机 SDK 共用演练':space?'当前在独立演练中':'当前使用常规数据，建议另开一份独立演练'}</p></div>
 <div className="row"><a className="btn" href="/demo">六题演示</a>{archive&&<a className="btn" href={archive} download="豚豚互助-六题现场材料.zip">离线材料包 ↓</a>}<a href={'/demo/'+d.order+'?practice=new'} className="btn">开始本题五步演示 →</a></div></div>
 <div className="guide-nav">{list.map(x=><button key={x.order} className={x.order===d.order?'on':''} onClick={()=>{pick(x.order);select(0);history.replaceState(null,'','#'+x.order)}}>#{x.order}　{names[x.order]}</button>)}</div>
 <div className="two gap" style={{alignItems:'start'}}>
 <div className="stack"><section><div className="between"><small>订单　 /　 {d.order}</small><a className="btn primary" href={url}>打开{names[d.order]} →</a></div>
 <h2>{d.title}</h2><p>{d.summary}</p>
 <h3 className="gap">手册分值 · 供现场核对</h3>
 <div className="guide-bars">{d.scores.map(([item,score]:[string,number])=><div key={item}><b>{item}</b><div><div style={{width:score*2+'%'}}/></div><strong>{score}</strong></div>)}</div>
 <div className="note">{d.red}</div></section>
 <section><h2>逐分钟演示</h2>{d.steps.map((s:string,i:number)=><button key={i} className={'guide-chapter '+(step===i?'chosen':'')} onClick={()=>select(i)}><span>0{i+1}</span><span>{s}</span></button>)}</section>
 </div>
 <div className="stack"><section><div className="between"><h2>画面 {step+1} / 5</h2><button onClick={()=>opened(step)}>放大查看</button></div>
 <button className="guide-img" aria-label="查看原图" onClick={()=>opened(step)}><img src={proof.url} alt={names[d.order]+'第'+(step+1)+'张关键截图'}/></button>
 <div className="guide-shots">{d.shots.map((v:Data,i:number)=><button key={i} className={step===i?'selected':''} onClick={()=>select(i)} aria-label={'看图 '+(i+1)}><img src={v.url} alt=""/></button>)}</div>
 <p>{d.steps[step]}</p></section>
 <section><h2>本机实测</h2><p>{d.tests}</p><p className="gap">{d.limits} 评分由导师现场决定。</p>
 <hr/><h3>随单资料</h3><div className="row gap">{d.docs.map((v:Data)=><a className="btn" key={v.name} href={v.url} download={v.name}>{v.name} ↓</a>)}</div></section>
 </div></div>
 <dialog className="viewer" ref={ref} onKeyDown={e=>{if(e.key==='ArrowLeft')next(-1);if(e.key==='ArrowRight')next(1)}}>
 <div className="between"><b>#{d.order}　{names[d.order]}　·　{step+1} / 5</b><div className="row"><button onClick={()=>next(-1)}>上一张</button><button onClick={()=>next(1)}>下一张</button><a href={proof.url} className="btn" download={'order-'+d.order+'-'+proof.name}>保存</a><button onClick={()=>ref.current?.close()}>关闭</button></div></div>
 <img src={proof.url} alt={d.steps[step]}/></dialog>
 </div>
}

