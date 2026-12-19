import gzip,csv,collections
a=collections.defaultdict(list)
for r in csv.reader(gzip.open('starts.csv.gz','rt'),delimiter=';'):a[tuple(r[:4])].append(r)
assert len(a)==64
with open('resultaat.csv','w')as f:
 w=csv.writer(f,delimiter=';')
 w.writerow('Bron;Jaar;Kosten;Vertraging;Fase1;Beide;Onvolledig;Grens;MaxRisicoPct;NettoHerstartsUSD'.split(';'))
 for k,rs in a.items():
  assert len(set(r[4] for r in rs))==len(rs)==61
  valid=[r for r in rs if r[7]=='0']
  w.writerow([*k,sum(bool(r[5])for r in valid),sum(bool(r[6])for r in valid),61-len(valid),sum(int(r[8])for r in valid),max(float(r[9])for r in rs),rs[0][-2]])
for k,rs in a.items():
 if k[0]=='mt' and k[2:]==('high','0'):print(k,collections.Counter(r[-1] for r in rs if r[7]=='1'))
for y in range(2023,2027):
 z=[a[k] for k in (('mt',str(y),'high','0'),('oud',str(y),'high','0'))]
 pairs=[(l,r)for l,r in zip(*z)if l[7]==r[7]=='0']
 assert all(l[4]==r[4]for l,r in pairs)
 print(y,len(pairs),[sum(bool(r[6])for r in seq)for seq in zip(*pairs)])
ref={(r[4],r[2],r[3]):r for r in csv.reader(open('../lab2884/resultaat.csv'),delimiter=';') if r[:2]==['VierLos','main']}
for r in csv.reader(open('resultaat.csv'),delimiter=';'):
 if r[0]=='oud':assert r[4:7]+[r[9]]==ref[tuple(r[1:4])][5:9]
