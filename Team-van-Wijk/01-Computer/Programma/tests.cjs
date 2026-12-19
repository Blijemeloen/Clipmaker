const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto'),{Worker}=require('node:worker_threads')
const {tvwAll,tvwStrategies,tvwTimeframes}=require('./regels.cjs')
const {supported}=require('./vergelijk.cjs'),day=86400000
// EA 2.19 and newer answer at most 732 days per request. Longer tests are fetched in parts.
const maxDays=3660,partDays=700
function options(o){
 const from=Date.parse(o.from+'T00:00:00Z'),to=Date.parse(o.to+'T00:00:00Z')+day
 if(!tvwAll.includes(o.market)||![...supported,-1,-2].includes(o.strategy)||!(from>0&&to<=Date.now()&&to-from>=7*day&&to-from<=maxDays*day))throw Error('Kies een instrument en 7 dagen tot 10 jaar ('+maxDays+' volledige dagen), tot en met gisteren.')
 const c={market:o.market,strategy:o.strategy,from,to}
 for(const [k,min,max] of [['capital',1,1e10],['risk',.01,2],['daily',0,100],['total',0,100],['slip',0,10000],['spread',0,100000],['fee',0,100000]]){
  if(!Number.isFinite(o[k])||o[k]<min||o[k]>max)throw Error('Controleer de bedragen en percentages.')
  c[k]=o[k]
 }
 c.funded=o.funded===true
 if(c.funded){
  if(c.strategy!==-2||c.risk>.9||c.daily<=0||c.total<=0)throw Error('Vergelijk alle strategieën, vul beide verliesgrenzen in en kies maximaal 0,90% risico.')
  c.program=o.program==='ftmo-2'?'ftmo-2':'custom'
  if(c.program==='ftmo-2'&&(o.daily!==5||o.total!==10||o.resetZone!=='Europe/Prague'))throw Error('FTMO 2-Step gebruikt 5% dagverlies, 10% totaalverlies en de tijd in Praag.')
  if(!['UTC','Europe/Prague','Europe/Amsterdam','America/New_York'].includes(o.resetZone))throw Error('Kies een tijdzone voor de daggrens.')
  c.resetZone=o.resetZone
  c.doubleTrial=c.program==='ftmo-2'&&o.doubleTrial===true
 }
 return c
}
module.exports=function(base){
 const dir=path.join(base,'TvWTests'),mobile=path.join(base,'TeamMonitor')
 let job=null
 async function accounts(){
  const out=[]
  for(const name of await fs.readdir(mobile).catch(()=>[])){
   if(!/^\d+_\w+\.txt$/.test(name))continue
   try{
    const f=path.join(mobile,name)
    if(Math.abs(Date.now()-(await fs.stat(f)).mtimeMs)>20000)continue
    const [label,currency,,,,server,v,max]=(await fs.readFile(f,'utf8')).split('\n')[0].trim().split(';')
    if(v!=='V27'||!server)continue
    out.push({maxBars:Number.isSafeInteger(+max)&&+max>0?+max:null,name:name.slice(0,-4),label:label+' · '+server+' · …'+name.split('_')[0].slice(-4),server,currency,id:crypto.createHash('sha256').update(name).digest('hex').slice(0,16)})
   }catch{}
  }
  return out
 }
 async function collect(j,a){
  const files=[],cleanup=[],req=path.join(dir,a.name+'.request'),c=j.c
  await fs.mkdir(dir,{recursive:true})
  const stamp=t=>new Date(t).toISOString().slice(0,16).replace('T',' ')+' UTC'
  const time=line=>Number(line.split(';',1)[0])*1000
  async function fetchFrame(i,frame,from,to){
   const tag=crypto.randomBytes(16).toString('hex')
   const file=path.join(dir,tag+'_'+i+'.csv')
   cleanup.push(file)
   const limit=Date.now()+125000
   await fs.writeFile(req+'.tmp',[tag,c.market.replace('/',''),from/1000,to/1000,Math.floor(limit/1000),i,a.server].join(';'))
   await fs.rename(req+'.tmp',req)
   while(!(await fs.stat(file).catch(()=>null))){
    if(Date.now()>limit)throw Error('Geen antwoord voor '+frame+'. Controleer V27 in MT5 en de koershistorie.')
    await new Promise(resolve=>setTimeout(resolve,750))
   }
   const text=await fs.readFile(file,'utf8')
   const header=text.slice(0,text.indexOf('\n')<0?text.length:text.indexOf('\n')).trim().split(';')
   if(header[0]==='ERROR')return {error:header[1]}
   const lines=text.trim().split(/\r?\n/).slice(1)
   if(!lines.length||+header[3]!==lines.length)return {error:'Onvolledig exportbestand'}
   let warm=0
   while(warm<lines.length&&time(lines[warm])+tvwTimeframes[frame]<=c.from)warm++
   const first=time(lines[0]),last=time(lines.at(-1))
   if(!(first>0&&last>=first&&last<to))return {error:'Controleer de tijdstempels in MT5'}
   return {file,header,lines,first,last,warm}
  }
  async function fetchPart(i,frame,from,to,label){
   let r=await fetchFrame(i,frame,from,to)
   if(r.error||(from===c.from&&r.warm<21)||to-r.last>5*day){
    j.status=label+'MT5 krijgt tijd om historie te laden'
    await new Promise(resolve=>setTimeout(resolve,3000))
    const retry=await fetchFrame(i,frame,from,to)
    if(!retry.error)r=retry
   }
   return r
  }
  async function fetchRange(i,frame,label){
   const parts=[]
   for(let s=c.from;s<c.to;s+=partDays*day)parts.push([s,Math.min(c.to,s+partDays*day)])
   if(parts.length===1)return fetchPart(i,frame,c.from,c.to,label)
   let r=null,missing=''
   for(const [k,[from,to]] of parts.entries()){
    j.status='MT5 · '+frame+' ophalen ('+(i+1)+'/5) · deel '+(k+1)+'/'+parts.length
    const p=await fetchPart(i,frame,from,to,label+'deel '+(k+1)+'/'+parts.length+' · ')
    // Older parts may be missing when MT5 or the broker has less history. The warm-up check reports it.
    if(p.error){if(!r){missing=p.error;continue}return {error:'Deel '+(k+1)+'/'+parts.length+': '+p.error}}
    if(!r){r=p;continue}
    if([0,1,2,4].some(x=>p.header[x]!==r.header[x]))return {plain:true,error:'MT5 gaf per deel andere symboolgegevens. Start de test opnieuw.'}
    const add=p.lines.filter(line=>time(line)>r.last)
    if(add.length&&time(add[0])-r.last>5*day)return {plain:true,error:'Gat in de historie van '+stamp(r.last)+' tot '+stamp(time(add[0]))+'. Laad de historie in MT5 opnieuw of kies een periode zonder dit gat.'}
    if(add.length){r.lines=r.lines.concat(add);r.last=time(add.at(-1))}
   }
   if(!r)return {error:missing}
   r.header[3]=r.lines.length
   const combined=r.file+'.all'
   cleanup.push(combined)
   await fs.writeFile(combined,r.header.join(';')+'\n'+r.lines.join('\n')+'\n')
   r.file=combined
   return r
  }
  try{
   for(const [i,frame] of Object.keys(tvwTimeframes).entries()){
    const label=c.market+' · '+frame+' · '
    j.status='MT5 · '+frame+' ophalen ('+(i+1)+'/5)'
    const r=await fetchRange(i,frame,label)
    if(r.error)throw Error(label+(r.plain?'':'Twee keer geen bruikbare export. ')+r.error)
    // Only prepend earlier bars, never fill gaps with synthetic prices.
    const need=i===0&&c.program==='ftmo-2'&&c.market==='XAU/USD'?289:21
    if(r.warm<need){
     j.status=label+'extra aanloop ophalen'
     const until=Math.min(c.from,r.first)
     const before=await fetchFrame(i,frame,until-[10,14,21,45,210][i]*day,until)
     if(!before.error&&before.last<r.first&&r.first-before.last<=5*day&&[0,1,2,4].every(k=>before.header[k]===r.header[k])){
      r.lines=before.lines.concat(r.lines)
      r.header[3]=r.lines.length
      r.warm+=before.warm
      r.first=before.first
      const combined=r.file+'.joined'
      cleanup.push(combined)
      await fs.writeFile(combined,r.header.join(';')+'\n'+r.lines.join('\n')+'\n')
      r.file=combined
     }
    }
    const detail=' MT5 leverde '+r.lines.length+' candles van '+stamp(r.first)+' tot '+stamp(r.last)+'.'
    if(r.warm<21)throw Error(label+'Slechts '+r.warm+' van 21 vereiste afgesloten candles vóór '+stamp(c.from)+'.'+detail+(r.first>c.from?' Kies een begindatum vanaf '+stamp(Math.ceil((r.first+need*tvwTimeframes[frame]*1.4)/day)*day+day).slice(0,10)+', of zet Max. bars in chart op 1000000 met MT5 starten en laad de historie van '+r.header[0]+' in MT5.':' Controleer Max. bars in chart en laad de historie van '+r.header[0]+'.'))
    if(c.to-r.last>5*day)throw Error(label+'De laatste candle ligt meer dan vijf dagen vóór het gevraagde einde ('+stamp(c.to-1)+').'+detail+' Controleer einddatum, symbool en brokerserver.')
    files.push(r.file)
   }
   j.status='Koersgegevens controleren'
   await new Promise((resolve,reject)=>{
    // Ten years of M5 data needs about 1 GB. Allow more before the worker stops.
    const w=new Worker(path.join(__dirname,'vergelijk.cjs'),{workerData:{files,c},resourceLimits:{maxOldGenerationSizeMb:4096}})
    w.on('message',m=>{if(m.status)j.status=m.status;else if(m.error)reject(Error(m.error));else {j.result=m;resolve()}})
    w.on('error',reject);w.on('exit',()=>{if(!j.result)reject(Error('Berekening afgebroken.'))})
   })
  }finally{for(const file of [...cleanup,req,req+'.tmp'])await fs.unlink(file).catch(()=>{})}
 }
 async function request(o){
  if(o.action==='list')return {markets:tvwAll,strategies:supported.map(i=>[i,tvwStrategies[i]]),accounts:(await accounts()).map(({id,label,currency,maxBars})=>({id,label,currency,maxBars})),last:job?.id}
  if(o.action==='start'){
   const c=options(o),a=(await accounts()).find(a=>a.id===o.id)
   if(!a)throw Error('Geen recente V27-meting. Controleer de EA en de rekening.')
   if(job&&!job.done)throw Error('Er loopt al een test. Open de laatste test.')
   const j=job={id:crypto.randomBytes(16).toString('hex'),login:a.name.split('_')[0],server:a.server,c:{...c,currency:a.currency,account:a.label},status:'Aanvraag voorbereiden'}
   collect(j,a).catch(e=>j.error=e.message).finally(()=>j.done=true)
   return {id:j.id}
  }
  if(!job||o.id!==job.id)throw Error('Test niet meer beschikbaar.')
  const j=job
  if(j.error)throw Error(j.error)
  if(!j.done)return {status:j.status}
  const {runs,prices,...meta}=j.result
  if(o.action==='chart'){
   const t=Number.isInteger(o.trade)&&runs.find(r=>r.id===o.run)?.trades[o.trade]
   if(!t)throw Error('Transactie ontbreekt.')
   const values=prices.filter(x=>x[0]>=t.at&&x[0]<t.end)
   return {line:[t.entry,...values.filter((x,i)=>i%Math.ceil(values.length/160)===0).map(x=>x[1]),t.exit]}
  }
  if(o.action==='detail'){
   const result=runs.find(r=>r.id===o.run)
   if(!result)throw Error('Onbekende reeks')
   const start=Number.isInteger(o.start)&&o.start>=0?o.start:0
   return {trades:result.trades.slice(start,start+50)}
  }
  return {...meta,c:j.c,rows:runs.map(({trades,...r})=>r)}
 }
 // Only the local office can stage a selection. The history API stays read-only for trading.
 request.pick=(terminal=null)=>{
  const j=job
  if(!j?.c.funded)throw Error('Kies eerst Funded vergelijken bij Backtesten op deze pc.')
  if(j.error)throw Error(j.error)
  if(!j.done)throw Error('De vergelijking loopt nog.')
  const p=j.result.fundedPick
  if(!p?.ok)throw Error(p?.reason||'Er is geen geschikte testkeuze.')
  if(terminal&&(terminal.account!==j.login||terminal.accountServer!==j.server||terminal.currency!==j.c.currency))
   throw Error('De rekening of server verschilt van de backtest. Test op de juiste rekening.')
  return {id:j.id,name:p.name,market:j.c.market,label:j.c.account,risk:j.c.risk,daily:j.c.daily,total:j.c.total,program:j.c.program,capital:j.c.capital,
   resetZone:j.c.resetZone,from:j.c.from,to:j.c.to,ret:p.validation.ret,dd:p.validation.dd,stress:p.stress.ret}
 }
 request.running=()=>!!job&&!job.done
 return request
}
