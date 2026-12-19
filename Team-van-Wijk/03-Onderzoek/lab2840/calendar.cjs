const day=86400000,H=3600000,cache=new Map()
const clock=zone=>new Intl.DateTimeFormat('en-GB',{timeZone:zone,hour:'2-digit',hourCycle:'h23'})
const ny=clock('America/New_York'),prague=clock('Europe/Prague')
module.exports=t=>{
 const d=Math.floor(t/day)
 if(!cache.has(d)){
  const noon=d*day+12*H
  cache.set(d,{d,weekday:(d+4)%7,roll:noon+(17-Number(ny.format(noon)))*H,reset:noon+(24-Number(prague.format(noon)))*H})
 }
 return cache.get(d)
}
