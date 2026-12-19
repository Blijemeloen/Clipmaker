const day=86400000
function session(data,q){
 const {bars,c,point,seq}=data, slip=c.slip*point
 const trades=[]
 let until=0
 for(const x of seq){
  const minute=x.hour*60
  if(x.t<=until||minute<q.start||minute>=q.finish|| (minute-q.start)%q.every)continue
  if(q.skip&&new Date(x.t).getUTCDay()===5&&new Date(x.t).getUTCDate()<=8)continue
  const dir=q.n?Math.sign(x[q.n])*q.side:q.side,dist=q.sl*x.v
  if(!dir||x.spread>.12*dist)continue
  const entry=bars[x.i].o+(dir>0?x.spread:0)+dir*slip
  let end,net,worst=0,peaks=[]
  for(let j=x.i;j<bars.length&&bars[j].t<c.to;j++){
   const b=bars[j],adj=dir<0?(c.spread||bars[j-1].spread)*point:0
   const value=p=>dir*(p+adj-entry),open=value(b.o),tp=q.tp*dist
   const friday=(Math.floor(b.t/day)+4)%7===5&&b.t%day>=17*3600000
   if(Math.floor(b.t/day)!==Math.floor(x.t/day)||open<=-dist||open>=tp||friday||b.t%day>=19*3600000||b.t-x.t>=q.hold*60000){net=Math.min(tp,open);end=b.t;break}
   const adverse=value(dir>0?b.l:b.h)
   worst=Math.min(worst,Math.max(-dist,adverse)-slip)
   if(adverse<=-dist){net=-dist;end=b.t;break}
   const profit=Math.min(tp,value(dir>0?b.h:b.l))-slip
   if(profit>0&&(!peaks.length||profit>peaks.at(-1).profit))peaks.push({t:b.t,profit,worst})
   if(value(dir>0?b.h:b.l)>=tp){net=tp;end=b.t;break}
  }
  if(end===undefined)break
  net-=slip
  trades.push({entry,peaks,at:x.t,end,net,worst:Math.min(worst,net),loss:dist+slip,dir})
  until=end+q.pause*60000
 }
 return trades
}
module.exports=session
