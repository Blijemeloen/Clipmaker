const pressure=require('./pressure.cjs')
const rules={base:{level:Infinity},smooth96:{level:Infinity}}
for(const code of ['B','S'])for(const kind of ['hold','age','noise'])for(const n of [6,12,24])for(const q of [1,2]){
 rules[code+'_'+kind+n+'x'+q]={level:Infinity,kind,n,q}
}
function signals(bars,start,end){
 return pressure(bars,start,end).map(({t,i,base,smooth96,typical})=>{
  const r={t,i,base,smooth96,typical}
  for(const key of Object.keys(rules))if(key.includes('_'))r[key]=key[0]==='B'?base:smooth96
  return r
 })
}
module.exports=signals
signals.rules=rules;signals.modes=Object.keys(rules)
signals.tracker=({kind,n,q})=>{
 let peak=0,last=0,age=0,variation=0,run=0
 const window=[]
 return r=>{
  if(r>peak){peak=r;age=0;variation=0}
  else {age++;variation+=(r-last)**2}
  last=r
  if(kind==='hold'){
   if(r<q){run=0;window.length=0;return -Infinity}
   window.push(r);run++
   if(run<n)return -Infinity
   if(window.length>n)window.shift()
   return Math.min(...window)*.5
  }
  if(peak<q||r<=0)return -Infinity
  if(kind==='age'&&age>=n)return Math.min(peak*.5,r*.9)
  if(kind==='noise'&&variation>=n/24)return Math.min(peak*.5,r*.9)
  return -Infinity
 }
}
