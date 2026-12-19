const read=require('../lab2884/test.cjs').read,D=86400000
for(const feed of ['mt','oud']){
const b=read(process.argv[2]+'/'+feed).filter(x=>x.t>=Date.UTC(2025,5,1)&&x.t<Date.UTC(2025,8,16))
const x=require('../lab2823/profile.cjs')(b,Date.UTC(2025,8,15),Date.UTC(2025,8,16))[0]
const h=[...require('../lab2823/peak.cjs').history(b,Date.UTC(2025,8,15),Date.UTC(2025,8,15)).values()].slice(-20)
console.log(feed,x?.any,x?.strongOnly,x?.unanimous,h.map(a=>[a.uk,a.dir].join(':')).join(' '))}
