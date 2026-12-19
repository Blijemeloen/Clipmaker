import csv,json,sys
next(sys.stdin)
d={}
for r in csv.DictReader(sys.stdin):
 assert float(r['risico'])<=.80
 d.setdefault((r['regel'],r['kosten'],r['lag']),{}).setdefault(r['bron'],{})[r['start']]=r
with open('../Goud-deel-2880.csv','w',encoding='utf-8-sig')as f:
 w=csv.writer(f,delimiter=';')
 w.writerow('Regel;Kosten;Vertraging in minuten;Gepaarde starts;Hoofdbron gehaald;MT4 gehaald;Beide gehaald;Onvolledig hoofdbron;Onvolledig MT4'.split(';'))
 for (m,c,l),r in d.items():
  a,b=r['main'],r['MT4']
  assert a.keys()==b.keys() and len(a)==61
  ok={k for k in a if a[k]['gat']==b[k]['gat']=='0'}
  u,v=[{t for t in ok if z[t]['fase2']} for z in [a,b]]
  row=[m,c,int(l)*5,len(ok),len(u),len(v),len(u&v),*[sum(int(j['gat'])for j in z.values()) for z in (a,b)]]
  w.writerow(row)
  if c=='high' and l=='0':print(row)
