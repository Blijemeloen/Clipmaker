const http=require('node:http'),os=require('node:os'),random=()=>require('node:crypto').randomBytes(24).toString('hex')
const QR=require('./QRCode'),html=require('node:fs').readFileSync(__dirname+'/mobiel.html')
const privateIp=ip=>/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip)
const interfaces=Object.entries(os.networkInterfaces()).flatMap(([name,list])=>list.filter(i=>i.family==='IPv4'&&privateIp(i.address)).map(i=>({...i,name})))
function listen(net){
 const host=net.address+':18765',token=random(),url='http://'+host+'/#'+token
 const qr=new QR(5,0)
 qr.addData(url);qr.make()
 const pixels=qr.modules.flatMap((row,y)=>row.map((on,x)=>on?'M'+x+' '+y+'h1v1h-1z':'')).join('')
 const local='127.0.0.1:18766'
 const server=http.createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store')
  res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'")
  res.setHeader('Referrer-Policy','no-referrer')
  const deny=()=>res.writeHead(403).end()
  const ip=req.socket.remoteAddress, mask=net.netmask.split('.')
  if(req.headers.host!==host||req.method!=='GET'||!privateIp(ip)||!ip.split('.').every((n,i)=>(n&mask[i])===(net.address.split('.')[i]&mask[i])))return deny()
  if(req.url==='/')return res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'}).end(html)
  if(req.url!=='/stand'||req.headers.authorization!=='Bearer '+token)return deny()
  try{
   const r=await fetch('http://127.0.0.1:18764/tvw/portfolio',{signal:AbortSignal.timeout(2100),redirect:'error'})
   if(!r.ok)throw Error()
   const p=await r.json()
   const {balance,equity,at,currency,mode}=p
   const data=p.live?{live:true,balance,equity,at,currency,mode,positions:p.positions.map(({market,side,volume,entry,price,sl,tp,pnl,swap,slMoney,tpMoney})=>({market,side,volume,entry,price,sl,tp,pnl:pnl+(swap||0),slMoney,tpMoney,bars:(p.liveBars?.[market]?.M15||[]).slice(-45)})),closed:p.closed.map(({market,side,closed,pnl})=>({market,side,closed,pnl}))}:{live:false}
   res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(data))
  }catch{res.writeHead(503).end()}
 })
 server.on('error',()=>{console.log('Kan telefoonpoort 18765 niet openen. Sluit een eerdere Telefoon.cmd.');process.exit(1)})
 server.listen(18765,net.address,()=>{
  const page=http.createServer((req,res)=>{
   if(req.headers.host!==local||req.url!=='/'||req.method!=='GET')return res.writeHead(403).end()
   res.writeHead(200,{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'"}).end(`<!doctype html><html lang="nl"><title>Telefoon koppelen</title><style>body{background:#0b1118;color:white;font:18px system-ui;text-align:center;padding:4vh}b{color:#67e7bb}svg{width:min(380px,80vw);border-radius:16px;background:white}</style><b>TEAM VAN WIJK &nbsp; / &nbsp; MEEKIJKEN</b><h1>Scan met je telefoon</h1><p>Verbind beide apparaten met dezelfde vertrouwde thuiswifi.</p><svg viewBox="-4 -4 45 45" shape-rendering="crispEdges"><path d="${pixels}"/></svg><p>${host} · Alleen bekijken</p><p>Houd deze code privé. Sluit Telefoon.cmd om de toegang te stoppen.</p></html>`)
  })
  page.on('error',()=>{console.log('Koppelpagina bezet. Sluit de vorige telefoonstarter.');process.exit(1)})
  page.listen(18766,'127.0.0.1',()=>{
   console.log('Open op de pc http://'+local+'/ en scan de QR-code. Laat dit venster open.')
   if(process.platform==='win32')require('node:child_process').exec('start "" http://127.0.0.1:18766/')
  })
 })
}
if(!interfaces.length)console.log('Geen lokaal netwerk gevonden. Verbind je pc met je thuisnetwerk.')
else if(interfaces.length===1)listen(interfaces[0])
else{
 interfaces.forEach((v,i)=>console.log(i+1,v.name,v.address))
 const rl=require('node:readline').createInterface({input:process.stdin,output:process.stdout})
 rl.question('Kies het nummer van je thuisnetwerk (wifi of ethernet): ',n=>{rl.close();if(interfaces[+n-1])listen(interfaces[+n-1]);else console.log('Ongeldige keuze.')})
}
