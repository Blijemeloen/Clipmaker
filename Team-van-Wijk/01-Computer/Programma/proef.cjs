'use strict'
// Only reads snapshots and writes the local experiment file. No order APIs.
const {schedule}=require('./zoek.cjs')
const crypto=require('node:crypto')
const day=86400000,bar=300000
const hash=t=>crypto.createHash('sha256').update(t.account+'|'+t.accountServer).digest('hex')
function gate(t,now){
 if(!t.connected||!t.binding||!t.demo||t.currency!=='USD'||!/ftmo/i.test((t.broker||'')+' '+(t.accountServer||'')))return 'Een verbonden FTMO-demorekening in USD is vereist.'
 if(t.algo||t.allowLive)return 'Zet Algo Trading en AllowLive uit voor deze alleen-lezen proef.'
 const q=t.quotes.XAUUSD
 if(!q||!Number.isFinite(q.time)||q.time>now+3000||now-q.time>15000||!(q.ask>q.bid&&q.bid>0))return 'Wachten op een actuele goudkoers met spread.'
 return ''
}
function begin(t,now){
 const err=gate(t,now)
 if(err)throw Error(err)
 return {version:1,id:hash(t),created:now,bars:[],cash:10000,phase:1,days:[],journal:[],low:0,interruptions:0,firstEquity:t.equity}
}
function advance(p,t,candles,now){
 if(p.done)return
 if(p.id!==hash(t)||gate(t,now))throw Error('Geen passende actuele FTMO-demokoers.')
 const q=t.quotes.XAUUSD
 if(p.last&&q.time<=p.last)return
 const slot=Math.floor(q.time/bar)*bar
 const d=Math.floor(slot/day),weekday=(d+4)%7,min=slot%day/60000
 if(p.last&&q.time-p.last>30000&&(p.pos||q.time-p.last>bar))p.interruptions++
 p.last=q.time
 p.demoEquity=t.equity
 // Require a following candle to confirm that the previous one is final.
 const last=candles.at(-1)?.t
 if(last<=slot&&last>0){
  for(const x of candles){
   if(!(x.t<last&&x.t%bar===0&&x.t>(p.bars.at(-1)?.t||0)&&x.l>0&&x.h>=Math.max(x.o,x.c)&&x.l<=Math.min(x.o,x.c)))continue
   if(p.bars.length&&x.t-p.bars.at(-1).t>bar*80&&x.t-p.bars.at(-1).t<day)p.interruptions++
   p.bars.push(x)
  }
  p.bars=p.bars.slice(-289)
 }
 if(p.bars.length<289)return
 if(!p.start){
  p.start=slot+bar
  p.end=(d+60)*day
 }
 if(now>=p.end){p.done=p.pos?'Termijn voorbij met open simulatiepositie. Geen geldig resultaat.':'Termijn voorbij';return}
 if(q.time<p.start)return
 if(d!==p.day){p.day=d;p.base=p.cash}
 if(!p.pos&&p.resume!==undefined&&d<=p.resume)return
 if(!p.pos){
  const rule=schedule.plan.find(r=>r.start===min)
  if(!rule||weekday===0||weekday===6||weekday===5&&(min>=900||new Date(slot).getUTCDate()<=8)||p.checked===slot)return
  if(q.time-slot>75000){p.checked=slot;p.missed=(p.missed||0)+1;return}
  if(p.bars.at(-1).t!==slot-bar)return
  p.checked=slot
  const v=p.bars.slice(-288).reduce((a,b)=>a+b.h-b.l,0)/72
  const prev=p.bars.at(-1).c,sign=Math.sign(prev-p.bars.at(-1-rule.n).c)*rule.side
  const dist=v*rule.sl
  if(!sign||!dist||Math.abs(q.bid-prev)>.25*v||q.ask-q.bid>.12*dist)return
  const size=Math.floor(Math.min(4,p.cash*.0004,(Math.min(65,p.cash*.0065,p.cash-9500,p.cash-p.base+320)-.75)/(dist+.03)))
  if(size<1)return
  if(!p.days.includes(d))p.days.push(d)
  const entry=sign>0?q.ask+.03:q.bid-.03
  const need=((p.phase===1?11000:10500)-p.cash+.75)/size
  const tp=p.days.length>=4?Math.min(rule.tp*dist,Math.max(.01,Math.ceil(need*100)/100)+.03):rule.tp*dist
  p.pos={at:q.time,entry,sign,size,dist,tp,exitBy:Math.min(slot+rule.hold*60000,d*day+(weekday===5?17:19)*3600000),phase:p.phase}
 }
 const x=p.pos,move=x.sign*((x.sign>0?q.bid:q.ask)-x.entry)
 const net=(Math.min(move,x.tp)-.03)*x.size-.75
 p.floating=net
 p.low=Math.min(p.low,(p.cash+net-10000)/100)
 const hit=p.cash+net<=Math.max(9000,p.base-500)
 if(!hit&&move> -x.dist&&move<x.tp&&q.time<x.exitBy)return
 p.journal.push({...x,end:q.time,net})
 p.cash+=net;p.pos=null;p.floating=0
 if(hit||p.cash<=9500){p.done='Verliesgrens bereikt';return}
 if(p.days.length>=4&&p.cash>=(p.phase===1?11000:10500)-1e-8){
  if(p.phase===2){p.done=p.interruptions||p.missed?'Doelen bereikt met meetgaten. Onvolledige simulatie.':'Beide doelen in de simulatie bereikt. Geen FTMO-bevestiging.';return}
  p.first=q.time;p.cash=10000;p.phase=2;p.days=[];p.resume=d
 }
}
function create({status,optionalRead,readBars,writeAtomic}){
 let p,reason='',busy=false,loaded=false
 const save=()=>writeAtomic('proof','paper13.json',JSON.stringify(p))
 async function step(action){
  if(busy){if(action==='tick')return;throw Error('Meting bezig, probeer opnieuw.')}
  busy=true
  try{
   if(!loaded){
    const raw=await optionalRead('proof','paper13.json')
    if(raw)p=JSON.parse(raw)
    loaded=true
   }
   if(action==='tick'&&(!p||p.done))return
   if(action==='stop'&&p&&!p.done){p.done='Handmatig gestopt';await save()}
   const t=await status(false),now=Date.now()
   reason=gate(t,now)
   if(action==='start'){
    if(p&&!p.done)throw Error('Er loopt al een proef.')
    const next=begin(t,now)
    if(p)await writeAtomic('proof','archive-'+p.created+'.json',JSON.stringify(p))
    await writeAtomic('proof','paper13.json',JSON.stringify(next));p=next
   }
   if(p&&!p.done){
    if(!reason&&p.id!==hash(t))reason='Andere rekening of server. Meting gepauzeerd.'
    if(!reason&&action==='tick'){
     const candles=readBars(await optionalRead('candles','XAUUSD.txt')).M5||[]
     const before=JSON.stringify([p.pos,p.done,p.bars.at(-1)?.t,p.interruptions,p.missed])
     advance(p,t,candles,now)
     if(before!==JSON.stringify([p.pos,p.done,p.bars.at(-1)?.t,p.interruptions,p.missed]))await save()
    }
   }
   if(action==='tick')return
   if(!p)return {reason}
   const {id,bars,...view}=p
   return {reason,view:{...view,warm:bars.length}}
  }finally{busy=false}
 }
 setInterval(()=>step('tick').catch(e=>{reason=e.message;console.error('Proef:',reason)}),3000).unref()
 return step
}
module.exports={begin,advance,gate,create}
