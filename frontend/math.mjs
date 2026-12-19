export const money=x=>(x/100).toFixed(2)
// Do not silently round a third decimal or allow exponent notation.
export function cents(raw){
 const s=String(raw??'').trim().normalize('NFKC')
 if(!/^\d{1,6}(?:\.\d{1,2})?$/.test(s))return 0
 const [whole,frac='']=s.split('.')
 return +whole*100+Number(frac.padEnd(2,'0'))
}
