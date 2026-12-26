# forces des joueurs à la fin de l'archive (Roland-Garros 2026), pour le site
import json,sys,math
from collections import defaultdict
import total, aces, pickle
from total import data,table,D
import numpy as np
def aces_end(tour):
    src=open(aces.__file__,encoding='utf8').read()
    i=src.index('def job(a):'); j=src.index("if __name__=='__main__'")
    code=src[i:j].replace('    return a,(ll[0]','    return A,O,SU\n    return a,(ll[0]'); ns=dict(aces.__dict__); exec(code,ns); return ns['job']((tour,.997,.9985,.13,40))
def levels(tour):
    sig,ku=(.14,.006) if tour=='atp' else (.2,.004); lv={'atp':1.6,'wta':1.28}[tour]; w=total.job.__globals__
    O=data(tour); S,G,n,ns=data.end; b={'atp':[.1882,.2464,.1789,.197],'wta':[.1348,.2562,.1311,0]}[tour]
    TB={0:table(3,sig)}; 
    if tour=='atp': TB[1]=table(5,sig)
    U=defaultdict(float); idx=np.arange(70); last={}
    ME={k:(T*idx).sum(2) for k,(ss,ps,T,X) in TB.items()}
    for y,su,bo,wi,l,v,tg,se,nn in O:
        last[wi]=last[l]=y
        if y<2008 or tg is None: continue
        p=1/(1+math.exp(-float(np.dot(v,b)))); q=max(p,1-p); s=lv+{'C':-.05,'G':.06}.get(su,0)+U[wi]+U[l]; si=min(16.99,max(0,(s-1.0)/.05)); pi=min(TB[bo][1].size-1.001,(q-.5)/.02); i,j=int(si),int(pi); x,z=si-i,pi-j; M=ME[bo]
        m=(1-x)*((1-z)*M[i,j]+z*M[i,j+1])+x*((1-z)*M[i+1,j]+z*M[i+1,j+1]); d=(M[i+1,j]-M[i,j])/.05; r=max(-15,min(15,tg-m))/max(6.,d)
        for k in(wi,l): U[k]=max(-.2,min(.2,U[k]+ku*r))
    return S,G,n,ns,U,last
out={}
for tour in('atp','wta'):
    S,G,n,ns,U,last=levels(tour); A,O,SU=aces_end(tour); base=.42 if tour=='atp' else .20; rows=[]
    for k,y in last.items():
        if y<2024 or n[k]<2: continue
        a=(A[k][0]+40*base)/(A[k][1]+40) if A[k][1]>=60 else None; c=(O[k][0]+80)/(O[k][1]+80)
        rows.append([int(k) if k.isdigit() else k,*[round(S[k,s]) for s in 'HCG'],round(G[k]),n[k],*[ns[k,s] for s in 'HCG'],round(1000*U[k]),a and round(1000*a),round(100*c)])
    rows.sort(key=lambda r:-r[4]); out[tour]=rows; print(tour,len(rows),rows[:6],{k:round(v[0]/v[1],3) for k,v in SU.items() if v[1]}, sorted(r[9] for r in rows)[::len(rows)//8])
s=json.dumps(out,separators=(',',':')); open('data/tennis/forces.json','w',encoding='utf8').write(s); print(len(s)//1024,'Ko')
