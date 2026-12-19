from pathlib import Path
src=Path('test.py').read_text().replace("'Rust','Kort','Lang','Later','Altijd','Minimum','Druk'","'Beweging','Klein','Groot','Later','Rustig','HalveStop','Terug'").replace('verval.txt','beweging.txt').replace('pending=-Infinity','sumSq=0,checked=false').replace('resultaat.csv','tweede.csv').replace("Path('slot.txt').read_text()","Path('slot.txt').read_text().replace('orders.csv','orders2.csv')")
exec(src)
exec(Path('controle.py').read_text().replace("table('resultaat.csv')","table('tweede.csv')").replace('orders.csv','orders2.csv'))
