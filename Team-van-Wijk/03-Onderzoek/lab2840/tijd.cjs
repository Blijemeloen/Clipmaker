const B=300000,D=86400000
module.exports=(b,x,m)=>{
 if(['Basis','Duur','Los'].includes(m))return 0
 const j=x.i,k=j-(x.t%D-3600000)/B
 if(k>j||b[k]?.t!==x.t-x.t%D+3600000||b[j-12]?.t!==x.t-12*B)return 0
 const z=b.slice(j-12,j).map(v=>v.c).sort((a,b)=>a-b)
 const med=(z[5]+z[6])/2,open=b[k].o
 const ok=c=>(m==='Open'||x.basis*(c-med)>=0)&&(m==='Mediaan'||x.basis*(c-open)>=0)
 if(ok(b[j-1].c))return 0
 for(let n=1;n<=6;n++){
 if(b[j+n-1]?.t!==x.t+(n-1)*B)return -1
 if(m!=='Klok'&&ok(b[j+n-1].c))return n
 }
 return m==='Strikt'?-2:6
}
