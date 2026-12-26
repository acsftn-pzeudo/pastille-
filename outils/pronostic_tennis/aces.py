# aces d'un joueur : son rythme par jeu de service x ce que l'adversaire concède x surface x jeux de service attendus
import pickle,math,os
from collections import defaultdict,Counter
from concurrent.futures import ProcessPoolExecutor
D=os.path.dirname(os.path.abspath(__file__))
def nb(m,v,n):
    """P(X>=n), binomiale négative de moyenne m, variance v"""
    r=m*m/max(1e-6,v-m); q=r/(r+m); p=q**r; s=0.
    for k in range(n): s+=p; p*=(k+r)/(k+1)*(1-q)
    return max(1e-5,min(1-1e-5,1-s))
def job(a):
    tour,ka,ko,disp,sm=a; L=pickle.load(open(f'{D}/{tour}.pkl','rb'))
    base=.42 if tour=='atp' else .20
    A=defaultdict(lambda:[0.,0.]); O=defaultdict(lambda:[0.,0.]); SU=defaultdict(lambda:[0.,0.]); sg=defaultdict(lambda:[0,0.]); cal=defaultdict(lambda:[0,0.,0.]); ll=[0,0.,0.]; cov=Counter()
    for d,_,r,t,su,c,w,l,rk,mi,sc,ms,hs,wk in L:
        y=d//10000
        if y<2010: continue
        ok=ms[0] is not None and ms[6]
        if y>=2024: cov[y,bool(ok)]+=1
        if not ok or not hs[6]: continue
        bo=int(tour=='atp' and c=='G'); fs=SU[su][0]/SU[su][1] if SU[su][1]>2000 else 1.
        for me,op,s in((w,l,ms),(l,w,hs)):
            own=(A[me][0]+sm*base)/(A[me][1]+sm); con=(O[op][0]+sm*2)/(O[op][1]+sm*2); g=sg[bo][1]/sg[bo][0] if sg[bo][0]>100 else 10.5
            m=own*con*fs*g; n=int(s[0])
            if y>=2023 and A[me][1]>=100 and O[op][1]>=100:
                for line in(2,4,6,8,11,15) if tour=='atp' else (1,2,3,4,6):
                    p=nb(m,m*(1+disp*m),line); z=n>=line; ll[0]+=1; ll[1]-=math.log(p if z else 1-p); ca=cal[int(p*10)]; ca[0]+=1; ca[1]+=p; ca[2]+=z
        for me,op,s in((w,l,ms),(l,w,hs)):
            own=(A[me][0]+sm*base)/(A[me][1]+sm); con=(O[op][0]+sm*2)/(O[op][1]+sm*2); G=s[6]
            sg[bo][0]+=1; sg[bo][1]+=G; e=own*con*fs*G
            x=A[me]; x[0]=x[0]*ka**G+s[0]/(con*fs); x[1]=x[1]*ka**G+G
            x=O[op]; b=own*fs*G; x[0]=x[0]*ko**G+s[0]/max(.05,own*fs)/1.; x[1]=x[1]*ko**G+G
            SU[su][0]+=s[0]/(own*con); SU[su][1]+=G
    return a,(ll[0],round(ll[1]/ll[0],4)),{k:(v[0],round(v[1]/v[0],3),round(v[2]/v[0],3)) for k,v in sorted(cal.items())},{k:round(v[0]/v[1],3) for k,v in SU.items() if v[1]},{k:round(v[1]/v[0],2) for k,v in sg.items()},dict(cov)
if __name__=='__main__':
    G=[(t,ka,ko,di,sm) for t in('atp','wta') for ka in(.997,.9985) for ko in(.9985,) for di in(.08,.13,.2) for sm in(40,)]
    with ProcessPoolExecutor(6) as ex: R=list(ex.map(job,G))
    for t in('atp','wta'):
        r=sorted((x for x in R if x[0][0]==t),key=lambda x:x[1][1]); print(*[x[:2] for x in r],sep='\n'); print(*r[0][2:],sep='\n')
