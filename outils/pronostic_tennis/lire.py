# tous les matchs de l'archive, une ligne par match, dans l'ordre
import json,os,pickle,sys
from concurrent.futures import ProcessPoolExecutor
RO={'ER':0,'R128':1,'R64':2,'R32':3,'R16':4,'RR':4.5,'QF':5,'SF':6,'BR':7,'F':8}
def one(a):
    path,tour=a; b=json.load(open(path,encoding='utf8')); out=[]
    for raw,ms in b['p'].items():
        for m in ms:
            m=m+[None]*(26-len(m)); t,r,o,rk,win,_,mi,score=m[:8]
            T=b['t'][t]
            if T[1]<1990: continue
            if not win: out.append((None,(T[2],T[0],r,str(b['o'][o][0]),raw),rk)); continue
            out.append((T[2],RO.get(r,3),r,T[0],T[3],T[4],raw,str(b['o'][o][0]),rk,mi,score,m[8:17],m[17:26]))
    return out
if __name__=='__main__':
    for tour in('atp','wta'):
        d=f'data/tennis/{tour}'
        with ProcessPoolExecutor(4) as ex: L=[x for l in ex.map(one,[(os.path.join(d,f),tour) for f in os.listdir(d)]) for x in l]
        R={x[1]:x[2] for x in L if x[0] is None}; L=[x+(R.get((x[0],x[3],x[2],x[6],x[7])),) for x in L if x[0] is not None]; print('rang du gagnant',sum(x[-1] is not None for x in L if x[0]>20120000)/sum(1 for x in L if x[0]>20120000))
        L.sort(key=lambda x:(x[0],x[3],x[1])); pickle.dump(L,open(os.path.join(sys.argv[1],tour+'.pkl'),'wb')); print(tour,len(L),L[-1])
