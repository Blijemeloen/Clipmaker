// Geïsoleerde prijssimulatie uit V26. Geen nieuwskalender of leerhistorie.
const tvwMarkets = {
  Metalen: ["XAU/USD","XAG/USD"],
  Valuta: ["EUR/USD","GBP/USD","USD/JPY","AUD/USD","NZD/USD","USD/CAD","USD/CHF","EUR/GBP","EUR/JPY","GBP/JPY","EUR/CHF","AUD/JPY"],
  Crypto: ["BTC/USD","ETH/USD"],
  Indices: ["US30","NAS100","US500","GER40","UK100"],
  Grondstoffen: ["USOIL"]
};
const tvwAll = Object.values(tvwMarkets).flat();
const tvwZoneTactic="SMC: D1-zone + H4-breuk + M15-sweep";
const tvwAsiaTactic="Fase 2: Azië-uitbraak goud";
const tvwAsiaPhase1="Fase 1: Azië-uitbraak goud 5R", tvwAsiaInstant="Instant funded: Azië-uitbraak goud 2R";
const tvwFastTactic="Fase 2 snel: Azië + 20-daagse uitbraak goud";
// [stop× ATR48, doel in R, rem bij % onder start, max. slot buiten de range in ATR48,
//  rem bij % (van de start) onder het hoogste saldo]
const tvwAsiaPlans={[tvwAsiaTactic]:[1.5,4,5],[tvwAsiaPhase1]:[1.5,5,5],[tvwAsiaInstant]:[1.75,2,0,1,4],[tvwFastTactic]:[1.5,4,5]};
const tvwStrategies = ["Scalpen","Daytraden: sessie-breakout","Daytraden: trendpullback","Swingtraden","Positietraden / trendvolgen","Range-breakout na compressie","Mean reversion / rangehandel","Nieuwshandel","Carry","Correlatie / relatieve sterkte","Grid / basket","SMC: liquiditeit + supply/demand",tvwZoneTactic,tvwAsiaTactic,tvwAsiaPhase1,tvwAsiaInstant,tvwFastTactic];
const tvwClock = zone => new Intl.DateTimeFormat("en-US",{timeZone:zone,weekday:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
const tvwNY = tvwClock("America/New_York"), tvwLondon = tvwClock("Europe/London"), tvwTokyo = tvwClock("Asia/Tokyo");
const tvwFormat = date => new Intl.DateTimeFormat("nl-NL",{timeZone:"Europe/Amsterdam",dateStyle:"short",timeStyle:"medium"}).format(date);
const tvwKey = market => market.replace("/","");
const tvwGroup = market => Object.entries(tvwMarkets).find(([, list])=>list.includes(market))?.[0];
const tvwNumber = (n,d=5) => Number.isFinite(n) ? n.toFixed(d) : "—";
const tvwAverage = list => list.reduce((sum,n)=>sum+n,0)/list.length;
const tvwMins = (clock, at) => {
  const p = Object.fromEntries(clock.formatToParts(at).map(x=>[x.type,x.value]));
  return {day:p.weekday, min:Number(p.hour)*60+Number(p.minute)};
};
function tvwMarketOpen(market, at=Date.now()) {
  const group = tvwGroup(market);
  if (group==="Crypto") return true;
  const {day,min} = tvwMins(tvwNY,at), forex=group==="Valuta";
  if (day==="Sat" || (day==="Sun" && min < (forex?1020:1080)) || (day==="Fri" && min>=1020)) return false;
  return forex || min<1020 || min>=1080;
}
function tvwSessions(market, at=Date.now()) {
  const london=tvwMins(tvwLondon,at).min, ny=tvwMins(tvwNY,at).min, tokyo=tvwMins(tvwTokyo,at).min;
  return (london>=480&&london<1020)||(ny>=480&&ny<1020)||(/JPY|AUD|NZD/.test(market)&&tokyo>=540&&tokyo<1080);
}
const tvwTimeframes={M5:300000,M15:900000,H1:3600000,H4:14400000,D1:86400000};
function tvwIndicators(bars) {
  if(bars.length<21) return null;
  const moves=bars.slice(-15).slice(1).map((b,i)=>b.c-bars.at(i-15).c);
  const gains=moves.reduce((a,b)=>a+Math.max(0,b),0);
  const losses=moves.reduce((a,b)=>a+Math.max(0,-b),0);
  const rsi=gains+losses?100*gains/(gains+losses):50;
  const atr=tvwAverage(bars.slice(-14).map((b,i)=>{
    const previous=bars.at(i-15).c;
    return Math.max(b.h-b.l,Math.abs(b.h-previous),Math.abs(b.l-previous));
  }));
  const ema=bars.slice(1).reduce((a,b)=>a+(b.c-a)*2/21,bars[0].c);
  const last=bars.at(-1), pivots=tvwSwings(bars.slice(-50));
  const highs=pivots.filter(x=>x.type==="high").slice(-2), lows=pivots.filter(x=>x.type==="low").slice(-2);
  const trend=highs.length===2&&lows.length===2&&highs[0].price!==highs[1].price&&lows[0].price!==lows[1].price&&Math.sign(highs[1].price-highs[0].price)===Math.sign(lows[1].price-lows[0].price)?Math.sign(highs[1].price-highs[0].price):0;
  return {atr,rsi,ema,last,trend,pivots};
}
function tvwSwings(bars) {
  const pivots=[];
  for(let i=2;i<bars.length-2;i++){
    const b=bars[i], near=bars.slice(i-2,i+3).filter((_,j)=>j!==2);
    if(near.every(x=>x.h<b.h)) pivots.push({i,type:"high",price:b.h});
    if(near.every(x=>x.l>b.l)) pivots.push({i,type:"low",price:b.l});
  }
  return pivots;
}
function tvwSMC(rows, price, spread) {
  const bars=rows.slice(-120), f=tvwIndicators(bars);
  if(bars.length<80||!f?.atr) return {state:"GEEN DATA",reason:"Ten minste 80 gesloten H1-candles nodig."};
  if(!f.trend) return {state:"NIET",reason:"H1 heeft geen eenduidige hogere of lagere swings."};
  const sign=f.trend, atr=f.atr, recent=bars.slice(-80);
  const extreme=recent.reduce((a,b,i)=>sign===1?(b.l<recent[a].l?i:a):(b.h>recent[a].h?i:a),0);
  const tail=recent.slice(extreme+1);
  if(!tail.length) return {state:"KLAARZETTEN",reason:"Het impulsbeen is nog niet gevormd."};
  const low=sign===1?recent[extreme].l:Math.min(...tail.map(b=>b.l));
  const high=sign===-1?recent[extreme].h:Math.max(...tail.map(b=>b.h));
  const middle=(high+low)/2;
  const swingType=sign===1?"low":"high";
  const swings=tvwSwings(bars).filter(s=>s.type===swingType&&s.i<bars.length-6);
  const last=swings.at(-1);
  const equal=last&&swings.slice(0,-1).reverse().find(s=>Math.abs(s.price-last.price)<=.15*atr);
  const liquidity=equal?(last.price+equal.price)/2:last?.price;
  const swept=bars.slice(-6).find(b=>sign===1?b.l<liquidity&&b.c>liquidity:b.h>liquidity&&b.c<liquidity);
  for(let i=bars.length-4;i>=Math.max(0,bars.length-80);i--){
    const b=bars[i];
    if((b.c-b.o)*sign>=0)continue;
    const bottom=sign===1?b.l:Math.min(b.o,b.c), top=sign===1?Math.max(b.o,b.c):b.h;
    if(sign===1?top>middle:bottom<middle)continue;
    const impulse=bars.slice(i+1,i+4).some(x=>(x.c-b.c)*sign>=1.5*atr);
    if(!impulse||bars.slice(i+1).some(x=>sign===1?x.c<bottom:x.c>top))continue;
    const stop=sign===1?Math.min(bottom,swept?.l??bottom)-.15*atr:Math.max(top,swept?.h??top)+.15*atr;
    const target=sign===1?high:low;
    const gap=(price-stop)*sign, rr=((target-price)*sign-spread)/(gap+spread);
    if(price<bottom-.25*atr||price>top+.25*atr||(price-middle)*sign>0||(!swept&&!(sign===1?f.rsi<=45:f.rsi>=55))||gap<=0||rr<2)
      return {state:"KLAARZETTEN",reason:"Zone gevonden. Wacht op prijs, liquiditeit en netto R:R ≥ 2.",zone:[bottom,top]};
    return {state:"NU",reason:(swept?"Sweep terug in de structuur":"RSI bevestigt de zone")+", netto R:R "+rr.toFixed(2),sign,stop,target,zone:[bottom,top],middle,swept:!!swept,liquidity};
  }
  return {state:"NIET",reason:"Geen intacte supply- of demandzone met impuls gevonden."};
}
function tvwDailyZone(rows, sign, atr){
  for(let i=rows.length-4;i>=Math.max(0,rows.length-28);i--){
    const b=rows[i];
    if((b.c-b.o)*sign>=0)continue;
    const low=sign===1?b.l:Math.min(b.o,b.c), high=sign===1?Math.max(b.o,b.c):b.h;
    const edge=sign===1?high:low;
    const move=rows.slice(i+1,i+4).find(x=>(x.c-edge)*sign>=atr);
    if(move&&!rows.slice(i+1).some(x=>(x.c-(sign===1?low:high))*sign<0))return {low,high,t:b.t,confirmedAt:move.t+tvwTimeframes.D1};
  }
  return null;
}
function tvwZoneSetup(bars,study){
  const d=bars.D1||[],h4=bars.H4||[],m=bars.M15||[], dAtr=study.D1?.atr, mAtr=study.M15?.atr;
  const wait=reason=>({state:"KLAARZETTEN",reason});
  if(d.length<24||h4.length<32||m.length<32||!dAtr||!mAtr)return {state:"GEEN DATA",reason:"Meer afgesloten D1-, H4- en M15-candles nodig."};
  const hSwings=tvwSwings(h4), mSwings=tvwSwings(m);
  const end=m.length-1, confirm=m[end], sign=Math.sign(confirm.c-confirm.o);
  if(!sign)return wait("De laatste M15-candle heeft geen duidelijke richting.");
  const zone=tvwDailyZone(d,sign,dAtr);
  if(!zone)return wait("Geen intacte D1-zone in deze richting gevonden.");
  const swingKind=sign===1?"high":"low", extreme=sign===1?"h":"l", opposite=sign===1?"l":"h";
  let bos=null;
  for(let i=h4.length-1;i>=Math.max(3,h4.length-12);i--){
    const level=hSwings.findLast(s=>s.type===swingKind&&s.i+2<i);
    if(level&&h4[i].t>=zone.confirmedAt&&(h4[i].c-level.price)*sign>0&&(h4[i-1].c-level.price)*sign<=0){
      bos={price:level.price,t:h4[i].t,from:h4[level.i].t,index:i};break;
    }
  }
  if(!bos)return wait("Wacht op een H4-slot voorbij een bevestigd draaipunt in de richting van de dagzone.");
  const anchor=hSwings.findLast(s=>s.type!==swingKind&&s.i+2<bos.index);
  if(!anchor)return wait("De onder- of bovenkant van het H4-bereik ontbreekt.");
  const mid=(anchor.price+bos.price)/2;
  let sweep=null;
  for(let i=end-1;i>=Math.max(3,end-3);i--){
    const p=mSwings.findLast(s=>s.type!==swingKind&&s.i+2<i), b=m[i];
    if(!p||b.t<bos.t+tvwTimeframes.H4||b.l>zone.high||b.h<zone.low)continue;
    if((b[opposite]-p.price)*sign<0&&(b.c-p.price)*sign>0&&(b[opposite]-mid)*sign<=0&&
       (confirm.c-b[extreme])*sign>0&&!m.slice(i+1,end).some(x=>(x[opposite]-b[opposite])*sign<0)){
      sweep={price:p.price,t:b.t,from:m[p.i].t,wick:b[opposite],confirm:confirm.c};break;
    }
  }
  if(!sweep)return wait("Wacht op een M15-sweep in de dagzone en een slot voorbij de terugkeercandle.");
  const target=hSwings.filter(s=>s.type===swingKind&&(s.price-confirm.c)*sign>0)
    .sort((a,b)=>(a.price-b.price)*sign)[0];
  if(!target)return wait("Geen bevestigd H4-doel voorbij de instap gevonden.");
  const stop=(sign===1?Math.min(zone.low,sweep.wick):Math.max(zone.high,sweep.wick))-sign*.15*mAtr;
  const annotations=[
    {frame:"D1",kind:"zone",label:sign===1?"Vraagzone D1":"Aanbodzone D1",t:zone.t,low:zone.low,high:zone.high},
    {frame:"H4",kind:"zone",label:"Zone vanaf D1",t:zone.t,low:zone.low,high:zone.high},
    {frame:"M15",kind:"zone",label:"Zone vanaf D1",t:zone.t,low:zone.low,high:zone.high},
    {frame:"H4",kind:"level",label:"Structuurbreuk (BOS)",t:bos.from,price:bos.price},
    {frame:"H4",kind:"mark",label:"Slot bevestigt BOS",t:bos.t,price:bos.price},
    {frame:"H4",kind:"level",label:"50% van H4-bereik",price:mid},
    {frame:"M15",kind:"level",label:"Eerder draaipunt",t:sweep.from,price:sweep.price},
    {frame:"M15",kind:"mark",label:"Sweep",t:sweep.t,price:sweep.wick},
    {frame:"M15",kind:"mark",label:"Bevestiging",t:confirm.t,price:sweep.confirm},
    {frame:"H4",kind:"mark",label:"Draaipunt voor koersdoel",t:h4[target.i].t,price:target.price}
  ];
  return {state:"NU",reason:"Een dagzone, H4-structuurbreuk en bevestigde M15-sweep wijzen dezelfde kant op.",sign,stop,target:target.price,zonePlan:{zone,bos,mid,sweep,annotations}};
}
// Fase 2-strategie, getest op XAU/USD H1 2008-2025: eerste H1-slot buiten de Azië-range
// (00-07 UTC) tussen 08 en 15 UTC, alleen met de D1-trend (vorige slot t.o.v. EMA50 van D1).
// Stop 1,75× ATR (gemiddelde ware range van 48 H1-candles), doel 3× de stopafstand.
function tvwAsiaSetup(bars,market,at,price,name=tvwAsiaTactic){
  const [mult,rr,brake=0,chase=0,trail=0]=tvwAsiaPlans[name];
  const h=bars.H1||[],d=bars.D1||[],hour=3600000;
  if(market!=="XAU/USD")return {state:"NIET",reason:"Alleen getest op XAU/USD."};
  if(h.length<60||d.length<60)return {state:"GEEN DATA",reason:"Minstens 60 afgesloten H1- en D1-candles nodig."};
  const last=h.at(-1),start=Math.floor(last.t/86400000)*86400000,slot=new Date(last.t).getUTCHours();
  if(slot<7||slot>14||at-(last.t+hour)>=900000)return {state:"KLAARZETTEN",reason:"Wacht op een H1-slot tussen 08:00 en 15:00 UTC. Instap alleen in het eerste kwartier daarna."};
  const asia=h.filter(b=>b.t>=start&&b.t<start+7*hour);
  if(asia.length<5)return {state:"GEEN DATA",reason:"De Azië-range van vandaag is onvolledig."};
  const top=Math.max(...asia.map(b=>b.h)),bottom=Math.min(...asia.map(b=>b.l));
  const ema=d.slice(1).reduce((e,b)=>e+(b.c-e)*2/51,d[0].c),sign=d.at(-1).c>ema?1:-1;
  const beyond=b=>sign===1?b.c>top:b.c<bottom;
  if(h.some(b=>b.t>=start+7*hour&&b.t<last.t&&beyond(b)))return {state:"NIET",reason:"De uitbraak met de dagtrend was vandaag al eerder."};
  if(!beyond(last))return {state:"KLAARZETTEN",reason:"Wacht op een H1-slot "+(sign===1?"boven":"onder")+" de Azië-range met de D1-trend mee."};
  const tr=h.slice(-48).map((b,i,a)=>{const p=i?a[i-1].c:b.o;return Math.max(b.h-b.l,Math.abs(b.h-p),Math.abs(b.l-p));});
  const atr=tr.reduce((s,x)=>s+x,0)/tr.length;
  if(chase&&(last.c-(sign===1?top:bottom))*sign>chase*atr)return {state:"NIET",reason:"Het H1-slot ligt meer dan "+chase+"× ATR48 buiten de Azië-range. Niet najagen."};
  const stop=price-sign*mult*atr,target=price+sign*mult*rr*atr;
  return {state:"NU",sign,stop,target,asia:[bottom,top],brake,trailBrake:trail,reason:"H1-slot "+(sign===1?"boven":"onder")+" de Azië-range, met de D1-trend (EMA50) mee. Stop "+String(mult).replace(".",",")+"× ATR48, doel "+rr+"R."+(brake?" Half risico zolang het saldo meer dan "+brake+"% onder de start staat.":"")+(trail?" Half risico zolang het saldo meer dan "+trail+"% van de start onder het hoogste saldo staat.":"")};
}
// Tweede instap voor "Fase 2 snel": een H1-slot voorbij het hoogste of laagste punt van de
// laatste 20 afgesloten D1-candles. Stop 1,5× ATR48, doel 3R. Getest op XAU/USD H1 2008-2025.
function tvwDonchianSetup(bars,market,at,price){
  const h=bars.H1||[],d=bars.D1||[],hour=3600000;
  if(market!=="XAU/USD")return {state:"NIET",reason:"Alleen getest op XAU/USD."};
  if(h.length<60||d.length<21)return {state:"GEEN DATA",reason:"Minstens 60 H1- en 21 D1-candles nodig."};
  const last=h.at(-1),prev=h.at(-2);
  if(at-(last.t+hour)>=900000)return {state:"KLAARZETTEN",reason:"Instap alleen in het eerste kwartier na een H1-slot."};
  const today=Math.floor(last.t/86400000)*86400000,past=d.filter(b=>b.t<today).slice(-20);
  if(past.length<20)return {state:"GEEN DATA",reason:"20 afgesloten dagcandles nodig."};
  const top=Math.max(...past.map(b=>b.h)),bottom=Math.min(...past.map(b=>b.l));
  const sign=last.c>top&&prev.c<=top?1:last.c<bottom&&prev.c>=bottom?-1:0;
  if(!sign)return {state:"KLAARZETTEN",reason:"Wacht op een H1-slot voorbij het 20-daagse hoogste ("+tvwNumber(top,2)+") of laagste punt ("+tvwNumber(bottom,2)+")."};
  const tr=h.slice(-48).map((b,i,a)=>{const p=i?a[i-1].c:b.o;return Math.max(b.h-b.l,Math.abs(b.h-p),Math.abs(b.l-p));});
  const atr=tr.reduce((s,x)=>s+x,0)/tr.length,stop=price-sign*1.5*atr,target=price+sign*4.5*atr;
  return {state:"NU",sign,stop,target,donchian:[bottom,top],brake:5,reason:"H1-slot "+(sign===1?"boven het 20-daagse hoogste":"onder het 20-daagse laagste")+" punt. Stop 1,5× ATR48, doel 3R. Half risico zolang het saldo meer dan 5% onder de start staat."};
}
// "Fase 2 snel": de Azië-uitbraak van fase 2 plus de 20-daagse uitbraak, één positie tegelijk.
function tvwFastSetup(bars,market,at,price){
  const asia=tvwAsiaSetup(bars,market,at,price,tvwAsiaTactic);
  if(asia.state==="NU")return {...asia,reason:"Azië-uitbraak · "+asia.reason};
  const don=tvwDonchianSetup(bars,market,at,price);
  if(don.state==="NU")return don;
  if(asia.state==="GEEN DATA"||don.state==="GEEN DATA")return {state:"GEEN DATA",reason:asia.state==="GEEN DATA"?asia.reason:don.reason};
  return {state:asia.state==="NIET"&&don.state==="NIET"?"NIET":"KLAARZETTEN",reason:"Azië: "+asia.reason+" 20-daags: "+don.reason};
}
function tvwAnalyse(market, quote, at=Date.now(), selected=[]){
  const news={current:true}, out={market,quote,news,at,direction:"WACHTEN",reason:"Geen actuele koers.",strategies:[],source:"Snel"};
  const unavailable=reason=>tvwStrategies.map(name=>({name,state:"GEEN DATA",reason}));
  if(!quote || !Number.isFinite(quote.time) || at-quote.time>=900000 || quote.time>at+60000) {
    out.strategies=unavailable(out.reason);
    return out;
  }
  const bars=Object.fromEntries(Object.entries(quote.bars).map(([f,v])=>[f,v.filter(b=>b.t+tvwTimeframes[f]<=at)]));
  const study=Object.fromEntries(Object.entries(bars).map(([f,v])=>[f,tvwIndicators(v)]));
  const h=study.H1,m=study.M15,d=study.D1,five=study.M5,h4=study.H4, mid=(quote.bid+quote.ask)/2, spread=quote.ask-quote.bid;
  const smc=tvwSMC(bars.H1||[],mid,spread), trend=h?.trend||0;
  const candleRange=(frame,n)=>bars[frame]?.slice(-n-1,-1)||[];
  const range=candleRange("M15",12), top=Math.max(...range.map(x=>x.h)), bottom=Math.min(...range.map(x=>x.l));
  const breakout=range.length===12?(m?.last.c>top?1:m?.last.c<bottom?-1:0):0;
  const reading=(available,sign,reason,waiting=true)=>({state:!available?"GEEN DATA":sign?"NU":waiting?"KLAARZETTEN":"NIET",sign,reason:available?reason:"Onvoldoende gevalideerde candles."});
  const assessments=[
    reading(five&&m,five&&m&&tvwSessions(market,at)&&five.trend===m.trend&&spread<=.12*five.atr?five.trend:0,"M5-structuur, M15, sessie en spread."),
    reading(m,tvwSessions(market,at)?breakout:0,"Uitbraak uit de laatste 12 afgesloten M15-candles tijdens een actieve sessie."),
    reading(h&&m,h&&m&&Math.abs(mid-m.ema)<m.atr&&trend===Math.sign(m.last.c-m.last.o)?trend:0,"H1-structuur en reactie rond de M15 EMA20."),
    reading(h4&&d,h4?.trend===d?.trend?h4?.trend:0,"H4- en D1-structuur moeten samengaan."),
    reading(d,d?.trend===Math.sign(mid-(d?.ema||mid))?d.trend:0,"D1-structuur en slot ten opzichte van EMA20."),
    reading(m,top-bottom<6*(m?.atr||0)?breakout:0,"M15-uitbraak na een smal bereik."),
    reading(h&&!trend,h&&!trend&&h.rsi<30?1:h&&!trend&&h.rsi>70?-1:0, "H1 zonder trend, met RSI buiten 30–70."),
    {state:news.current?(news.block?"KLAARZETTEN":"NIET"):"GEEN DATA",reason:news.block?news.block.title+" · wachten tot het publicatievenster voorbij is.":"Geen bevestigde publicatie-uitkomst."},
    {state:tvwGroup(market)==="Valuta"?"GEEN DATA":"NIET",reason:"Swapkosten en actuele renteverschillen zijn nodig."},
    {state:"GEEN DATA",reason:"Een gevalideerde tweede, tijdgesynchroniseerde reeks is nodig."},
    {state:"NIET",reason:"Er is geen geteste basket met gezamenlijke drawdownlimiet actief."},
    smc,
    tvwZoneSetup(bars,study),
    tvwAsiaSetup(bars,market,at,mid),
    tvwAsiaSetup(bars,market,at,mid,tvwAsiaPhase1),
    tvwAsiaSetup(bars,market,at,mid,tvwAsiaInstant),
    tvwFastSetup(bars,market,at,mid)
  ];
  out.strategies=assessments.map((x,i)=>{
    const name=tvwStrategies[i];
    return false?{name,state:"NIET",reason:"Gepauzeerd na minstens vijf gesloten MT5-trades met een winrate onder 35%."}:{...x,name};
  });
  out.study=study;
  const wait=reason=>()=>null;
  if(!tvwMarketOpen(market,at))return wait("Markt gesloten volgens de sessieklok.");
  if(!news.current)return wait("De economische kalender is afwezig of verlopen.");
  if(news.block)return wait("Nora: "+news.block.title+" · "+tvwFormat(news.block.time));
  if(tvwGroup(market)==="Valuta"&&!tvwSessions(market,at))return wait("Lina: buiten de sessies voor "+market+".");
  return selected=>{
  const eligible=out.strategies.filter(x=>x.state==="NU"&&(selected.length?selected.includes(x.name):x.name!==tvwZoneTactic&&!tvwAsiaPlans[x.name]));
  const chosen=eligible.find(x=>tvwAsiaPlans[x.name])||eligible.find(x=>x.name===tvwZoneTactic)||eligible.find(x=>x.name==="SMC: liquiditeit + supply/demand")||eligible.find(x=>x.sign===trend)||
    (!trend&&selected.includes(tvwStrategies[6])?eligible.find(x=>x.name===tvwStrategies[6]):null);
  if(!chosen||!h?.atr)return null;
  const sign=chosen.sign, entry=sign===1?quote.ask:quote.bid;
  const stop=chosen.stop??entry-sign*h.atr, target=chosen.target??entry+sign*(2*h.atr+3*spread);
  const loss=(entry-stop)*sign,reward=(target-entry)*sign, rr=(reward-spread)/(loss+spread);
  const minimumRR=chosen.zonePlan?2:1.5;
  if(stop<=0||target<=0||loss<=0||loss>(chosen.asia||chosen.donchian?6:3)*h.atr||reward<=0||spread>.15*loss||rr<minimumRR)return null;
  const direction=sign===1?"LONG":"SHORT", stopRatio=loss/h.atr, spreadRatio=spread/loss;
  return {direction,strategy:chosen.name,reason:chosen.reason,entry,stop,target,brake:chosen.brake||0,trailBrake:chosen.trailBrake||0};
  }
}
// Conservative regular-week buffer for XAU. This cannot identify holiday exceptions.
function goldWeekend(at){
 const {day,min}=tvwMins(tvwNY,at)
 return (day==='Fri'&&min>=870)||day==='Sat'||(day==='Sun'&&min<1080)
}
module.exports={tvwTimeframes,tvwStrategies,tvwAnalyse,tvwAll,goldWeekend}