'use strict'
const {parentPort,workerData}=require('node:worker_threads')
const simulate=require('./sim.cjs')
const {tvwStrategies}=require('./regels.cjs')
const supported=[0,1,2,3,4,5,6,11,12,13,14,15,16]
function reason(r,c,test){
 if(!r)return 'Reeks ontbreekt'
 if(!supported.some(i=>tvwStrategies[i]===r.name))return 'Alleen ter vergelijking'
 if(![r.count,r.tradingDays,r.ret,r.dd,r.startLoss,r.worst].every(Number.isFinite))return 'Onvolledige cijfers'
 if(r.breach)return 'Limiet geraakt'
 if(r.worst>c.daily*.8||r.startLoss>c.total*.8)return 'Minder dan 20% ruimte'
 if(r.count<(test?30:15)||r.tradingDays<(test?10:5))return 'Te weinig trades of dagen'
 if(r.ret<=0)return 'Geen nettowinst'
 if(!(r.dd>0))return 'Terugval niet meetbaar'
 return ''
}
function compact(r){
 if(!r)return null
 const {ret,dd,worst,count,tradingDays:days,startLoss,breach,goals}=r
 return {ret,dd,worst,count,days,startLoss,breach,goals}
}
function selectCandidate(base,c,runStress){
 const out={ok:false,name:'',score:null,training:null,validation:null,stress:null,reason:'',notes:[]}
 const eligible=[]
 // Freeze the ranking using the first segment only. The hold-out cannot nominate a replacement.
 for(const r of base.runs.filter(r=>r.phase==='Test')){
  const why=reason(r,c,true)
  r.score=why?null:r.ret/r.dd
  r.grade=why||'Voldoet in de test'
  if(!why)eligible.push(r)
 }
 eligible.sort((a,b)=>b.score-a.score||a.worst-b.worst||a.dd-b.dd||a.id.localeCompare(b.id))
 const top=eligible[0]
 for(const r of base.runs.filter(r=>r.phase==='Validatie')){
  r.score=null
  r.grade=r.name===top?.name?(reason(r,c,false)||'Voldoet in validatie'):'Buiten selectie'
 }
 if(base.warnings?.length){
  out.reason='Controleer de kosten en de koersgegevens. Kies bij ontbrekende spreads een vaste spread.'
  out.notes=base.warnings.slice()
  return out
 }
 if(!top){
  out.reason='Geen losse strategie voldoet in de eerste 70%. Er is geen testkeuze om over te nemen.'
  return out
 }
 top.grade='Eerste kandidaat'
 const v=base.runs.find(r=>r.phase==='Validatie'&&r.name===top.name)
 Object.assign(out,{name:top.name,score:top.score,training:compact(top),validation:compact(v)})
 const invalid=reason(v,c,false)
 const high=runStress(tvwStrategies.indexOf(top.name))
 const s=high.runs.find(r=>r.phase==='Validatie'&&r.name===top.name)
 out.stress=compact(s)
 const costReason=reason(s,c,false)
 if(invalid)out.notes.push('Validatie · '+invalid)
 if(costReason)out.notes.push('Hogere kosten · '+costReason)
 out.ok=!invalid&&!costReason
 out.reason=out.ok?'Ook bij hogere kosten blijft de kandidaat in de controleperiode winstgevend en binnen de gekozen marges.':'De eerste kandidaat valt af. Er wordt geen andere strategie gekozen met kennis van de controleperiode.'
 return out
}
function compare({files,c},progress){
 const base=simulate({files,c},progress)
 if(c.funded){
  base.fundedPick=selectCandidate(base,c,strategy=>simulate({files,c:{...c,strategy,stress:true,slip:c.slip+1,fee:c.fee*1.5}},s=>progress('Hogere kosten · '+s)))
 }
 return base
}
module.exports={selectCandidate,compare,supported}
if(parentPort&&require.main===module){
 try{parentPort.postMessage(compare(workerData,status=>parentPort.postMessage({status})))}
 catch(e){parentPort.postMessage({error:e.message})}
}
