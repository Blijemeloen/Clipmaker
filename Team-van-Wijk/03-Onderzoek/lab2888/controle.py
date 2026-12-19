import gzip,csv
a={}
for f in [open('resultaat.csv'),gzip.open('piek.csv.gz','rt')]:
 for r in csv.reader(f,delimiter=';'):
  k=tuple(r[:5])
  assert len(r[-1])==61 and int(r[6])==r[-1].count('1') and int(r[7])==r[-1].count('?') and float(r[8])<=.8
  if k in a:assert a[k]==r
  a[k]=r
for r in list(csv.reader(open('../lab2887/resultaat.csv'),delimiter=';'))[1:]:
 if r[0] in ('oud','mt'):
  z=a[(*r[:4],'VierLos')]
  assert z[5:8]==r[4:7] and r[9]==z[10]
for name in dict.fromkeys(k[-1] for k in a):
 if name.startswith(('Oud','Wissel')):continue
 out=[]
 for src,c,l in [('mt','high','0'),('mt','normal','0'),('mt','extra','0'),('mt','high','5'),('oud','high','0')]:
  pairs=[];scores=[]
  for y in range(2023,2027):
   k=(src,str(y),c,l)
   x=a[k+(name,)];b=a[k+('VierLos',)]
   pairs.extend((i,j)for i,j in zip(x[-1],b[-1])if '?' not in (i,j))
   scores.append(x[6]+'/'+str(61-int(x[7])))
  if not out:out.append(' '.join(scores))
  out.append(str(sum(int(i)-int(j)for i,j in pairs)))
 print(name,*out)
