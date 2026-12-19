import csv
def rows(p):
 with open(p) as f:return list(csv.reader(f,delimiter=';'))
with open('paren.csv','w') as f:
 w=csv.writer(f,delimiter=';')
 w.writerow('Reeks;Regel;Jaar;Vergelijkbaar;Gewonnen;Verloren;AlleenNieuweOrder;AlleenOudeOrder;DeltaLosseOrdersUSD;DeltaOpGedeeldeDagenUSD;DeltaZonderBesteDagUSD'.split(';'))
 for label,result,orders in [('band','resultaat.csv','orders.csv'),('grens','tweede.csv','orders2.csv')]:
  data={}
  for m,d,s,v in rows(orders):
   assert d not in data.setdefault(m,{})
   data[m][d]=float(v)
  byrule={(r[4],r[1]):r[11]for r in rows(result)if r[0]=='mt' and r[2:4]==['high','0']}
  for (m,y),out in byrule.items():
   pairs=[i+j for i,j in zip(byrule['VierLos',y],out)if '?' not in (i,j)]
   a,b=data['VierLos'],data[m]
   days={d for d in a.keys()|b.keys()if d.startswith(y)}
   diff=[b.get(d,0)-a.get(d,0)for d in days]
   w.writerow([label,m,y,len(pairs),pairs.count('01'),pairs.count('10'),len(days-a.keys()),len(days-b.keys()),round(sum(diff),2),round(sum(b[d]-a[d]for d in days&a.keys()&b.keys()),2),round(sum(diff)-max(diff),2)])

