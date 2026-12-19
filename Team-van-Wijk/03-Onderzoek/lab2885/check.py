import csv
def rows(f):
 with open(f,encoding='utf-8-sig') as file:return list(csv.reader(file,delimiter=';'))[1:]
a=rows('resultaat.csv')
ref=rows('../Goud-vertraging-2882.csv')
assert len(a)==315
for m in ('KlokDalLos','MeeBLos'):
 assert [r[:10] for r in a if r[0]==m and r[2]!='shock']==[r[:10] for r in ref if r[0]==m]
d=rows('dagelijks.csv')
g=rows('gemist.csv')
assert len(d)==len(g)==36
assert all(r[-1]=='0' for r in d+g)
assert all(r[7]=='0' for r in a if r[1]=='main')
for m in dict.fromkeys(r[0] for r in a):
 def sel(feed,cost,lag='0'):return [r for r in a if r[:4]==[m,feed,cost,lag]]
 def tot(r,i):return sum(int(x[i]) for x in r)
 h=sel('main','high')
 print(m,[r[6] for r in h],tot(h,6),*[tot(sel('main',k,l),6) for k,l in [('normal','0'),('high','5'),('extra','0'),('shock','0')]],tot(sel('MT4','high'),11),tot(sel('MT4','high'),10),tot([r for r in d if r[0]==m],4),[r[4] for r in g if r[0]==m])
