const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto')
function parse(raw,time,id){
 const [head,...lines]=raw.trim().split(/\r?\n/)
 const [name,currency,b,e,p,server]=head.split(';')
 if(!name||!currency||![b,e,p].every(x=>x&&Number.isFinite(+x)))throw Error('Meting ongeldig')
 const positions=[],deals=[]
 for(const line of lines){
  const [type,...r]=line.split(';')
  if(type==='P'&&r.length===4)positions.push(r)
  else if(type==='D'&&r.length===6)deals.push(r)
  else throw Error('Rij ongeldig')
 }
 return Object.defineProperty({id,name,currency,balance:+b,equity:+e,profit:+p,time,positions,deals},"server",{value:server||""})
}
function update(state,a,now){
 if(now-a.time>15000||a.time>now+5000)return []
 const prev=state[a.id], seen=new Set(prev)
 const fresh=prev?a.deals.filter(d=>!seen.has(d[0])):[]
 state[a.id]=[...new Set([...(prev||[]),...a.deals.map(d=>d[0])])].slice(-50000)
 return fresh
}
module.exports={parse,update}
if(require.main===module){
 const root=path.join(process.env.APPDATA,'MetaQuotes','Terminal','Common','Files','TeamMonitor')
 const file=path.join(process.env.LOCALAPPDATA,'TeamMobile','state.json')
 fs.mkdirSync(path.dirname(file),{recursive:true})
 const state=fs.existsSync(file)?JSON.parse(fs.readFileSync(file)):{key:crypto.randomBytes(24).toString('hex'),devices:[],seen:{},queue:[]}
 function save(){fs.writeFileSync(file+'.tmp',JSON.stringify(state),{mode:0o600});fs.renameSync(file+'.tmp',file)}
 if(process.argv.includes('--reset')){state.key=crypto.randomBytes(24).toString('hex');state.devices=[];state.queue=[]}
 const inbox=path.join(path.dirname(file),'voorstel.json')
 const symbols='XAU/USD XAG/USD EUR/USD GBP/USD USD/JPY AUD/USD NZD/USD USD/CAD USD/CHF EUR/GBP EUR/JPY GBP/JPY EUR/CHF AUD/JPY BTC/USD ETH/USD US30 NAS100 US500 GER40 UK100 USOIL'.split(' ')
 let accounts=[],busy=false
 async function push(){
  if(busy||!state.queue.length)return
  busy=true
  try{
   const msg=state.queue[0]
   const res=await fetch('https://exp.host/--/api/v2/push/send',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(msg),signal:AbortSignal.timeout(10000)})
   if(res.status===429||res.status>=500)throw Error()
   const ticket=(await res.json()).data
   if(ticket?.status!=='ok')console.warn('Push geweigerd. Controleer Expo en toestel.')
   state.queue.shift();save()
  }catch{console.warn('Push mislukt, nieuwe poging volgt.')}finally{busy=false}
 }
 function scan(){
  accounts=[]
  if(fs.existsSync(root))for(const f of fs.readdirSync(root).filter(x=>/^\d+_\w+\.txt$/.test(x))){
   let a
   try{
    const full=path.join(root,f)
    a=parse(fs.readFileSync(full,'utf8'),fs.statSync(full).mtimeMs,crypto.createHash('sha256').update(f).digest('hex').slice(0,16))
   }catch{continue}
   Object.defineProperty(a,"login",{value:f.split("_")[0]})
   const previous=state.seen[a.id]
   for(const [ticket,symbol,side,lots,action] of update(state,a,Date.now())){
    console.log(new Date().toISOString(),a.name,'EA-uitvoering',ticket)
    for(const to of state.devices)state.queue.push({to,title:'Team van Wijk · '+a.name,body:action+' · '+symbol+' '+side+' · '+Number(lots)+' lot',sound:'default',channelId:'trades',ttl:300})
   }
   if(previous?.length!==state.seen[a.id]?.length||previous?.at(-1)!==state.seen[a.id]?.at(-1))save()
   a.deals=a.deals.slice(-15).reverse()
   accounts.push(a)
  }
  push()
 }
 http.createServer((req,res)=>{
  res.setHeader('Cache-Control','no-store')
  const end=(n,data)=>{res.writeHead(n,{'Content-Type':'application/json'});res.end(JSON.stringify(data))}
  const auth=Buffer.from(req.headers.authorization||''),expected=Buffer.from('Bearer '+state.key)
  if(auth.length!==expected.length||!crypto.timingSafeEqual(auth,expected))return end(401,{})
  if(req.method==='POST'&&req.url==='/bt'){
   let body=''
   req.on('data',x=>{if(body.length<4096)body+=x})
   req.on('end',async()=>{
    try{
     if(body.length>4096)throw Error()
     const origin='http://127.0.0.1:18764'
     const html=await (await fetch(origin+'/backtest',{redirect:'error',signal:AbortSignal.timeout(3500)})).text()
     const token=html.match(/'X-Test-Key':'([a-f0-9]{64})'/)?.[1]
     if(!token)throw Error()
     const r=await fetch(origin+'/bt',{method:'POST',redirect:'error',headers:{origin,'X-Test-Key':token,'Content-Type':'application/json'},body,signal:AbortSignal.timeout(7000)})
     end(200,await r.json())
    }catch{end(200,{error:'Open eerst het V27-kantoor op de pc.'})}
   });return
  }
  if(req.method==='GET'&&req.url==='/accounts')return end(200,{accounts,now:Date.now()})
  if(req.method==='POST'&&req.url==='/draft'){
   if(!/^application\/json\b/.test(req.headers['content-type']||''))return end(415,{})
   let body=''
   req.on('data',x=>{if(body.length<=512)body+=x})
   req.on('end',()=>{
    try{
     if(body.length>512)return end(413,{})
     const o=JSON.parse(body),now=Date.now(),a=accounts.find(a=>a.id===o.id)
     if(!a||!a.server||Math.abs(now-a.time)>15000||!['BUY','SELL'].includes(o.side)||!symbols.includes(o.market)||Object.keys(o).sort().join()!=='id,market,side')return end(400,{})
     if(fs.existsSync(inbox)&&JSON.parse(fs.readFileSync(inbox)).until>now)return end(409,{})
     const d={ref:crypto.randomUUID(),until:now+300000,account:a.login,server:a.server,market:o.market,side:o.side}
     fs.writeFileSync(inbox+'.tmp',JSON.stringify(d),{mode:0o600})
     fs.renameSync(inbox+'.tmp',inbox)
     end(200,{received:true})
    }catch{end(400,{})}
   });return
  }
  if(req.method==='POST'&&req.url==='/device'){
   let token=''
   req.on('data',x=>{if(token.length<256)token+=x})
   req.on('end',()=>{
    if(!/^Expo(nent)?PushToken\[[\w-]{8,180}\]$/.test(token))return end(400,{})
    if(!state.devices.includes(token)){
     if(state.devices.length>=10)return end(409,{})
     state.devices.push(token)
    }
    state.queue.push({to:token,title:'Team van Wijk',body:'Testmelding voor dit toestel',sound:'default',channelId:'trades'})
    save();end(200,{})
   });return
  }
  end(404,{})
 }).listen(18769,'127.0.0.1',()=>{
  save()
  console.log('Android-monitor actief op 127.0.0.1:18769')
  console.log('Privésleutel voor de app (houd geheim):',state.key)
  scan();setInterval(scan,2000)
  require('node:worker_threads').parentPort?.postMessage('ready')
 })
}
