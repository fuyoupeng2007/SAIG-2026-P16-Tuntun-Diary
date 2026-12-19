import {useState} from 'react'
import {api as request,uid,useTask,Table,money,cents,labels,type Data} from './common'
import {Stage,Stat,Lead,useLive,useSaved} from './Stage'
import {Graph,state} from './LedgerGraph'
import {download} from './wire'

const plans=['正常放款','超时退回','争议处理']
const amounts=[1200,800,1001]
const prefix='stage13-'
export default function Demo13({sandbox}:{sandbox?:string}={}){
 const api=(path:string,actor:string,body:Data)=>request(path,actor,body,sandbox)
 const {data:s,hint,offline,refresh}=useLive('snapshot',900,'S01',sandbox)
 const {run,busy,msg}=useTask()
 const [show,pick]=useState(-1),[tab,view]=useState('本单分录')
 const [results,save]=useSaved<string[]>('13.limits.'+(sandbox||'demo'),[])
 const [why,reason]=useState('MISSING')
 if(!s)return hint||<section>正在打开独立账簿…</section>
 const {events,orders,legs,wallets,audit}=s
 const w=wallets.find((x:Data)=>x.student_id==='S01'),other=wallets.find((x:Data)=>x.student_id==='S02')
 const rounds=plans.map((_,i)=>orders.find((x:Data)=>x.client_order_id===prefix+i))
 const [first,second,third]=rounds
 const current=rounds.findIndex(x=>x?.helper_amount==null)
 const index=current===-1?2:current,o=rounds[index],which=show<0?(o?index:Math.max(0,index-1)):show,d=rounds[which]
 const done=current===-1
 const active=!first||first.status==='OPEN'?0:first.helper_amount==null?1:!second||second.helper_amount==null?2:!done?3:4
 const part=legs.filter((x:Data)=>x.order_id===d?.id),trace=events.filter((x:Data)=>x.order_id===d?.id)
 const locked=busy||offline
 const act=(a:string,cmd:string,extra:Data={})=>run(async()=>{
  const path=cmd==='new'?'orders':'orders/'+o.id+'/'+cmd
  const data=cmd==='new'?{reward:amounts[index],client_order_id:prefix+index,ttl_seconds:index===1?10:600}:{version:o.version,...extra}
  await api(path,a,data)
  pick(index);await refresh()
 })
 const freeze=(n:number,title:string)=><button disabled={locked} className="primary" onClick={()=>act('S01','new')}>{title} · 冻结 {money(n)}</button>
 const test=(reward:number,expect:string)=>run(async()=>{
  if((expect==='PER_ORDER_LIMIT'&&reward<=w.per_order_limit)||(expect==='DAILY_LIMIT'&&(reward>w.per_order_limit||reward+w.daily_used<=w.daily_limit)))throw Error('请先保存建议限额，再核对测试金额。')
  try{
   await api('orders','S01',{client_order_id:uid(),reward,ttl_seconds:10})
   await refresh()
   return '限额刚刚变化，已生成一笔 10 秒后退回的演示单，请重新核对。'
  }catch(e:any){
   if(e.message!==labels[expect])throw e
   const after=await refresh()
   if(!after||after.events.length!==events.length||after.legs.length!==legs.length||after.audit.pool!==audit.pool)throw Error('账本已变动，请核对流水')
   save([...new Set([...results,expect])])
   return money(reward)+' 积分未受理 · '+e.message+'。未产生新流水。'
  }
 })
 const form=done&&<form key={w.limit_version} onSubmit={ev=>{ev.preventDefault();const f=new FormData(ev.currentTarget);run(async()=>{
  await api('me/limits','S01',{limit_version:w.limit_version,per_order_limit:cents(f.get('one')),daily_limit:cents(f.get('day'))})
  save([]);await refresh();return '已保存 S01 的单笔和每日上限。'
 })}}>
 <div className="row gap"><label>单笔上限<input required name="one" inputMode="decimal" defaultValue={w.limit_version===1?'10.00':money(w.per_order_limit)}/></label>
 <label>每日上限<input required name="day" inputMode="decimal" defaultValue={w.limit_version===1?'35.00':money(w.daily_limit)}/></label>
 <button disabled={locked} className="primary" style={{alignSelf:'end'}}>保存限额</button></div>
 <p className="gap">当前单笔 {money(w.per_order_limit)}，每日 {money(w.daily_limit)}，已用 {money(w.daily_used)}。建议设为 10 和 35，再分别试两笔。</p>
 <div className="row gap">{[[1200,'PER_ORDER_LIMIT'],[800,'DAILY_LIMIT']].map(([amt,k])=><button key={k} type="button" disabled={locked} onClick={()=>test(+amt,String(k))}>{results.includes(String(k))?'✓ 已挡下':'测试发单'} {money(+amt)} 积分</button>)}</div></form>
 const dispute=<div className="row gap"><select aria-label="争议原因" value={why} onChange={e=>reason(e.target.value)}><option value="MISSING">尚未收到</option><option value="MISMATCH">内容不符</option><option value="DELAY">未按时送达</option></select><button className="primary" disabled={locked} onClick={()=>act('S01','dispute',{reason:why})}>S01 提交人工争议</button></div>
 const scenario=done?<Lead tag="S01　/　额度验证" title={results.length===2?'三单已结清，两笔超限请求均被拦截':'三单已结清，试试超限请求'}><p>所有积分仍在 20 个虚拟账户里。退回不会恢复当日额度，每天北京时间零点重新累计。</p>{form}</Lead>:
 !first?<Lead tag="第 1 单　/　S01 发起" title="请 S02 帮忙，先冻结 12 积分"><p>20 位虚拟同学各有 200 积分。确认发单后，S01 暂时不能使用这笔积分。S02 要等到对方确认收到才会入账。</p><div className="callout">单笔默认上限 50 积分，每日默认 150 积分。</div>{freeze(1200,'S01 确认发单')}</Lead>:
 !second&&first.helper_amount!=null?<Lead tag="第 1 单　/　双方已结清" title={first.status==="RELEASED"?"已向 S02 放款，下一单试试无人接单":"第一单已退回，下一单试试无人接单"}><p>第一单已结清。第二单会冻结 8 积分，有效期 10 秒。请留在这里观察系统自动退回。</p><div className="row">{freeze(800,'发起 10 秒订单')}</div></Lead>:
 !third&&second?.helper_amount!=null?<Lead tag="第 2 单　/　SYSTEM" title="无人接单，已自动退回 8.00 积分"><p>可用余额已恢复。第二单有冻结和退回两次事件，可在右侧查看入账方和变动金额。</p><div className="row">{freeze(1001,'发起争议演练单')}</div></Lead>:
 o?.status==='OPEN'&&index===1?<Lead tag="第 2 单　/　等待系统退回" title={'还剩 '+Math.max(0,o.expires_at-s.server_now)+' 秒'}><p>服务器每秒检查待接订单。关闭页面也会继续计时。</p><div className="meter"><span style={{width:Math.max(0,o.expires_at-s.server_now)*10+'%'}}/></div></Lead>:
 o?.status==='OPEN'?<Lead tag={'第 '+(index+1)+' 单　/　S02 决定'} title={money(o.reward)+' 积分已冻结，等待帮助方'}><p>核对右侧账目。S01 可用减少，冻结增加，S02 的余额暂时不变。</p><div className="row"><button className="primary" disabled={locked} onClick={()=>act('S02','accept')}>S02 确认接单</button></div></Lead>:
 o?.status==='IN_PROGRESS'&&index===0?<Lead tag="第 1 单　/　S02 交付" title="接单成功，积分仍在冻结中"><p>完成互助后由 S02 标记交付。对方没有确认收到之前，积分不会放款。</p><div className="row"><button className="primary" disabled={locked} onClick={()=>act('S02','deliver')}>S02 确认交付</button></div></Lead>:
 o?.status==='DELIVERED_PENDING_CONFIRM'&&index===0?<Lead tag="第 1 单　/　S01 核对" title="S02 已交付，请确认是否收到"><p>确认后，冻结的 12.00 积分转给 S02。第三单可以体验争议处理。</p><div className="row"><button className="primary" disabled={locked} onClick={()=>act('S01','confirm')}>S01 确认收到并放款</button>{!sandbox&&<a href={'/order-13?order='+o.id} className="btn">有争议</a>}</div></Lead>:
 o?.status==='DISPUTED'?<Lead tag="第 3 单　/　模拟管理员" title="争议转人工，积分保持冻结"><p>可选全退、全放或各半。按各半裁决时，帮助方得 5.00，剩余 5.01 退给发起方，最小单位是 0.01。</p>
 <div className="row">{['SPLIT','REFUND','RELEASE'].map((k,i)=><button disabled={locked} key={k} className={i?'':'primary'} onClick={()=>act('DEMO_ADMIN','resolve',{decision_code:k,helper_bps:5000})}>{['人工裁决 · 各半','全退','全放'][i]}</button>)}</div></Lead>:
 <Lead tag="第 3 单　/　S01 申请核查" title="约定未完成，先暂停结算"><p>标准路径在接单后直接发起争议。也能让 S02 先交付再争议，账本会多保留一次交付事件。</p>{dispute}{o?.status==='IN_PROGRESS'&&<button className="gap" disabled={locked} onClick={()=>act('S02','deliver')}>改走交付后争议</button>}</Lead>
 const list=tab==='全部分录'?legs:part
 const complete=done&&results.length===2&&audit.balanced&&audit.replay&&audit.per_order&&audit.pool===0
 return <Stage code="13" embedded={!!sandbox} step={active} done={complete}>
 {hint}
 <div className="stage-metrics">
 <Stat name="S01 可用" value={money(w.available)} note={'当日累计 '+money(w.daily_used)}/>
 <Stat name="冻结池" value={money(audit.pool)} note="包含在总积分内"/>
 <Stat name="S02 可用" value={money(other.available)} note="帮助方"/>
 <Stat name="全体总积分" value={money(audit.total)} note={audit.balanced?'总账守恒':'请核对总账'}/>
 </div>
 <div className="stage-pair"><div className="stack">
 <section>{scenario}{msg}</section>
 <section><div className="between"><h3>三笔互助单</h3><small>{events.length} 事件　/　{legs.length} 分录</small></div>
 <div className="roundlist">{plans.map((p,i)=><button className={'between '+(i===which?'on':'')} key={p} disabled={!rounds[i]} onClick={()=>{pick(i);view('本单分录')}}>
 <span>0{i+1}　{p}　{money(amounts[i])}</span><b>{rounds[i]?state[rounds[i].status]:'待发起'}</b></button>)}</div>
 <div className="row gap">{[['balanced','总账守恒'],['per_order','逐单平衡'],['replay','历史重放']].map(([k,t])=><span key={k} className="badge">{audit[k]?'✓ ':'异常 '}{t}</span>)}</div>
 </section></div>
 <section><div className="between"><h3>{d?'#'+d.id+' '+state[d.status]:'订单状态流转图'}</h3><small>{trace.length} 事件　/　{part.length} 分录</small></div>
 <Graph events={trace}/>
 {d?.helper_amount!=null&&<p className="box">帮助方收到 {money(d.helper_amount)}　·　发起方退回 {money(d.requester_refund)}</p>}
 <div className="row gap">{['本单分录','事件','全部分录'].map(t=><button key={t} className={tab===t?'on':''} onClick={()=>view(t)}>{t}</button>)}
 <button onClick={()=>download('ledger',{unit:'0.01 积分',orders,events,legs,audit,wallets,blocked:results,complete})}>导出账本</button></div>
 <div className="gap" style={{maxHeight:300,overflow:'auto'}}>
 {tab==='事件'?<Table head="版本 操作者 到达状态" rows={trace.map((x:Data)=>[x.version,x.actor,state[x.to_status]])}/>:<>
 <p>变动净额 {money(list.reduce((n:number,x:Data)=>n+x.delta,0))} 积分</p>
 <Table head="订单 账户 栏位 变动" rows={list.map((x:Data)=>['#'+x.order_id,x.student_id,x.bucket==='available'?'可用':'冻结',<b style={{color:x.delta>0?'#067163':'#ad541f'}}>{x.delta>0?'+':''}{money(x.delta)}</b>])}/></>}</div>
 </section></div>
 </Stage>
}

