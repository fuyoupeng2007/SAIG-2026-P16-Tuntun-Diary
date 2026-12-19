import {Table,type Data} from './common'

export const banks=[
 ['1区 08:00 帮忙带份早餐','2区 09:00 帮我送交写完的作业','3区 10:00 打印实验报告','4区 11:00 帮我取快递','5区 12:00 借把伞','1区 13:00 转交一份讲义','2区 14:00 帮还书','3区 15:00 借根数据线','4区 16:00 借羽毛球拍','5区 17:00 借一支铅笔'],
 ['帮带一本习题册','帮我把作业交给课代表','转交社团报名表','打印三份讲义','借一根充电线','找人指路去体育馆','帮我转交文件袋','帮我送一份申请表','借一个转接头','帮我还两本教材'],
 ['我捡到一个水杯，想找失主','借我一把雨伞','借一支中性笔','一起跑步','代领一个包裹','帮我带杯豆浆','失物招领，捡到围巾','借个充电宝','请帮我带路','帮忙复印两张笔记']
]
const status=(x:Data)=>!x.screen?'仅比较，未询问':x.screen==='BUSY'?'时段冲突':x.screen==='DECLINE'?'意愿不足':x.accept?'模拟愿接':'模拟未接'
export function Comparison({data:v}:{data:Data}){
 const all:Data[]=v.comparison||[]
 const rounds:string[][]=v.batches||[v.batch.map((x:Data)=>x.id)]
 if(!all.length)return <p>未找到符合授权条件的人选。</p>
 const top=all.find(x=>x.id===v.winner)||all[0]
 const near=all.filter(x=>x.id!==top.id&&x.reason.includes('偏好这类互助'))
 const next=all.find(x=>!rounds[0]?.includes(x.id))
 return <div className="box ranking-details">
 <h3>{v.kind}　·　{v.zone} 区　·　{v.hour} 时</h3>
 <p>候选 {all.length} 人。先排除本人、双向拉黑、禁谈和见面授权不符者。只看公开服务区和志愿时段，按总分降序，同分按编号升序。</p>
 <p>同类偏好人选　{[top,...near].filter(x=>x.reason.includes('偏好这类互助')).map(x=>x.id).join('、')||'无，按一般意愿比较'}</p>
 <p>距离从 100 分起，每跨一区减 20。时段可用 100，否则 0。偏好此类额外加 12 意愿分，最高 100。信用来自互评记录。</p>
 {rounds.map((group,i)=><div key={i}><h3>第 {i+1} 轮　{group.join(' / ')}</h3>
 {group.map(id=>all.find(x=>x.id===id)).filter(Boolean).map((x:any)=><p key={x.id}><b>{x.id}　{status(x)}</b>　{x.reason}。{x.near} × 30% + {x.free} × 35% + {x.want} × 20% + {x.credit} × 15% ≈ {x.score.toFixed(2)}。</p>)}</div>)}
 {next&&<p>首轮第 3 名 {all[2].id} 比第 4 名 {next.id} {all[2].score===next.score?'编号靠前，分数相同':'高 '+(all[2].score-next.score).toFixed(2)+' 分'}，首轮只问前三人。</p>}
 <p><b>{v.winner?'选中 '+v.winner+'，为该轮排名最靠前的模拟愿接者。':'每轮最多三人，未获同意才进入下一轮。'}</b>　模拟主人须时段合适、意愿至少 68 且当次情境允许。未询问者不预测答复。</p>
 <details><summary>对比全部 {all.length} 位候选</summary>
 <Table head="名次 同学 距离 时段 意愿 信用 总分 预筛" rows={all.map((x,i)=>[i+1,x.id,x.near,x.free,x.want,x.credit,x.score.toFixed(2),status(x)])}/></details>
 </div>
}
export function TenReasons({cases,inputs}:{cases:Data[],inputs:string[]}){
 return <div className="gap">{cases.map((v,i)=><details className="box" key={i}><summary>第 {i+1} 题　{inputs[i]}　·　{v.winner?'为什么选 '+v.winner:'为什么未接单'}</summary><Comparison data={v}/></details>)}</div>
}
