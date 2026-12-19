from pathlib import Path
src=Path('test.py').read_text()
src=src[:src.index(' with open(\'resultaat.csv')] + ''' s=s.replace("for(const rule of ['VierLos','Helft','Derde','TweeDerde','EenSlot','Achter','Vroeg','Later']){","let reference;for(const rule of ['VierLos','Achter','AchterLaat']){const touched=new Set();p.touch=touched;")
 s=s.replace(" if(feed==='mt'&&cost==='high'&&!lag)diag.push"," if(false)diag.push").replace(' console.log([feed',Path('effecten.txt').read_text()+' console.log([feed').replace("'orders.csv'","'los.csv'")+"\\nfs.writeFileSync('effect.csv',events.map(r=>r.join(';')).join('\\\\n')+'\\\\n')"
 engine=engine.replace("p.borg!=='Achter'","!p.borg.startsWith('Achter')").replace("p.borg==='Later'","p.borg==='AchterLaat'").replace("const ok=active","const ok=p.except!==d*day&&active").replace("pending=next","if(ok)p.touch.add(d*day);pending=next")
''' +src[src.index(' with open(\'resultaat.csv'):].replace('resultaat.csv','tweede.csv')
exec(src)
