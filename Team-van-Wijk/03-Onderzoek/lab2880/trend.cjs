const D=86400000,B=300000,assert=require('assert/strict')
function add(b,xs,feed){
 const days=new Map(),seq=[],hist=[],stats=[]
 for(let i=191;i<b.length;i++){
 const t=b[i].t,d=Math.floor(t/D)
 if(t<Date.UTC(2023,0,1)||t%D!==1015*60000||(d+3)%7>=5||b[i-191].t!==t-191*B)continue
 let dist=0
 for(let k=i-191;k<i;k++)dist+=Math.abs(b[k+1].o-b[k].o)
 if(dist)days.set(d,(b[i].o-b[i-191].o)/dist)
 }
 const all=[...days];let k=0
 const q=z=>z.map(Math.abs).sort((a,b)=>a-b)[29]
 for(const x of xs){
 const d=Math.floor(x.t/D)
 while(k<all.length&&all[k][0]<d){
 seq.push(all[k++][1])
 if(seq.length>=3)hist.push(seq.slice(-3).reduce((a,c)=>a+c)/3)
 }
 if(hist.length<43)continue
 assert(all[k-1][0]<d)
 const s=hist.at(-1),cut=q(hist.slice(-43,-3))
 x.fore=Math.abs(s)>cut?Math.sign(s):0
 stats.push([new Date(x.t).toISOString().slice(0,10),x.fore,x.basis,days.has(d)?(Math.abs(days.get(d))>q(seq.slice(-40))?Math.sign(days.get(d)):0):null])
 }
 require('fs').writeFileSync(feed+'.json',JSON.stringify(stats))
}
function act(b,x,m,opt,w,lag){
 const a=opt(lag)
 if(!x.fore)return a
 if(m==='TrendLos')return {...a,dir:x.fore}
 if(m==='TegenLos')return {...a,dir:-x.fore}
 if(x.fore===x.basis)return a
 if(m==='SlaLos')return {...a,dir:0}
 if(m==='RemLos')return {...a,risk:.006}
 if(m==='WachtLos')return opt(w+lag)
 if(m==='BreekLos'){
 const j=x.i,d=x.basis
 if(b[j-6]?.t!==x.t-6*B)return {...a,invalid:true}
 const edge=Math.max(...b.slice(j-6,j).map(v=>d>0?v.h:-v.l))
 for(let i=0;i<6;i++){
 if(b[j+i]?.t!==x.t+i*B)return {...a,invalid:true}
 if(d*b[j+i].c>edge)return opt(i+1+lag)
 }
 return {...a,dir:0}
 }
 return a
}
module.exports={add,act}
