#!/usr/bin/env python3
# Cruza las filas de perfil de RoyaleAPI en 0 (clanes Terna) con las fotos de miembros y CurrentRiverRace. Solo lee. [→ Contexto_Base_Web.md §PF616]
# Uso: python3 -I "Consolidados de cambios/analizar_filas_cero.py"
import json,glob,os,re,collections,datetime as dt
R=os.path.join(os.path.dirname(os.path.abspath(__file__)),"..","Datos descargados","JSON")
TERNA=['#GCRG8L00','#GYCU9YRG','#GQQPPJGR','#GG99LCJY']
def week_of(path):
    m=re.search(r'/(T-\d+)/(S-\d+)/',path); return (m[1],m[2])
mem=collections.defaultdict(set); fotos=collections.defaultdict(int)  # (wk,clanTag)
crr=collections.defaultdict(dict); names={}
fechas=collections.defaultdict(list)
for f in glob.glob(R+'/Endpoints/Clans/*/T-*/S-*/*.json'):
    d=json.load(open(f)); t=d.get('tag')
    if t not in TERNA: continue
    w=week_of(f); fotos[(w,t)]+=1
    for m in d['memberList']: mem[(w,t)].add(m['tag'])
    m=re.search(r'(\d\d-\d\d-\d{4}) \d\d\.\d\d',os.path.basename(f)); fechas[w].append(dt.datetime.strptime(m[1],'%d-%m-%Y').date())
for f in glob.glob(R+'/Endpoints/CurrentRiverRace/*/T-*/S-*/*.json'):
    d=json.load(open(f)); c=d.get('clan',{}); t=c.get('tag')
    if t not in TERNA: continue
    w=week_of(f)
    for p in c.get('participants',[]):
        prev=crr[(w,t)].get(p['tag'],(0,0))
        crr[(w,t)][p['tag']]=(max(prev[0],p.get('decksUsed',0)),max(prev[1],p.get('fame',0)))
# archivo individual más reciente por tag
ind={}
for f in glob.glob(R+'/RoyaleAPI/Individual/*.json'):
    d=json.load(open(f)); m=re.match(r'(\d\d-\d\d-\d{4} \d\d\.\d\d)',os.path.basename(f))
    k=dt.datetime.strptime(m[1],'%d-%m-%Y %H.%M') if m else dt.datetime.min
    if d['tag'] not in ind or k>ind[d['tag']][0]: ind[d['tag']]=(k,d,os.path.basename(f))
print('archivos',len(glob.glob(R+'/RoyaleAPI/Individual/*.json')),'tags',len(ind))
for w in sorted(fechas): print(w,min(fechas[w]),max(fechas[w]),end='; ')
print()
print('=== análisis')
OFF=131
weeks=sorted(fechas)
nf={w:max(fotos[(w,t)] for t in TERNA) for w in weeks}
primera={}
for (w,t),s in mem.items():
    for tg in s:
        if tg not in primera or w<primera[tg]: primera[tg]=w
cat=collections.Counter(); ctl=collections.Counter(); casos=collections.defaultdict(list); full=collections.Counter()
for tag,(k,d,n) in ind.items():
    for r in d['registros']:
        t=r.get('clanTag')
        if r.get('fuente')!='perfil' or t not in TERNA or not 133<=r['temporadaRoyaleAPI']<=137: continue
        w=('T-%02d'%(r['temporadaRoyaleAPI']-OFF),'S-%02d'%r['semana'])
        if w not in fechas or w==('T-03','S-05'): continue
        completa=fotos[(w,t)]>=6
        m=tag in mem[(w,t)]; c=crr[(w,t)].get(tag)
        key=('miembro' if m else 'no miembro', 'sin CRR' if c is None else ('CRR con ataques' if c[0]>0 else 'CRR en 0'))
        z=r['ataques']==0 and r['fame']==0
        if z:
            cat[key]+=1
            if completa: full[key]+=1; casos[key].append((tag,w,t,c))
        else: ctl[key]+=1
print('semanas', len([w for w in weeks if w!=('T-03','S-05')]),'fotos por semana',{w:nf[w] for w in weeks})
print('filas 0 (todas las semanas)',sum(cat.values()),dict(cat))
print('filas 0 (semanas con >=6 fotos)',sum(full.values()),dict(full))
print('control filas con ataques',sum(ctl.values()),dict(ctl))
for k,v in casos.items():
    tags={x[0] for x in v}
    antes=sum(1 for x in v if x[0] not in primera or x[1]<primera[x[0]])
    nunca=sum(1 for x in v if x[0] not in primera)
    print(k,'filas',len(v),'tags',len(tags),'antes de la primera foto Terna',antes,'(nunca en foto:',nunca,')')
print('#Q28U0Y9UQ: primera foto Terna',primera.get('#Q28U0Y9UQ'))
for w in [('T-02','S-01'),('T-02','S-02')]:
    for t in ('#GCRG8L00','#GG99LCJY'): print(w,t,'miembro',('#Q28U0Y9UQ' in mem[(w,t)]),'crr',crr[(w,t)].get('#Q28U0Y9UQ'),'fotos',fotos[(w,t)])
# CRR: participantes que no están en ninguna foto del clan esa semana
a=b=a0=0
for (w,t),ps in crr.items():
    if fotos[(w,t)]<6: continue
    for tg,v in ps.items():
        if tg not in mem[(w,t)]:
            b+=1; a0+= v[0]==0
        else: a+=1
print('participantes CRR miembros',a,'no miembros',b,'de ellos con 0 mazos',a0)
# rachas de 2+ semanas en 0 antes de la primera foto
r2=collections.defaultdict(set)
for k,v in casos.items():
    if k[0]=='no miembro' and k[1]!='CRR con ataques':
        for tg,w,t,c in v:
            if tg not in primera or w<primera[tg]: r2[tg].add(w)
print('tags con filas en 0 sin ser miembro y antes de su primera foto:',len(r2),'con 2+ semanas:',sum(len(s)>1 for s in r2.values()))

# --lista: escribe las filas en 0 de quien no figura en ninguna foto de una semana bien cubierta (>=6 fotos), una por línea: tag,temporadaRoyaleAPI,semana. [→ Contexto_Base_Web.md §PF616]
import sys
if '--lista' in sys.argv:
    filas=[]
    for k,v in casos.items():
        if k[0]!='no miembro': continue
        for tg,w,t,c in v:
            filas.append((tg,int(w[0][2:])+OFF,int(w[1][2:])))
    filas=sorted(set(filas))
    print('LISTA',len(filas))
    for tg,te,se in filas: print('FILA',tg,te,se,sep=',')
