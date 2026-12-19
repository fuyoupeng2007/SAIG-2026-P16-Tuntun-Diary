import type {Data} from './common'
export const rules=[
 {kind:'重复配对',span:604800,label:'7 天',intro:'同一对同学不分方向，7 天内第 4 单及之后的完成单暂时排除。'},
 {kind:'密集发单',span:600,label:'10 分钟',intro:'同一发起人 10 分钟内第 4 单及之后的完成单暂时排除。'},
 {kind:'五星闭环',span:86400,label:'24 小时',intro:'三位同学在 24 小时内沿一个方向给下一位帮助方五星，三单都暂时排除。'}
]
const at=(n:number)=>new Date(n*1000).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})
export function Flow14({rows,kind}:{rows:Data[],kind:string}){
 const ring=kind==='五星闭环'
 const actors=ring?rows.map(x=>x.r):[...new Set(rows.flatMap(x=>[x.r,x.h]))]
 const points=actors.map((s,i)=>{
  if(ring)return [[235,36],[408,181],[62,181]][i]
  return i===0?[84,107]:[390,actors.length===2?107:29+(i-1)*52]
 })
 return <svg viewBox="0 0 470 219" role="img" aria-label={kind+'的订单方向图'}>
 <defs><marker id="dir14" viewBox="0 0 8 8" markerWidth="6" markerHeight="6" refX="7" refY="4" orient="auto"><path d="M0 0L8 4L0 8Z" fill="#198673"/></marker></defs>
 {rows.map((x,i)=>{
 const [a,b]=points[actors.indexOf(x.r)],[c,d]=points[actors.indexOf(x.h)]
 const midx=(a+c)/2,midy=(b+d)/2
 const bend=actors.length===2?(i-1.5)*48:0
 const offset=actors.length===2?bend/5:0
 const source=c>a?a+34:a-34, target=c>a?c-36:c+36
 const path='M '+source+' '+(b+offset)+' Q '+midx+' '+(midy+2*bend-offset)+' '+target+' '+(d+offset)
 const labelY=midy+bend
 return <g key={x.id}>
 <path d={path} markerEnd="url(#dir14)" stroke="#198673" strokeWidth="2" fill="none"/>
 <rect x={midx-47} y={labelY-13} width="94" height="26" rx="9" fill={x.flags.includes(kind)?'#fff1d7':'#e0f3ec'}/>
 <text x={midx} y={labelY+5} textAnchor="middle" fontSize="13" fontWeight="bold" fill="#254247">{x.id} · {x.stars[x.r]||'–'} 星</text>
 </g>})}
 {actors.map((s,i)=><g key={s}><rect x={points[i][0]-33} y={points[i][1]-19} width="66" height="38" rx="14" fill="#175c58"/><text x={points[i][0]} y={points[i][1]+5} fill="#fff" fontWeight="bold" fontSize="15" textAnchor="middle">{s}</text></g>)}
 </svg>
}
export function Evidence14({rows,kind}:{rows:Data[],kind:string}){
 return <><Flow14 rows={rows} kind={kind}/>
 <p>箭头从发起方指向帮助方，橙色单号表示本规则命中。</p>
 <div className="roundlist evidence14">{rows.map(x=><div key={x.id} className="between"><div><b>{x.id}　{x.r} → {x.h}</b><p>{at(x.t)}</p></div><span className={x.flags.includes(kind)?'held':'badge'}>{x.flags.includes(kind)?'暂不计分':'关联证据'}</span></div>)}</div></>
}

