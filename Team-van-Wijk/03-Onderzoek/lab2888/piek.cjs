const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',hour:'2-digit',hourCycle:'h23'})
function histories(bars){
 const out=new Map()
 for(let i=0;i<bars.length;i++){
 const t=bars[i].t,d=Math.floor(t/D)
 if(t<Date.UTC(2022,8,1)||t%D!==6*3600000||(d+3)%7>=5||bars[i+131]?.t!==t+131*B)continue
 const opts=[]
 for(let j=i;j<i+132;j+=6){
 const a=bars.slice(j,j+6),sum=a.reduce((s,z)=>s+(z.h-z.l),0)
 opts.push({sum,span:Math.max(...a.map(z=>z.h))-Math.min(...a.map(z=>z.l)),dir:Math.sign(a.at(-1).c-a[0].o),uk:2*Number(fmt.format(bars[j].t))+(j-i)/6%2})
 }
 opts.sort((a,b)=>b.sum-a.sum)
 out.set(d,opts)
 }
 return out
}
function robust(x,method,hist){
 const day=Math.floor(x.t/D),h=[]
 for(let d=day-1;d>=day-80&&h.length<20;d--){
 const a=hist.get(d)
 if(!a)continue
 let v=a[0]
 if(method==='Span')v=a.reduce((u,z)=>u.span>=z.span?u:z)
 if(method==='Mix')v=a.reduce((u,z)=>u.sum+u.span>=z.sum+z.span?u:z)
 if(method.startsWith('Centrum')&&a[1].sum>=a[0].sum*(method==='Centrum95'?.95:.90)){
 const group=a.filter(z=>z.sum>=v.sum*(method==='Centrum95'?.95:.90))
 v={uk:group.reduce((s,z)=>s+z.uk,0)/group.length,dir:Math.sign(group.reduce((s,z)=>s+z.dir,0))}
 }
 h.push(v)
 }
 if(h.length!==20)return x.base
 const median=a=>{const z=a.map(v=>v.uk).sort((a,b)=>a-b);return method==='Boven'?z[5]:method==='Onder'?z[4]:(z[4]+z[5])/2}
 const a=h.slice(0,10),b=h.slice(10)
 const vote=Math.sign(a.reduce((s,z)=>s+z.dir,0))
 const dir=median(a)-median(b)<=-2&&vote?vote:x.base
 if(method==='VierLos')assert.equal(dir,x.basis)
 return dir
}
