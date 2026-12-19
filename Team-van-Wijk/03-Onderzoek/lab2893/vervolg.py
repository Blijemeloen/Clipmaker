from pathlib import Path
src=Path('test.py').read_text().replace("'Tweede','Mediaan','Lichaam','Half','Vast','Buffer','Combi'","'Kwart','Halve','Heel','Vast36','Bovenkant','Onderkant','Uitschieter'").replace('band.txt','grens.txt').replace("open('resultaat.csv'","open('tweede.csv'").replace("Path('slot.txt').read_text()","Path('slot.txt').read_text().replace('orders.csv','orders2.csv')")
exec(src)
exec(Path('controle.py').read_text().replace("table('resultaat.csv')","table('tweede.csv')").replace('orders.csv','orders2.csv'))
