import {useEffect,useRef} from 'react'
export const faces=['温柔','爽快','严谨','元气','诗意','沉稳']
export const bios=['轻声陪伴，先照顾感受','先说结果，果断行动','核对时间和每项进度','热情鼓劲，庆祝小进展','用书信记下小事','冷静梳理，留出判断时间']
export const titles=['一份热午饭','借来的书','雨停之前','替我捎一份作业','散场前的充电线','讲义的接力']
export const palette=[['#fff0da','#663f36','#ed9968','#a5552e'],['#d9f5eb','#123f41','#2a9b85','#127162'],['#e5edff','#1e365a','#6884d8','#395ea0'],['#ffebee','#63334a','#f56e83','#a2335a'],['#f1eaff','#453368','#9274cf','#6642ab'],['#e0f4f3','#113e50','#5897aa','#215976']]
export function paint(c:CanvasRenderingContext2D,i:number){
 const [,ink,,deep]=palette[i]
 const dot=(x:number,y:number,r:number,color:string)=>{c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=color;c.fill()}
 const box=(x:number,y:number,w:number,h:number,r:number,col:string)=>{c.beginPath();c.roundRect(x,y,w,h,r);c.fillStyle=col;c.fill()}
 const shape=(s:string,fill:string,outline=true)=>{
  const p=new Path2D(s);c.fillStyle=fill;c.fill(p)
  if(outline){c.lineJoin='round';c.strokeStyle=ink;c.lineWidth=6;c.stroke(p)}
 }
 const skin=['#ffcb93','#9de3cf','#b8cbf6','#ffa5b4','#ccb2f6','#95cbd6'][i]
 dot(575,92,12,'#ffffffce');dot(554,115,7,'#ffffffde');dot(828,55,9,'#ffffffdf')
 shape('M 633,225 C 595,226 578,189 554,189 Q 550,218 579,232 Q 558,234 550,256 C 593,268 602,248 634,242 Z',skin)
 shape('M 794,184 Q 861,187 859,230 Q 823,232 790,211 Z',skin)
 shape('M 595,224 C 642,202 598,154 632,99 C 667,42 756,32 804,97 C 853,166 798,259 701,258 Q 628,259 595,224 Z',skin)
 shape('M 623,230 C 648,221 637,175 676,170 Q 713,166 745,160 Q 790,154 801,191 C 774,256 679,270 623,230 Z','#fffcef',false)
 shape('M 670,195 Q 622,193 611,242 Q 651,247 679,215',skin)
 c.strokeStyle='#ffffffaa';c.lineCap='round';c.lineWidth=9;c.beginPath();c.moveTo(655,98);c.quadraticCurveTo(667,78,696,72);c.stroke()
 for(const x of [680,763]){
  if(i===1||i===3&&x<700){c.beginPath();c.arc(x,154,12,Math.PI,Math.PI*2);c.strokeStyle=ink;c.lineWidth=6;c.stroke()}
  else{dot(x,147,10,ink);dot(x+2,144,3,'white')}
  dot(x+(x<700?-20:20),178,14,'#ffc4aa')
  if(i===2){c.beginPath();c.arc(x,146,31,0,Math.PI*2);c.strokeStyle=deep;c.lineWidth=5;c.stroke()}
 }
 if(i===2)box(706,141,21,5,2,deep)
 c.beginPath();c.moveTo(699,178);c.quadraticCurveTo(722,203,745,178);c.strokeStyle=ink;c.lineWidth=5;c.stroke()

 if(i===0){
  for(let j=0;j<5;j++)dot(780+Math.cos(j*1.257)*16,81+Math.sin(j*1.257)*16,13,'#fff5e1')
  dot(780,81,11,'#ffae22')
 }
 if(i===1){
  shape('M626 105 Q702 56 800 95 L791 68 Q703 28 645 68 Z','#127162')
  shape('M638 83 L589 48 L592 86 L563 105 L631 101 Z','#34b49c')
 }
 if(i===3)shape('M733 76 L753 28 L793 22 L766 53 L798 51 L743 103 L757 72 Z','#ffe279')
 if(i===4){
  shape('M769 42 Q743 102 819 93 C786 137 720 93 769 42 Z','#ffe7a4')
  shape('M599 36 L607 60 L631 68 L607 76 L599 99 L592 76 L568 68 L592 60 Z','#ffe7a4')
 }
 if(i===5){
  shape('M640 90 Q700 2 790 79 L786 96 Q716 69 640 104 Z',deep)
  shape('M632 96 Q709 61 798 88 L801 108 Q715 86 626 117 Z','#f9e4ad')
  dot(711,53,12,'white')
 }
}
function render(el:HTMLCanvasElement,style:string){
 const c=el.getContext('2d')!,i=Math.max(0,faces.indexOf(style))
 c.save();c.clearRect(0,0,640,640)
 c.fillStyle=palette[i][0];c.beginPath();c.arc(320,320,320,0,Math.PI*2);c.fill()
 c.translate(320,320);c.scale(1.82,1.82);c.translate(-704,-139)
 paint(c,i);c.restore()
}
export function Avatar({style,size=50}:{style:string,size?:number}){
 const ref=useRef<HTMLCanvasElement>(null)
 useEffect(()=>{if(ref.current)render(ref.current,style)},[style])
 return <canvas ref={ref} role="img" aria-label={style+'型豚豚头像'} width="640" height="640" style={{display:'block',width:size,height:size,borderRadius:'50%'}}/>
}
export function saveAvatar(style:string){
 const el=document.createElement('canvas')
 el.width=el.height=640;render(el,style)
 const link=document.createElement('a')
 link.href=el.toDataURL();link.download='豚豚头像-'+style+'.png';link.click()
}
