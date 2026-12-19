const fs=require('fs'),assert=require('assert/strict'),{test,read}=require('./test.cjs'),p=require('../lab2840/plan.json'),D=86400000,B=300000,finish=Date.parse(p.lastExclusive)
Object.assign(p,{days:90,cap:true,factor:.15,maxOz:30,minStop:2.5,reward:8})
const iso=t=>t?new Date(t).toISOString().slice(0,10):''
p.extra=[.45,.06,1]
const partial=false
const modes=["KlokDalLos","MeeBLos","VierLos","ZesRLos","AchtLos","TijdRLos","NaDrieLos","HalfRLos","ExtraLos"]
p.shock=p.high
function delay(b,x,m,phase,lag,cost){
 if(!phase||!x.dir||x.invalid)return x
 const j=x.i-lag
 function median(k){
 if(b[k-13]?.t!==b[k].t-13*B)return Infinity
 const a=b.slice(k-13,k-1).map(z=>z.h-z.l).sort((a,b)=>a-b)
 return (a[5]+a[6])/2
 }
 const bar=b[j-1],med=median(j),threshold=m.startsWith('D')?Number(m.slice(1,4))/100:2
 let n=0,rr,dir=x.dir
 if(m!=='KlokDalLos'&&bar.h-bar.l>threshold*med&&dir*(bar.c-bar.o)>0){
 n=1
 if(b[j]?.t!==b[j-1].t+B)return {...x,invalid:true}
 if(m==='RustLos')while(n<3&&b[j+n-1].h-b[j+n-1].l>med){
 n++
 if(b[j+n-1]?.t!==bar.t+n*B)return {...x,invalid:true}
 }
 if(dir*(b[j].c-(bar.h+bar.l)/2)<0){
 if(m==='TerugLos')rr=2
 if(m==='HalveLos')dir=0
 }
 }
 const i=x.i+n,t=x.t+n*B
 if(b[i]?.t!==t)return {...x,invalid:true}
 const z=b[i-1],shockSlip=cost==='shock'&&z.h-z.l>2*median(i)?.06:0
 return {...x,i,t,dir,rr,shockSlip}
}
const daily=[],miss=[]
const primary=new Map()
const events=[]
const diag=[]
const zip=require('zlib')
const days=['bron,datum,regel,richting,einde,netto,tijd,eerste,risico1,tweede,risico2,tijd2'],rows=['bron,jaar,regel,kosten,lag,start,fase1,fase2,gat,trades,risico,verlies,netto,extra,oorzaak,dagen,saldo,dagverlies,eersteBlok,vloer,opnieuw,ruimte,minKosten,laatste,blokkades,minimum,kansen,overgeslagen,over1,verliesreeks,winstreeks,bodem1,blok1'],out=[]
for(const [feed,file,top]of [['main','../lab2717/data.csv',2026],['MT4','../lab2727/ticks.csv',2025]]){
 const bars=read(file).filter(x=>x.t>=Date.UTC(2009,0,1)&&x.t<finish)
 const source=require('../lab2882/stem.cjs')(bars,partial?Date.UTC(2026,5,12):finish)
 const recent=source
 recent.forEach((x,i)=>{x.freq=x.t<Date.UTC(2023,0,1)+42*D?5/7:recent.slice(Math.max(0,i-60),i).filter(v=>v.t>=x.t-42*D).length/42})
 require('../lab2882/trend.cjs').add(bars,recent,feed)
 const variants={}
 for(const m of modes){
 variants[m]=recent.map((x,i)=>{
 const use=true
 const v={...x,basis:use?x.basis:x.base}
 if(i>=60){const a=recent.slice(i-60,i).map(z=>z.typical).sort((a,b)=>a-b);v.q60=v.typical<(a[29]+a[30])/2}
 if(partial&&x.t>=Date.UTC(2026,0,1)){
 if(feed==='main')primary.set(x.t,v)
 else{
 const z=primary.get(x.t);assert(z)
 const fields={WisselRLos:['basis'],WisselVLos:['typical','q60'],WisselFLos:['fore'],WisselDLos:['freq'],WisselAllesLos:['basis','typical','q60','fore','freq']}[m]||[]
 if(m==='KlokDalLos')for(const k of ['basis','typical','q60','fore','freq'])if(z[k]!==v[k])console.error('diff',iso(x.t),k,z[k],v[k])
 for(const k of fields)v[k]=z[k]
 }}
 v.sizeRange=v.phaseB=v.typical
 return v
 })
 }
 for(const x of source)assert.equal(bars[x.i].t,x.t)

 for(let y=partial?2026:2023;y<=(partial?2026:top);y++){
 const from=Date.UTC(y,0,1),to=partial?Date.UTC(2026,5,12):Math.min(Date.UTC(y+1,0,1),finish)
 for(const [cost,lag]of [['normal',0],['high',0],['high',1],['extra',0],['shock',0]]){
 for(const m of modes){
 if(cost.startsWith('mix')&&!['VastLos','LaagLos','SamenProjectLos'].includes(m))continue
 p.mode=m==='TweedeLos'?m:'VroegLos'
 p.fixed=/Koers|Middag/.test(m);p.half=/Middag|Los/.test(m);p.conservative=p.fixed||m==='Begroot'
 const raw=variants[m].filter(x=>x.t>=from&&x.t<to)
 if(!lag&&cost==="high")console.error("changed",m,y,feed,raw.filter(x=>x.basis!==x.dir).length)
 p.floor=9250;p.units=1;p.brake=m==='Lrem'
 p.risk=/Deel|Klein/.test(m)?.006:.008;p.fase2=.008
 p.divisor=/^(Een|Ruimte)/.test(m)?Number(m.at(-1)):1
 p.minUnit=m.startsWith('Een')
 p.policy={level:Infinity,kind:'hold',n:24,q:2,second:m==='Gelijk'?.004:.002}
 const a={feed,y,m,cost,lag,pass:0,first:0,gaps:0,blocks:0,bgaps:0,bnet:0,net:0,single:0,missing:0,offered:0,used:0}
 let feeTotal=0,riskTotal=0,num=0,oz=0
 const list=[]
 for(const original of raw){
 if(!['Basis','Duur','Los','HerstelLos'].includes(m)){
 const w=require('../lab2840/tijd.cjs')(bars,original,m)
 function opt(n){
 const i=original.i+n,t=original.t+n*B
 if(n<lag||bars[i]?.t!==t)return {...original,invalid:true}
 assert(t%D<1015*60000)
 return {...original,dir:original.basis,t,i}
 }
 const v=['TweedeLos','KortLos','ZesLos'].includes(m)?require('../lab2882/trend.cjs').act(bars,original,m,opt,w,lag):require("../lab2882/prijs.cjs")(bars,original,"ZestigLos",opt,w,lag)
 if(v.t!==original.t+lag*B)a.used++
 const r=original.basis*(bars[original.i].c-bars[original.i].o)
 list.push({...delay(bars,v,m,0,lag),check:delay(bars,{...opt(1+lag),standaard:true,dir:original.basis},m,0,lag),alternatief:delay(bars,v.alternatief,m,1,lag,cost)})
 continue
 }
 const wait=require('../lab2840/tijd.cjs')(bars,original,m)
 if(wait===-2)continue
 const n=wait+lag
 if(wait<0||bars[original.i+n]?.t!==original.t+n*B){
 a.missing++;list.push({...original,invalid:true});continue
 }
 const x={...original,dir:original.basis,t:original.t+n*B,i:original.i+n}
 assert(x.t%D<1015*60000)
 if(wait)a.used++
 list.push(x)
 }
 for(let i=1;i<list.length;i++)assert(list[i].t>list[i-1].t)
 if(!lag&&cost==='high'&&m==='KortLos'){
 for(const x of list){
 const b=bars[x.i],d=x.dir,rr=x.fore&&x.fore!==d?1:8
 const one=n=>{
 const i=x.i+n,t=x.t+n*B
 if(bars[i]?.t!==t)return null
 const z=require('./test.cjs').trade(bars,{...x,i,t,rr},d,10000,10000,cost)
 return z?.ratio??null
 }
 diag.push([feed,y,Math.sign(d*(b.c-b.o)),d*(bars[x.i+1].o-b.o),one(0),one(1),one(2)])
 }}
  if(!lag&&cost==='high')console.error('telling',feed,y,m,list.length,list.filter(x=>x.actief).length,list.filter(x=>!x.dir).length,list.filter(x=>x.invalid).length)
 p.variant=m
 if(partial&&m==='KlokDalLos'&&cost==='high'&&!lag)console.error('dekking',feed,list.length,list.filter(x=>x.invalid||x.alternatief.invalid).length,iso(list[0].t),iso(list.at(-1).t))
 const cache=new Map()
 const attempt=t=>{
 if(!cache.has(t))cache.set(t,test(bars,list,t,m,cost))
 return cache.get(t)
 }
 const net=q=>q.journal.reduce((v,j)=>v+j.net,0)
 for(let t=from;t+90*D<=to;t+=90*D){
 const q=attempt(t);a.blocks+=+!!q.pass;a.bgaps+=+q.invalid
 if(q.invalid)a.bnet=null
 else if(a.bnet!==null)a.bnet+=net(q)
 }
 a.restarts=[]
 const repeat=1
 let full=0
 for(let delta=0;delta<repeat;delta++){
 a.net=0;full=0
 for(let t=from+delta*D;t<to;){
 p.trace=feed==='main'&&y===2023&&m==='VastLos'&&!lag&&!delta&&iso(t)==='2023-09-28'
 const q=attempt(t)
 p.trace=false
 if(q.invalid){a.net=null;break}
 a.net+=net(q);if(t+90*D<=to)full+=net(q)
 if(feed==='main'&&y===2023&&!lag&&!delta&&['VastLos','LaagLos','SamenProjectLos'].includes(m)){
 console.error('pad',JSON.stringify([m,cost,iso(t),iso(q.first),iso(q.pass),net(q),q.journal.map(j=>[iso(j.time),j.type,j.size,Math.round(j.net*100)/100])]))
 }
 const last=q.journal.at(-1)
 t=(q.pass||q.breach||q.internal)?(last.exitDay+1)*D:t+90*D
 }
 a.restarts.push([a.net,full])
 }
 a.net=a.restarts[0][0]
 if(feed==='main'&&cost==='high'&&!lag){
 let ok=0,count=0,first=0,gaps=0
 for(let t=from;t+90*D<=to;t+=D){
 const q=attempt(t);count++;if(q.invalid){gaps++;continue}
 ok+=+!!q.pass;first+=+!!q.first
 }
 daily.push([m,y,count,first,ok,gaps])
 }
 for(let n=0;n<61;n++){
 const q=attempt(from+Math.round(n*((to-from)/D-90)/60)*D)
 a.pass+=+!!q.pass;a.first+=+!!q.first;a.gaps+=+q.invalid
 let dayBase=10000,extra=0,dayLoss=0,prior=null,cash=10000,peak=0,loss=0,armed=0,raised=0,count=0
 let run=0,bad=0,good=0,lowest=10000
 for(const j of q.journal){
 if(!j.phase){
 run=j.net<0?Math.min(0,run)-1:j.net>0?Math.max(0,run)+1:0
 bad=Math.max(bad,-run);good=Math.max(good,run);lowest=Math.min(lowest,cash+j.net)
 }
 feeTotal+=(p[cost][0]+2*p[cost][1])*j.size+p[cost][2];riskTotal+=j.risk;num++;oz+=j.size
 assert(j.end<q.start+90*D);count++
 
 if(j.extra){
 assert(prior&&!prior.extra&&j.phase===prior.phase&&prior.exitDay===j.exitDay&&prior.end<j.time)
 assert(j.risk+Math.max(prior.risk,-prior.net)<=Math.min(dayBase,10000)*.008+1e-6)
 extra++
 }else dayBase=cash
 dayLoss=Math.max(dayLoss,dayBase-cash-j.lowDay)
 assert(j.risk<=Math.min(10000,cash)*(j.extra?.008:j.phase?p.fase2:p.risk)+1e-6)
 if(y>=2023&&j.loss>.900000001)console.error(feed,m,cost,lag,iso(q.start),iso(j.time),j.type,j.loss)
 prior=j
 peak=Math.max(peak,j.risk*100/cash);cash+=j.net;
 loss=Math.max(loss,j.loss)
 if(j.end===q.first){cash=10000;count=0}
 }
 const without=iso(q.firstBlock)
 const cause=q.invalid?'gat':q.pass?'klaar':q.breach?'grens':q.internal?'stop':q.noSize?'volume':q.days<4?'dagen':'doel'
 if(feed==='main'&&cost==='high'&&!lag&&m==='ZestigLos'){
 const after=q.first?Math.floor(q.first/D)*D+D:q.start
 const left=(q.start+90*D-after)/D
 const signals=list.filter(x=>x.t>=after&&x.t<q.start+90*D).length
 const trades=q.journal.filter(t=>t.phase===Number(!!q.first))
 console.error('fase',JSON.stringify([y,iso(q.start),iso(q.first),iso(q.pass),left,signals,trades.length,cause,q.cash,q.days,!!q.floorBlocked]))
 }
 rows.push([feed,y,m,cost,lag,iso(q.start),iso(q.first),iso(q.pass),+q.invalid,q.journal.length,peak.toFixed(5),loss.toFixed(5),net(q).toFixed(2),extra,cause,q.days,q.cash.toFixed(2),dayLoss.toFixed(2),without,+!!q.floorBlocked,+!!q.resumed,q.noSize?q.blockCash-p.floor:'',q.minCost??'',iso(q.lastBlock),q.blocks||0,q.minimum??10000,q.candidates,q.skips,q.skips1,bad,good,lowest,q.block1??''].join(','))
 }
 if(feed==='main'&&!lag&&cost==='high')console.error('costs',m,y,num,oz/num,feeTotal/riskTotal)
 if(a.omit!==undefined)console.error('zonder',m,cost,a.pass,a.omit)
 if(a.robust!=null)console.error('robust',m,a.robust,a.gapOmit)
 if(feed==='main'&&cost==='high'&&!lag){
 assert(!a.gaps)
 const impacts=new Map()
 for(let n=0;n<61;n++){
 const t=from+Math.round(n*((to-from)/D-90)/60)*D,q=attempt(t)
 for(const j of q.journal.filter(j=>j.phase)){
 const sub=list.map(x=>x.alternatief.t===j.time?{...x,alternatief:{...x.alternatief,dir:0}}:x)
 const z=test(bars,sub,t,m,cost)
 assert.equal(z.first,q.first)
 const day=iso(j.time),v=impacts.get(day)||[0,0,0,0]
 v[0]++;if(z.invalid)v[3]++
 else if(z.pass&&!q.pass)v[1]++
 else if(q.pass&&!z.pass)v[2]++
 impacts.set(day,v)
 }
 }
 let low=a.pass,worst='',gaps=0
 for(const [d,[n,plus,minus,g]] of impacts){
 gaps+=g
 if(!g&&a.pass+plus-minus<low){low=a.pass+plus-minus;worst=d}
 }
 miss.push([m,y,impacts.size,a.pass,low,worst,gaps])
 }
 out.push(a)
 }
 }
 }
}
process.stdout.write(JSON.stringify(out)+'\n'+rows.join('\n')+'\n')



for(const [f,h,data] of [['dagelijks','regel;jaar;starts;fase1;beide;gat',daily],['gemist','regel;jaar;dagen;basis;minimum;datum;gaten',miss]])
 fs.writeFileSync(f+'.csv',h+'\n'+data.map(row=>row.join(';')).join('\n')+'\n')
