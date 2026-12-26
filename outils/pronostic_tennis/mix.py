import pickle,math,os,re
import numpy as np
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor
D=os.path.dirname(os.path.abspath(__file__))
f=lambda x:1/(1+10**(-x/400))
def share(sc):
    a=b=0
    for x,y in re.findall(r'(\d+)-(\d+)',sc): a+=int(x); b+=int(y)
    return a/(a+b) if a+b else None
def feats(tour,k=130,o=.3,kg=700,og=.3):
    L=pickle.load(open(f'{D}/{tour}.pkl','rb'))
    E=defaultdict(lambda:1500.); S=defaultdict(lambda:1500.); G=defaultdict(lambda:1500.); n=defaultdict(int); ns=defaultdict(int); H=defaultdict(float); last={}
    X=[];Y=[];M=[]
    for i,(d,_,r,t,su,c,w,l,rk,mi,sc,ms,hs) in enumerate(L):
        y=d//10000; ok=bool(sc) and 'W/O' not in sc
        if not ok: continue
        # rang du gagnant : porté par la ligne du perdant (absent ici), on prend le dernier rang connu
        a=[E[w]-E[l],S[w,su]-S[l,su],G[w]-G[l]]
        rl=rk; rw=last.get(w)
        lr=(math.log(rl)-math.log(rw)) if rl and rw else 0.
        last[l]=rl or last.get(l)
        h=H[w,l]-H[l,w]
        conf=1.
        if y>=2012 and n[w]>=5 and n[l]>=5:
            sgn=1 if (int(w)+int(l)+d)%2 else -1
            bo=1. if tour=='atp' and c=='G' else 0.
            v=[a[0]/100,a[1]/100,a[2]/100,lr,h/(1+abs(h)),a[0]/100*bo,a[2]/100*bo]
            X.append([sgn*z for z in v]); Y.append(1 if sgn>0 else 0); M.append((y,bo,i))
        kw=k/(n[w]+5)**o; kl=k/(n[l]+5)**o; p=f(E[w]-E[l]); E[w]+=kw*(1-p); E[l]-=kl*(1-p)
        q=share(sc)
        if q is not None:
            g=f(G[w]-G[l]); e=.5+(g-.5)*.42  # part de jeux attendue
            kw=kg/(n[w]+5)**og; kl=kg/(n[l]+5)**og; G[w]+=kw*(q-e); G[l]-=kl*(q-e)
        kw=k/(ns[w,su]+5)**o; kl=k/(ns[l,su]+5)**o; p=f(S[w,su]-S[l,su]); S[w,su]+=kw*(1-p); S[l,su]-=kl*(1-p)
        n[w]+=1;n[l]+=1;ns[w,su]+=1;ns[l,su]+=1; H[w,l]+=1
    return np.array(X),np.array(Y),np.array(M)
def fit(X,Y,it=30,r=1.):
    b=np.zeros(X.shape[1])
    for _ in range(it):
        p=1/(1+np.exp(-X@b)); g=X.T@(Y-p)-r*b; H=(X*(p*(1-p))[:,None]).T@X+r*np.eye(len(b)); b+=np.linalg.solve(H,g)
    return b
def ll(p,Y): return -np.mean(np.where(Y==1,np.log(p),np.log(1-p)))
def job(a):
    tour,k,kg=a; X,Y,M=feats(tour,k,.3,kg); tr=M[:,0]<2023; te=~tr; out=[]
    for name,c in(('elo',[0]),('elo+surf',[0,1]),('+jeux',[0,1,2]),('+rang',[0,1,2,3]),('+h2h',[0,1,2,3,4]),('tout',[0,1,2,3,4,5,6]),('rang seul',[3])):
        b=fit(X[tr][:,c],Y[tr]); p=1/(1+np.exp(-X[te][:,c]@b)); out.append((name,round(ll(1/(1+np.exp(-X[tr][:,c]@b)),Y[tr]),4),round(ll(p,Y[te]),4),round(np.mean((p>.5)==Y[te]),4),np.round(b,3).tolist()))
        if name=='tout': q=np.where(p>.5,p,1-p); w=np.where(p>.5,Y[te],1-Y[te]); cal=[(round(lo,2),int(((q>=lo)&(q<lo+.1)).sum()),round(q[(q>=lo)&(q<lo+.1)].mean(),3),round(w[(q>=lo)&(q<lo+.1)].mean(),3)) for lo in(.5,.6,.7,.8,.9)]
    return a,len(Y),int(te.sum()),out,cal
if __name__=='__main__':
    with ProcessPoolExecutor(6) as ex:
        for a,n,te,o,c in ex.map(job,[(t,k,kg) for t in('atp','wta') for k,kg in((130,700),(100,500),(160,1000))]):
            print(a,n,te); print(*(o if a[1]==130 else o[4:6]),sep='\n'); print('calib',c)
