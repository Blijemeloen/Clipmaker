from check import *
import subprocess,tempfile,os
root=Path.cwd().parent
a=load('M15')
assert hashlib.sha256(Path(sys.argv[1],'M15.csv').read_bytes()).hexdigest()=='3970f89127e80b109c62d2483562c4e78fad34927566c90e036a02732a808c7e'
ny=ZoneInfo('America/New_York')
def utc(t):
 off=7+int(t.replace(tzinfo=ny).utcoffset().total_seconds()/3600)
 return int(t.replace(tzinfo=dt.timezone.utc).timestamp())-3600*off
mt={utc(t):r[:4] for t,r in a.items()}
assert len(mt)==len(a) and sorted(mt)==list(mt)
old={};g=[]
with open('../lab2717/data.csv')as f:
 next(f)
 for line in f:
  t,o,h,l,c,*rest=line.split(';');t=int(t)
  if t<1661990400:continue
  if t%900==0:g=[]
  g.append((t,float(o),float(h),float(l),float(c)))
  if t%900==600 and len(g)==3 and g[0][0]==t-600:
   old[t-600]=(g[0][1],max(b[2] for b in g),min(b[3] for b in g),g[-1][4])
prior={t:r for t,r in old.items() if t<1672531200}
with tempfile.TemporaryDirectory(dir=os.getenv('TMPDIR')) as tmp:
 d=Path(tmp);w=d/'work';w.mkdir()
 for k in ('lab2840','lab2882'):(d/k).symlink_to(root/k)
 for name,rows in [('oud',old),('mt',prior|mt),('puur',mt),('eind',prior|mt)]:
  with (w/name).open('w')as f:
   print('t;o;h;l;c',file=f)
   for t,r in rows.items():print(t,*r,sep=';',file=f)
 def adapt(folder,file,pairs):
  s=Path('..',folder,file+'.cjs').read_text()
  for k,v in pairs:
   assert k in s,k
   s=s.replace(k,v)
  (w/(file+'.cjs')).write_text(s)
 bar=('300000','900000')
 (w/'hours.json').symlink_to(root/'lab2823/hours.json')
 adapt('lab2823','hour',[bar,('288','96'),('12','4'),('11','3'),('j-6','j-2')])
 adapt('lab2823','historical',[('===192','===64')])
 adapt('lab2823','profile',[bar,('j+47','j+15'),('t+47','t+15'),('j+48','j+16'),('[119]','[39]'),('[120]','[40]'),('[215]','[71]'),('[24]','[8]')])
 adapt('lab2823','channel',[('x.i-6','x.i-2'),('x.i-12','x.i-4')])
 adapt('lab2823','pressure',[('24,96,288,864','8,32,96,288'),('k+=6','k+=2'),('k+5','k+1')])
 adapt('lab2823','peak',[bar,('./trail.cjs','../lab2840/trail.cjs'),('131','43'),('132','44'),('j+=6','j+=2'),('j+6','j+2'),('j+5','j+1'),('(j-i)/6','(j-i)/2'),('smooth96','smooth32')])
 adapt('lab2882','stem',[('../lab2823/peak','./peak')])
 adapt('lab2882','trend',[bar,('191','63'),('1015','1005')])
 adapt('lab2840','tijd',[bar,('12','4'),('z[5]+z[6]','z[1]+z[2]'),('<=6','<=2'),('-2:6','-2:2')])
 adapt('lab2884','test',[bar,('1015','1005'),('if(t.gap){','if(t.gap){r.gapTime=x.t;'),('const when=require','const when=600000+require')])
 s=Path('../lab2884/run.cjs').read_text()
 s=s[:s.index('const modes=')]+"const modes=['VierLos']\n"+s[s.index('p.shock='):]
 s=s[:s.index('for(const [feed,file,top]')]+"""for(const feed of ['mt','oud','puur','eind']){
 const file=feed,top=2026,finish=feed==='eind'?Date.UTC(2026,11,19):Date.parse(p.lastExclusive)
 """+s[s.index('const bars=read'):]
 s=s[:s.index(' const cache=new Map()')]+Path('einde.txt').read_text()
 for k,v in [bar,('../lab2882/stem','./stem'),('../lab2882/trend','./trend'),('../lab2840/tijd','./tijd'),('k-13','k-5'),('13*B','5*B'),('a[5]+a[6]','a[1]+a[2]'),(",['shock',0]",'')]:
  assert k in s
  s=s.replace(k,v)
 (w/'run.cjs').write_text(s)
 import gzip
 with gzip.open('starts.csv.gz','wb') as f:f.write(subprocess.check_output(['node','run.cjs'],cwd=w))
