'use strict'
const day=86400000
const six=require('./zesmomenten.cjs')
const schedule={
 "plan": [
  {
   "n": 12,
   "side": 1,
   "sl": 0.45,
   "tp": 5,
   "start": 15,
   "hold": 160
  },
  {
   "n": 48,
   "side": 1,
   "sl": 0.6,
   "tp": 5,
   "start": 270,
   "hold": 85
  },
  {
   "n": 96,
   "side": 1,
   "sl": 0.75,
   "tp": 1.5,
   "start": 405,
   "hold": 130
  },
  {
   "n": 12,
   "side": -1,
   "sl": 0.75,
   "tp": 5,
   "start": 615,
   "hold": 100
  },
  {
   "n": 144,
   "side": 1,
   "sl": 1.3,
   "tp": 3,
   "start": 735,
   "hold": 160
  },
  {
   "n": 12,
   "side": 1,
   "sl": 0.45,
   "tp": 3,
   "start": 945,
   "hold": 130
  }
 ],
 "floor": 0.95,
 "phaseTarget": true,
 "maxOz": 7
}
const reversal=require('./omkeer.cjs')
const turn=Object.freeze({phaseTarget:true,floor:.95,maxOz:7,n:3,side:-1,skip:true,start:240,finish:1080,every:360,sl:1,tp:3,hold:1140,pause:0})
function target(pass,n){
 const needed=Math.ceil(9*n/10)
 return {needed,reached:n>=61&&pass>=needed}
}
// Only prior closed five minute bars enter the signal. Clock UTC.
function prepare(bars,point,c){
 const seq=[]
 let sum=0
 for(let i=0;i<bars.length;i++){
  const b=bars[i]
  if(i>0)sum+=bars[i-1].h-bars[i-1].l
  if(i>288)sum-=bars[i-289].h-bars[i-289].l
  if(i<289||b.t%900000||b.t<c.from||b.t>=c.to||b.t-bars[i-1].t!==300000)continue
  const hour=b.t%day/3600000,weekday=new Date(b.t).getUTCDay()
  if(!weekday||weekday===6||hour>=18||weekday===5&&hour>=15)continue
  const p=bars[i-1].c,v=sum/72
  if(v<=0||Math.abs(b.o-p)>.25*v)continue
  const item={i,t:b.t,hour,v,p,spread:(c.spread||bars[i-1].spread)*point}
  if(!item.spread)continue
  for(const n of [3,6,12,24,48,96,144,288])item[n]=(p-bars[i-1-n].c)/v
  seq.push(item)
 }
 return {bars,seq,point,c}
}
function signals(data,q){
 const {bars,seq,c,point}=data,slip=c.slip*point
 const trades=[]
 let until=0
 for(const x of seq){
  if(x.t<=until||x.hour<q.lo||x.hour>=q.hi)continue
  if(q.phaseTarget){
   const date=new Date(x.t)
   if(date.getUTCDay()===5&&date.getUTCDate()<=8)continue
  }
  let dir=Math.sign(x[q.n])
  if(!dir||Math.abs(x[q.n])<q.min)continue
  if(q.mode==='dip'&&x[12]*dir>-.5)continue
  if(q.mode==='push'&&x[12]*dir<.5)continue
  if(q.mode==='fade')dir=-dir
  if(q.side&&dir!==q.side)continue
  const dist=q.sl*x.v
  if(x.spread>.12*dist)continue
  const entry=bars[x.i].o+(dir>0?x.spread:0)+dir*slip
  let end,net,worst=0,peaks=q.phaseTarget?[]:null
  for(let j=x.i;j<bars.length&&bars[j].t<c.to;j++){
   const b=bars[j],adj=dir<0?(c.spread||bars[j-1].spread)*point:0
   const value=p=>dir*(p+adj-entry)
   const open=value(b.o),tp=q.tp*dist
   const friday=(Math.floor(b.t/day)+4)%7===5&&b.t%day>=17*3600000
   if(Math.floor(b.t/day)!==Math.floor(x.t/day)||open<=-dist||open>=tp||friday||b.t%day>=19*3600000||b.t-x.t>=q.hours*3600000){net=Math.min(tp,open);end=b.t;break}
   const adverse=value(dir>0?b.l:b.h)
   worst=Math.min(worst,Math.max(-dist,adverse)-slip)
   if(adverse<=-dist){net=-dist;end=b.t;break}
   if(peaks){
    const profit=Math.min(tp,value(dir>0?b.h:b.l))-slip
    if(profit>0&&(!peaks.length||profit>peaks.at(-1).profit))peaks.push({t:b.t,profit,worst})
   }
   if(value(dir>0?b.h:b.l)>=tp){net=tp;end=b.t;break}
  }
  if(end===undefined)break
  net-=slip
  trades.push({entry,peaks,at:x.t,end,net,worst:Math.min(worst,net),loss:dist+slip,dir})
  until=end+q.pause*3600000
 }
 return trades
}
function run(data,q,risk=.9,step=7,engine=signals){
 if(!(risk>0&&risk<=.90))throw Error('Maximaal 0,90% risico voor deze test.')
 const {c}=data,initial=c.capital,fee=c.fee
 if(!Number.isFinite(step)||step<1)throw Error("Ongeldige stap")
 const results=[]
 const stream=engine(data,q)
 for(let start=c.from;start+60*day<=c.to;start+=step*day){
  let balance=initial,days=0,prev=-1,base=initial,resume=-1
  const r={start,count:0,net:0,low:0,maxRisk:0,loss:0}
  if(q.floor&&step===60)r.journal=[]
  const trades=stream.filter(t=>t.at>=start&&t.end<start+60*day)
  for(let t of trades){
   const d=Math.floor(t.at/day)
   if(d<=resume)continue
   if(d!==prev)base=balance
   const planned=Math.min(.80,risk)
   const budget=Math.min(balance*planned/100,initial*planned/100,balance-initial*(q.floor??.925),balance-base+.032*initial)
   const size=Math.floor(Math.min((budget-fee)/t.loss,q.phaseTarget?Math.min(initial,balance)*(q.maxOz===4?.0004:q.maxOz===7?.0007:.0015):Infinity))
   if(size<1)continue
   if(d!==prev){days++;prev=d}
   r.maxRisk=Math.max(r.maxRisk,100*(size*t.loss+fee)/balance)
   if(t.peaks&&days>=4){
    const needed=(initial*(r.one?1.05:1.10)-balance+fee)/size
    const cap=Math.max(.01,Math.ceil(needed*100)/100)
    const peak=t.peaks.find(p=>p.profit>=cap)
    if(peak)t={...t,end:peak.t,net:cap,worst:peak.worst}
   }
   const floor=balance+size*t.worst-fee
   r.low=Math.min(r.low,100*(floor/initial-1))
   if(floor<=initial*.9||floor<=base-.05*initial){r.limit=t.end;break}
   r.loss=Math.max(r.loss,100*(fee-t.net*size)/balance)
   if(r.journal)r.journal.push({at:t.at,end:t.end,phase:r.one?2:1,dir:t.dir,size,entry:t.entry,net:t.net*size-fee,risk:100*(size*t.loss+fee)/balance})
   balance+=t.net*size-fee;r.count++
   r.net=100*(balance/initial-1)
   if(days>=4&&r.net+1e-8>=(r.one?5:10)){
    if(r.one){r.two=t.end;break}
    r.one=t.end;balance=initial;r.net=0;days=0;resume=Math.floor(t.end/day)+(q.waitExtra?1:0)
   }
  }
  results.push(r)
 }
 return results
}

