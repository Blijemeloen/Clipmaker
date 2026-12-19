import gzip,json,csv
def ref(f):return [r[:10]for r in csv.reader(open(f),delimiter=';') if r[0]=='KlokDalLos']
a=ref('../Goud-invloed-2881.csv')
assert a==ref('../Goud-weekdag-2880.csv') and len(a)==28
d=json.load(gzip.open('dag.gz'))
assert len(d)==len(set(r[0]for r in d))==980
with open('../Goud-dagtest-2881.csv','w',encoding='utf-8-sig')as f:
 w=csv.writer(f,delimiter=';')
 w.writerow('Weggelaten signaaldag;Betrokken starts;Normaal geslaagd;Extra geslaagd;Uitgevallen;Onvolledig;Verschil fase 1;Geslaagd zonder dag'.split(';'))
 for y in range(2023,2027):
  z=[r for r in d if r[0].startswith(str(y))]
  valid=[(r[2]+r[3]-r[4],r[0]) for r in z if not r[5]]
  print(y,len(z),len(valid),min(valid),max(valid),sum(h<=z[0][2]-5 for h,t in valid))
  for r in z:w.writerow(r+['' if r[5] else r[2]+r[3]-r[4]])
