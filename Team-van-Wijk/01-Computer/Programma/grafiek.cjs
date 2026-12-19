const {execFile}=require('node:child_process')
const path=require('node:path')
const fs=require('node:fs/promises')
const bars=1000000
function config(){
 return '[Charts]\r\nMaxBars='+bars+'\r\n'
}
let busy=false
async function start(){
 const data=config()
 if(process.platform!=='win32')throw Error('Start MT5 vanaf het Windows-kantoor.')
 if(busy)throw Error('Er staat al een keuzescherm open.')
 busy=true
 try{
  const dir=path.join(process.env.LOCALAPPDATA,'TeamMobile','Charts')
  await fs.mkdir(dir,{recursive:true})
  const file=path.join(dir,'bars-'+bars+'.ini')
  await fs.writeFile(file,data,'ascii')
  const ps=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe')
  const script=await fs.readFile(path.join(__dirname,'kies-mt5.txt'),'utf8')
  return await new Promise((resolve,reject)=>{
   execFile(ps,['-NoProfile','-STA','-Command',script],{windowsHide:true,timeout:180000,env:{...process.env,TVW_CHARTS:file,TVW_BARS:String(bars)}},(err,out)=>{
    if(err)return reject(Error('Windows kon het MT5-keuzescherm of de start niet voltooien. Gebruik eventueel Ctrl+O in MT5.'))
    switch(out.trim()){
     case 'cancel':return resolve({message:'Geannuleerd. MT5 is niet gestart.'})
     case 'running':return resolve({message:'Deze MT5 draait al. Sluit hem zelf op een veilig moment en probeer opnieuw.'})
     case 'invalid':return resolve({message:'Selecteer een geldig, door MetaQuotes ondertekend terminal64.exe.'})
     case 'sent':return resolve({message:'Startopdracht verstuurd. Controleer de werkelijke limiet bij Backtesten → Rekeningen vernieuwen.'})
     default:return reject(Error('MT5-start niet bevestigd.'))
    }
   })
  })
 }finally{busy=false}
}
module.exports={start,config}
