import {useState,useEffect,useRef,type MouseEvent} from 'react'
import {createRoot} from 'react-dom/client'
import './style.css'
import Admin from './Admin'
import Space from './Space'
import Settlement from './Settlement'
import Privacy from './Privacy'
import Match from './Match'
import Credit from './Credit'
import Diary from './Diary'
import Meal from './Meal'
import {Contact12} from './Contact12'
import Guide from './Guide'
import {api,space,receiving,me,missingRoom} from './common'
import Connect from './Connect'
import {enterDemo} from './DemoRoom'
import {initTheme,ThemeToggle,DemoGuideButton,EntryBanner} from './theme'
import './theme.css'
initTheme()
const pages:Record<string,[string,string,any]>={
 connect:["智能体互联","名片发现、多轮对话和单次授权",Connect],
 guide:["现场验收","按手册逐项核对",Guide],
 agent:["我的豚豚","本机聊天、带饭和授权",Meal],
 11:["带饭互助","从一句话到双方互评",Meal],
 16:["豚豚日记","把今天的商量过程，写给你看",Diary],
 14:["互评信用","每一次互助都能查到依据",Credit],
 15:["需求匹配","每轮最多问三位同学",Match],
 12:["授权中心","分享之前，先问主人",Privacy],
 13:['担保结算','每笔积分都有去向',Settlement],
}
function Workspace({id}:{id:string}){
 const [title,desc,Page]=pages[id]
 const [panel,open]=useState<URL>()
 const tool=panel?.pathname.slice('/order-'.length)||''
 const Tool=pages[tool]?.[2]
 const host=useRef<HTMLDivElement>(null)
 const inAgent=id==='agent'||id==='11'
 const lastY=useRef(0)
 const back=()=>{
  open(undefined)
  window.dispatchEvent(new Event('focus'))
  requestAnimationFrame(()=>window.scrollTo(0,lastY.current))
 }
 useEffect(()=>{if(panel)window.scrollTo(0,0)},[panel])
 function navigate(e:MouseEvent){
  if(!inAgent||e.defaultPrevented||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return
  const a=(e.target as Element).closest<HTMLAnchorElement>('a[href]')
  if(!a||a.target||a.download||a.origin!==location.origin||a.getAttribute('href')?.startsWith('#'))return
  const u=new URL(a.href)
  if(u.pathname==='/agent'||u.pathname==='/order-11'){
   if(location.pathname==='/live-11')return
   if(receiving||!u.search||u.search===location.search){
    e.preventDefault()
    if(panel)back()
    else window.scrollTo(0,0)
   }
   return
  }
  if(!/^\/order-1[2-6]$/.test(u.pathname))return
  e.preventDefault()
  const w=document.getElementById('workspace')?.dataset
  const recipients=document.getElementById('recipients')
  if(u.pathname==='/order-16'&&!u.search&&recipients){
   open(undefined)
   requestAnimationFrame(()=>recipients.scrollIntoView({block:'start'}))
   return
  }
  if(!u.search&&w){
   if(u.pathname==='/order-16'&&w.task)u.searchParams.set('task',w.task)
   if(u.pathname==='/order-16'&&w.order&&!host.current?.contains(a))u.searchParams.set('order',w.order)
   if(u.pathname==='/order-14'&&w.order&&w.helper&&['REVIEW','DONE'].includes(w.stage||'')){
    u.searchParams.set('order',w.order)
    u.searchParams.set('member',w.helper)
   }
  }
  if(!panel)lastY.current=window.scrollY
  open(u)
 }
 return <><header onClick={navigate}><div><strong><a href="/agent"><i>≈</i> 豚豚互助</a></strong><nav>
 <a href="/agent" className={inAgent&&!tool?'on':''}>我的豚豚</a>
 {['12','15','13','14','16'].map(k=><a key={k} className={(tool||id)===k?'on':''} href={'/order-'+k}>{pages[k][0]}</a>)}
 <a href="/guide" className={id==='guide'?'on':''}>验收指引</a></nav><div className="header-tools"><DemoGuideButton/><ThemeToggle/><Space/></div></div></header>
 <main onClick={navigate}><div hidden={!!panel}>{!receiving&&(inAgent||id==='13')&&<EntryBanner active={inAgent?'11':id}/>}<div className="heading"><div><small>TUNTUN　 /　 A2A　 +　 {id==='agent'?'LOCAL　/　'+me:id==='guide'?'GUIDE':id}</small><h1>{title}</h1></div><p>{desc}　·　仅虚拟同学与积分</p></div>
 <Page/></div>
 {Tool&&panel&&<div id="inlineTools" ref={host} key={panel.href}>
 <div className="heading"><div><small>TUNTUN　/　{me}　·　#{tool}</small><h1>{pages[tool][0]}</h1></div><button onClick={back}>回到我的豚豚</button></div>
 <Tool panelQuery={panel.searchParams}/>
 </div>}
 </main></>
}
const q=new URLSearchParams(location.search)
const id=location.pathname==='/connect'?'connect':location.pathname==='/guide'?'guide':location.pathname==='/agent'?'agent':location.pathname.split('-')[1]
if(/^\/demo(\/|$)/.test(location.pathname))enterDemo()
else if(location.pathname==='/admin'){
 document.title='豚豚管理端 · 担保结算'
 createRoot(document.getElementById('root')!).render(<Admin/>)
}else if(missingRoom){
 document.getElementById('root')!.textContent='这是独立演练页面。请从发起端重新复制对方链接。'
}else if(receiving){
 document.title='我的豚豚 · '+me
 createRoot(document.getElementById('root')!).render(/^S(0[1-9]|1[0-9]|20)$/.test(me)?<Workspace id="agent"/>:<main>请核对同学编号。</main>)

}else if(id==='connect'&&q.get('practice')!=='new'&&(!space||q.get('practice')==='guest')){
 const root=document.getElementById('root')!
 root.textContent='正在打开本机 A2A 收件箱…'
 api('a2a/guest').then(r=>{
  sessionStorage.setItem('tuntun.sdkRoom',r.space)
  sessionStorage.setItem('tuntun.practice',r.space)
  location.replace('/connect')
 }).catch(e=>{root.textContent='无法打开收件箱。'+e.message})
}else if(Object.hasOwn(pages,id)&&q.get('practice')==='new'){
 const root=document.getElementById('root')!
 root.textContent='正在创建独立演练…'
 api('practice','S01',{}).then(({space})=>{
  sessionStorage.setItem('tuntun.practice',space)
  location.replace(location.pathname+(id==='agent'&&q.has('visitor')?'?visitor='+encodeURIComponent(q.get('visitor')||'')+(q.get('only')==='1'?'&only=1':''):''))
 }).catch(e=>{root.textContent='创建演练失败，请刷新重试。'+e.message})
}else if(id==='agent'&&q.has('visitor')){
 const peer=q.get('visitor')||''
 document.title='来访聊天 · 豚豚互助'
 createRoot(document.getElementById('root')!).render(/^S(0[2-9]|1[0-9]|20)$/.test(peer)?<Contact12 peer={peer} only={q.get('only')==='1'}/>:<main>此来访者编号无效。</main>)
}else if(!Object.hasOwn(pages,id))location.replace('/demo/16?practice=new')
else{
 document.title=pages[id][0]+' · 豚豚互助'
 createRoot(document.getElementById('root')!).render(<Workspace id={id}/>)
}


