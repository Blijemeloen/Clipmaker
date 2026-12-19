const gold=require('./goud60.cjs')
const fs=require('node:fs'),{workerData,parentPort}=require('node:worker_threads')
const {tvwAnalyse,tvwStrategies,tvwTimeframes,goldWeekend}=require('./regels.cjs')
const frames=Object.keys(tvwTimeframes),sizes=[80,150,125,80,120],day=86400000
function simulate({files,c},progress){
 const data={},counts={},warnings=[]
 const funded=c.funded===true
 const resetZone=funded?(c.resetZone??'UTC'):'UTC'
 if(!['UTC','Europe/Amsterdam','Europe/Prague','America/New_York'].includes(resetZone))throw Error('Kies een geldige tijdzone voor de daggrens.')
 // Only the daily reset and entry-day count use the firm's local clock. The
 // sample split, timestamps and closing months stay in UTC, including on DST days.
 const calendar=resetZone==='UTC'?null:new Intl.DateTimeFormat('sv-SE',{timeZone:resetZone,year:'numeric',month:'2-digit',day:'2-digit'})
 const totalFloor=c.capital-c.capital*c.total/100
 const tolerance=c.capital*Number.EPSILON*8
 let symbol,point,offset
 for(const [i,f] of frames.entries()){
  const lines=fs.readFileSync(files[i],'utf8').trim().split(/\r?\n/)
  const [name,p,d,n,zone]=lines.shift().split(';')
  if(name==='ERROR')throw Error(f+' · '+p)
  if(!(+p>0)||lines.length!==+n||!Number.isFinite(+zone)||i&&(name!==symbol||point!==+p||offset!==+zone))throw Error('Onvolledige of afwijkende MT5-export: '+f)
  symbol=name;point=+p;offset=+zone
  let prev=0
  data[f]=lines.map(line=>{
   const [sec,o,h,l,close,spread]=line.split(';').map(Number),t=sec*1000
   if(!(t>prev&&l>0&&h>=Math.max(o,close)&&l<=Math.min(o,close)&&spread>=0&&[sec,o,h,l,close,spread].every(Number.isFinite)))throw Error('Ongeldige candle in '+f)
   prev=t;return {t,o,h,l,c:close,spread}
  })
  const a=data[f]
  counts[f]=a.length
  if(a.filter(b=>b.t+tvwTimeframes[f]<=c.from).length<21||!a.length||c.to-prev>5*day)throw Error(f+' dekt de periode of aanloop niet. Kies een kortere of recentere periode en laad de historie in MT5.')
 }
 const bars=data.M5.filter(b=>b.t>=c.from&&b.t<c.to)
 const cut=c.from+Math.floor((c.to-c.from)/day*.7)*day
 if(!bars.length||bars[0].t-c.from>4*day||bars.some((b,i)=>i&&b.t-bars[i-1].t>5*day))throw Error('Te grote gaten in de M5-historie.')
 const gaps=bars.filter((b,i)=>i&&b.t-bars[i-1].t>300000).length
 const spreadMultiplier=c.stress===true?1.5:1
 const ids=c.strategy===-2?[0,1,2,3,4,5,6,11,12,13,14,15,16,-1]:[c.strategy]
 const names=[0,1,2,3,4,5,6,11,12,13,14,15,16].map(i=>tvwStrategies[i])
 const index=frames.map(()=>0)
 // Weekly starts share only the price calculations. Each attempt starts flat.
 const challenge=funded&&!c.stress&&c.program==='ftmo-2'
 const windows=challenge?ids.filter(id=>id>=0).map(id=>({name:tvwStrategies[id],attempts:0,first:0,within30:0,within60:0,breaches:0,fastest:null})):[]
 if(challenge&&c.market==='XAU/USD'&&c.strategy===-2)windows.push({name:gold.name,attempts:0,first:0,within30:0,within60:0,breaches:0,fastest:null,details:[]})
 let trials=[],nextStart=c.from
 let done=0,zero=0
 function phase(list,phase){
  if(list.length<2)throw Error('Onvoldoende M5-candles in een deelperiode.')
  const states=ids.map(id=>({id:phase+'_'+id,name:id===-1?'Gecombineerd':tvwStrategies[id],phase,selected:id===-1?names:[tvwStrategies[id]],balance:c.capital,peak:c.capital,dd:0,worst:0,startLoss:0,tradingDays:0,goals:{'5':null,'10':null},losses:0,streak:0,wins:0,trades:[],months:{},curve:[c.capital],breach:''}))
  for(const [i,b] of list.entries()){
   if(done++%2000===0)progress('Simulatie · '+Math.floor((done-1)*100/bars.length)+'%')
   const history={}
   frames.forEach((f,k)=>{
    const a=data[f]
    while(index[k]<a.length&&a[index[k]].t+tvwTimeframes[f]<=b.t)index[k]++
    history[f]=a.slice(Math.max(0,index[k]-sizes[k]),index[k])
   })
   const spread=(c.spread||history.M5.at(-1).spread)*point*spreadMultiplier,slip=c.slip*point
   if(!spread)zero++
   let choose
   const date=new Date(b.t).toISOString(),month=date.slice(0,7),today=calendar?calendar.format(b.t):date.slice(0,10)
   const slot=Math.floor(b.t/tvwTimeframes.M15)
   const paused=funded&&c.program==='ftmo-2'&&c.market==='XAU/USD'&&goldWeekend(b.t)
   if(challenge){
    trials=trials.filter(r=>!r.finished&&b.t<r.start+60*day)
    while(nextStart<=b.t&&nextStart+60*day<=c.to){
     for(const stats of windows){
      stats.attempts++
      const log=stats.details?{start:nextStart,count:0,net:0}:null
      if(log)stats.details.push(log)
      trials.push({stats,log,start:nextStart,selected:[stats.name],balance:c.capital,days:0})
     }
     nextStart+=7*day
    }
   }
   const plans=new Map()
   for(const r of trials.length?states.concat(trials):states){
    if(r.resumeDay===today)continue
    if(r.breach)continue
    if(r.today!==today){
     r.today=today
     r.dayStart=r.balance
     r.dayBase=funded?c.capital:r.dayStart
     r.dayFloor=r.dayStart-r.dayBase*c.daily/100
    }
    let pos=r.pos
    if(!pos&&!paused&&(r.stats||i<list.length-1)&&(!funded||slot!==r.entrySlot)){
     const key=r.selected.length===1?r.selected[0]:'all'
     if(!plans.has(key)){
      if(key===gold.name)plans.set(key,gold.plan(history,b.t,b.o,spread))
      else {
       choose??=tvwAnalyse(c.market,{bid:b.o,ask:b.o+spread,time:b.t,bars:history},b.t)
       plans.set(key,choose(r.selected))
      }
     }
     const plan=plans.get(key)
     if(!plan)continue
     const sign=plan.direction==='LONG'?1:-1,entry=plan.entry+sign*slip
     if((plan.target-entry)*sign<=0)continue
     pos=r.pos={...plan,sign,entry,at:b.t,size:r.balance*(r.stats&&c.doubleTrial===true?.5:c.risk)*(plan.brake>0&&r.balance<c.capital*(1-plan.brake/100)||plan.trailBrake>0&&r.balance<(r.high??c.capital)-c.capital*plan.trailBrake/100?.5:1)/100/Math.abs(entry-plan.stop)}
     r.entrySlot=slot
     if(r.entryDay!==today){r.entryDay=today;if(r.stats)r.days++;else r.tradingDays++}
    }
    if(!pos)continue
    const {entry,sign,stop,target,size}=pos
    const add=sign<0?spread:0,open=b.o+add,low=b.l+add,high=b.h+add
    let exit,why
    if((open-stop)*sign<=0){exit=open;why='Gap SL'}
    else if((open-target)*sign>=0){exit=target;why='TP'}
    else if(sign===1?low<=stop:high>=stop){exit=stop;why='SL'}
    else if(sign===1?high>=target:low<=target){exit=target;why='TP'}
    else if(!r.stats&&i===list.length-1){exit=b.c+add;why='Periode-einde'}
    const pnl=price=>sign*(price-entry)*size-c.fee
    // At an opening gap the position is already closed before the candle's
    // later high/low. A favourable gap is valued at the target, as above.
    const worst=(why==='Gap SL'||why==='TP'&&(open-target)*sign>=0)?exit:sign===1?Math.max(stop,low):Math.min(stop,high)
    const floor=r.balance+pnl(worst-sign*slip)
    if(r.stats){
     const result=r.stats
     if(floor<=r.dayFloor+tolerance||floor<=totalFloor+tolerance){
      if(r.log)r.log.limit=b.t;result.breaches++;r.finished=true;continue
     }
     if(exit===undefined)continue
     r.balance+=pnl(exit-sign*slip);r.pos=null
     if(r.log){r.log.count++;r.log.net=100*(r.balance/c.capital-1)}
     if(r.days>=4&&r.balance+tolerance>=c.capital*(r.second?1.05:1.10)){
      if(!r.second){
       if(r.log){r.log.one=b.t;r.log.net=0}result.first++;r.second=true;r.balance=c.capital;r.high=c.capital;r.days=0;r.entryDay=null;r.resumeDay=today
      }else{
       const elapsed=Math.floor((b.t-r.start)/day)+1
       if(r.log)r.log.two=b.t;result.within60++;if(elapsed<=30)result.within30++
       result.fastest=Math.min(result.fastest??Infinity,elapsed)
       r.finished=true
      }
     }
     continue
    }
    r.dd=Math.max(r.dd,100*(r.peak-floor)/r.peak)
    r.worst=Math.max(r.worst,100*(r.dayStart-floor)/r.dayBase)
    r.startLoss=Math.max(r.startLoss,100*(c.capital-floor)/c.capital)
    const dayHit=c.daily>0&&floor<=r.dayFloor+tolerance
    if(floor<=0||dayHit||c.total>0&&floor<=totalFloor+tolerance){
     r.breach=(floor<=0?'Saldo':dayHit?'Dag':'Totaal')+' · '+today
     exit=worst;why='Limiet'
    }
    if(exit===undefined)continue
    exit-=sign*slip
    const net=pnl(exit)
    r.balance+=net;r.peak=Math.max(r.peak,r.balance);r.high=Math.max(r.high??c.capital,r.balance)
    r.dd=Math.max(r.dd,100*(r.peak-r.balance)/r.peak)
    r.months[month]=(r.months[month]||0)+net
    if(net>0)r.wins++
    r.streak=net<0?r.streak+1:0;r.losses=Math.max(r.losses,r.streak)
    r.trades.push({at:pos.at,end:b.t,entryDay:r.entryDay,exitDay:today,side:pos.direction,strategy:pos.strategy,reason:pos.reason,entry,stop,target,exit,why,net})
    r.curve.push(r.balance);r.pos=null
    // Independent milestones on the same path, never a consecutive two-step
    // challenge. Time is the UTC timestamp of the exit M5 bar, as for trade.end.
    if(!r.breach&&why!=='Periode-einde'&&r.tradingDays>=4){
     for(const pct of [5,10]){
      if(!r.goals[pct]&&r.balance+tolerance>=c.capital*(1+pct/100))
       r.goals[pct]={at:b.t,days:r.tradingDays,count:r.trades.length}
     }
    }
   }
  }
  return states.map(r=>{
   const {trades,curve,balance,dd,worst,startLoss,tradingDays,goals,losses,months,breach,id,name,wins}=r
   return {id,name,phase,balance,dd,worst,startLoss,tradingDays,goals,losses,months,breach,trades,count:trades.length,win:trades.length?100*wins/trades.length:null,ret:100*(balance-c.capital)/c.capital,curve:curve.filter((x,i)=>i%Math.ceil(curve.length/350)===0||i===curve.length-1)}
  })
 }
 const runs=[...phase(bars.filter(b=>b.t<cut),'Test'),...phase(bars.filter(b=>b.t>=cut),'Validatie')]
 if(zero)warnings.push(zero+' M5-candles met nulspread. Kies een vaste spread als die waarden ontbreken.')
 const pullback=challenge&&c.strategy===-2&&c.market==='XAU/USD'?require('./zoek.cjs').compare(data.M5,point,c):null
 return {pullback,windows,prices:bars.map(b=>[b.t,b.c]),symbol,offset,counts,cut,gaps,warnings,first:bars[0].t,last:bars.at(-1).t,runs}
}
module.exports=simulate
if(parentPort&&require.main===module)try{parentPort.postMessage(simulate(workerData,status=>parentPort.postMessage({status})))}catch(e){parentPort.postMessage({error:e.message})}
