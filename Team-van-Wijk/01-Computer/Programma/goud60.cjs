// Backtest only. All bars in history are closed before entry.
const name='Van Wijk · Goud 60'
function plan(history,at,bid,spread){
 const h=history.H1,m=history.M15
 if(at%900000||h.length<21||m.length<5||m.at(-1).t+900000!==at)return null
 const hour=new Date(at).getUTCHours()
 if(hour<6||hour>=18)return null
 const atr=h.slice(-14).reduce((s,x)=>s+x.h-x.l,0)/14
 const move=h.at(-1).c-h.at(-17).c,sign=Math.sign(move)
 if(!atr||Math.abs(move)<1.5*atr||spread>.1*atr)return null
 const a=m.at(-1),prior=m.slice(-5,-1)
 if(!prior.some(x=>(x.c-x.o)*sign<0))return null
 const level=sign>0?Math.max(...prior.map(x=>x.h)):Math.min(...prior.map(x=>x.l))
 if((a.c-level)*sign<=0||(a.c-a.o)*sign<.2*atr||Math.abs(bid-a.c)>.15*atr)return null
 const entry=bid+(sign>0?spread:0)
 return {strategy:name,direction:sign>0?'LONG':'SHORT',entry,stop:entry-sign*atr,target:entry+sign*3*atr,reason:'Hervatting na tegenbeweging'}
}
module.exports={name,plan}
