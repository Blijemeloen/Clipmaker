'use strict';

const {createHash}=require('node:crypto');
const {goldWeekend}=require('./regels.cjs');

function fundedGuard({status,portfolioSnapshot,optionalRead,writeAtomic}){
  const directory='funded-profiles';
  const approvals=new WeakMap();
  const accountKey=t=>/^\d{1,20}$/.test(String(t?.account))&&t.broker
    ?createHash('sha256').update(JSON.stringify([String(t.account),t.broker,t.demo?'demo':'live'])).digest('hex')
    :null;
  const identity=t=>({key:accountKey(t),account:String(t.account),broker:t.broker,mode:t.demo?'demo':'live',currency:t.currency});
  const load=async key=>{
    const raw=await optionalRead(directory,key+'.json');
    if(!raw)return {enabled:false};
    const saved=JSON.parse(raw);
    if(typeof saved?.enabled!=='boolean')throw Error('Eva: de opgeslagen bewaking is onleesbaar.');
    return saved;
  };
  const save=(key,value)=>writeAtomic(directory,key+'.json',JSON.stringify(value));
  const fresh=at=>Number.isFinite(at)&&Date.now()-at<6000&&at-Date.now()<3000;
  const agrees=(t,p)=>t.connected&&p?.live&&fresh(t.at)&&fresh(p.at)&&!!t.accountServer&&!!t.binding&&t.binding===p.binding&&
    String(t.account)===String(p.account)&&!!t.currency&&t.currency===p.currency&&p.mode===(t.demo?'demo':'live')&&
    Number.isFinite(t.equity)&&Number.isFinite(p.equity)&&Number.isFinite(p.balance);
  const flat=(t,p)=>t.open===0&&t.pending===0&&Array.isArray(t.positions)&&!t.positions.length&&
    Array.isArray(p.positions)&&!p.positions.length;
  const floorOf=rule=>rule.dailyFloor===null?rule.totalFloor:Math.max(rule.dailyFloor,rule.totalFloor);
  const closedKey=t=>JSON.stringify(t.closed||[]);
  const amsterdamDay=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Amsterdam',year:'numeric',month:'2-digit',day:'2-digit'});
  // A result may arrive before MT5 updates either snapshot. Keep the reservation
  // on disk so a restart or a different instrument cannot bypass the check.
  const outstanding=async (t,p,r)=>{
    if(!r)return '';
    if(!/^[a-f0-9]{32}$/.test(r.id)||!Number.isFinite(r.deadline))return 'Eva: controleer de vorige order in MT5 en vernieuw de grensmeting.';
    const [state,,position]=(await optionalRead('results',r.id+'.res')).trim().split(';');
    if(state==='rejected'||state==='expired')return '';
    if(state==='accepted'&&position&&p.closed?.some(x=>x.id===position)&&t.closed?.some(x=>x.position===position))return '';
    if(Math.min(t.at,p.at)<=r.deadline)return 'Eva: wacht op de uitkomst van de vorige order en een nieuwe MT5-meting.';
    if(state==='accepted')return '';
    return 'Eva: uitkomst onzeker. Controleer in MT5 of alle orders zijn afgehandeld. Kies daarna Grensmeting vernieuwen.';
  };
  const explain=async(t,p,rule,now)=>{
    if(!rule.enabled)return '';
    if(!agrees(t,p))return 'Eva: wacht op actuele MT5-rekeninggegevens.';
    if(rule.server!==t.accountServer||rule.currency!==t.currency)return 'Eva: controleer de server en valuta in MT5 en vernieuw de grensmeting.';
    if(!Number.isFinite(rule.expiresAt)||now>=rule.expiresAt||(rule.amsterdamDay&&rule.amsterdamDay!==amsterdamDay.format(now)))return 'Eva: de ingestelde grenzen zijn verlopen. Werk ze bij of zet de bewaking uit.';
    if(!Number.isFinite(rule.totalFloor)||!(rule.dailyFloor===null||Number.isFinite(rule.dailyFloor)))
      return 'Eva: de opgeslagen verliesgrenzen zijn ongeldig.';
    if(rule.followBalance&&(p.balance!==rule.balance||closedKey(t)!==rule.closed))
      return 'Eva: controleer de meeschuivende grens opnieuw na een saldowijziging of sluiting.';
    const equity=Math.min(t.equity,p.equity);
    if(rule.dailyFloor!==null&&equity<=rule.dailyFloor)return 'Eva: de ingestelde daggrens is bereikt.';
    if(equity<=rule.totalFloor)return 'Eva: de ingestelde totale verliesgrens is bereikt.';
    if(!flat(t,p))return 'Eva: geen nieuwe order zolang MT5 een open positie of wachtende order toont of aantallen ontbreken.';
    return outstanding(t,p,rule.reservation);
  };
  async function current(){
    const t=await status(false), key=accountKey(t);
    if(!key||!t.connected)return {connected:false};
    const [portfolio,rule]=await Promise.all([portfolioSnapshot(),load(key)]);
    if(!agrees(t,portfolio))return {connected:false};
    return {...identity(t),connected:true,enabled:rule.enabled,program:rule.program,capital:rule.capital,
      equity:portfolio.equity,balance:portfolio.balance,at:portfolio.at,expiresAt:rule.enabled?rule.expiresAt:null,
      message:await explain(t,portfolio,rule,Date.now())};
  }
  async function configure(request){
    if(typeof request.enabled!=='boolean')throw Error('Kies aan of uit.');
    const t=await status(false), key=accountKey(t);
    if(!key||!t.connected||request.accountKey!==key)throw Error('MT5-account is ondertussen gewijzigd of offline.');
    let {reservation}=await load(key);
    if(!request.enabled){
      await save(key,{enabled:false,reservation});
      return {enabled:false};
    }
    const p=await portfolioSnapshot();
    if(!agrees(t,p))throw Error('Actuele MT5-rekeninggegevens zijn nodig.');
    const {dailyFloor,totalFloor,expiresAt,followBalance,resetAmsterdam}=request, now=Date.now();
    const price=n=>Number.isFinite(n)&&Math.abs(n)<1000000000;
    if(!price(totalFloor)||(dailyFloor!==null&&!price(dailyFloor))||typeof followBalance!=='boolean'||typeof resetAmsterdam!=='boolean'||
      !Number.isInteger(expiresAt)||expiresAt<=now||expiresAt>now+86400000)
      throw Error('Vul de verliesgrenzen en een geldige controletijd binnen 24 uur in.');
    // Explicit remeasurement can release an inconclusive request only after
    // the EA deadline and two later snapshots showing no remaining exposure.
    if(reservation&&flat(t,p)&&Math.min(t.at,p.at)>reservation.deadline)reservation=undefined;
    const program=request.program==='ftmo-2'?'ftmo-2':'custom';
    const capital=request.capital;
    if(program==='ftmo-2'&&(!(Number.isFinite(capital)&&capital>0)||!resetAmsterdam||followBalance||
      !Number.isFinite(request.dayBalance)||request.dayBalance<=0||!Number.isFinite(dailyFloor)||
      Math.abs(totalFloor-capital*.9)>.001||Math.abs(dailyFloor-(request.dayBalance-.05*capital))>.001))
      throw Error('Eva: de bedragen passen niet bij FTMO 2-Step.');
    await save(key,{enabled:true,program,capital,server:t.accountServer,currency:t.currency,reservation,dailyFloor,totalFloor,expiresAt,followBalance,balance:p.balance,closed:closedKey(t),amsterdamDay:resetAmsterdam?amsterdamDay.format(now):null});
    return {enabled:true};
  }
  async function checkOrder(t,order,{busy=false}={}){
    approvals.delete(order);
    const key=accountKey(t);
    if(!key)throw Error('Eva: de rekening is niet herkenbaar.');
    const rule=await load(key);
    if(!rule.enabled){
      if(order.funded===true)throw Error('Eva: zet eerst de funded-bewaking aan voor deze rekening.');
      approvals.set(order,null);
      return;
    }
    if(order.funded&&(order.program==='ftmo-2'||rule.program==='ftmo-2')&&(rule.program!==order.program||rule.capital!==order.capital))
      throw Error('Eva: FTMO 2-Step of het startkapitaal is gewijzigd. Controleer de grenzen.');
    if(rule.program==='ftmo-2'&&String(order.market).replace('/','')==='XAUUSD'&&goldWeekend(Date.now()))
      throw Error('Eva: weekendpauze voor nieuwe goudorders vanaf vrijdag 14.30 uur in New York.');
    if(busy)throw Error('Eva: wacht tot de vorige aanvraag is afgehandeld.');
    if(order.mode!=='market')throw Error('Eva: gebruik een marktorder zolang funded-bewaking aan staat.');
    if(!Number.isFinite(order.risk)||order.risk<=0||order.risk>2)throw Error('Eva: ongeldig orderrisico.');
    const [latest,p]=await Promise.all([status(false),portfolioSnapshot()]);
    if(!latest.ready||latest.binding!==t.binding||latest.accountServer!==t.accountServer||latest.currency!==t.currency||
       accountKey(latest)!==key)throw Error('Eva: het actieve MT5-account is gewijzigd of niet beschikbaar.');
    const message=await explain(latest,p,rule,Date.now());
    if(message)throw Error(message);
    const equity=Math.min(latest.equity,p.equity);
    if(equity-equity*order.risk/100<=floorOf(rule))throw Error('Eva: het geplande orderrisico past niet binnen de resterende ruimte.');
    approvals.set(order,{key,rule,latest,p});
  }
  // The bridge serializes checkOrder, reserve and writes to the order queue.
  async function reserve(t,order,deadline){
    const entry=approvals.get(order);
    approvals.delete(order);
    if(entry===null&&!order.funded)return deadline;
    if(!entry||entry.key!==accountKey(t)||entry.latest.binding!==t.binding||!/^[a-f0-9]{32}$/.test(order.id))
      throw Error('Eva: controleer de order en de rekening opnieuw.');
    const {key,rule,latest,p}=entry;
    deadline=Math.min(deadline,rule.expiresAt);
    if(!Number.isFinite(deadline)||deadline<=Date.now()||!agrees(latest,p))throw Error('Eva: de meting of de order is verlopen.');
    if(rule.amsterdamDay&&amsterdamDay.format(deadline)!==rule.amsterdamDay)
      throw Error('Eva: de order kan na de dagwissel aankomen. Vernieuw eerst de grensmeting na middernacht.');
    if(rule.program==='ftmo-2'&&String(order.market).replace('/','')==='XAUUSD'&&goldWeekend(deadline))
      throw Error('Eva: de goudorder kan tijdens de weekendpauze aankomen.');
    await save(key,{...rule,reservation:{id:order.id,deadline}});
    return deadline;
  }
  return {current,configure,checkOrder,reserve};
}
module.exports={fundedGuard};
