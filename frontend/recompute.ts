import type {Data} from './common'
// Start at the order rows, without the API's aggregates. Round only the final rational.
export function recount(items:Data[],id:string){
 let done=0,count=0,votes=0,stars=0,skipped=0
 const rows=[]
 for(const x of items){
  if(x.r!==id&&x.h!==id)continue
  if(x.flags.length){skipped++;continue}
  const incoming=x.stars[id===x.r?x.h:x.r]
  if(x.h===id){count++;done+=Number(x.done)}
  if(incoming){stars+=incoming;votes++}
  rows.push({order:x.id,helper:x.h===id,done:x.done,incoming})
 }
 const a=count?done:4,b=count||5,c=votes?stars:4,d=votes||1
 const numerator=70*a*d+6*c*b,denominator=b*d
 const score=Math.floor((200*numerator+denominator)/(2*denominator))/100
 return {done,count,votes,stars,skipped,score,rows}
}
export function verifyMembers(data:Data){
 return data.members.map((m:Data)=>{
  const r=recount(data.items,m.id)
  const ok=['done','count','votes','stars','skipped','score'].every(k=>m[k]===(r as Data)[k])
  return {id:m.id,ok,result:r}
 })
}

