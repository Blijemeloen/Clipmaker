from pathlib import Path
import tempfile,sys,datetime as dt,csv,hashlib,gzip,subprocess
from zoneinfo import ZoneInfo
p=Path(sys.argv[1])
assert hashlib.sha256(p.read_bytes()).hexdigest()=='a52d0cd93e66c9859b19ff6e2d246b8a4329ffa92da558a9da69db1f01ebf206'
old=Path('../lab2717/data.csv')
assert hashlib.sha256(old.read_bytes()).hexdigest()=='14d95eb03a90bc32897e070969b0e046de60c8daf3a124dc76898533ec419b29'
ny=ZoneInfo('America/New_York')
def utc(t):
 off=7+int(t.replace(tzinfo=ny).utcoffset().total_seconds()/3600)
 return int(t.replace(tzinfo=dt.timezone.utc).timestamp())-3600*off
with tempfile.TemporaryDirectory() as tmp:
 d=Path(tmp)
 (d/'oud').symlink_to(old.resolve())
 with (d/'mt').open('w') as m,(d/'puur').open('w') as u:
  with old.open() as f:
   m.write(next(f))
   for line in f:
    t=int(line.split(';')[0])
    if t>=1672531200:break
    if t>=1661990400:m.write(line)
  print('time;open;high;low;close;spread',file=u)
  prior=0
  with p.open() as f:
   next(f)
   for i,r in enumerate(csv.reader(f,delimiter='\t'),1):
    t=utc(dt.datetime.fromisoformat(r[0].replace('.','-')+'T'+r[1]))
    o,h,l,c=map(float,r[2:6])
    assert len(r)==9 and t>prior and t%300==0 and h>=max(o,c)>=min(o,c)>=l>0
    prior=t
    for target in [m,u]:print(t,*r[2:6],r[8],sep=';',file=target)
   assert i==281338
 (d/'eind').symlink_to(d/'mt')
 s=Path('../lab2884/run.cjs').read_text()
 s=s[:s.index('const modes=')]+"const modes=['VierLos']\n"+s[s.index('p.shock='):]
 s=s[:s.index('for(const [feed,file,top]')]+"""for(const feed of ['oud','mt','eind']){
 const file=process.argv[2]+'/'+feed,top=2026,finish=feed==='eind'?Date.UTC(2026,11,19):Date.parse(p.lastExclusive)
 """+s[s.index('const bars=read'):]
 s=s[:s.index(' const cache=new Map()')]+Path('slot.txt').read_text()
 s=s.replace(",['shock',0]",'')
 s=s.replace("const raw=variants[m].filter","if(feed==='eind'&&(y!==2026||cost!=='high'||lag))continue;for(const rule of ['VierLos','Helft','Derde','TweeDerde','EenSlot','Achter','Vroeg','Later']){p.borg=rule;const raw=variants[m].filter")
 engine=Path('../lab2884/test.cjs').read_text().replace('if(t.gap){','if(t.gap){r.gapTime=x.t;')
 assert engine.count('   penultimate=previousClose')==1
 engine=engine.replace('let stop=-dist','let pending=-Infinity,stop=-dist').replace('   penultimate=previousClose',Path('bescherming.txt').read_text()+'   penultimate=previousClose')

 with open('resultaat.csv','wb') as f:
  f.write(subprocess.check_output(['node','-',tmp],input=("const sim={exports:{}};((module)=>{"+engine+"\n})(sim);\n"+s.replace("require('./test.cjs')","sim.exports")).encode()))
