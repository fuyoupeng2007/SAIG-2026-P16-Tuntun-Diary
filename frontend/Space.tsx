import {useRef,useState} from 'react'
import {api,space,sharedRoom,receiving,me} from './common'

export default function Space(){
 const ref=useRef<HTMLDialogElement>(null)
 const [busy,lock]=useState(false),[error,report]=useState('')
 if(receiving)return <button className="space-button" onClick={()=>document.getElementById('pair-start')?.scrollIntoView()}><span>●</span> {me} · {space?'独立演练':'本机沙盒'}</button>
 async function enter(){
  lock(true)
  try{
   const {space:token}=await api('practice','S01',{})
   sessionStorage.setItem('tuntun.practice',token)
   location.replace(location.pathname)
  }catch(e:any){report(e.message);lock(false)}
 }
 return <><button className="space-button" aria-label="演练模式" onClick={()=>ref.current?.showModal()}><span>●</span> {sharedRoom?'SDK 共用':space?'独立演练':'本机沙盒'}　⌄</button>
 <dialog ref={ref} className="workspace-dialog">
 <small>TUNTUN　 /　 {sharedRoom?'本机 SDK 共用演练':space?'独立演练 '+space.slice(0,6):'常规数据'}</small>
 <h2 className="gap">切换演示数据</h2>
 <p>在本标签页开一份独立演练。六个页面共用一套新数据，含 20 位虚拟同学、每人 200 积分和 222 笔信用样例。常规订单和授权保持原样。</p>
 <div className="box">{sharedRoom?'本机 SDK 共用同一个收件箱和演示账本。仅输入虚拟信息，常规授权与此空间隔离。':'切换后可以回到常规数据。当前演练保存在本机，切换后不会自动重新打开。'}</div>
 {error&&<p className="note">{error}</p>}
 <div className="row gap"><button className="primary" disabled={busy} onClick={enter}>新建独立演练</button>
 {space&&<button disabled={busy} onClick={()=>{sessionStorage.removeItem('tuntun.practice');location.replace(location.pathname==='/connect'?'/agent':location.pathname)}}>回到常规数据</button>}
 <a className="btn" href="/demo">六题演示</a>
 <button onClick={()=>ref.current?.close()}>取消</button></div>
 </dialog></>
}
