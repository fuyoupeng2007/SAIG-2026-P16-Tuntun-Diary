import {me} from './common'
import {useState,useEffect,useRef} from 'react'
import {api,useTask,type Data} from './common'
const roles:Data={self:'我的豚豚',peer:'对方的豚豚',system:'结算记录'}
import {Avatar,faces,bios,palette,paint,saveAvatar,titles} from './Avatar'
export function draw(el:HTMLCanvasElement,d:Data,brief:boolean){
 const entries=brief&&d.highlights?.length?d.highlights:d.lines
 const c=el.getContext('2d')!,i=faces.indexOf(d.style)
 const [paper,ink,bright,deep]=palette[i]
 function split(s:string){
  c.font='28px Microsoft YaHei'
  const lines:string[]=[]
  let rest=Array.from(s)
  const width=(a:string[])=>c.measureText(a.join('')).width
  while(width(rest)>648){
   // Break at a phrase boundary when possible and avoid a final line of punctuation.
   const preferred=width(rest)/Math.ceil(width(rest)/648)
   let lowest=Infinity,cut=1
   for(let j=1;j<rest.length;j++){
    const span=width(rest.slice(0,j))
    if(span>648)break
    if(/[，。！？、；：」）]/.test(rest[j]))continue
    if(/[a-zA-Z0-9]/.test(rest[j-1])&&/[a-zA-Z0-9]/.test(rest[j]))continue
    const cost=Math.abs(span-preferred)+(/[，。！？、；：]/.test(rest[j-1])?0:115)+(j<4||rest.length-j<4?900:0)
    if(cost<lowest){lowest=cost;cut=j}
   }
   lines.push(rest.slice(0,cut).join(''))
   rest=rest.slice(cut)
  }
  return [...lines,rest.join('')]
 }
 const phrases:string[][]=entries.map((l:Data)=>split(l.public))
 const gaps=phrases.map(p=>84+p.length*41)
 const content=gaps.reduce((x,y)=>x+y,0),stretch=Math.max(0,650-content)/gaps.length
 const h=el.height=1120+Math.max(0,content-650)
 const dot=(x:number,y:number,r:number,color:string)=>{c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=color;c.fill()}
 const txt=(s:string,x:number,y:number,size:number,col=ink,bold=false)=>{c.font=(bold?'bold ':'')+size+'px Microsoft YaHei';c.fillStyle=col;c.fillText(s,x,y)}
 const box=(x:number,y:number,w:number,h:number,r:number,col:string)=>{c.beginPath();c.roundRect(x,y,w,h,r);c.fillStyle=col;c.fill()}
 c.fillStyle=paper;c.fillRect(0,0,900,h)
 dot(765,32,260,'#ffffff80');dot(60,h-25,175,'#ffffff70')
 txt('T U N T U N    /    0'+(i+1),56,86,24,deep,true)
 txt(d.title,54,171,55,ink,true);txt('豚豚日记　·　'+d.style+'手记',56,230,27)
 paint(c,i)
 box(631,273,105,6,3,bright);box(751,273,32,6,3,bright)
 box(54,295,792,h-425,34,'#ffffffea')
 let y=360
 entries.forEach((l:Data,j:number)=>{
  if(j<gaps.length-1)box(102,y-4,3,gaps[j]+stretch,1,paper)
  dot(103,y-6,11,l.role==='self'?bright:ink)
  txt((d.live?String(j+1).padStart(2,'0'):l.time)+'    '+(brief&&d.live?l.voice:roles[l.role]),138,y,24,deep,true)
  phrases[j].forEach((s,n)=>txt(s,138,y+49+n*41,28))
  y+=gaps[j]+stretch
 })
 txt('同学互助   /   '+(d.live?'本机脱敏版':'虚拟样例'),58,h-62,24,ink,true)
 txt('AI 辅助绘制 · 仅限本题展示',520,h-62,22)
}
export default function Diary({panelQuery}:{panelQuery?:URLSearchParams}={}){
 const query=panelQuery||new URLSearchParams(location.search)
 const initial=query.has('order')?'#'+query.get('order'):query.has('task')?'@'+query.get('task'):'0'
 const [d,set]=useState<Data>(),[id,pick]=useState(initial),[orders,list]=useState<Data[]>([])
 const ref=useRef<HTMLCanvasElement>(null)
 const [brief,compact]=useState(true)
 const {run,msg,busy}=useTask()
 const load=(key:string,style?:string)=>run(async()=>{
  const args=key.startsWith('#')?{order:+key.slice(1)}:key.startsWith('@')?{task:key.slice(1)}:{sample:+key}
  if(('order' in args&&!args.order)||('task' in args&&!args.task))throw Error('请核对订单或会话编号')
  const r=await api('lab/diary',me,{style,...args})
  pick(key);set(r)
  if(!panelQuery&&(key!==initial||key.startsWith('#')||key.startsWith('@')))history.replaceState(null,'',location.pathname+(key.startsWith('#')?'?order='+key.slice(1):key.startsWith('@')?'?task='+key.slice(1):''))
 })
 useEffect(()=>{load(initial);api('snapshot').then(s=>list(s.orders.filter((x:Data)=>x.requester_id===me))).catch(()=>list([]))},[])
 useEffect(()=>{if(d&&ref.current)draw(ref.current,d,brief)},[d,brief])
 function save(){const a=document.createElement('a');a.download='豚豚日记-'+d?.style+'.png';a.href=ref.current!.toDataURL();a.click()}
 if(!d)return <section>{msg||'正在整理这段经历…'}{msg&&<button className="gap" onClick={()=>load('0')}>看样例</button>}</section>
 return <div className="two" style={{alignItems:'start'}}><div className="stack"><section><div className="between"><h2>我的豚豚 · {me}</h2><small>偏好自动保存</small></div>
 <div className="three gap voice-picker">{faces.map((k,i)=><button key={k} className={k===d.style?'on':''} disabled={busy} onClick={()=>load(id,k)}><span aria-hidden="true"><Avatar style={k} size={64}/></span><b>{k}型</b><span>{bios[i]}</span></button>)}</div>
 <div className="between gap"><small>AI 辅助绘制 · 本机演示</small><button onClick={()=>saveAvatar(d.style)}>保存豚豚头像</button></div>
 <hr/><label>选择一段经历<select disabled={busy} value={id} onChange={e=>load(e.target.value)}>{titles.map((k,i)=><option value={i} key={k}>样例 0{i+1}　{ k }</option>)}{orders.map(o=><option key={o.id} value={'#'+o.id}>本机订单 #{o.id}</option>)}{id.startsWith('@')&&<option value={id}>本次带饭协商</option>}</select></label>
 {d.live&&<div className="row gap"><button disabled={busy} onClick={()=>load(id)}>同步进度</button>{d.task&&<a className="btn" href={'/agent?task='+d.task}>回到原对话</a>}{d.order&&<a className="btn" href={'/order-13?order='+d.order}>对照账本 #{d.order}</a>}</div>}{msg}</section>
 <section><div className="between"><h2>商量过程</h2><span className="badge">{d.live?'本机回放':'模拟会话'} · {d.lines.length} 条</span></div>
 <p>切换性格只改变我的口吻。事件顺序、对方的答复和结算结果保持一致。</p>
 {d.lines.map((l:Data,i:number)=><div className="box" key={i} style={{marginLeft:l.role==='peer'?'8%':0,marginRight:l.role==='self'?'8%':0,background:l.role==='peer'?'#fff3dd':l.role==='system'?'#eff2ff':''}}><div className="between"><small>{l.time}　{l.who} · {l.voice}</small><span className="muted">{l.source}</span></div><div>{l.text}</div><details><summary>核对原始事实和分享文字</summary><p>原始记录　{l.fact}</p><p>分享图　{l.public}</p></details></div>)}
 </section></div>
 <section><div className="between"><h2>分享预览</h2><button className="primary" disabled={busy} onClick={save}>保存分享图</button></div>
 {d.live&&<div className="row gap" style={{marginBottom:12}}><button aria-pressed={brief} className={brief?'on':''} onClick={()=>compact(true)}>精简手记</button><button aria-pressed={!brief} className={!brief?'on':''} onClick={()=>compact(false)}>逐条回放</button><small>{brief?d.highlights.length:d.lines.length} 条</small></div>}
 <p>只保存到本机。{d.live?'已隐藏同学和订单编号、时刻、地点、积分数和星级。':'样例使用虚构时间，图中不含同学编号。'}</p>
 <canvas role="img" aria-label={d.title+' · '+d.style+'分享图'} ref={ref} width="900" height="1120" style={{width:'100%',maxWidth:510,margin:'14px auto 0',borderRadius:18}}/></section></div>
}

