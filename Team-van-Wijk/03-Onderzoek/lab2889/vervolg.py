from pathlib import Path
src=Path('test.py').read_text().replace('regel.cjs','controle.cjs').replace("for(const rule of ['VierLos','Terug','Kruis','Samen','Marge','Zwak','Zonder'])","let reference;for(const rule of ['VierLos','Kruis','Ruimte','Eerder','Vasthouden','AlleenA','AlleenB'])").replace("open('resultaat.csv'","open('tweede.csv'")
src=src.replace(' engine=Path',""" s=s.replace(' const states=[]',Path('extra.txt').read_text()+' const states=[]').replace(' console.log([feed',Path('invloed.txt').read_text()+' console.log([feed').replace("fs.writeFileSync('orders.csv',diag", "fs.writeFileSync('invloed.csv',events")
 engine=Path""")
exec(src)
