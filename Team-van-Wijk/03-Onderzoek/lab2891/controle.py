import csv,collections
def table(path):
 with open(path)as f:return list(csv.reader(f,delimiter=';'))
a={}
for r in table('resultaat.csv'):
 assert len(r[11])==61 and r[11].count('1')==int(r[6]) and r[11].count('?')==int(r[7]) and float(r[8])<=.8
 k=tuple(r[:4])
 a.setdefault(r[4],{})[k]=r
assert len(a)==8 and all(len(v)==33 for v in a.values())
b=a['VierLos']
for r in table('../lab2887/resultaat.csv')[1:]:
 k=tuple(r[:4])
 if k in b:assert r[4:7]==b[k][5:8] and r[9]==b[k][10]
orders=collections.defaultdict(dict)
for m,d,s,v in table('orders.csv'):
 assert d not in orders[m]
 orders[m][d]=float(v)
for m,v in a.items():
 out=[]
 for src,c,l in [('mt','high','0'),('mt','normal','0'),('mt','high','5'),('mt','extra','0'),('oud','high','0')]:
  pairs=[];scores=[];blocks=''
  for y in range(2023,2027):
   k=(src,str(y),c,l)
   x=v[k]
   pairs.extend((i,j)for i,j in zip(x[11],b[k][11])if '?' not in (i,j))
   scores.append(x[6]+'/'+str(61-int(x[7])))
   blocks+=x[12]
  if not out:out.extend([' '.join(scores),str(blocks.count('1'))+'/'+str(len(blocks)-blocks.count('?'))])
  out.append(str(sum(int(i)-int(j)for i,j in pairs)))
 common=orders[m].keys() & orders['VierLos'].keys()
 diff=[orders[m][d]-orders['VierLos'][d]for d in common]
 print(m,*out,len(common),sum(x!=0 for x in diff),round(sum(diff)),round(sum(diff)-max(diff)))

