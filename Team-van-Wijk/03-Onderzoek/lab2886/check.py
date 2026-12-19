import sys,csv,datetime as dt,collections,statistics,hashlib
from pathlib import Path
from zoneinfo import ZoneInfo
def load(k):
 p=Path(sys.argv[1],k+'.csv')
 print(k,hashlib.sha256(p.read_bytes()).hexdigest())
 a={}
 with p.open() as f:
  for row in list(csv.reader(f,delimiter='\t'))[1:]:
   t=dt.datetime.fromisoformat(row[0].replace('.','-')+'T'+row[1])
   o,h,l,c=map(float,row[2:6])
   assert t not in a and h>=max(o,c)>=min(o,c)>=l>0
   a[t]=(o,h,l,c,int(row[-1]))
 assert list(a)==sorted(a)
 return a
if __name__=='__main__':
 a=load('M15')
 print(len(a),min(a),max(a),statistics.median(r[4] for r in a.values()))
 for k,n in [('M30',2),('H1',4)]:
  b=load(k);ok=bad=short=0
  for t,r in b.items():
   group=[a.get(t+dt.timedelta(minutes=15*j)) for j in range(n)]
   if None in group:short+=1;continue
   if (group[0][0],max(x[1] for x in group),min(x[2] for x in group),group[-1][3])==r[:4]:ok+=1
   else:bad+=1
  print(k,ok,bad,short)
 ref={int(r[0]):float(r[1]) for r in list(csv.reader(open('../lab2717/data.csv'),delimiter=';'))[1:] if int(r[0])>=1672531200 and int(r[0])%900==0}
 for m in [1,4,7,10]:
  z=[(int(t.replace(tzinfo=dt.timezone.utc).timestamp()),r[0]) for t,r in a.items() if t.month==m]
  print(m,[(lag,round(statistics.median(abs(ref[t-lag*3600]-o)for t,o in z if t-lag*3600 in ref),3))for lag in range(5)])
