function choose(b,x,rule){
 if(rule==='VierLos')return x
 const i=x.i,k=i-(x.t%D-3600000)/B
 if(k>=i||b[k-12]?.t!==x.t-(i-k+12)*B)return x
 const h=b.slice(k-12,k),a=b.slice(k,i),c=a.at(-1).c
 const pad=rule==='Ruimte'?.36:0
 const hi=Math.max(...h.map(z=>z.h))+pad,lo=Math.min(...h.map(z=>z.l))-pad
 const prior=rule==='Eerder'?a.slice(0,-1):a
 const vote=c>hi&&prior.some(z=>z.l<lo)?1:c<lo&&prior.some(z=>z.h>hi)?-1:0
 if(!vote||vote===x.basis)return x
 if(rule==='Vasthouden'){
 if(b[i+1]?.t!==x.t+B)return {...x,invalid:true}
 const stays=vote>0?b[i].c>hi:b[i].c<lo
 return {...x,i:i+1,t:x.t+B,basis:stays?vote:x.basis}
 }
 return {...x,basis:vote}
}
