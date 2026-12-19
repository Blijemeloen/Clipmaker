import sys
import json,csv,gzip,collections
a=json.loads(sys.stdin.readline())
r=collections.defaultdict(dict)
for x in csv.DictReader(sys.stdin):
 if int(x['jaar'])<2023:continue
 assert float(x['risico'])<=.8
 r[x['regel'],x['bron'],x['kosten'],int(x['lag'])][x['start']]=x
f=open('resultaat.csv','w',encoding='utf-8-sig')
w=csv.writer(f,delimiter=';')
w.writerow('Regel;Bron;Kosten;Vertraging minuten;Jaar;Fase 1;Beide fases;Onvolledig;Netto USD herstarts;Extra orders overlappend;Gepaard volledig;Gepaard successen;Gepaard referentie;Gewonnen;Verloren'.split(';'))
for m in dict.fromkeys(k[0]for k in r):
 for feed in ('main','MT4'):
  for cost,lag in [('high',0),('normal',0),('high',1),('extra',0),('shock',0)]:
   b=r['MeeBLos',feed,cost,lag];z=r[m,feed,cost,lag]
   assert b.keys()==z.keys()
   assert all(b[k]["fase1"]==z[k]["fase1"] for k in b)
   h=[]
   for x in a:
    if (x['m'],x['feed'],x['cost'],x['lag'])!=(m,feed,cost,lag)or x['y']<2023:continue
    keys=[k for k in z if k.startswith(str(x['y']))]
    assert len(keys)==61 and sum(int(z[k]['gat'])for k in keys)==x['gaps'] and sum(bool(z[k]['fase2'])for k in keys)==x['pass']
    ok={k for k in keys if b[k]['gat']==z[k]['gat']=='0'}
    u,v=({k for k in ok if q[k]['fase2']}for q in (z,b))
    row=[x['first'],x['pass'],x['gaps'],round(x['net'])if x['net']!=None else '',sum(int(z[k]['extra'])for k in keys),len(ok),len(u),len(v),len(u-v),len(v-u)]
    w.writerow([m,feed,cost,5*lag,x['y'],*row])
    h.append(row)
   print(m,feed,cost,lag,[x[1]for x in h[-4:]],min(x[1]for x in h),sum((x[3]or 0)>0 for x in h),[sum(t)for t in zip(*h)if '' not in t])
f.close()
