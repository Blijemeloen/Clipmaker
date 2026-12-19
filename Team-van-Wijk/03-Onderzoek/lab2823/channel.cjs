const original=require('./profile.cjs')
const modes=['base',...[1,3,5].flatMap(k=>['outside','middle','confirm','slope','align','conflict','reject'].map(s=>s+k))]
module.exports=(bars,start,end)=>original(bars,start,end).filter(x=>x.br||!x.prior).map(x=>{
 const c=bars[x.i-1].c,base=x.br?x.unanimous:(x.strongOnly?0:Math.sign(c-bars[x.i-6].o))
 const out={i:x.i,t:x.t,typical:x.typical,base}
 if(!base)return out
 const box=q=>[Math.max(...q.map(r=>r.hi)),Math.min(...q.map(r=>r.lo))]
 for(const k of [1,3,5]){
 const [hi,lo]=box(x.history.slice(0,k)),[a,b]=box(x.history.slice(k,2*k))
 const outside=c>hi?1:c<lo?-1:0,side=Math.sign(c-(hi+lo)/2)
 const slope=hi>a&&lo>b?1:hi<a&&lo<b?-1:0
 const recent=bars.slice(x.i-12,x.i)
 const up=recent.some(r=>r.h>hi),down=recent.some(r=>r.l<lo)
 const reject=!outside&&up!==down?(up?-1:1):0
 out['outside'+k]=outside||base
 out['middle'+k]=outside||-side||base
 out['confirm'+k]=outside===-base?0:base
 out['slope'+k]=slope||base
 out['align'+k]=slope===-base?0:base
 out['conflict'+k]=x.strongOnly&&x.strongOnly!==x.any?slope||base:base
 out['reject'+k]=reject||outside||base
 }
 return out
})
module.exports.modes=modes
