from pathlib import Path
src=Path('test.py').read_text().replace("'Tweede','Mediaan','Lichaam','Half','Vast','Buffer','Combi'","'Onderkant'").replace('band.txt','grens.txt').replace("open('resultaat.csv'","open('herstel.csv'").replace("['oud','mt','eind']","['mt']").replace("if(feed==='eind'&&(y!==2026||cost!=='high'||lag))","if(cost!=='high'||lag)")
src=src.replace("Path('slot.txt').read_text()","Path('slot.txt').read_text().replace(' console.log([feed',Path('herstel.txt').read_text()+' console.log([feed').replace(\"'orders.csv',diag\",\"'dagen.csv',events\")")
exec(src)
assert all(line in Path('tweede.csv').read_text().splitlines() for line in Path('herstel.csv').read_text().splitlines())
