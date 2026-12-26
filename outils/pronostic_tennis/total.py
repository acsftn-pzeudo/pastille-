import pickle,math,os,re,sys
import numpy as np
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor
from jeux import match,D
from mix import fit,f,share
def table(bo,sig):
    ss=np.arange(1.0,1.9,.05); ds=np.arange(-.3,.9,.03); ps=np.arange(.5,.985,.02); T=np.zeros((len(ss),len(ps),70)); X=np.zeros((len(ss),len(ps),3))
    for si,s in enumerate(ss):
        R=[]
        for d in ds:
            a,b=(s+d)/2,(s-d)/2
            R.append(match(min(.985,a),max(.05,b),bo) if a<1.05 and b>0 else None)
        ok=[i for i,r in enumerate(R) if r]; d=ds[ok]; tot=np.array([R[i][0] for i in ok]); w=np.array([R[i][1] for i in ok]); s1=np.array([R[i][2] for i in ok]); dec=np.array([R[i][3].get((bo//2+1,0),0)+R[i][3].get((0,bo//2+1),0) for i in ok]); tb=np.array([R[i][4] for i in ok])
        z=[(-1.2,.3),(0,.4),(1.2,.3)]
        at=lambda arr,x: np.array([np.interp(x,d,arr[:,k]) for k in range(arr.shape[1])]) if arr.ndim>1 else np.interp(x,d,arr)
        for pi,p in enumerate(ps):
            lo,hi=0.,.8
            for _ in range(20):
                m=(lo+hi)/2; v=sum(q*at(w,m+k*sig) for k,q in z)
                if v<p: lo=m
                else: hi=m
            T[si,pi]=sum(q*at(tot,lo+k*sig) for k,q in z); T[si,pi]/=T[si,pi].sum(); X[si,pi]=[sum(q*at(a,lo+k*sig) for k,q in z) for a in(s1,dec,tb)]
    return ss,ps,T,X
def data(tour):
    """matchs avec traits d'avant-match"""
    L=pickle.load(open(f'{D}/{tour}.pkl','rb')); S=defaultdict(lambda:1500.); G=defaultdict(lambda:1500.); n=defaultdict(int); ns=defaultdict(int); H=defaultdict(int); last={}; out=[]
    for i,(d,_,r,t,su,c,w,l,rk,mi,sc,ms,hs,wk) in enumerate(L):
        if not sc or 'W/O' in sc: continue
        lr=math.log(min(rk or 220,220))-math.log(min(wk or 220,220)) if (rk or wk) else 0.; h=H[w,l]-H[l,w]; bo=int(tour=='atp' and c=='G')
        v=[(S[w,su]-S[l,su])/100,(G[w]-G[l])/100,lr,(G[w]-G[l])/100*bo]
        se=[(int(a),int(b)) for a,b in re.findall(r'(\d+)-(\d+)',sc)]; full=not re.search('RET|DEF|ab|Def|unf',sc) and len(se)>=2
        out.append((d//10000,su,bo,w,l,v,sum(a+b for a,b in se) if full else None,se,min(n[w],n[l])))
        q=share(sc)
        if q is not None:
            e=.5+(f(G[w]-G[l])-.5)*.42; G[w]+=700/(n[w]+5)**.3*(q-e); G[l]-=700/(n[l]+5)**.3*(q-e)
        kw=130/(ns[w,su]+5)**.3; kl=130/(ns[l,su]+5)**.3; p=f(S[w,su]-S[l,su]); S[w,su]+=kw*(1-p); S[l,su]-=kl*(1-p)
        n[w]+=1;n[l]+=1;ns[w,su]+=1;ns[l,su]+=1;H[w,l]+=1
    data.end=(S,G,n,ns)
    return out
def job(a):
    tour,sig,ku,fix=a; O=data(tour); tr=[o for o in O if 2012<=o[0]<2023 and o[8]>=5]; X=np.array([o[5] for o in tr]); sg=np.where(np.arange(len(tr))%2,1,-1); b=fit(X*sg[:,None],(sg>0).astype(int))
    TB={0:table(3,sig)}
    if tour=='atp': TB[1]=table(5,sig)
    # niveau de base par surface : celui qui redonne la moyenne de jeux
    U=defaultdict(float); base=defaultdict(lambda:1.45 if tour=='atp' else 1.25); nb=defaultdict(int); idx=np.arange(70); acc=defaultdict(lambda:[0,0.,0.,0.]); cal=defaultdict(lambda:[0,0.,0.]); ext=defaultdict(lambda:[0,0.,0.]); const=defaultdict(lambda:np.ones(70)*.05); mae=[0,0.,0.]
    for y,su,bo,w,l,v,tg,se,nn in O:
        if y<2008: continue
        p=1/(1+math.exp(-float(np.dot(v,b)))); q=max(p,1-p); ss,ps,T,XX=TB[bo]
        s=base[su,bo]+U[w]+U[l]; si=min(len(ss)-2,max(0,(s-1.0)/.05)); pi=min(len(ps)-1.001,(q-.5)/.02); i,j=int(si),int(pi); x,z=si-i,pi-j; i=min(i,len(ss)-2)
        mixf=lambda A:(1-x)*((1-z)*A[i,j]+z*A[i,j+1])+x*((1-z)*A[i+1,j]+z*A[i+1,j+1])
        if tg is None: continue
        law=mixf(T); m=float((law*idx).sum()); d=float(((T[i+1,j]-T[i,j])*idx).sum())/.05
        if y>=2023 and nn>=10:
            e=mixf(XX); fs=(se[0][0]>se[0][1]) if p>=.5 else (se[0][1]>se[0][0])
            for k,pr,re_ in(('1er set favori',e[0],fs),('sans perdre de set',e[1],len(se)==(3 if bo else 2)),):
                g=ext[k,bo,int(pr*10)]; g[0]+=1; g[1]+=pr; g[2]+=re_
            g=ext['tie-break au 1er set',bo,int(e[2]*20)/2]; g[0]+=1; g[1]+=e[2]; g[2]+=sum(se[0])==13
            cc=const[su,bo]/const[su,bo].sum(); mae[0]+=1; mae[1]+=abs(tg-m); mae[2]+=abs(tg-float((cc*idx).sum()))
            for line in((18,20,21,22,23,25) if not bo else (31,34,37,40,43)):
                o=float(law[line+1:].sum()); r=tg>line; c0=float(cc[line+1:].sum()); A=acc[bo]; A[0]+=1; A[1]-=math.log(max(1e-6,o if r else 1-o)); A[2]-=math.log(c0 if r else 1-c0)
                g=cal[bo,int(o*10)]; g[0]+=1; g[1]+=o; g[2]+=r
        const[su,bo][tg if tg<70 else 69]+=1
        r=max(-15,min(15,tg-m))/max(6.,d); nb[su,bo]+=1
        if fix: base[su,bo]=fix+{'C':-.05,'G':.06}.get(su,0)
        else: base[su,bo]+=r/(200+nb[su,bo])
        U[w]=max(-.2,min(.2,U[w]+ku*r)); U[l]=max(-.2,min(.2,U[l]+ku*r))
    return a,{k:(v[0],round(v[1]/v[0],4),round(v[2]/v[0],4)) for k,v in acc.items()},[round(mae[1]/mae[0],3),round(mae[2]/mae[0],3)],{k:round(v,3) for k,v in base.items() if v},{k:(v[0],round(v[1]/v[0],3),round(v[2]/v[0],3)) for k,v in sorted(cal.items()) if v[0]>200},{k:(v[0],round(v[1]/v[0],3),round(v[2]/v[0],3)) for k,v in sorted(ext.items()) if v[0]>150},b.round(3).tolist()
if __name__=='__main__':
    G=[('wta',s,ku,b) for s in(.17,.2,.23) for b in(1.15,1.28) for ku in(0,.004)]+[('atp',.14,.006,0),('atp',.14,.006,1.6),('atp',.16,.006,1.6),('atp',.12,.006,1.6)]
    with ProcessPoolExecutor(6) as ex: R=list(ex.map(job,G))
    for t in('atp','wta'):
        r=sorted((x for x in R if x[0][0]==t),key=lambda x:x[1][0][1])
        for x in r: print(x[0],x[1],x[2])
        print(r[0][3]); print('lignes',{k:(v[0],float(v[1]),float(v[2])) for k,v in r[0][4].items()}); print('autres',{k:(v[0],float(v[1]),float(v[2])) for k,v in r[0][5].items()})
