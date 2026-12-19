'use strict'
const fs=require('fs'),assert=require('node:assert/strict'),p=require('../lab2840/plan.json'),day=86400000,bar=300000
const iso=x=>x?new Date(x).toISOString().slice(0,10):''
function read(f){
 const bars=fs.readFileSync(f,'utf8').trim().split('\n').slice(1).map(l=>{
 const [t,o,h,low,c]=l.split(';').map(Number)
 return {t:t*1000,o,h,l:low,c}})
 let prior=0
 for(const x of bars){assert(x.t>prior&&x.t%bar===0&&x.l>0&&x.h>=Math.max(x.o,x.c)&&x.l<=Math.min(x.o,x.c));prior=x.t}
 return bars
}
function setups(bars,start,end){
 const out=[]
 for(let i=p.volatilityBars;i<bars.length;i++){
 const t=bars[i].t
 if(t<start||t>=end||t%3600000||!p.hoursUTC.includes(t%day/3600000)||(Math.floor(t/day)+3)%7>=5||bars[i-1].t!==t-bar)continue
 const past=bars.slice(i-p.volatilityBars,i)
 const mean=past.reduce((s,b)=>s+b.h-b.l,0)/past.length
 if(!(mean>0)||past.slice(-12).some(x=>x.h===x.l))continue
 const direction=Math.sign(bars[i-1].c-bars[i-1-p.lookbackBars].c)
 const slow=Math.sign(bars[i-1].c-bars[i-1-144].c)
 const recent=Math.sign(bars[i-1].c-bars[i-1-6].c)
 out.push({t,i,mean,trend:direction,reverse:-direction,conditional:direction===slow?direction:-recent,long:1})
 }
 return out
}
const calendar=require('../lab2840/calendar.cjs')
function trade(bars,x,dir,cash,base,cost,remaining=Infinity,deadline=Infinity){
 const [spread,standard,fee]=p[cost],slip=standard+(x.shockSlip||0),open=bars[x.i].o
 const entry=open+(dir>0?spread:0)+dir*slip
 const dist=Math.max(x.floor||p.minStop,x.dist||p.factor*x.typical)+(p.fixed?spread+slip:0),reward=x.rr||p.reward
 const original=Math.min((p.brake&&cash<9700?.5:1)*(x.extra?x.allow:(x.risk||p.risk))*Math.min(cash,p.capital,x.extra?base:Infinity),cash-p.floor,cash-base+320)
 const unit=dist+slip+fee
 const budget=Math.min(original,Math.max(p.minUnit?unit:0,(cash-p.floor)/p.divisor))
 const step=x.step||1
 const size=step*Math.floor(Math.min(p.maxOz,(Math.min(budget,x.flat?74:Infinity)-(x.raming?1:fee))/(dist+(x.raming?.06:slip)))/step)
 if(size<1)return null
 const risk=(dist+slip)*size+fee
 assert(risk<=cash*.009+1e-7)
 assert(risk<=original+1e-7&&risk<=budget+1e-7)
 const capped=remaining+5<reward*risk&&remaining>0
 const target0=capped?Math.ceil(((remaining+5+fee)/size+slip)*100)/100:(reward*risk+fee)/size+slip
 const {d,weekday,roll,reset}=calendar(x.t),rule=p.policy
 const update=!x.dist&&rule.kind?require("../lab2840/trail.cjs").tracker(rule):null
 const cut=d*day+1015*60000
 const overnight=entry*((cost==='high'||cost==='shock')?.0004:.0002)*(weekday===3?3:1)
 const when=require('../lab2882/klok.cjs')(d,p.mode)
 const windowR=[];let previousClose=-Infinity,down=0
 let penultimate=-Infinity,mins=null,peakNet=0,reached=false,action=0
 let stop=-dist,expiry=cut,carry=0,held=false,low=0,lowDay=0
 const val=(price,t)=>dir*(price+(dir<0?(Math.abs(t-roll)<=5400000?spread*3:spread):0)-entry)
 for(let j=x.i;j<bars.length;j++){
  const b=bars[j],prev=bars[j-1]
  if(j>x.i&&b.t-prev.t>bar&&!(prev.t>=roll-900000&&prev.t<roll&&b.t>=roll&&b.t<=roll+4500000))return {gap:true}
  if(b.t>expiry||b.t>=deadline)return {gap:true}
  if(b.t===cut&&weekday>=1&&weekday<=4&&(d+1)*day<deadline&&Number.isFinite(rule.level)){
   const prevNet=size*(val(prev.c,prev.t)-slip)-fee
   if(prevNet>=rule.level*risk&&prevNet*(1-rule.lock)>overnight*size){
    held=true
    expiry=(d+1)*day+(rule.exit===16?1015*60000:rule.exit*3600000)
    stop=Math.max(stop,(rule.lock*prevNet+fee)/size+slip+overnight)
   }
  }
  if(b.t>=roll)carry=overnight
  const target=target0+carry
  const atOpen=val(b.o,b.t),adverse=val(dir===1?b.l:b.h,b.t),fav=val(dir===1?b.h:b.l,b.t)
  let type,move
  if(atOpen<=stop){type='gapStop';move=atOpen}
  else if(atOpen>=target){type='target';move=target}
  else if(b.t===expiry){type='time';move=atOpen}
  else if(adverse<=stop){type='stop';move=stop}
  else if(fav>=target){type='target';move=target}
  const worst=atOpen<=stop||atOpen>=target||b.t===expiry?move:Math.max(stop,adverse)
  const equityChange=size*(worst-slip-carry)-fee
  low=Math.min(low,equityChange)
  lowDay=Math.min(lowDay,equityChange+(b.t>=reset&&roll<reset?size*carry:0))
  if(move===undefined){
   const closeNet=size*(val(b.c,b.t)-slip-carry)-fee
   peakNet=Math.max(peakNet,closeNet)
   if(b.t+bar===when&&peakNet>=2*risk&&p.mode!=='TweedeLos'){
    const left=closeNet/peakNet
    const act=p.mode==='TijdLos'||(p.mode==='SterkLos'?left>.5:left<=(p.mode==='KwartLos'?.25:p.mode==='DiepLos'?0:.5))
    if(act){
     action=when
     if(p.mode==='GrensLos'&&closeNet>=.25*risk)stop=Math.max(stop,fee/size+slip+carry)
     else expiry=Math.min(expiry,when+(p.mode==='LaterLos'?bar:0))
    }
   }
   const v=p.variant,prevStop=stop
   if(mins===null&&closeNet>=2*risk)mins=(b.t+bar-x.t)/60000
   const fast=mins!==null&&mins<=120
   const projected=(dir*(b.c-open)-.45-2*.06)*size-1
   const projectedRisk=(dist+.06)*size+1
   const four=v==='VierAlleLos'||(fast?v==='VierSnelLos':v==='VierTraagLos')
   const three=v==='DrieAlleLos'||fast&&v==='DrieSnelLos'
   const lock=three?Math.min(closeNet,previousClose,penultimate):closeNet
   const fraction=fast&&v==='KwartVolgLos'?.25:fast&&v==='VrijVolgLos'?0:.5
   if(p.half&&lock>=(four?4:2)*risk&&(b.t+bar)%day>=13*3600000)
    stop=Math.max(stop,(lock*fraction+fee)/size+slip+carry)
   penultimate=previousClose
   down=closeNet<previousClose?down+1:0
   previousClose=closeNet
   if(p.trace&&iso(x.t)==='2023-10-20'&&stop!==prevStop)console.error('trace',cost,new Date(b.t).toISOString(),closeNet/risk,projected/projectedRisk,stop)
   if(update&&v==='VastLos')stop=Math.max(stop,(update(closeNet/risk)*risk+fee)/size+slip+carry)
   if(x.guard&&down>=3&&peakNet>=2*risk&&closeNet>=risk&&peakNet-closeNet>=.5*risk)stop=Math.max(stop,(closeNet*.5+fee)/size+slip+carry)
   if(!x.dist&&(!["NulLos","BeideLos"].includes(v)||projected>=projectedRisk)&&closeNet>=risk&&(b.t+bar)%day>=13*3600000)stop=Math.max(stop,fee/size+slip+carry)
   continue
  }
  const net=size*(move-slip-carry)-fee
  if(type==='target'&&capped){assert(net>=remaining+5-1e-6);type='phase'}
  return {mins,peak:Math.max(peakNet,net)/risk,action,time:x.t,end:b.t,type,size,dir,risk,net,ratio:net/risk,loss:-100*net/cash,low,lowDay,held,fee:carry*size,exitDay:Math.floor(b.t/day)+Number(b.t>=reset&&b.t<(d+1)*day)}
 }
 return {gap:true}
}
const {filter}=require('../lab2840/kosten.cjs')
function test(bars,seq,start,mode,cost){
 let cash=p.capital,base=cash,days=0,lastDay=-1,resume=-1,phase=0
 let peakCash=10000
 let pot=false,pause=0,losses=0
 const journal=[],r={candidates:0,skips:0,skips1:0,start,first:0,pass:0,invalid:false,journal}
 for(let x of seq){
 if(x.alternatief){
 const close=p.capital+p.phases[phase]-cash<=250
 const wait=phase===1 || false // {EersteLos:phase===0,TweedeLos:phase===1,AchterLos:cash<p.capital,VoorLos:cash>=p.capital,SlotLos:close,VerLos:!close}[mode]
 assert(wait!==undefined)
 if(wait)x=x.alternatief
 else if(mode!=='WegLos'&&!x.actief&&peakCash-cash>=240)x=x.check
 }
 if(x.t<start||x.t>=start+p.days*day)continue
 if(x.invalid&&!x.extra){r.invalid=true;break}
 const d=Math.floor(x.t/day)
 if(x.extra){
  if(phase!==0)continue
  const first=journal.at(-1)
  if(!first||first.exitDay!==d||(x.filter==="winst"&&first.net<=0)||(x.filter==="verlies"&&first.net>=0)||first.end>=x.decision||phase!==first.phase||first.extra)continue
  const budget=Math.min(base,10000)*.008-Math.max(first.risk,-first.net)
  if(budget<Math.max(p.minStop,p.factor*x.typical)+p[cost][1]+p[cost][2])continue
  x={...x,allow:budget/Math.min(base,10000)}
 }else if(d<=resume)continue
 if(x.invalid){r.invalid=true;break}
 if(d!==lastDay)base=cash
 const eligible=days+Number(lastDay!==d)>=p.minDays
 if(x.stage!==undefined&&phase!==x.stage)continue;const dir=x.dir
 if(!dir)continue
 if(filter(x,/Duur|Begroot|Filter/.test(mode)?"Duur":"Basis",cash,phase,r,p.conservative?"high":cost,p)){r.skips++;if(!phase)r.skips1++;continue}
 if(!["TweedeLos","VroegLos"].includes(mode)&&!(phase===1&&mode==="StartLos"||phase===0&&mode==="EindLos")){
 const needed=p.capital+p.phases[phase]-cash+(phase?0:p.phases[1])
 const left=Math.floor((start+p.days*day-x.t)/day)
 let wd=5*Math.floor(left/7)
 for(let j=1;j<=left%7;j++)if((d+j+3)%7<5)wd++
 const use=mode==='WeekdagLos'||mode==='WeekALos'&&!phase||mode==='WeekBLos'&&phase
 const rate=mode==='VijfLos'?5/7:mode==='BeperkLos'?Math.min(5/7,Math.max(4/7,x.freq)):x.freq
 const opportunities=1+(use?wd:mode==='NegentigLos'?.9*wd:left*rate)
 const ahead=needed<=.25*opportunities*p.risk*Math.min(cash,p.capital)
 if(ahead!==(mode==="OmLos"))x={...x,rr:6}
 }
 if(phase===0&&x.fore&&((x.fore!==dir)!==(mode==="SpiegelLos"))){const limit=x.standaard?1:{KortLos:1,MiddenLos:2,LangLos:4,SpiegelLos:2}[mode];if(limit)x={...x,rr:Math.min(limit,x.rr||p.reward)}}
 if(!phase&&d<pause)continue
 if(phase&&mode==='Pauze3Los'&&losses>=3){losses=0;continue}
 const execute=()=>{
 let cap=.008
 if(phase===1){
 const k={Rem2Los:4,Rem3Los:4,Rem4Los:4,LichtLos:4,Pauze3Los:4,RuimLos:4,VierLos:4,ZesRLos:6,AchtLos:8,TijdRLos:start+90*day-x.t>=14*day?6:0,NaDrieLos:eligible?6:0,ExtraLos:cash>=10500?6:0}[mode]
 if(k)cap=Math.min(cap,Math.max(20,(10515-cash)/k)/Math.min(cash,10000))
 const trigger={Rem2Los:2,Rem3Los:3,Rem4Los:4,LichtLos:3,RuimLos:start+90*day-x.t>=21*day?3:Infinity}[mode]
 if(losses>=trigger)cap*=mode==='LichtLos'?.75:.5
 if(mode==='HalfRLos'&&cash>=10250)cap=.004
 }
 const floor=2.5,rr=x.rr
 const raming=false&&['BegrotingLos','RamingLos','DuoLos'].includes(mode)||mode==='RamingALos'&&!phase||mode==='RamingBLos'&&phase
 const flat=['BegrotingLos','BudgetLos','DuoLos'].includes(mode)
 const previous=p.floor
 if(pot)p.floor=9250
 const guard=phase===1&&({DichtLos:cash>=10250,AltijdBLos:true,VierDagLos:days>=4,MinBLos:cash<10000,LangBLos:start+90*day-x.t>=14*day})[mode]
 const order=trade(bars,{...x,rr,floor,phase,guard,raming,flat,step:mode==="DuoLos"?2:1,risk:Math.min(cap,phase===1?p.fase2:x.risk||p.risk)},dir,cash,base,cost,p.cap&&eligible?p.capital+p.phases[phase]-cash:Infinity,start+p.days*day)
 p.floor=previous
 if(order&&!order.gap)assert(order.risk<=cap*cash+1e-6)
 return order
 }
 let t=execute()
 const can=['ReserveLos','KwartPotLos','HeelLos','PauzePotLos'].includes(mode)||mode==='PotALos'&&!phase||mode==='PotBLos'&&phase
 if(!t&&!pot&&can&&cash-9500<Math.max(p.minStop,p.factor*x.typical)+p[cost][1]+p[cost][2]){
 pot=true
 if(mode==='PauzePotLos'){pause=d+3;continue}
 t=execute()
 }
 if(!t){
 const min=(Math.max(p.minStop,p.factor*x.typical)+p[cost][1])/p.units+p[cost][2]
 if(!phase)r.block1??=cash;r.firstBlock??=x.t;r.noSize=true;r.lastBlock=x.t;r.blockCash=cash;r.minCost=min;r.blocks=(r.blocks||0)+1
 if(cash-(pot?9250:p.floor)<min)r.floorBlocked=true
 continue}
 if(t.gap){r.invalid=true;break}
 if(x.extra)assert(journal.at(-1).risk+t.risk<=Math.min(base,10000)*.008+1e-6)
 if(lastDay!==d){lastDay=d;days++}
 assert(!journal.length||t.time>journal.at(-1).end)
 if(r.noSize)r.resumed=true;losses=t.net<0?losses+1:0;t.phase=phase;t.extra=!!x.extra;journal.push(t);resume=t.exitDay
 if(cash-base+t.lowDay<=-500||cash+t.low<=9000){r.breach=true;break}
 r.minimum=Math.min(r.minimum??p.capital,cash+t.low);cash+=t.net;peakCash=Math.max(peakCash,cash)
 if(!phase&&days===4){
 const rest={PauzeLos:3,DagLos:1,WeekLos:5,NooitLos:3,EerderLos:3,PlusPauzeLos:3}[mode]
 if(rest&&(mode==='PlusPauzeLos'?cash>10000:cash<10000)&&(mode!=='NooitLos'||peakCash===10000)&&(mode!=='EerderLos'||peakCash>10000))pause=d+rest+1
 }
 if(cash<=9000||cash<=base-500){r.breach=true;break}
 if(cash<=(pot?9250:p.floor)+.01){r.internal=true;break}
 if(days>=p.minDays&&cash>=p.capital+p.phases[phase]-1e-7){
 if(phase===1){r.pass=t.end;break}
 losses=0;pot=false;pause=0;r.first=t.end;phase=1;cash=p.capital;days=0;resume=t.exitDay
 }
 }
 r.days=days;r.cash=cash;r.phase=phase;return r
}
function metrics(blocks){
 const trades=blocks.filter(r=>!r.invalid).flatMap(r=>r.journal)
 const winners=trades.filter(x=>x.net>0),losers=trades.filter(x=>x.net<0)
 const sum=a=>a.reduce((s,t)=>s+t.net,0),avg=a=>sum(a)/a.length
 let streak=0
 for(const r of blocks.filter(r=>!r.invalid)){
 let n=0
 for(const t of r.journal){n=t.net<0?n+1:0;streak=Math.max(streak,n)}
 }
 return {blocks:blocks.length,missing:blocks.filter(r=>r.invalid).length,blockPass:blocks.filter(r=>r.pass).length,n:trades.length,w:winners.length,l:losers.length,profit:sum(winners),loss:-sum(losers),net:blocks.some(x=>x.invalid)?null:sum(trades),timed:trades.filter(t=>t.type==='time').length,hit:trades.filter(t=>t.type==='target').length,streak,ratio:-avg(winners)/avg(losers)}
}
module.exports={read,setups,trade,test,metrics}
