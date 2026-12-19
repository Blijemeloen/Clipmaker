const D=86400000,B=300000
function add(bars,list){
 const past=[],queue=[]
 let k=192
 for(const x of list){
 while(k<x.i){
 const t=bars[k].t
 if(t%D===1015*60000&&(Math.floor(t/D)+3)%7<5&&bars[k-190].t===t-190*B){
 const set=bars.slice(k-190,k+1)
 past.push(Math.max(...set.map(b=>b.h))-Math.min(...set.map(b=>b.l)))
 }
 k++
 }
 if(past.length<20)continue
 const a=past.slice(-20).sort((a,b)=>a-b)
 x.expected=(a[9]+a[10])/2
 if(queue.length===60)x.prior=queue.slice()
 queue.push({expected:x.expected,typical:x.typical})
 if(queue.length>60)queue.shift()
 }
}
function filter(x,mode,cash,phase,r,cost,p){
 if(mode==='Basis'||!x.prior||mode!=='Altijd'&&cash>=9800||mode==='Fase1'&&phase!==0)return false
 const [spread,slip,fee]=p[cost],budget=Math.min(cash-p.floor,p.risk*Math.min(cash,p.capital),320)
 function ratio(s){
 const dist=Math.max(p.minStop,p.factor*s.typical)+(p.fixed?.33:0)
 const size=Math.floor(Math.min(p.maxOz,(budget-fee)/(dist+slip)))
 return size<1?Infinity:(spread+2*slip+fee/size)/s.expected
 }
 const z=ratio(x)
 if(!Number.isFinite(z))return false
 r.candidates++
 if(mode.startsWith('Derde'))return r.candidates%3===Number(mode.at(-1))
 if(mode==='Absoluut')return z>.025
 let count=0
 for(const past of x.prior)if(mode==='Goedkoop'?ratio(past)>z:ratio(past)<z)count++
 return count>=40
}
module.exports={add,filter}
