import type {Data} from './common'
export const state:Data={OPEN:'冻结待接',IN_PROGRESS:'进行中',DELIVERED_PENDING_CONFIRM:'待确认',RELEASED:'已放款',REFUNDED_CANCELLED:'取消退回',REFUNDED_TIMEOUT:'超时退回',DISPUTED:'人工争议',REFUNDED_DISPUTE:'裁决退回',RELEASED_DISPUTE:'裁决放款',SPLIT_DISPUTE:'裁决分账'}
const nodes=[[66,47],[204,47],[342,47],[480,47],[66,136],[66,224],[272,136],[182,224],[318,224],[464,224]]
export function Graph({events}:{events:Data[]}){
 const keys=Object.keys(state)
 return <svg viewBox="0 0 548 265" aria-label="订单状态流转图">
 <defs>{['#9ab4ae','#008877'].map((col,i)=><marker key={i} id={'arrow'+i} refX="6" refY="4" markerWidth="8" markerHeight="8" orient="auto" markerUnits="userSpaceOnUse"><path d="M0 0L8 4L0 8Z" fill={col}/></marker>)}</defs>
 {[[0,1],[1,2],[2,3],[0,4],[0,5],[1,6],[2,6],[6,7],[6,8],[6,9]].map(([i,j])=>{
 const [x,y]=nodes[i],[a,b]=nodes[j],hit=events.some(e=>e.from_status===keys[i]&&e.to_status===keys[j])
 const ratio=Math.min(54/Math.abs(a-x),23/Math.abs(b-y))
 return <path key={i+'-'+j} d={j===5?'M20 47H5V224H12':'M'+x+' '+y+' L'+(a-ratio*(a-x))+' '+(b-ratio*(b-y))} fill="none" stroke={hit?'#008877':'#b8ccc8'} strokeWidth={hit?3:2} markerEnd={'url(#arrow'+Number(hit)+')'} strokeDasharray={hit?'':'5 3'}/>})}
 {nodes.map(([x,y],i)=>{const hit=events.some(e=>e.to_status===keys[i]),on=events.at(-1)?.to_status===keys[i];return <g key={i}><rect x={x-52} y={y-21} width="104" height="42" rx="12" fill={on?'#007b72':hit?'#c5f0df':'#eff4f2'}/><text x={x} y={y+5} textAnchor="middle" fontWeight="bold" fill={on?'white':hit?'#005844':'#5b7373'}>{state[keys[i]]}</text></g>})}</svg>
}

