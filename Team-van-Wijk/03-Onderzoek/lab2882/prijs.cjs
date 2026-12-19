module.exports=(b,x,m,opt,w,lag)=>{
 const d=Math.max(2.5,.15*x.typical)
 const size=Math.min(30,Math.floor(79.25/(d+.03)))
 const burden=size?(.36*size+.75)/((d+.03)*size+.75):Infinity
 const c=burden>=(m==='MinLos'?.115:m==='PlusLos'?.125:.12)
 const q=x[m==='TwintigLos'?'q20':m==='ZestigLos'?'q60':'q40']
 const active=c&&(m==='TwaalfLos'||(q??(m!=='KoudLos')))
 if(typeof active!=='boolean')throw Error(m)
 const n=Number(active)
 const skip=n&&x.basis*(b[x.i].c-b[x.i].o)<=0
 return {...opt(n+lag),dir:skip?0:x.basis,actief:active,standaard:true,alternatief:w<0?{...x,invalid:true}:opt(w+lag)}
}
