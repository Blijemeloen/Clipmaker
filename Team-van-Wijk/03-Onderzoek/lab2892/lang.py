from pathlib import Path
src=Path('test.py').read_text()
src=src.replace("'210','300','420','540','720','840','960'","'1050','1080','1140','1200','A','B','Sterk'").replace("p.cut=rule==='VierLos'?1015:Number(rule)","p.session=rule;p.cut=rule==='VierLos'?1015:Number(rule)||1140")
src=src.replace(" with open('resultaat.csv'",''' engine=engine.replace("const cut=d*day+p.cut*60000","const fixed=(p.session==='A'&&x.phase===1)||(p.session==='B'&&!x.phase)||p.omit===d*day;const cut=d*day+(fixed?1015:p.cut)*60000")
 engine=engine.replace('   const v=p.variant,prevStop=stop',"   if(p.session==='Sterk'&&b.t+bar===d*day+1015*60000&&closeNet<2*risk)expiry=Math.min(expiry,b.t+bar)\\n   const v=p.variant,prevStop=stop")
 engine=engine.replace("  const net=size*(move-slip-carry)-fee","  if(b.t>=d*day+1015*60000&&p.collect)p.collect.add(d*day)\\n  const net=size*(move-slip-carry)-fee")
 s=s.replace(" const states=[]"," p.collect=new Set();const states=[]").replace(" console.log([feed",Path('gevoelig.txt').read_text()+' console.log([feed')+"\\nfs.writeFileSync('dagen.csv',events.map(r=>r.join(';')).join('\\\\n')+'\\\\n')"
 with open('derde.csv' ''').replace("Path('slot.txt').read_text()","Path('slot.txt').read_text().replace('orders.csv','orders3.csv')")
exec(src)
exec(Path('controle.py').read_text().replace("table('resultaat.csv')","table('derde.csv')").replace('orders.csv','orders3.csv'))
