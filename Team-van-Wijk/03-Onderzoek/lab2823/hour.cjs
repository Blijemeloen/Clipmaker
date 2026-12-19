const day=86400000,H=3600000,bar=300000,p=require('./hours.json')
module.exports=function signals(bars,start,end){
 const seq=[],hist=new Map()
 for(let i=288;i<bars.length;i++){
 const t=bars[i].t,h=t%day/H
 if(t>=end)break
 if(t<start-140*day||!p.utc.includes(h)||(Math.floor(t/day)+3)%7>=5||bars[i-12].t!==t-12*bar)continue
 const box=bars.slice(i-12,i)
 if(box.some(b=>b.l===b.h))continue
 const hi=Math.max(...box.map(b=>b.h)),lo=Math.min(...box.map(b=>b.l)),range=(hi-lo)/box[0].o
 if(!hist.has(h))hist.set(h,[])
 const list=hist.get(h)
 const ready=list.length===60,rank=list.filter(v=>v<range).length
 list.push(range);if(list.length>60)list.shift()
 if(t<start||!ready)continue
 const mode=rank<15?'quiet':rank>=45?'wide':'middle'
 if(h!==1)continue
 let broken=0
 for(let j=i+1;j<=i+11&&j<bars.length;j++){
 if(bars[j].t!==t+(j-i)*bar)break
 const c=bars[j-1].c,dir=c>hi?1:c<lo?-1:0
 if(!dir)continue
 const mean=bars.slice(j-288,j).reduce((s,b)=>s+(b.h-b.l),0)/288
 broken=dir;seq.push({br:true,i:j,t:bars[j].t,mean,any:dir,anyFade:-dir,[mode]:dir,[mode+'Fade']:-dir})
 break
 }
 for(const k of [11]){
 const j=i+k
 if(bars[j]?.t!==t+k*bar||bars[j].t>=end)break
 const slice=bars.slice(i-12,j),last=bars[j-1].c,delta=last-box[0].o
 const width=Math.max(...slice.map(v=>v.h))-Math.min(...slice.map(v=>v.l))
 seq.push({i:j,t:bars[j].t,k,any:Math.sign(delta),fast:Math.sign(last-bars[j-6].o),strongMove:Math.abs(delta)>=width/2,prior:k>=11?broken:0})
 }
 }
 return seq
}
