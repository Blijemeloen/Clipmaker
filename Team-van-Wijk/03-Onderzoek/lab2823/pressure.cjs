const signals=require('./channel.cjs'),modes=['base']
for(const n of [24,96,288,864])for(const kind of ['drift','back','jump','smooth','vote','split'])modes.push(kind+n)
module.exports=(bars,start,end)=>signals(bars,start,end).filter(x=>x.base).map(({t,i,base,typical})=>{
 const r={t,i,base,typical}
 for(const n of [24,96,288,864]){
  const a=bars.slice(i-n,i)
  const slopes=[]
  for(let k=0;k<n;k+=6)slopes.push(a[k+5].c-a[k].o)
  const sorted=slopes.map(Math.abs).sort((a,b)=>a-b),mid=sorted[sorted.length>>1]||.01
  const clipped=slopes.reduce((s,v)=>s+Math.sign(v)*Math.min(Math.abs(v),mid),0)
  const full=slopes.reduce((s,v)=>s+v,0)
  const drift=Math.sign(clipped)||base,jump=Math.sign(full-clipped)||base
  const agree=drift===jump
  r['drift'+n]=drift
  r['back'+n]=-drift
  r['jump'+n]=jump
  r['smooth'+n]=agree?base:drift
  r['vote'+n]=agree?drift:base
  r['split'+n]=agree?base:jump
 }
 return r
})
module.exports.modes=modes
module.exports.rules=Object.fromEntries(modes.map(m=>[m,{level:Infinity}]))
