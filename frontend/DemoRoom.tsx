import {createRoot} from 'react-dom/client'
import {api,space,localKey} from './common'
import {Top,program,scenes,useLive} from './Stage'
import Demo15 from './Demo15'
import Demo14 from './Demo14'
import Demo16 from './Demo16'
import Demo11 from './Demo11'
import Demo13 from './Demo13'
import Demo12 from './Demo12'
import './demos.css'
const screens:Record<string,any>={'13':Demo13,'11':Demo11,'16':Demo16,'14':Demo14,'15':Demo15,'12':Demo12}
function Catalog(){
 const {data,offline}=useLive('agent/status',10000)
 return <div className="stage catalog">
 <div className="catalog-cover"><div><small>#11–#16 豚豚 A2A 互助智能体　/　T02 武汉市青年卡 · 6 个可操作演示</small>
 <h1>给豚豚一件事，<br/>看看它怎样和同学商量。</h1>
 <p>每题约 5 分钟。新演示使用独立账簿，所有人、地点和积分均为虚拟数据。</p>
 <div className="row gap"><a className="btn" href="/connect?practice=new">先试两只豚豚对话 →</a>
 <a className="btn dark" href="/agent?practice=new">和本机豚豚聊聊</a></div></div>
 <div className="catalog-map" aria-label="本机服务状态">
 <svg viewBox="0 0 300 164" aria-hidden="true"><g fill="none" stroke="#72ccc0" strokeWidth="1.5" strokeDasharray="4 4"><path d="M43 40L151 82L250 30M43 132L151 82L252 131"/></g>
 {[[43,40],[43,132],[250,30],[252,131],[151,82]].map(([x,y],i)=><g key={i} transform={'translate('+x+' '+y+')'}><circle r={i===4?45:26} fill={i===4?'#abefc7':'#2b6869'} stroke="#69bfa2"/><path d="M-13 -2 Q -7 -8 0 -2 T 13 -2 M-13 6 Q-7 0 0 6 T13 6" stroke={i===4?'#104044':'#b2f7ce'} fill="none" strokeWidth="3" strokeLinecap="round"/></g>)}</svg>
 <div><b>{offline?'本机服务未连接':data?.status==='ready'?'本机模型就绪':'正在读取模型状态'}</b><p>{data?.peers?.length||0} 位虚拟同学在线　·　A2A 1.0</p></div>
 </div></div>
 <div className="three">{program.map((k,i)=><section key={k}>
 <div className="between"><small>0{i+1}　 /　 #{k}</small><span className="badge">5 分钟</span></div>
 <h2>{scenes[k][0]}</h2><p>{scenes[k][1]}</p>
 <div className="between gap"><a className="btn primary" href={screens[k]?'/demo/'+k+'?practice=new':'/order-'+k+'?practice=new'}>开始演示 →</a>
 <a href={'/guide#'+k}>截图与讲稿 ↗</a></div></section>)}</div>
 </div>
}
export function enterDemo(){
 const code=location.pathname.split('/')[2],Screen=screens[code],root=document.getElementById('root')!
 const fresh=new URLSearchParams(location.search).get('practice')==='new'
 if(space&&code==='11'&&new URLSearchParams(location.search).get('proposal'))sessionStorage.setItem(localKey('stage.code'),code)
 const different=space&&sessionStorage.getItem(localKey('stage.code'))!==code
 if(Screen&&(fresh||!space||different)){
  root.textContent='正在为本题建立独立演练…'
  api('practice','S01',{}).then(r=>{
   sessionStorage.setItem('tuntun.practice',r.space)
   sessionStorage.setItem('stage.code-'+r.space,code)
   location.replace('/demo/'+code)
  }).catch(e=>{root.textContent='创建演练失败，请刷新。'+e.message})
  return
 }
 document.title=(Screen?'#'+code+' '+scenes[code][0]:'六题现场演示')+' · 豚豚互助'
 createRoot(root).render(<><Top/><main>{Screen?<Screen/>:<Catalog/>}</main></>)
}

