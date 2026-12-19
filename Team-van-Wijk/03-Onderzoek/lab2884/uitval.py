from pathlib import Path
import subprocess,csv,io,sys
s=Path('run.cjs').read_text()
s=s[:s.index('const modes=')]+"const modes=['VierLos']\n"+s[s.index('p.shock='):]
s=s.replace("const bars=read(file)","if(feed!=='main')continue;const bars=read(file)").replace("for(const m of modes){\n if(cost","for(const m of modes){\n if(cost!=='high'||lag)continue; if(cost")
s=s[:s.index(" let dayBase=")]+"""
 if(!q.first)continue
 const js=q.journal.filter(j=>j.phase)
 let bal=10000,peak=bal,red=0,worst=0
 for(const j of js){
 bal+=j.net;peak=Math.max(peak,bal);red=j.net<0?red+1:0;worst=Math.max(worst,red)
 }
 assert(!q.invalid&&!q.breach)
 console.log([iso(q.start),iso(q.first),89-Math.floor((q.first-q.start)/D),js.length,Math.round(peak),Math.round(bal),worst,+!!q.pass,+!!q.noSize,+!!q.internal].join(';'))
 }
 assert(!a.gaps)
 }
 }
 }
}
"""
rows=list(csv.reader(io.StringIO(subprocess.check_output(['node','-'],input=s,text=True)),delimiter=';'))
assert len(rows)==171 and sum(int(r[7])for r in rows)==154
with open('uitval.csv','w')as f:
 w=csv.writer(f,delimiter=';')
 w.writerow('Start;Fase1gereed;DagenOverVanafMorgen;OrdersB;HoogsteGeslotenSaldoB;EindsaldoB;LangsteVerliesreeksB;Geslaagd;GeenVolume;InterneStop'.split(';'))
 w.writerows(rows)
for r in rows:
 if r[7]=='0':print(*r)