// Zes momenten en Voorzichtig zijn afgestemd op koersen van 1 januari t/m 7 december 2026.
// Alleen pogingen die op of na deze datum beginnen gebruiken koersen die bij het kiezen onbekend waren.
const tunedFrom=Date.UTC(2026,0,1), frozen=Date.UTC(2026,11,8)
const rules=Object.freeze({n:288,lo:0,hi:18,mode:'dip',min:2.5,sl:.8,pause:1,tp:5,side:0,hours:19})
const phaseRules=Object.freeze({...rules,sl:.7,tp:4,phaseTarget:true})
const limited=Object.freeze({...phaseRules,floor:.95})
function compare(bars,point,c){
 if(c.currency!=='USD')return {notice:'Goud Terugval rekent met USD en hele ounces. Kies voor deze extra test een USD-demorekening.'}
 if(c.to-c.from<60*day)return {notice:'Kies minstens 60 kalenderdagen voor Goud Terugval.'}
 if(bars.filter(b=>b.t<c.from).length<289)return {notice:'Laad minimaal 289 oudere M5-candles voor Goud Terugval.'}
 const data=prepare(bars,point,c)
 const sets=[]
 for(const step of [60,7]){
  if(step===7&&c.to-c.from<67*day)continue
  sets.push({name:'Voorzichtig',step,risk:.65,rows:run(data,{...schedule,maxOz:4},.65,step,six)})
  sets.push({name:'Zes momenten',step,risk:.8,rows:run(data,schedule,.8,step,six)})
  sets.push({name:'Kwartieromkeer',step,risk:.8,rows:run(data,turn,.8,step,reversal)})
  for(const [name,q,risk] of [['Fasedoel 5%',limited,.8],['Fasedoel V27.8',phaseRules,.8],["Goud Terugval",rules,.5],["Goud Terugval",rules,.75],['Goud Terugval',rules,.8]]){
   sets.push({name,step,risk,rows:run(data,q,risk,step)})
  }
 }
 const extra=prepare(bars,point*1.5,{...c,fee:c.fee*1.5,slip:(c.slip+1)/1.5})
 const sweep=[]
 for(const [name,source,q] of [['Fasedoel 5%',data,limited],['5% · hogere kosten',extra,limited],['Fasedoel V27.8',data,phaseRules]]){
  const rows=run(source,q,.8,1)
  sweep.push({name,n:rows.length,first:rows.filter(r=>r.one).length,pass:rows.filter(r=>r.two).length,
    loss:Math.max(...rows.map(r=>r.loss)),low:Math.min(...rows.map(r=>r.low)),limits:rows.filter(r=>r.limit).length})
 }
 const trials=[]
 for(const [name,source,shift,waitExtra] of [['Normale kosten',data,0],['Hogere kosten',extra,0],['Hogere kosten en 1 extra wachtdag',extra,0,true],['15 minuten eerder',data,-15],['15 minuten later',data,15]]){
  const rows=run(source,{...turn,start:turn.start+shift,waitExtra},.8,1,reversal)
  const n=rows.length,pass=rows.filter(r=>r.two).length
  trials.push({name,n,pass,first:rows.filter(r=>r.one).length,...target(pass,n),risk:Math.max(...rows.map(r=>r.maxRisk)),loss:Math.max(...rows.map(r=>r.loss)),rows:shift?[]:rows})
 }
 const all=trials[0].rows
 if(all.length>61){
  const rows=Array.from({length:61},(_,i)=>all[Math.round(i*(all.length-1)/60)])
  const pass=rows.filter(r=>r.two).length
  trials.unshift({name:'61 verspreide starts',n:61,pass,first:rows.filter(r=>r.one).length,...target(pass,61),risk:Math.max(...rows.map(r=>r.maxRisk)),loss:Math.max(...rows.map(r=>r.loss)),rows})
 }
 const scheduleTests=[]
 for(const [name,source,shift,waitExtra] of [['Normale kosten',data,0],['Hogere kosten',extra,0],['Hogere kosten en 1 extra wachtdag',extra,0,true],['15 minuten eerder',data,-15],['15 minuten later',data,15]]){
  const daily=run(source,{...schedule,shift,waitExtra},.8,1,six)
  const rows=daily.length<=61?daily:Array.from({length:61},(_,i)=>daily[Math.round(i*(daily.length-1)/60)])
  const n=rows.length,pass=rows.filter(r=>r.two).length
  scheduleTests.push({name,n,pass,first:rows.filter(r=>r.one).length,risk:Math.max(...rows.map(r=>r.maxRisk)),loss:Math.max(...rows.map(r=>r.loss)),rows})
  if(!shift)sweep.unshift({name:'Zes momenten · '+name,n:daily.length,first:daily.filter(r=>r.one).length,pass:daily.filter(r=>r.two).length,loss:Math.max(...daily.map(r=>r.loss)),low:Math.min(...daily.map(r=>r.low)),limits:daily.filter(r=>r.limit).length})
 }
 const review=[]
 for(const [name,q,risk] of [['Voorzichtig',{...schedule,maxOz:4},.65],['Zes momenten',schedule,.8]]){
  for(const [cost,src] of [['Normaal',data],['Hoger',extra]]){
   const all=run(src,q,risk,1,six)
   const rows=all.length>61?Array.from({length:61},(_,i)=>all[Math.round(i*(all.length-1)/60)]):all
   const blocks=run(src,q,risk,60,six)
   const net=blocks.reduce((s,r)=>s+r.journal.reduce((v,t)=>v+t.net,0),0)
   review.push({name,cost,net,n:rows.length,pass:rows.filter(r=>r.two).length,loss:Math.max(...all.map(r=>r.loss)),blockN:blocks.length,blockPass:blocks.filter(r=>r.two).length})
  }
 }
 const unseen={tunedFrom,frozen,overlap:c.from<frozen&&c.to>tunedFrom,firstComplete:frozen+60*day,tests:[]}
 for(const [name,q,risk] of [['Zes momenten',schedule,.8],['Voorzichtig',{...schedule,maxOz:4},.65]]){
  for(const [cost,src] of [['Normaal',data],['Hoger',extra]]){
   const rows=run(src,q,risk,1,six).filter(r=>r.start>=frozen)
   unseen.tests.push({name,cost,n:rows.length,pass:rows.filter(r=>r.two).length,first:rows.filter(r=>r.one).length,limits:rows.filter(r=>r.limit).length})
  }
 }
 return {sets,sweep,trials,scheduleTests,review,unseen}
}
module.exports={schedule,turn,target,limited,phaseRules,prepare,signals,run,compare,rules}
