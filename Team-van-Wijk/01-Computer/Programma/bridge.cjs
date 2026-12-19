'use strict';
const http=require('node:http');
const fs=require('node:fs/promises');
const path=require('node:path');
const crypto=require('node:crypto');
const {fundedGuard}=require('./funded-guard.cjs');
const {chatgptStudy}=require('./chatgpt-study.cjs');
const {claudeStudy}=require('./claude-study.cjs');
const port=18764, origin='http://127.0.0.1:'+port, key=crypto.randomBytes(32).toString('hex');
const appdata=process.env.APPDATA;
if(!appdata) throw Error('Windows APPDATA is niet beschikbaar.');
const root=path.join(appdata,'MetaQuotes','Terminal','Common','Files','TvW');
const markets='XAUUSD XAGUSD EURUSD GBPUSD USDJPY AUDUSD NZDUSD USDCAD USDCHF EURGBP EURJPY GBPJPY EURCHF AUDJPY BTCUSD ETHUSD US30 NAS100 US500 GER40 UK100 USOIL'.split(' ');
const frames=['M5','M15','H1','H4','D1'];
const files={
  '/':['Team-van-Wijk.html','text/html; charset=utf-8'],
  '/goudtest':['goudtest.html','text/html; charset=utf-8'],
  '/Team-van-Wijk.html':['Team-van-Wijk.html','text/html; charset=utf-8'],
  '/TeamVanWijk.mq5':['../TeamVanWijk.mq5','text/plain; charset=utf-8'],
  '/manifest.webmanifest':['manifest.webmanifest','application/manifest+json'],
  '/icon.svg':['icon.svg','image/svg+xml']
};
const recent=new Map(), upstream=new Map(), queued=new Map();
const reasonCache=new Map();
const closeRequests=new Map();
let active=null, mutation=Promise.resolve();
const eva=fundedGuard({status,portfolioSnapshot,optionalRead,writeAtomic});
const chatgpt=chatgptStudy({origin,home:process.env.LOCALAPPDATA||appdata});
const claude=claudeStudy({home:process.env.LOCALAPPDATA||appdata});
const tickerId=/^[a-f0-9]{32}$/;
const kPath=(...a)=>path.join(root,...a);
async function optionalRead(...parts){
  try{return await fs.readFile(kPath(...parts),'utf8');}
  catch(e){
    if(e.code==='ENOENT')return '';
    if(parts[0]!=='funded-profiles'&&(e.code==='EBUSY'||e.code==='EPERM'))return '';
    throw e;
  }
}
async function writeAtomic(dir,file,data){
  const tmp=kPath(dir,file+'.'+crypto.randomBytes(6).toString('hex')+'.tmp');
  await fs.mkdir(kPath(dir),{recursive:true});
  await fs.writeFile(tmp,data,{flag:'wx'});
  try{await fs.rename(tmp,kPath(dir,file));}
  finally{await fs.rm(tmp,{force:true});}
}
function readBars(text){
  const bars={};
  for(const line of text.trim().split(/\r?\n/)){
    const [frame,t,o,h,l,c,v]=line.split(';');
    if(!frames.includes(frame)||!(+t>0))continue;
    (bars[frame]??=[]).push({t:+t*1000,o:+o,h:+h,l:+l,c:+c,...(v!==undefined&&v!==''&&Number.isFinite(+v)&&+v>=0?{v:+v}:{})});
  }
  return bars;
}
const runId=/^218--?\d{1,20}-\d{1,20}-\d{1,20}-\d{1,20}$/;
async function status(withBars=true){
  const raw=await optionalRead('status.txt');
  const [header,...lines]=raw.trim().split(/\r?\n/);
  const [version,time,account,mode,equity,currency,connected,allowed,allowLive,open,pending,dayPnl,broker,maxRisk,dailyLimit,accountServer,binding,dayStartRaw]=header.split(';');
  // EA 2.19 en nieuwer sturen het dagresultaat inclusief open verlies en het saldo bij dagstart mee. Oudere EA: vermogen als referentie.
  const dayStart=Number.isFinite(+dayStartRaw)&&+dayStartRaw>0?+dayStartRaw:+equity;
  const hasDayLossSetting=typeof dailyLimit==='string'&&dailyLimit.trim()!==''&&Number.isFinite(+dailyLimit)&&+dailyLimit>=0&&+dailyLimit<=100;
  const dayLossLimitPct=hasDayLossSetting?+dailyLimit:3;
  const valid=version==='2.0'&&Date.now()-Number(time)*1000<12000&&Number(time)*1000<=Date.now()+5000;
  const demo=mode==='demo';
  const missingServer=valid&&!accountServer?.trim();
  const incompatible=valid&&(!runId.test(binding)||!/^\d{1,20}$/.test(account)||!['demo','live'].includes(mode));
  const readOnly=!valid&&withBars&&(await tests({action:'list'})).accounts.length>0;
  const ready=valid&&!missingServer&&!incompatible&&connected==='1'&&allowed==='1'&&(demo||allowLive==='1')&&+equity>0;
  const reason=ready?''
    :readOnly?'MT5 geeft gegevens door voor backtests. De verbinding voor orders is niet actief.'
    :!valid?'Geen recente handelsgegevens. Controleer in MT5 bij Experts of TeamVanWijk verbonden is.'
    :missingServer?'De servernaam ontbreekt in de MT5-gegevens. Controleer of de oude TvW_Bridge nog draait.'
    :incompatible?'Deze koppeling ondersteunt geen automatische rekeningherkenning. Gebruik TeamVanWijk 2.20.'
    :connected!=='1'?'MT5 niet verbonden met de broker'
    :allowed!=='1'?'Rekening herkend. Algo Trading staat uit of handelsrechten ontbreken.'
    :!demo&&allowLive!=='1'?'Rekening herkend. AllowLive staat uit in de EA.'
    :'Geen bruikbare accountwaarde';
  const quotes={},positions=[],openIds=[],closed=[];
  if(valid)for(const line of lines){
    const [type,m,bid,ask,digits,contract,at]=line.split(';');
    if(type==='P'){positions.push(m);if(bid)openIds.push(bid);}
    if(type==='C')closed.push({position:m,pnl:+bid});
    if(type==='Q'&&markets.includes(m)&&+bid>0&&+ask>=+bid&&+at>0&&+digits>=0&&+digits<=12){
      quotes[m]={bid:+bid,ask:+ask,time:+at*1000,digits:+digits,contract:+contract,bars:{}};
    }
  }
  if(withBars)await Promise.all(Object.entries(quotes).map(async([m,q])=>{q.bars=readBars(await optionalRead('candles',m+'.txt'));}));
  return {version,at:+time*1000,ready,reason,missingServer,incompatible,readOnly,binding:valid&&!incompatible?binding:null,account,accountServer,demo,connected:valid&&connected==='1',algo:valid&&allowed==='1',allowLive:valid&&allowLive==='1',equity:+equity,currency,broker,open:open?.trim()?+open:NaN,pending:pending?.trim()?+pending:NaN,positions,openIds,closed,dayPnl:+dayPnl,dayStart,maxRisk:+maxRisk,dayLossLimitPct,hasDayLossSetting,quotes};
}
function parsePortfolio(raw,historyRaw,now=Date.now()){
  const [header="",...rows]=raw.trim().split(/\r?\n/);
  const [version,time,account,currency,balance,equity,connected,features,mode,binding]=header.split(';');
  if(version!=='1'||!/^\d+$/.test(account)||!/^[A-Z0-9]{2,12}$/i.test(currency)||
     !Number.isFinite(+balance)||!Number.isFinite(+equity)||!(+time>0))return null;
  const estimate=value=>value!==undefined&&value.trim()!==''&&Number.isFinite(+value)?+value:null;
  const positions=rows.map(line=>{
    const [type,id,ticket,market,side,volume,opened,entry,price,sl,tp,pnl,swap,comment,slMoney,tpMoney]=line.split(';');
    return type==='P'&&/^\d+$/.test(id)&&['LONG','SHORT'].includes(side)?{id,ticket,market,side,volume:+volume,opened:+opened*1000,
      entry:+entry,price:+price,sl:+sl,tp:+tp,pnl:+pnl,swap:+swap,comment,slMoney:estimate(slMoney),tpMoney:estimate(tpMoney)}:null;
  }).filter(Boolean);
  const liveBars=Object.create(null);
  for(const row of rows){
    const [type,market,...bar]=row.split(';');
    if(type==='B'&&positions.some(p=>p.market===market)){
      Object.assign(liveBars[market]??=Object.create(null),readBars(bar.join(';')));
    }
  }
  const [closedHeader="",...closedRows]=historyRaw.trim().split(/\r?\n/);
  const [historyVersion,historyTime,historyAccount]=closedHeader.split(';');
  const closed=historyVersion==='1'&&historyAccount===account?closedRows.map(line=>{
    const [type,id,ticket,market,side,volume,opened,closedAt,entry,exit,pnl,comment,exitReason]=line.split(';');
    return type==='C'&&/^\d+$/.test(id)&&['LONG','SHORT'].includes(side)?{id,ticket,market,side,volume:+volume,opened:+opened*1000,
      closed:+closedAt*1000,entry:+entry,exit:+exit,pnl:+pnl,comment,exitReason}:null;
  }).filter(Boolean).filter(x=>!positions.some(y=>y.id===x.id)).sort((a,b)=>b.closed-a.closed).slice(0,25):[];
  return {account,currency,balance:+balance,equity:+equity,at:+time*1000,live:connected==='1'&&now-time*1000<6000&&time*1000-now<3000,canClose:features==='close1'&&['demo','live'].includes(mode)&&runId.test(binding),mode,binding,
    positions,closed,liveBars,historyAt:historyAccount===account?+historyTime*1000:null};
}
async function reasonDocument(dir,file){
  const cacheKey=dir+'/'+file, hit=reasonCache.get(cacheKey);
  if(hit&&Date.now()-hit.at<(hit.value?30000:3000))return hit.value;
  const raw=await optionalRead(dir,file);
  let value=null;
  try { if(raw)value=JSON.parse(raw); } catch {}
  if(reasonCache.size>=500)reasonCache.clear();
  reasonCache.set(cacheKey,{at:Date.now(),value});
  return value;
}
async function enrichPosition(account,position) {
  const link=await reasonDocument('trade-links',account+'-'+position.id+'.json');
  const reference=position.comment?.match(/^TvW ([a-z0-9]{12})(?:\W|$)/i)?.[1]||'';
  const prefix=typeof link?.prefix==='string'&&/^[a-f0-9]{12}$/.test(link.prefix)?link.prefix:
    /^[a-f0-9]{12}$/.test(reference)?reference:'';
  const order=prefix?await reasonDocument('trade-reasons',account+'-'+prefix+'.json'):null;
  const note=await reasonDocument('trade-notes',account+'-'+position.id+'.json');
  return {...position,reason:order?.reason||'',brokerComment:reference?'':position.comment||'',orderReference:reference||prefix,
    strategy:order?.strategy||'',trigger:order?.trigger||'',origin:order?.origin||'',plan:order?.plan||null,audit:order?.audit||null,note:note?.note||''};
}
async function portfolio(){
  const snapshot=await portfolioSnapshot();
  if(!snapshot)return {live:false,reason:"Geen rekeningoverzicht ontvangen. Controleer TeamVanWijk 2.20 en de instelling AlleenMeekijken in MT5."};
  [snapshot.positions,snapshot.closed]=await Promise.all([snapshot.positions,snapshot.closed].map(items=>Promise.all(items.map(item=>enrichPosition(snapshot.account,item)))));
  return snapshot;
}
async function portfolioSnapshot(){
  const [raw,history]=await Promise.all([optionalRead('portfolio.txt'),optionalRead('trade-history.txt')]);
  return parsePortfolio(raw,history);
}
async function positionChart(market,frame){
  if(typeof market!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_.+\-]{0,49}$/.test(market)||!frames.includes(frame))throw Error('Ongeldige markt of periode.');
  const snapshot=await portfolioSnapshot();
  if(!snapshot?.positions.some(p=>p.market===market))throw Error('Er staat geen open positie op deze markt.');
  const bars=readBars(await optionalRead('candles',market+'.txt'))[frame]||[];
  return {market,frame,bars,sampledAt:snapshot.at};
}
const mt5Number=value=>typeof value==='string'&&/^\d{1,20}$/.test(value);
async function fileExists(...parts){
  try {return (await fs.stat(kPath(...parts))).isFile();}
  catch(e){if(e.code==='ENOENT')return false;throw e;}
}
async function closePosition(o){
  if(o.confirmed!==true||!mt5Number(o.id)||!mt5Number(o.account)||!mt5Number(o.ticket)||
     typeof o.market!=='string'||!o.market||o.market.length>100||/[;\r\n]/.test(o.market)||
     !['LONG','SHORT'].includes(o.side)||!Number.isFinite(o.volume)||o.volume<=0||
     !['demo','live'].includes(o.mode))throw Error('Bevestig het sluiten van de positie.');
  const [snapshot,t]=await Promise.all([portfolioSnapshot(),status(false)]);
  if(!snapshot?.live||!t.connected||!t.algo)throw Error('MT5 is offline of Algo Trading staat uit.');
  if(!snapshot.canClose)throw Error('Sluiten is hier niet beschikbaar. Controleer TeamVanWijk 2.20 in MT5.');
  if(!t.binding||t.missingServer||o.binding!==t.binding||snapshot.binding!==t.binding||snapshot.account!==o.account||t.account!==o.account||snapshot.mode!==o.mode||(t.demo?'demo':'live')!==o.mode)throw Error('De actieve MT5-rekening is gewijzigd.');
  if(!t.demo&&(!t.allowLive||o.confirmLive!==true))throw Error('Bevestig sluiten op een live-rekening en controleer AllowLive in MT5.');
  const position=snapshot.positions.find(p=>p.id===o.id);
  if(!position||position.ticket!==o.ticket||position.market!==o.market||position.side!==o.side||position.volume!==o.volume)
    throw Error('De positie is gewijzigd. Open de bevestiging opnieuw.');
  const file=o.account+'-'+o.id+'.close';
  if([...closeRequests.values()].some(x=>x.file===file)||await fileExists('close-orders',file)||await fileExists('close-claimed',file))
    throw Error('Er staat al een sluitverzoek voor deze positie. Controleer de status in MT5.');
  const now=Date.now(), expires=now+20000, requestId=crypto.randomBytes(16).toString('hex');
  const volume=position.volume.toFixed(8);
  const text=[requestId,Math.floor(now/1000),Math.floor(expires/1000),o.account,o.id,o.ticket,o.market,o.side,volume,o.mode,t.binding].join(';');
  await writeAtomic('close-orders',file,text);
  closeRequests.set(requestId,{file,expires});
  return {id:requestId,state:'queued'};
}
// Stop strakker zetten (EA 2.20). Alleen voor een eigen open positie, alleen strakker, en alleen tijdens een actieve handelssessie.
const modifyRequests=new Map();
async function modifyStop(o){
  if(!mt5Number(o.id)||!mt5Number(o.account)||!mt5Number(o.ticket)||typeof o.market!=='string'||!markets.includes(o.market)||
     !['LONG','SHORT'].includes(o.side)||typeof o.sl!=='number'||!Number.isFinite(o.sl)||o.sl<=0||!['demo','live'].includes(o.mode)||typeof o.sessionId!=='string')
    throw Error('Ongeldig stopverzoek.');
  if(!active||active.id!==o.sessionId||active.end<=Date.now())throw Error('Stop verplaatsen kan alleen tijdens een actieve handelssessie.');
  const [snapshot,t]=await Promise.all([portfolioSnapshot(),status(false)]);
  if(!snapshot?.live||!t.connected||!t.algo)throw Error('MT5 is offline of Algo Trading staat uit.');
  if(!t.binding||o.binding!==t.binding||snapshot.binding!==t.binding||snapshot.account!==o.account||t.account!==o.account||String(active.account)!==String(t.account)||(t.demo?'demo':'live')!==o.mode)
    throw Error('De actieve MT5-rekening is gewijzigd.');
  if(!t.demo&&!t.allowLive)throw Error('AllowLive staat uit in MT5.');
  const position=snapshot.positions.find(p=>p.id===o.id);
  if(!position||position.ticket!==o.ticket||position.market!==o.market||position.side!==o.side)throw Error('De positie is gewijzigd.');
  const long=o.side==='LONG';
  if(position.sl>0&&(long?o.sl<=position.sl:o.sl>=position.sl))throw Error('Alleen een strakkere stop is toegestaan.');
  if(long?o.sl>=position.price:o.sl<=position.price)throw Error('De nieuwe stop ligt voorbij de huidige koers.');
  const file=o.account+'-'+o.id+'.mod';
  if([...modifyRequests.values()].some(x=>x.file===file&&x.expires>Date.now())||await fileExists('modify-orders',file))throw Error('Er loopt al een stopverzoek voor deze positie.');
  const now=Date.now(), expires=now+20000, requestId=crypto.randomBytes(16).toString('hex');
  const text=[requestId,Math.floor(now/1000),Math.floor(expires/1000),o.account,o.id,o.ticket,o.market,o.side,String(o.sl),o.mode,t.binding].join(';');
  await writeAtomic('modify-orders',file,text);
  modifyRequests.set(requestId,{file,expires});
  return {id:requestId,state:'queued'};
}
async function modifyResult(id){
  const reply=await optionalRead('modify-results',id+'.res');
  if(reply){
    modifyRequests.delete(id);
    const [state,detail,position]=reply.trim().split(';');
    return {state,detail,position};
  }
  const pending=modifyRequests.get(id);
  if(!pending)return {state:'unknown',detail:'Geen bevestiging. Controleer de stop in MT5.'};
  if(pending.expires>Date.now())return {state:'queued'};
  try {await fs.unlink(kPath('modify-orders',pending.file));}catch(e){if(e.code!=='ENOENT')throw e;}
  modifyRequests.delete(id);
  return {state:'expired',detail:'MT5 heeft het stopverzoek niet op tijd opgepakt. Controleer of TeamVanWijk 2.20 draait.'};
}
async function closeResult(id){
  const reply=await optionalRead('close-results',id+'.res');
  if(reply){
    closeRequests.delete(id);
    const [state,detail,position]=reply.trim().split(';');
    return {state,detail,position};
  }
  const pending=closeRequests.get(id);
  if(!pending)return {state:'unknown',detail:'Geen definitieve bevestiging. Controleer de positie in MT5.'};
  if(pending.expires>Date.now())return {state:'queued'};
  try {await fs.unlink(kPath('close-orders',pending.file));closeRequests.delete(id);return {state:'expired',detail:'MT5 heeft het sluitverzoek niet op tijd opgepakt.'};}
  catch(e){if(e.code!=='ENOENT')throw e;}
  closeRequests.delete(id);
  return {state:'unknown',detail:'Geen definitieve bevestiging. Controleer de positie in MT5.'};
}
async function positionNote(body) {
  if(!/^\d+$/.test(body.account)||!/^\d+$/.test(body.id)||typeof body.note!=='string'||body.note.length>1200)throw Error('Ongeldige positie of notitie.');
  const snapshot=await portfolio();
  if(!snapshot.live||snapshot.account!==body.account||![...snapshot.positions,...snapshot.closed].some(x=>x.id===body.id))throw Error('Positie ontbreekt op de actieve MT5-rekening.');
  const file=body.account+'-'+body.id+'.json';
  await writeAtomic('trade-notes',file,JSON.stringify({note:body.note.trim(),at:Date.now()}));
  reasonCache.delete('trade-notes/'+file);
  return {saved:true};
}
function send(res,code,value,type='application/json; charset=utf-8'){
  const body=type.startsWith('application/json')?JSON.stringify(value):value;
  res.writeHead(code,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cross-Origin-Resource-Policy':'same-origin','Content-Security-Policy':"frame-ancestors 'none'; base-uri 'none'; object-src 'none'"});
  res.end(body);
}
async function input(req){
  if(req.headers.origin!==origin||req.headers['x-tvw-key']!==key||!/^application\/json\b/.test(req.headers['content-type']||''))throw Error('Open het kantoor op '+origin+'.');
  let text='';
  for await(const part of req){text+=part;if(text.length>48000)throw Error('Ongeldig verzoek.');}
  return JSON.parse(text);
}
async function remote(url,ttl){
  const hit=upstream.get(url);
  if(hit&&Date.now()-hit.at<ttl)return hit.promise;
  const promise=fetch(url,{signal:AbortSignal.timeout(9000),redirect:'error'}).then(async r=>{
    if(!r.ok)throw Error('Databron HTTP '+r.status);
    const text=await r.text();
    if(text.length>2e6)throw Error('Bronantwoord te groot');
    return JSON.parse(text);
  }).catch(e=>{upstream.delete(url);throw e;});
  upstream.set(url,{at:Date.now(),promise});
  return promise;
}
async function result(id){
  const raw=await optionalRead('results',id+'.res');
  if(raw){
    const [state,detail,position]=raw.trim().split(';');
    const out={state,detail,position};queued.delete(id);return out;
  }
  const order=queued.get(id);
  if(order?.expires<Date.now()){
    try {await fs.unlink(kPath('orders',id+'.ord'));queued.delete(id);return {state:'expired',detail:'Order verlopen.'};}
    catch(e){if(e.code!=='ENOENT')throw e;}
  }
  const claimed=await fs.stat(kPath('claimed',id+'.ord')).then(()=>true,()=>false);
  if(claimed&&(!order||order.expires<Date.now()))return {state:'unknown',detail:'Door EA opgepakt. Controleer MT5 voor je opnieuw plaatst.'};
  return order||claimed?{state:'queued'}:{state:'expired',detail:'Order ontbreekt of is geannuleerd.'};
}
function cleanDrawing(drawing,at,levels){
  if(!drawing||typeof drawing!=='object')return null;
  const intervals={M15:900000,H1:3600000,H4:14400000,D1:86400000};
  const positive=x=>Number.isFinite(x)&&x>0;
  const frames={};
  for(const [frame,duration] of Object.entries(intervals)){
    const raw=drawing.frames?.[frame];
    if(!Array.isArray(raw))continue;
    const rows=raw.slice(-80).filter(b=>Array.isArray(b)&&b.length===5&&b.every(positive)&&
      b[0]+duration<=at&&b[2]>=Math.max(b[1],b[4])&&b[3]<=Math.min(b[1],b[4]));
    if(rows.length)frames[frame]=[...new Map(rows.map(b=>[b[0],b])).values()].sort((a,b)=>a[0]-b[0]);
  }
  if(!Object.keys(frames).length)return null;
  const annotations=(Array.isArray(drawing.annotations)?drawing.annotations:[]).slice(0,20).flatMap(a=>{
    if(!a||!Object.hasOwn(frames,a.frame)||typeof a.label!=='string'||!a.label.trim()||
       !['zone','level','mark'].includes(a.kind)||(a.t!==undefined&&(!positive(a.t)||a.t>at)))return [];
    const mark={frame:a.frame,kind:a.kind,label:a.label.trim().slice(0,72),t:a.t};
    if(a.kind==='zone')return positive(a.low)&&positive(a.high)&&a.low<a.high?[{...mark,low:a.low,high:a.high}]:[];
    return positive(a.price)?[{...mark,price:a.price}]:[];
  });
  return {frames,annotations,levels};
}
async function submit(o){
  const now=Date.now(), fields=['at','expires','reference','entry','sl','tp','risk'];
  if(!tickerId.test(o.id)||!fields.every(f=>typeof o[f]==='number'&&Number.isFinite(o[f])&&o[f]>0)||!markets.includes(String(o.market).replace('/',''))||!['LONG','SHORT'].includes(o.side)||!['market','entry'].includes(o.mode)||!['handmatig','opdracht','live'].includes(o.source))throw Error('Ongeldige order.');
  if(o.at>now+1000||now-o.at>10000||o.expires<=now||o.expires>now+600000||now-o.reference>=900000||o.reference>now+60000)throw Error('Order of koers verlopen.');
  if(o.risk>2||o.risk<.01)throw Error('Risico buiten de bruggrenzen.');
  if(o.side==='LONG'?!(o.sl<o.entry&&o.entry<o.tp):!(o.tp<o.entry&&o.entry<o.sl))throw Error('Stop en doel zijn ongeldig.');
  const clean=(value,max)=>typeof value==='string'?value.trim().slice(0,max):'';
  const reason=clean(o.reason,1200), strategy=clean(o.strategy,180), trigger=clean(o.trigger,600);
  const raw=o.audit;
  const conditions=Array.isArray(raw?.conditions)?raw.conditions.slice(0,8).map(x=>clean(x,360)).filter(Boolean):[];
  if(!reason||!strategy||!trigger||!raw||!['rules','claude'].includes(raw.mode)||raw.direction!==o.side||raw.market!==o.market||
     !Number.isFinite(raw.decidedAt)||raw.decidedAt<o.reference-60000||raw.decidedAt>o.at+1000||raw.quoteAt!==o.reference||
     !clean(raw.quoteSource,120)||conditions.length<4)throw Error('Order geweigerd: de openingsanalyse is incompleet.');
  const team=Array.isArray(raw.team)?raw.team.slice(0,4).map(x=>({name:clean(x?.name,50),reason:clean(x?.reason,400)})).filter(x=>x.name&&x.reason):[];
  const knowledge=Array.isArray(raw.knowledge)?raw.knowledge.slice(0,4).map(x=>({title:clean(x?.title,180),kind:clean(x?.kind,50),url:clean(x?.url,480),application:clean(x?.application,280)})).filter(x=>x.title&&x.application):[];
  if(raw.mode==='claude'&&(!team.some(x=>x.name==='Amira')||!team.some(x=>x.name==='Finn')))throw Error('Order geweigerd: de teambeoordeling is incompleet.');
  const drawing=cleanDrawing(raw.drawing,raw.decidedAt,{entry:o.entry,stop:o.sl,target:o.tp});
  if(strategy==='SMC: D1-zone + H4-breuk + M15-sweep'&&
     (!drawing||!['D1','H4','M15'].every(f=>drawing.frames[f]?.length&&drawing.annotations.some(a=>a.frame===f))))
    throw Error('Order geweigerd: de tekeningen voor de D1-zone-tactiek ontbreken.');
  const audit={mode:raw.mode,decidedAt:raw.decidedAt,quoteAt:raw.quoteAt,quoteSource:clean(raw.quoteSource,120),direction:raw.direction,market:raw.market,conditions,team:raw.mode==='claude'?team:[],knowledge:raw.mode==='claude'?knowledge:[],drawing};
  const t=await status(false), market=String(o.market).replace('/','');
  if(o.ref&&(t.accountServer!==o.expectedServer||t.demo!==o.wasDemo||t.broker!==o.wasBroker))throw Error('Rekening gewijzigd.');
  if(!t.ready||o.binding!==t.binding||String(o.account)!==String(t.account))throw Error('MT5-account is gewijzigd of offline.');
  if(o.source==='opdracht'&&!t.demo)throw Error('Gebruik bevestiging bij een live-account.');
  if(o.risk>t.maxRisk)throw Error('Account-risicolimiet bereikt.');
  if(t.dayLossLimitPct>0&&t.dayPnl-t.equity*o.risk/100<-t.dayStart*t.dayLossLimitPct/100)
    throw Error('Dagverlieslimiet: het dagresultaat plus het risico van deze trade raakt '+t.dayLossLimitPct+'%. Aanpassen kan in MT5 bij TeamVanWijk → Inputs → DayLossLimitPct.');
  const q=t.quotes[market];
  if(!q||now-q.time>90000||q.time>now+5000)throw Error('Actuele MT5-tick ontbreekt.');
  if(!await checkNews(market,now))throw Error('Nieuwsvenster actief of agenda ontbreekt.');
  if(o.source==='live'){
    if(!active||o.binding!==active.binding||o.sessionId!==active.id||active.end<=now||String(active.account)!==String(t.account))throw Error('Live-sessie ontbreekt of is verlopen.');
    const sessionOrders=[...active.orders], states=await Promise.all(sessionOrders.map(x=>result(x.id)));
    const taken=states.filter(x=>['accepted','queued','unknown'].includes(x.state));
    if(taken.length>=active.total||t.open+t.pending+states.filter(x=>x.state==='queued').length>=active.open)throw Error('Orderlimiet van de sessie bereikt.');
    if(now-active.last<active.cooldown*60000)throw Error('Pauze na vorige order.');
    // Geteste dag- en uurtactieken controleren in het kantoor zelf per tactiek (een uur-trade mag naast de dag-trend lopen). Goud niet: dat blijft één order per markt per sessie.
    const ownCheck=['Portefeuille: goud + crypto-trend + index-dip','Crypto-uur-uitbraak: 96-uurs hoog BTC/ETH','Crypto-trend: 20-daagse uitbraak BTC/ETH','Index-dip: RSI2 boven 200-daags US500/NAS100'].includes(strategy)&&['BTCUSD','ETHUSD','US500','NAS100'].includes(market);
    if(!active.repeat&&!ownCheck&&(t.positions.includes(market)||sessionOrders.some((x,i)=>x.market===market&&['accepted','queued','unknown'].includes(states[i].state))))throw Error('Een order voor deze markt bestaat al in de sessie.');
    const positions=new Set(taken.map(x=>x.position).filter(Boolean).map(String));
    if(t.closed.filter(x=>positions.has(String(x.position))&&x.pnl<0).length>=active.losses)throw Error('Verlieslimiet van de sessie bereikt.');
  }
  if(recent.has(o.id)||[...queued.values()].some(x=>x.market===market)||[...recent.values()].some(x=>x.market===market&&now-x.at<15000))throw Error('Er staat al een recente order voor deze markt.');
  const selection=o.source==='live'?active.pick:null;
  if(selection){
    if(o.market!==selection.market||o.strategy!==selection.name||o.risk>selection.risk||o.risk>.9||o.mode!=='market')
      throw Error('Order wijkt af van de geteste strategie, markt of risicogrens.');
    if(Math.floor(active.last/900000)===Math.floor(now/900000))throw Error('Eén instap per kwartier voor deze testkeuze.');
  }
  const guardOrder={...o,funded:!!selection,program:selection?.program,capital:selection?.capital};
  const busy=[...queued.values(),...closeRequests.values()].some(x=>x.expires>Date.now());
  await eva.checkOrder(t,guardOrder,{busy});
  let deadline=Math.min(o.expires,now+120000, o.source==='live'?active.end:Infinity);
  deadline=await eva.reserve(t,guardOrder,deadline);
  const value=[o.id,Math.floor(now/1000),Math.floor(deadline/1000),t.account,market,o.side,o.mode,o.entry,o.sl,o.tp,o.risk,o.source,t.binding].join(';');
  const item={id:o.id,market,at:now,expires:deadline};
  const reasonFile=t.account+'-'+o.id.slice(0,12)+'.json';
  const plan={entry:o.entry,stop:o.sl,target:o.tp,risk:o.risk};
  await writeAtomic('trade-reasons',reasonFile,JSON.stringify({reason,strategy,trigger,plan,audit,origin:o.source,at:now}));
  reasonCache.delete('trade-reasons/'+reasonFile);
  await writeAtomic('orders',o.id+'.ord',value);
  queued.set(o.id,item);recent.set(o.id,item);
  if(o.source==='live'){active.orders.push(item);active.last=now;}
  return {id:o.id,state:'queued'};
}
function relevant(m){
  if(m==='GER40')return ['EUR'];if(m==='UK100')return ['GBP'];if(m==='USOIL')return ['USD','ALL'];
  return markets.slice(2,14).includes(m)?[m.slice(0,3),m.slice(3)]:['USD'];
}
const calendarUrl='https://nfs.faireconomy.media/ff_calendar_thisweek.json';
let alphaDay='', alphaCount=0, alphaLast=0, alphaChain=Promise.resolve();
const alphaMemo=new Map();
function alphaQuote(market){
  if(!process.env.TVW_ALPHA_KEY)throw Error('Alpha Vantage is niet verbonden.');
  const previous=alphaMemo.get(market);
  if(previous&&Date.now()-previous.at<600000)return previous.value;
  const task=alphaChain.then(async()=>{
    const now=Date.now(), day=new Date(now).toISOString().slice(0,10);
    if(day!==alphaDay){alphaDay=day;alphaCount=0;}
    if(alphaCount>=7)throw Error('De dagelijkse limiet van het kantoor is bereikt.');
    await new Promise(resolve=>setTimeout(resolve,Math.max(0,1300-(now-alphaLast))));
    alphaCount++;alphaLast=Date.now();
    const query=new URLSearchParams({function:'CURRENCY_EXCHANGE_RATE',from_currency:market.slice(0,3),to_currency:market.slice(3),apikey:process.env.TVW_ALPHA_KEY});
    const data=await remote('https://www.alphavantage.co/query?'+query,600000);
    const r=data['Realtime Currency Exchange Rate'];
    if(!r||r['7. Time Zone']!=='UTC')throw Error('Alpha Vantage leverde geen tijdgestempelde koers.');
    const value={bid:+r['8. Bid Price'],ask:+r['9. Ask Price'],time:Date.parse(r['6. Last Refreshed'].replace(' ','T')+'Z'),source:'Alpha Vantage · indicatief',broker:false,bars:{}};
    alphaMemo.set(market,{at:Date.now(),value});return value;
  });
  alphaChain=task.catch(()=>{});
  return task;
}
async function checkNews(market,now){
  try{
    const news=await remote(calendarUrl,10800000);
    return Array.isArray(news)&&news.length>0&&!news.some(e=>e.impact==='High'&&relevant(market).includes(e.country)&&Date.parse(e.date)>=now-900000&&Date.parse(e.date)<=now+1800000);
  }catch{return false;}
}
async function session(o,t) {
  const bounded=(x,low,high)=>typeof x==='number'&&x>=low&&x<=high;
  if(!t.ready||t.binding!==o.binding||String(t.account)!==String(o.account)||!tickerId.test(o.id)||!bounded(o.end,Date.now(),Date.now()+86400000)||!bounded(o.total,1,50)||!bounded(o.open,1,10)||!bounded(o.cooldown,0,120)||!bounded(o.losses,1,20))throw Error('De sessie of accountgegevens zijn ongeldig.');
  if(active&&active.end>Date.now())throw Error('Er loopt al een automatische sessie.');
  if(tests.running())throw Error('Wacht tot de backtest klaar is.');
  let pick=null;
  if(o.pick){
    if(o.pick.example)throw Error('Het goudvoorbeeld is alleen voor signalen. Gebruik eerst je eigen MT5-koersen.');
    pick=tests.pick(t);
    if(pick.id!==o.pick.id||o.open!==1||o.markets?.length!==1||o.markets[0]!==pick.market||o.strategies?.length!==1||o.strategies[0]!==pick.name)
      throw Error('Neem je meest recente testkeuze opnieuw over.');
    const guard=await eva.current();
    if(!guard.connected||!guard.enabled||guard.account!==t.account||guard.message)
      throw Error(guard.message||'Activeer en controleer eerst de funded-bewaking voor deze MT5-rekening.');
    if((pick.program==='ftmo-2'||guard.program==='ftmo-2')&&(guard.program!==pick.program||guard.capital!==pick.capital))
      throw Error('Kies in Funded voor FTMO 2-Step en controleer het startkapitaal. Vernieuw de grensmeting.');
  }
  return {id:o.id,account:t.account,binding:t.binding,pick,end:o.end,total:o.total,open:o.open,cooldown:o.cooldown,repeat:o.repeat===true,losses:o.losses,orders:[],last:0};
}
async function cancel(id){
  if(!tickerId.test(id))throw Error('Ongeldig ordernummer.');
  try {await fs.unlink(kPath('orders',id+'.ord'));queued.delete(id);return true;}
  catch(e){if(e.code==='ENOENT')throw Error('Order al opgepakt of verdwenen. Controleer MT5.');throw e;}
}
const inbox=path.join(process.env.LOCALAPPDATA||appdata,'TeamMobile','voorstel.json')
async function draft(){
 let d
 try{d=JSON.parse(await fs.readFile(inbox,'utf8'))}catch(e){if(e.code==='ENOENT')return null;throw e}
 if(!Number.isFinite(d.until)||d.until<=Date.now()||d.until>Date.now()+300000)return null
 return d
}
async function handleDraft(o,discard){
 const d=await draft()
 if(!d||!d.ref||d.ref!==o.ref)throw Error('Voorstel verlopen of al verwerkt.')
 if(!discard){
  const t=await status(false)
  if(!d.server||t.binding!==o.binding||t.accountServer!==d.server||!t.ready||t.account!==d.account||t.demo!==o.wasDemo||t.broker!==o.wasBroker||o.account!==d.account||
     o.source!=='handmatig'||o.market!==d.market||o.side!==({BUY:'LONG',SELL:'SHORT'})[d.side]||
     o.pcChecked!==true||(!t.demo&&o.pcReal!==true))throw Error('Controleer de rekening, richting en bevestiging opnieuw.')
 }
 // Claim before queueing. Never retry a submission with uncertain outcome.
 const claimed=inbox+'.'+crypto.randomUUID()
 await fs.rename(inbox,claimed)
 try{
  const c=JSON.parse(await fs.readFile(claimed,'utf8'))
  if(c.ref!==d.ref||c.until<=Date.now())throw Error('Voorstel gewijzigd of verlopen.')
  if(discard)return {discarded:true}
  return await submit({...o,expectedServer:d.server,id:crypto.randomBytes(16).toString('hex'),expires:Math.min(o.expires,c.until)})
 }finally{await fs.unlink(claimed).catch(()=>{})}
}
const proof=require('./proef.cjs').create({status,optionalRead,readBars,writeAtomic})
const tests=require('./tests.cjs')(path.dirname(root))
const testKey=crypto.randomBytes(32).toString('hex')
const server=http.createServer(async(req,res)=>{
  try{
    if(req.headers.host!=='127.0.0.1:'+port)return send(res,403,{error:'Gebruik '+origin});
    const u=new URL(req.url,origin), route=u.pathname;
    if(req.method==='GET'&&route==='/backtest'){
      const html=(await fs.readFile(path.join(__dirname,'backtest.html'),'utf8')).replace('BT_ACCESS',testKey)
      return send(res,200,html,'text/html; charset=utf-8')
    }
    if(req.method==='POST'&&route==='/backtest-start-mt5'){
      if(req.headers['x-test-key']!==testKey||req.headers.origin!==origin)return send(res,403,{error:'Geen toegang'})
      if(active?.end>Date.now()||queued.size||closeRequests.size)throw Error('Wacht tot de handelssessie en aanvragen afgerond zijn.')
      return send(res,200,await require('./grafiek.cjs').start())
    }
    if(req.method==='POST'&&route==='/bt'){
      if(req.headers['x-test-key']!==testKey||req.headers.origin!==origin)return send(res,403,{error:'Geen toegang'})
      let data=''
      for await(const part of req){data+=part;if(data.length>4096)throw Error('Ongeldig verzoek')}
      const bt=JSON.parse(data)
      if(bt.action==='paper'&&['read','start','stop'].includes(bt.command)){
       return send(res,200,await proof(bt.command))
      }
      if(bt.action==='start'&&(active?.end>Date.now()||queued.size||closeRequests.size))throw Error('Wacht tot de handelssessie en openstaande aanvragen zijn afgerond.')
      return send(res,200,await tests(bt))
    }
    if(req.method==='GET'&&route==='/auth/callback'){
      const destination=chatgpt.returnTab(u.searchParams);
      await chatgpt.callback(u.searchParams);
      res.writeHead(303,{'Location':'/?tab='+destination,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});
      return res.end();
    }
    if(req.method==='GET'){
      const file=files[route];
      if(file&&Array.isArray(file)){
        let body=await fs.readFile(path.join(__dirname,file[0]));
        if(file[0]==='Team-van-Wijk.html')body=body.toString('utf8').replace('<head>','<head><meta name="tvw-key" content="'+key+'">');
        return send(res,200,body,file[1]);
      }
      if(route==='/tvw/status')return send(res,200,await status());
      if(route==='/tvw/funded-pick')return send(res,200,tests.pick());
      if(route==='/tvw/funded-guard')return send(res,200,await eva.current());
      if(route==='/tvw/portfolio')return send(res,200,await portfolio());
      if(route==='/tvw/position-chart')return send(res,200,await positionChart(u.searchParams.get('market'),u.searchParams.get('frame')));
      if(route==='/tvw/calendar')return send(res,200,await remote(calendarUrl,10800000));
      const alpha=route.match(/^\/tvw\/alpha\/(EURUSD|GBPUSD|USDJPY)$/);
      if(alpha)return send(res,200,await alphaQuote(alpha[1]));
      const match=route.match(/^\/tvw\/result\/([a-f0-9]{32})$/);
      if(match)return send(res,200,await result(match[1]));
      const modifyMatch=route.match(/^\/tvw\/modify-result\/([a-f0-9]{32})$/);
      if(modifyMatch)return send(res,200,await modifyResult(modifyMatch[1]));
      const closeMatch=route.match(/^\/tvw\/close-result\/([a-f0-9]{32})$/);
      if(closeMatch)return send(res,200,await closeResult(closeMatch[1]));
      const name=u.searchParams.get('instrument_name'), timeframe=u.searchParams.get('timeframe');
      if(['PAXG_USD','BTC_USD','ETH_USD'].includes(name)){
        const api='https://api.crypto.com/exchange/v1/public/';
        if(route==='/tvw/crypto/get-tickers')return send(res,200,await remote(api+'get-tickers?instrument_name='+name,20000));
        if(route==='/tvw/crypto/get-candlestick'&&['5m','15m','1h','1D'].includes(timeframe))return send(res,200,await remote(api+'get-candlestick?instrument_name='+name+'&timeframe='+timeframe+'&count=150',60000));
      }
      return send(res,404,{error:'Onbekende route.'});
    }
    if(req.method!=='POST')return send(res,405,{error:'Methode niet toegestaan.'});
    const o=await input(req);
    if(route==='/tvw/chart-start'){
      if(active?.end>Date.now()||queued.size||closeRequests.size)throw Error('Wacht tot de handelssessie en aanvragen afgerond zijn.')
      return send(res,200,await require('./grafiek.cjs').start())
    }
    if(route==='/tvw/chatgpt-status')return send(res,200,await chatgpt.status());
    if(route==='/tvw/chatgpt-start')return send(res,200,{url:await chatgpt.start(o.clientId,o.surface)});
    if(route==='/tvw/chatgpt-models')return send(res,200,await chatgpt.models());
    if(route==='/tvw/chatgpt-study')return send(res,200,await chatgpt.study(o));
    if(route==='/tvw/chatgpt-disconnect'){await chatgpt.disconnect();return send(res,200,{disconnected:true});}
    if(route==='/tvw/claude-status')return send(res,200,await claude.status());
    if(route==='/tvw/claude-connect')return send(res,200,await claude.connect(o.key));
    if(route==='/tvw/claude-models')return send(res,200,await claude.models());
    if(route==='/tvw/claude-study')return send(res,200,await claude.study(o));
    if(route==='/tvw/claude-disconnect'){await claude.disconnect();return send(res,200,{disconnected:true});}
    const job=mutation.then(async()=>{
      if(route==='/tvw/funded-guard')return eva.configure(o);
      if(route==='/tvw/mobile-inbox')return {draft:await draft()}
      if(route==='/tvw/mobile-discard')return handleDraft(o,true)
      if(route==='/tvw/mobile-confirm')return handleDraft(o,false)
      if(route==='/tvw/order')return submit(o);
      if(route==='/tvw/close-position')return closePosition(o);
      if(route==='/tvw/modify-stop')return modifyStop(o);
      if(route==='/tvw/cancel')return {cancelled:await cancel(o.id)};
      if(route==='/tvw/position-note')return positionNote(o);
      if(route==='/tvw/session-start'){
        const proposed=await session(o,await status(false));
        if(tests.running())throw Error('Wacht tot de backtest klaar is.');
        active=proposed;
        return {active:true};
      }
      if(route==='/tvw/session-stop'){
        if(active?.id===o.id){
          const ending=active;active=null;
          await Promise.allSettled(ending.orders.map(x=>cancel(x.id)));
        }
        return {active:false};
      }
      throw Error('Onbekende route.');
    });
    mutation=job.catch(()=>{});
    return send(res,200,await job);
  }catch(e){if(!res.headersSent)send(res,400,{error:e.message});}
});
server.on('error',e=>{
  console.error(e.code==='EADDRINUSE'?'Kantoor draait al. Sluit de vorige versie voordat je V27.33 start.':e.message)
  process.exit(1)
})
server.listen(port,'127.0.0.1',()=>{
  console.log('Team van Wijk V27.33 | '+origin+' | Houd dit venster open.')
  if(process.platform==='win32'&&process.argv.includes('--open')){
    const browser=require('node:child_process').spawn('explorer.exe',[origin],{stdio:'ignore',detached:true})
    browser.on('error',()=>console.log('Open zelf '+origin))
    browser.unref()
  }
})
setInterval(()=>{
  const now=Date.now();
  for(const [id,x] of recent)if(now-x.at>600000)recent.delete(id);
  for(const [id,x] of queued)if(x.expires<=now)result(id).catch(()=>{});
  for(const [id,x] of closeRequests)if(x.expires<=now)closeResult(id).catch(()=>{});
},10000).unref();
