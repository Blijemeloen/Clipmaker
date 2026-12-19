const signals=require('./historical.cjs'),day=86400000,H=3600000,assert=require('assert/strict')
const ny=new Intl.DateTimeFormat('en-GB',{timeZone:'America/New_York',hour:'2-digit',hourCycle:'h23'})
const noon=d=>d*day+(30-Number(ny.format(d*day+18*H)))*H
assert.equal(noon(Date.UTC(2024,2,8)/day)%day,17*H)
assert.equal(noon(Date.UTC(2024,2,11)/day)%day,16*H)
module.exports=(bars,start,end)=>{
 const seq=signals(bars,start,end)
 const index=new Map()
 for(let j=0;j<bars.length;j++){
 const t=bars[j].t
 if(t%H===0&&[16,17].includes(new Date(t).getUTCHours()))index.set(t,j)
 }
 for(const x of seq){
 let d=Math.floor(x.t/day)
 x.early=noon(d)%day/60000-225
 const prices=[],dirs=[],strong=[];x.select=0;x.strongOnly=0;x.pure=0
 x.unanimous=x.vote=x.trend=x.any
 for(let k=1;k<=5;k++){
 d-=(d+3)%7===0?3:1
 const t=noon(d),j=index.get(t)
 x['day'+k]=x.any
 if(j===undefined||bars[j+47]?.t!==t+47*300000)continue
 assert(j+47<x.i)
 const slice=bars.slice(j,j+48)
 prices.push(slice.map(b=>b.c))
 const hi=Math.max(...slice.map(v=>v.h)),lo=Math.min(...slice.map(v=>v.l))
 const diff=slice.at(-1).c-slice[0].o,dir=Math.sign(diff)
 if(!dir)continue
 dirs.push(dir)
 const retained=dir*(bars[x.i-1].c-(hi+lo)/2)>0
 if(Math.abs(diff)/(hi-lo)>=.5&&retained){
 x['day'+k]=dir
 strong.push(dir)
 }
 }
 for(const k of ['drift','returnMid','escape','thin','mix','edge','pivot'])x[k]=0
 if(prices.length===5){
 const sorted=prices.flat().sort((a,b)=>a-b),mid=(sorted[119]+sorted[120])/2,c=bars[x.i-1].c
 const median=v=>v.slice().sort((a,b)=>a-b)[Math.floor(v.length/2)]
 const shift=Math.sign(median(prices.slice(0,2).flat())-median(prices.slice(3).flat()))
 const away=Math.sign(c-mid),outside=c>sorted[215]||c<sorted[24]
 const width=.25*x.typical
 const above=sorted.filter(v=>v>c&&v<=c+width).length,below=sorted.filter(v=>v<c&&v>=c-width).length
 const thin=Math.sign(below-above)||x.any
 x.drift=shift
 x.returnMid=-away
 x.escape=outside?away:-away
 x.thin=thin
 x.mix=thin
 x.edge=outside?away:shift
 x.pivot=outside?-away:thin
 }
 if(dirs.length===5){
 const sum=dirs.reduce((a,b)=>a+b,0)
 x.vote=Math.sign(sum);x.pure=x.vote
 if(Math.abs(sum)>=3)x.trend=Math.sign(sum)
 x.complete=1
 }
 if(strong.length>=2&&strong.every(v=>v===strong[0])){x.unanimous=strong[0];x.strongOnly=strong[0]} x.mix=x.strongOnly||x.mix; x.select=x.strongOnly||x.pure
 x.blend=x.strongOnly||x.drift; x.blendEdge=x.strongOnly||x.edge; x.agree=x.strongOnly===x.drift?x.drift:0; x.confirm=x.drift===x.any?x.drift:x.strongOnly; x.defaultDrift=x.drift||x.any
 }
 return seq
}
