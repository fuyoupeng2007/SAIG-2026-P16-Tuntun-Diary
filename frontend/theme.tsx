import {useEffect,useRef,useState} from 'react'
import {api,space} from './common'

export type ThemeMode='light'|'dark'
const STORAGE_KEY='tuntun_theme'

export function getTheme():ThemeMode{
 try{
  const saved=localStorage.getItem(STORAGE_KEY)
  if(saved==='dark'||saved==='light')return saved
 }catch{}
 return 'light'
}

export function applyTheme(mode:ThemeMode){
 document.documentElement.setAttribute('data-theme',mode)
 document.documentElement.style.colorScheme=mode
}

export function initTheme(){
 applyTheme(getTheme())
}

export function useTheme():[ThemeMode,(m?:ThemeMode)=>void]{
 const [mode,setMode]=useState<ThemeMode>(()=>getTheme())
 useEffect(()=>{
  applyTheme(mode)
  const onStorage=(e:StorageEvent)=>{
   if(e.key===STORAGE_KEY&&(e.newValue==='dark'||e.newValue==='light')){
    setMode(e.newValue)
   }
  }
  window.addEventListener('storage',onStorage)
  return()=>window.removeEventListener('storage',onStorage)
 },[mode])
 const toggle=(next?:ThemeMode)=>{
  const m=next??(mode==='dark'?'light':'dark')
  try{localStorage.setItem(STORAGE_KEY,m)}catch{}
  applyTheme(m)
  setMode(m)
 }
 return [mode,toggle]
}

export function ThemeToggle(){
 const [mode,toggle]=useTheme()
 const isDark=mode==='dark'
 return <button type="button" className="utility-btn theme-toggle" aria-label={isDark?'切换为浅色模式':'切换为深色模式'} aria-pressed={isDark} onClick={()=>toggle()}>
  <span aria-hidden="true">{isDark?'☀️':'🌙'}</span>
  <span>{isDark?'浅色':'深色'}</span>
 </button>
}

export const TOPICS=[
 {id:'11',name:'带饭互助',desc:'一句话生成任务卡，三方询问、改约确认、交付放款与双方互评。',steps:['在对话里说“帮我带份鸡腿饭，12:30 前到图书馆门口，给 8 积分”','预览最多 3 位候选同学并确认分享 4 项任务字段','代入帮助方接单或商量条件，发起方确认冻结并完成交接与互评']},
 {id:'12',name:'授权中心',desc:'精细控制位置、积分、见面与爱好权限，防套话与防骚扰。',steps:['按分类设定公开 / 逐次询问 / 禁止，或指定允许同学','展开「来访聊天演示」用对方视角试问 15 道套话','触发禁谈话题与限频冷却，核对隐私审计记录']},
 {id:'13',name:'担保结算',desc:'虚拟积分托管、超时自动退回、争议分账与限额校验。',steps:['进入三单沙盒，完成正常 12 分发单冻结、送达与确认放款','发起 8 分订单等待 10 秒，查看 SYSTEM 自动超时退回','对 10.01 分订单发起争议并按 50% 分账，核对账本借贷平衡']},
 {id:'14',name:'互评信用',desc:'公开公式重算履约分与星级，识别刷分风险并留存复核依据。',steps:['从样本订单完成双方互评，查看实时信用分变化','展开「刷分风险与违规记录」核查重复配对与五星闭环','点击「重新核算」对比排除异常单前后的分数差异']},
 {id:'15',name:'需求匹配',desc:'按时间、顺路、意愿与信用四项权重排序，每轮最多问 3 人。',steps:['输入口语求助或切换现场十题样例，查看四项权重拆解','模拟首轮 3 人拒绝，点击扩大一轮观察下一批候选','确认推荐评分仅供参考，不会自动发单或冻结积分']},
 {id:'16',name:'豚豚日记',desc:'六种性格叙事视角，逐条溯源交接事实并导出脱敏长图。',steps:['选择六份样例之一并切换温柔 / 爽快 / 严谨等六种性格','逐条点击日记事件，核对对应的原始协商与交接事实','生成并下载精简版或逐条脱敏版 PNG 分享长图']},
] as const

interface DbOverview{
 status:string
 database:string
 is_practice:boolean
 table_count:number
 total_rows:number
 user_version:number
 sqlite_version:string
}

