# loi du nombre de jeux à partir des chances de garder son service ; réglage 2012-2022, jugement 2023-2026
import pickle,math,os,re,sys
import numpy as np
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor
D=os.path.dirname(os.path.abspath(__file__))
def tb(a,b): return min(.95,max(.05,.5+.62*(a-b)))
def setlaw(a,b):
    """{(ja,jb):proba} pour un set, moyenne selon qui sert d'abord"""
    out=defaultdict(float)
    for first in(0,1):
        st={(0,0):.5}
        for k in range(12):
            nx=defaultdict(float)
            for (i,j),p in st.items():
                w=a if (k+first)%2==0 else 1-b
                for ii,jj,q in((i+1,j,w),(i,j+1,1-w)):
                    if (ii>=6 or jj>=6) and abs(ii-jj)>=2 or max(ii,jj)==7: out[ii,jj]+=p*q
                    else: nx[ii,jj]+=p*q
            st=nx
        t=st.get((6,6),0); out[7,6]+=t*tb(a,b); out[6,7]+=t*(1-tb(a,b))
    return out
def match(a,b,bo):
    S=setlaw(a,b); need=bo//2+1; N=70
    W=np.zeros(14);L=np.zeros(14)
    for (i,j),p in S.items(): (W if i>j else L)[i+j]+=p
    st={(0,0):np.eye(1,N)[0]}; tot=np.zeros(N); win=0; sets=defaultdict(float)
    for _ in range(bo):
        nx=defaultdict(lambda:np.zeros(N))
        for (i,j),v in st.items():
            for ii,jj,law in((i+1,j,W),(i,j+1,L)):
                r=np.convolve(v,law)[:N]
                if ii==need or jj==need: tot+=r; sets[ii,jj]+=r.sum(); win+=r.sum()*(ii==need)
                else: nx[ii,jj]+=r
        st=nx
    return tot,win,W.sum(),dict(sets),S[7,6]+S[6,7]
def grid(bo,form):
    ss=np.arange(1.05,1.86,.05); ds=np.arange(0,.66,.03); T={}
    raw={(si,di):match((s+d)/2,(s-d)/2,bo) for si,s in enumerate(ss) for di,d in enumerate(ds)}
    return ss,ds,raw
if __name__=='__main__':
    for a,b in((.8,.8),(.85,.75),(.7,.6)): 
        t,w,s1,sets,tbk=match(a,b,3); print(a,b,round(w,3),round(s1,3),{k:round(v,3) for k,v in sets.items()},'moy',round((t*np.arange(70)).sum(),2),'tb',round(tbk,3))
    # réalité : jeux par match selon l'écart, pour comparer
    for tour in('atp','wta'):
        L=[x for x in pickle.load(open(f'{D}/{tour}.pkl','rb')) if x[0]>=20180000 and x[10] and not re.search('RET|W/O|DEF|ab|Def|unf',x[10])]
        for su in 'HCG':
            for bo in((3,5) if tour=='atp' else (3,)):
                l=[x for x in L if x[4]==su and ((tour=='atp' and x[5]=='G')==(bo==5))]
                g=[[(int(p),int(q)) for p,q in re.findall(r'(\d+)-(\d+)',x[10])] for x in l]; n=len(l)
                tg=np.array([sum(p+q for p,q in s) for s in g]); ns=np.array([len(s) for s in g]); tbs=np.array([sum(p+q==13 for p,q in s) for s in g])
                print(tour,su,bo,n,'jeux',tg.mean().round(2),'sd',tg.std().round(2),'sets',{int(k):round(float((ns==k).mean()),3) for k in set(ns.tolist())},'tb/set',round(tbs.sum()/ns.sum(),3))
