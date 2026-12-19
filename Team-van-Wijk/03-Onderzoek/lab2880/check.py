import csv,json,statistics as st
def data(path):
 return [r[:10]for r in csv.reader(open(path),delimiter=';') if r[0]=='KlokDalLos' and r[2]!='extra']
a=data('../Goud-weekdag-2880.csv')
assert a==data('../Goud-pauze-2870.csv') and len(a)==21
with open('../Goud-dagelijks-2880.csv','w',encoding='utf-8-sig')as file:
 w=csv.writer(file,delimiter=';')
 w.writerow('Regel;Jaar;Kosten;Volledig;Beide fases;Onvolledig;Grensbreuk;Laagste equity;Max verlies per order procent;Herstarts volledig berekend;Positief;Minimum USD;Mediaan USD;Positief zonder laatste onvolledige periode'.split(';'))
 for line in __import__('gzip').open('run.gz','rt'):
  if not line.startswith('stress '):continue
  m,y,c,g,b,l,p,n,h,z=json.loads(line[7:])
  assert n+g=={2023:276,2024:277,2025:276,2026:251}[y]
  vals=[v for v in z if v[0]!=None]
  r=[m,y,c,n,h,g,b,round(l,2),round(p,3),len(vals)]
  for i,t in enumerate(zip(*vals)):
   r.append(sum(x>0 for x in t))
   if i==0:r.extend([round(min(t)),round(st.median(t))])
  w.writerow(r)
  if m in ('KlokDalLos','WeekdagLos'):print(*r)
