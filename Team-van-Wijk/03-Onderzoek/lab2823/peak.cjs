const pressure=require('./pressure.cjs'),trail=require('./trail.cjs'),day=86400000,H=3600000,bar=300000
const rules={base:trail.rules.base,S_hold24x2:trail.rules.S_hold24x2},zones=['ny','uk','utc']
const clocks=['America/New_York','Europe/London'].map(timeZone=>new Intl.DateTimeFormat('en-GB',{timeZone,hour:'2-digit',hourCycle:'h23'}))
function offset(d,z){return z==='utc'?0:Number(clocks[z==='ny'?0:1].format(d*day+12*H))-12}
for(const z of zones)for(const n of [5,10])for(const kind of ['volg','keer','vroeg','laat'])rules['S'+z+kind+n]=rules.S_hold24x2
function history(bars,start,end){
 const prior=[]
 const byDay=new Map()
 for(let i=0;i<bars.length;i++){
  const t=bars[i].t,d=Math.floor(t/day)
  if(t>=end)break
  if(t<start-100*day||t%day!==6*H||(d+3)%7>=5)continue
  if(bars[i+131]?.t!==t+131*bar||t+132*bar>end)continue
  let best=-1,rec=null
  for(let j=i;j<i+132;j+=6){
   let sum=0
   for(let k=j;k<j+6;k++)sum+=bars[k].h-bars[k].l
   if(sum>best){
    best=sum;rec={d,dir:Math.sign(bars[j+5].c-bars[j].o),utc:12+(j-i)/6}
   }
  }
  for(const z of ['ny','uk'])rec[z]=rec.utc+2*offset(d,z)
  byDay.set(d,rec)
 }
 return byDay
}
function median(v){const a=v.slice().sort((x,y)=>x-y);return (a[a.length>>1]+a[(a.length-1)>>1])/2}
function signals(bars,start,end){
 const map=history(bars,start,end)
 return pressure(bars,start,end).map(({i,t,base,smooth96,typical})=>{
  const d=Math.floor(t/day),past=[]
  for(let j=d-1;j>=d-80&&past.length<20;j--)if(map.has(j))past.push(map.get(j))
  const r={i,t,typical,base,S_hold24x2:smooth96,Basis:base}
  for(const n of [5,10])for(const z of zones){
   const a=past.slice(0,n),b=past.slice(n,2*n)
   const shift=b.length<n?0:median(a.map(x=>x[z]))-median(b.map(x=>x[z]))
   const vote=Math.sign(a.reduce((s,x)=>s+x.dir,0))
   for(const kind of ['volg','keer','vroeg','laat']){
    const active=kind==='vroeg'?shift<=-2:kind==='laat'?shift>=2:Math.abs(shift)>=2
    r['S'+z+kind+n]=active&&vote?(kind==='keer'?-vote:vote):smooth96
    if(z==="uk"&&kind==="vroeg"&&n===10&&active&&vote)r.Basis=vote
   }
  }
  return r
 })
}
module.exports=signals
Object.assign(signals,{rules,modes:Object.keys(rules),history,offset,zones})
