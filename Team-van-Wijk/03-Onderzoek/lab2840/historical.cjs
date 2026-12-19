const signals=require('./hour.cjs'),day=86400000,H=3600000,assert=require('assert/strict')
module.exports=(bars,start,end)=>{
 const days=new Map()
 for(const b of bars){
 const d=Math.floor(b.t/day)
 if(b.t<start-65*day||b.t>=end||b.t%day<H||b.t%day>=17*H||(d+3)%7>=5)continue
 if(!days.has(d))days.set(d,{n:0,hi:-Infinity,lo:Infinity})
 const r=days.get(d)
 r.hi=Math.max(r.hi,b.h);r.lo=Math.min(r.lo,b.l);r.n++
 }
 const seq=signals(bars,start,end)
 for(const x of seq){
 x.history=[];const ranges=[],d=Math.floor(x.t/day)
 for(let i=1;i<=65&&ranges.length<20;i++){
 const r=days.get(d-i)
 if(r?.n===192&&r.hi>r.lo){ranges.push(r.hi-r.lo);x.history.push(r)}
 }
 if(ranges.length!==20){console.error(new Date(x.t).toISOString().slice(0,10));continue}
 ranges.sort((a,b)=>a-b)
 x.typical=(ranges[9]+ranges[10])/2
 }
 return seq.filter(x=>x.typical>0)
}
