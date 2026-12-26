
import sys,numpy as np
from concurrent.futures import ProcessPoolExecutor
from total import data,fit
from mix import ll
def go(tour):
    O=[o for o in data(tour) if o[0]>=2012 and o[8]>=5]; X=np.array([o[5] for o in O]); y=np.array([o[0] for o in O]); sg=np.where(np.arange(len(O))%2,1,-1); X=X*sg[:,None]; Y=(sg>0).astype(int); tr=y<2023
    b=fit(X[tr],Y[tr]); p=1/(1+np.exp(-X[~tr]@b)); q=np.maximum(p,1-p); w=((p>.5)==Y[~tr]); return tour,len(q),round(ll(p,Y[~tr]),4),round(w.mean(),4),b.round(3).tolist(),fit(X,Y).round(4).tolist(),[(lo/100,int(((q>=lo/100)&(q<lo/100+.05)).sum()),round(q[(q>=lo/100)&(q<lo/100+.05)].mean(),3),round(w[(q>=lo/100)&(q<lo/100+.05)].mean(),3)) for lo in range(50,95,5)]
if __name__=='__main__':
    with ProcessPoolExecutor(2) as ex:
        for r in ex.map(go,('atp','wta')): print(*r[:6]); print(*r[6])
