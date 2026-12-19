from pathlib import Path
src=Path('test.py').read_text()
src=src.replace("'210','300','420','540','720','840','960'","'Verlies','Winst','Inleveren','Zwak','Vroeger','Later','FaseB'").replace("p.cut=rule==='VierLos'?1015:Number(rule)","p.session=rule;p.cut=1015")
src=src.replace(" with open('resultaat.csv'",''' assert engine.count('   const v=p.variant,prevStop=stop')==1
 engine=engine.replace('   const v=p.variant,prevStop=stop',Path('voorwaarde.txt').read_text()+'   const v=p.variant,prevStop=stop')
 with open('tweede.csv' ''').replace("Path('slot.txt').read_text()","Path('slot.txt').read_text().replace('orders.csv','orders2.csv')")
exec(src)
exec(Path('controle.py').read_text().replace("table('resultaat.csv')","table('tweede.csv')").replace('orders.csv','orders2.csv'))
