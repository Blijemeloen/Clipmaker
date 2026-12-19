from pathlib import Path
src=Path('test.py').read_text()
exec(src[:src.index(' with open(\'resultaat.csv\'')]+"""
 s=Path('piek.cjs').read_text()+s.replace('const variants={}',"const hist=histories(bars),variants={}").replace('const raw=variants[m].filter', '''if(feed!=='mt'||!(!lag&&cost==='high'))continue;let ref;for(const method of ['VierLos','Onder','Boven','Centrum95']){
 const raw=variants[m].map(x=>({...x,basis:robust(x,method,hist)})).filter''')
 s=s[:s.index(' const baseline=run')]+''' if(method==='VierLos')ref=list
 run(method,list)
 for(let i=0;i<list.length;i++){
 if(list[i].basis===ref[i].basis)continue
 const tmp=list.slice()
 tmp[i]=ref[i]
 run(method+'_'+iso(tmp[i].t),tmp)
 }
 }
 }
 }
 }
 }'''
 with gzip.open('invloed.csv.gz','wb') as f:
  f.write(subprocess.check_output(['node','-',tmp],input=("const sim={exports:{}};((module)=>{"+engine+"\\n})(sim);\\n"+s.replace("require('./test.cjs')","sim.exports")).encode()))
""")
