const fmt=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
const cache=new Map()
module.exports=(d,m)=>{
 if(!cache.has(d)){
 const t=d*86400000+12*3600000+1200000
 const local=t+(fmt.format(t)==='08:20'?0:3600000)
 if(fmt.format(local)!=='08:20')throw Error('tijdzone')
 cache.set(d,local)
 }
 return cache.get(d)+(m==='VroegLos'?-3600000:m==='LaatLos'?3600000:0)
}
