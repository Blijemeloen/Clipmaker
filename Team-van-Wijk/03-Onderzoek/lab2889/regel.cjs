function choose(b,x,rule){
 if(rule==='VierLos')return x
 const i=x.i,k=i-(x.t%D-3600000)/B
 if(k>=i||b[k-12]?.t!==x.t-(i-k+12)*B)return x
 const h=b.slice(k-12,k),a=b.slice(k,i),last=a.at(-1),c=last.c
 const hi=Math.max(...h.map(z=>z.h)),lo=Math.min(...h.map(z=>z.l))
 const pad=rule==='Marge'?.36:0
 const up=a.some(z=>z.h>hi+pad),down=a.some(z=>z.l<lo-pad)
 const back=c>lo+pad&&c<hi-pad&&up!==down?(up?-1:1):0
 const cross=c>hi+pad&&down?1:c<lo-pad&&up?-1:0
 const weak=Math.max(c-hi,lo-c),flip=weak>0&&weak<.25*(last.h-last.l)?(c>hi?-1:1):0
 const vote=rule==='Terug'?back:rule==='Kruis'?cross:rule==='Zwak'?flip:back||cross
 return {...x,basis:vote||(rule==='Zonder'?x.base:x.basis)}
}
