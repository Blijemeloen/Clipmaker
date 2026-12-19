from pathlib import Path
src=Path('test.py').read_text()
exec(src[:src.index(' with open(\'resultaat.csv\'')]+"""
 s=Path('piek.cjs').read_text()+s.replace('const variants={}',"const hist=histories(bars),variants={}").replace('const raw=variants[m].filter', '''for(const method of ['VierLos','Centrum95','Centrum90','Span','Mix','Boven','Onder']){
 const raw=variants[m].map(x=>({...x,basis:robust(x,method,hist)})).filter''')
 s=s[:s.index(' const baseline=run')]+''' run(method,list)
 }
 }
 }
 }
 }'''
 with gzip.open('piek.csv.gz','wb') as f:
  f.write(subprocess.check_output(['node','-',tmp],input=("const sim={exports:{}};((module)=>{"+engine+"\\n})(sim);\\n"+s.replace("require('./test.cjs')","sim.exports")).encode()))
""")