export function EntryBanner({active}:{active?:string}){
 return <section className="tuntun-entry-banner" aria-label="豚豚 A2A 互助智能体总览">
  <div className="tuntun-entry-head">
   <div>
    <small>#11–#16　/　T02 武汉市青年卡 · 豚豚 A2A 互助智能体</small>
    <p className="tuntun-entry-lead">让校园同学的 AI 助手在隐私边界内完成互助协商、担保结算、互评信用与事实日记（全部虚构数据，不接真实支付）。</p>
   </div>
   <div className="row">
    <a className="btn primary" href="/agent?practice=new">快速体验</a>
    <a className="btn" href="/demo">六题演示</a>
   </div>
  </div>
  <div className="tuntun-topic-strip" role="navigation" aria-label="六道赛题快速导航">
   {TOPICS.map(t=><a key={t.id} href={'/order-'+t.id} className={active===t.id?'on':''}><b>#{t.id}</b><span>{t.name}</span></a>)}
  </div>
 </section>
}

export function DemoGuideButton(){
 const ref=useRef<HTMLDialogElement>(null)
 const [busy,setBusy]=useState(false)
 const [err,setErr]=useState('')
 const [db,setDb]=useState<DbOverview|null>(null)
 const [dbErr,setDbErr]=useState(false)

 async function openGuide(){
  ref.current?.showModal()
  if(!db&&!dbErr){
   try{
    const headers:Record<string,string>={}
    if(space)headers['X-Practice']=space
    const r=await fetch('/api/db/overview',{headers})
    if(r.ok)setDb(await r.json())
    else setDbErr(true)
   }catch{setDbErr(true)}
  }
 }

 async function startPractice(){
  setBusy(true);setErr('')
  try{
   const {space:token}=await api('practice','S01',{})
   sessionStorage.setItem('tuntun.practice',token)
   const target=location.pathname==='/admin'?'/agent':location.pathname
   location.replace(target)
  }catch(e:any){
   setErr(e?.message||'创建演练失败，请确认本机服务已启动。')
   setBusy(false)
  }
 }

 return <>
  <button type="button" className="utility-btn guide-toggle" aria-label="打开演示指南" onClick={openGuide}>
   <span aria-hidden="true">🧭</span>
   <span>演示指南</span>
  </button>
  <dialog ref={ref} className="workspace-dialog guide-modal" aria-label="豚豚 A2A 互助智能体演示指南" onClick={e=>{if(e.target===ref.current)ref.current?.close()}}>
   <div className="between guide-modal-head">
    <div>
     <small>QUICK START　/　#11–#16</small>
     <h2>豚豚 A2A 互助智能体 · 演示指南</h2>
    </div>
    <button type="button" onClick={()=>ref.current?.close()} aria-label="关闭演示指南">关闭</button>
   </div>
   <p className="guide-modal-lead">全流程使用虚构同学（S01–S20）与模拟积分，无真实支付、无设备定位。建议评委先开一份独立演练，再按 6 题顺序体验。</p>
   <div className="row guide-modal-actions">
    <button type="button" className="primary" disabled={busy} onClick={startPractice}>{busy?'正在创建…':'一键新建独立演练'}</button>
    <a className="btn" href="/demo" onClick={()=>ref.current?.close()}>进入六题演示</a>
    <a className="btn" href="/connect?practice=new" onClick={()=>ref.current?.close()}>A2A 双端互动</a>
    <a className="btn" href="/guide" onClick={()=>ref.current?.close()}>验收指引</a>
   </div>
   {err&&<p className="note" role="alert">{err}</p>}
   {db&&<div className="box guide-db-pill">SQLite 已就绪：{db.database}（{db.is_practice?'独立演练库':'常规演示库'}）· {db.table_count} 张表 · {db.total_rows} 条记录 · v{db.user_version}</div>}
   <div className="guide-modal-grid">
    {TOPICS.map(t=><div key={t.id} className="guide-modal-card">
     <div className="between">
      <h3><span className="badge">#{t.id}</span> {t.name}</h3>
      <div className="row">
       <a className="btn" href={'/demo/'+t.id+'?practice=new'}>五步演示</a>
       <a href={'/order-'+t.id}>自由页 ↗</a>
      </div>
     </div>
     <p>{t.desc}</p>
     <ol>{t.steps.map((s,i)=><li key={i}>{s}</li>)}</ol>
    </div>)}
   </div>
   <p className="muted gap">红线说明：单笔上限默认 50 积分（最高 50），每日上限默认 150 积分，均由数据库触发器校验；不接真实支付、不使用真实学生信息；信用分仅限互助场景内部使用，不对外提供；豚豚形象仅用于本题，不得另作商用。</p>
  </dialog>
 </>
}
