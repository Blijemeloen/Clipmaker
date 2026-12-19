const session=require('./omkeer.cjs')
module.exports=function(data,q){
 const all=q.plan.flatMap(rule=>{
  const start=rule.start+(q.shift||0)
  return session(data,{...rule,start,finish:start+1,every:1440,pause:0,skip:true})
 }).sort((a,b)=>a.at-b.at)
 const trades=[]
 for(const t of all)if(!trades.length||trades.at(-1).end<t.at)trades.push(t)
 return trades
}
