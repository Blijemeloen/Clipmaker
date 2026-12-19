const peak=require('../lab2823/peak.cjs'),D=86400000,assert=require('assert/strict')
const med=a=>{a=a.map(r=>r.uk).sort((a,b)=>a-b);return (a[a.length>>1]+a[(a.length-1)>>1])/2}
const vote=a=>Math.sign(a.reduce((s,v)=>s+v.dir,0))
module.exports=(bars,last)=>{
 const start=Date.UTC(2023,0,1),h=peak.history(bars,start,last)
 return peak(bars,start,last).map(({i,t,base,Basis,typical})=>{
 const d=Math.floor(t/D),hist=[]
 for(let j=d-1;j>=d-80&&hist.length<20;j--)if(h.has(j))hist.push(h.get(j))
 const a=hist.slice(0,10),b=hist.slice(10)
 assert.equal(Basis,b.length===10&&med(a)-med(b)<=-2&&vote(a)?vote(a):base)
 let timing=0,sign=0,both=0
 if(Basis!==base)for(let k=0;k<20;k++){
 const x=a.filter((_,j)=>k!==j),y=b.filter((_,j)=>k!==j+10)
 const ok=med(x)-med(y)<=-2,same=vote(x)===Basis
 timing+=+ok;sign+=+same;both+=+(ok&&same)
 }
 return {i,t,typical,base,basis:Basis,dir:Basis,both,sign,timing}
 })
}
