import React,{useEffect,useState} from 'react'
import {View,Image,Text,ScrollView,TextInput,Pressable,Platform,StatusBar,StyleSheet,Alert} from 'react-native'
import * as Secure from 'expo-secure-store'
import * as Push from 'expo-notifications'
import Constants from 'expo-constants'
Push.setNotificationHandler({handleNotification:async()=>({shouldShowBanner:true,shouldShowList:true,shouldPlaySound:true,shouldSetBadge:false})})
const mint='#65e5ac', red='#ff9e96', muted='#9aa8b7'
const s=StyleSheet.create({
 page:{flex:1,backgroundColor:'#0b1016'},card:{backgroundColor:'#131a22',borderRadius:18,borderWidth:1,borderColor:"#2a3541",padding:19,marginBottom:15,gap:12},
 row:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:6},
 text:{fontSize:15,color:'#edf3f5'},title:{fontSize:28,fontWeight:'700',color:'white'},
 field:{backgroundColor:'#0b1016',color:'white',padding:14,borderRadius:12},
 button:{backgroundColor:mint,borderRadius:14,alignItems:'center',padding:14,marginVertical:6}
})
function T({children,c,style}){return <Text style={[s.text,c&&{color:c},style]}>{children}</Text>}
function Button({label,run}){return <Pressable style={s.button} onPress={run}><T c="#09251f" style={{fontWeight:'700'}}>{label}</T></Pressable>}
const money=x=>Number(x).toLocaleString('nl-NL',{minimumFractionDigits:2,maximumFractionDigits:2})
const demo=['Vantage','Propfirm · Challenge'].map((name,i)=>({name,id:name,currency:i?'USD':'EUR',balance:i?50000:10000,equity:i?49981:10125.5,profit:i?-19:125.5,positions:[[i?'EURUSD':'XAUUSD',i?'SELL':'BUY','0.1',i?-19:125.5]],deals:[['18','EURUSD','BUY','0.2','In','12:40']]}))
function Card({a,now,sample,offline}){
 const [open,set]=useState(false)
 const fresh=!offline&&now-a.time<15000
 return <View style={s.card}>
 <Pressable accessibilityRole="button" onPress={()=>set(!open)}>
 <View style={s.row}><T style={{fontSize:18,fontWeight:'700',flex:1}}>{a.name}</T><T c={sample||fresh?mint:red}>{sample?'DEMO':fresh?'● Verbonden':'Verouderd'}</T></View>
 <T c={muted} style={{marginTop:18}}>Vermogen · {a.currency}</T>
 <T style={s.title}>{money(a.equity)}</T>
 <View style={s.row}><T c={muted}>Saldo {money(a.balance)}</T><T c={a.profit<0?red:mint}>{a.profit>0?'+':''}{money(a.profit)} open</T></View>
 {!sample&&<T c={muted} style={{fontSize:12,marginTop:8}}>Gemeten {new Date(a.time).toLocaleString('nl-NL')}</T>}
 <T c={mint} style={{marginTop:15}}>{open?'Details sluiten  −':'Posities ('+a.positions.length+') en EA-uitvoeringen  +'}</T>
 </Pressable>
 {open&&<><T c={muted}>Alle open posities</T>
 {a.positions.map(([symbol,side,vol,p],i)=><View key={i} style={s.row}><T>{symbol} · {side} {+vol}</T><T c={p<0?red:mint}>{money(p)}</T></View>)}
 <T c={muted}>Laatste EA-uitvoeringen · brokertijd</T>
 {!a.deals.length&&<T>Geen recente uitvoeringen</T>}
 {a.deals.map(([id,symbol,side,vol,action,date])=><View key={id}><T>{action} · {symbol} {side} {+vol}</T><T c={muted}>{date}</T></View>)}</>}
 </View>
}
async function request(cfg,token){
 const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),8000)
 try{
 const res=await fetch(cfg.url+(token?'/device':'/accounts'),{method:token?'POST':'GET',headers:{Authorization:'Bearer '+cfg.key},body:token||undefined,signal:controller.signal})
 if(!res.ok)throw Error('Controleer de sleutel en de monitor.')
 return await res.json()
 }finally{clearTimeout(timer)}
}
export default function App(){
 const [cfg,save]=useState(null),[url,U]=useState(''),[key,K]=useState(''),[data,D]=useState(null),[error,E]=useState(false),[now,N]=useState(Date.now()),[setup,S]=useState(false)
 useEffect(()=>{Secure.getItemAsync('monitor').then(v=>{if(v)save(JSON.parse(v))}).catch(()=>E(true))},[])
 useEffect(()=>{
  if(!cfg)return
  let active=true,timer
  async function poll(){
   try{const x=await request(cfg);if(active){D({...x,received:Date.now()});E(false)}}
   catch{if(active)E(true)}
   if(active)timer=setTimeout(poll,4000)
  }
  poll();const clock=setInterval(()=>N(Date.now()),1000)
  return ()=>{active=false;clearInterval(clock);clearTimeout(timer)}
 },[cfg])
 async function connect(){
  const next={url:url.trim().replace(/\/$/,''),key:key.trim()}
  if(!/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.ts\.net$/i.test(next.url)||!/^([a-f0-9]{48})$/.test(next.key))return Alert.alert('Controleer je Tailscale-adres en privésleutel')
  try{await request(next);await Secure.setItemAsync('monitor',JSON.stringify(next));D(null);save(next);K('');S(false)}
  catch{Alert.alert('Geen verbinding','Controleer Tailscale, de monitor en de sleutel.')}
 }
 async function register(){
  try{
   if(Platform.OS==='android')await Push.setNotificationChannelAsync('trades',{name:'EA-uitvoeringen',importance:Push.AndroidImportance.HIGH})
   if(!(await Push.requestPermissionsAsync()).granted)return Alert.alert('Geef toestemming in je telefooninstellingen.')
   const projectId=Constants.easConfig?.projectId||Constants.expoConfig?.extra?.eas?.projectId
   if(!projectId)throw Error()
   const t=await Push.getExpoPushTokenAsync({projectId})
   await request(cfg,t.data);Alert.alert('Testmelding aangevraagd','Controleer of je de melding ontvangt.')
  }catch{Alert.alert('Registratie mislukt','Controleer je internetverbinding en de pushconfiguratie van deze build.')}
 }
 return <View style={s.page}><StatusBar barStyle="light-content"/><ScrollView contentContainerStyle={{paddingHorizontal:20,paddingTop:70,paddingBottom:60}} keyboardShouldPersistTaps="handled">
 <View style={{flexDirection:'row',alignItems:'center',gap:12,marginBottom:24}}>
 <Image source={require('./icon.png')} style={{width:43,height:43,borderRadius:11}}/>
 <View><T style={{fontWeight:'700',fontSize:19}}>Team van Wijk</T><T c={muted} style={{letterSpacing:1.6,fontSize:10}}>TRADING OPERATIONS</T></View></View>
 <T c={mint} style={{letterSpacing:1.5,fontSize:11}}>━━  FOREX &amp; GOUD</T>
 <View style={[s.row,{marginVertical:20}]}><T style={s.title}>Rekeningen</T><Pressable onPress={()=>S(!setup)}><T c={mint}>{setup?'Terug':cfg?'Meldingen':'Koppelen'}</T></Pressable></View>
 {setup&&<View style={s.card}>{cfg?<><T>Bij elke EA-uitvoering stuurt de pc de rekeningnaam en tradedetails via Expo naar dit toestel. Deze kunnen op je vergrendelscherm verschijnen.</T><Button label="Activeer en test meldingen" run={register}/><T c={muted}>Trek eerst op de pc de toegang in met --reset. Lokaal wissen stopt pushberichten niet.</T><Button label="Lokale koppeling wissen" run={async()=>{await Secure.deleteItemAsync('monitor');save(null);D(null);U('');K('')}}/></>:<>
 <T>Verbind met je eigen Windows-monitor</T>
 <TextInput style={s.field} placeholderTextColor={muted} placeholder="https://pc.voorbeeld.ts.net" autoCapitalize="none" autoCorrect={false} value={url} onChangeText={U}/>
 <TextInput style={s.field} placeholderTextColor={muted} placeholder="Privésleutel monitor" secureTextEntry value={key} onChangeText={K}/>
 <Button label="Verbinden" run={connect}/></>}</View>}
 {!cfg&&<T c={mint} style={{marginBottom:16}}>Voorbeeld met fictieve bedragen</T>}
 {cfg&&<T c={error?red:muted} style={{marginBottom:16}}>{error?'Offline · controleer pc en Tailscale':!data?'Verbinden…':!data.accounts.length?'Geen metingen. Controleer TeamMonitor in MT5.':'Alleen meekijken · laatste metingen'}</T>}
 {(cfg?data?.accounts||[]:demo).map(a=><Card key={a.id} a={a} now={data?data.now+now-data.received:now} sample={!cfg} offline={error}/>)}
 </ScrollView></View>
}
