import json,math,numpy as np,collections
Phi=lambda z:0.5*(1+math.erf(z/math.sqrt(2)))
MODELS=['base','m2','m4','m8','nodrift','norho','flat']
H={}
def hist(e):
    if e not in H: H[e]=json.load(open(f'cache/_api_entry_{e}_history_'))
    return H[e]
def tot(e,g):
    c=[x for x in hist(e)['current'] if x['event']==g];return c[0]['total_points'] if c else None
VAL=[5,6,7,8];TEST=[9,10,11,12,13]
R=[] # one row per origin, horizon, model
rng=np.random.default_rng(7)
for G in range(5,14):
    rx=json.load(open(f'rx{G}.json'))
    for h,o in rx['hz'].items():
        h=int(h);tg=G+h-1;ents=o['entries'];n=len(ents)
        T=np.array(o['totals'],float);mu=np.array(o['mu']);A=np.array([tot(e,tg) for e in ents],float)
        if np.isnan(A).any(): continue
        P=T+mu
        lead_act=int(np.argmax(A));top6_act=set(np.argsort(-A)[:6]);me=ents.index(1965328);my_rank=int((A>A[me]).sum())
        z=rng.standard_normal((4000,n))
        for M in MODELS:
            raw=o['base'] if M=='base' else o[M]
            S=np.array([[r[str(k)] if isinstance(r,dict) else r[k] for k in range(n)] for r in raw],float)
            ls=[];br=[];c50=[];c80=[];myls=[];myc80=[]
            top_o=list(np.argsort(-T)[:6])
            for i in range(n):
                for j in range(i+1,n):
                    v=S[i,i]+S[j,j]-2*S[i,j];sd=math.sqrt(max(v,1e-6));dm=P[i]-P[j];ya=A[i]-A[j]
                    zz=(ya-dm)/sd;ls.append(-0.5*math.log(2*math.pi*v)-zz*zz/2)
                    if ya!=0: p=Phi(dm/sd);br.append((p-(ya>0))**2)
                    c50.append(abs(zz)<0.6745);c80.append(abs(zz)<1.2816)
                    if (i==me and j in top_o) or (j==me and i in top_o): myls.append(ls[-1]);myc80.append(c80[-1])
            L=np.linalg.cholesky(S+1e-6*np.eye(n));X=P+z@L.T
            lead=np.bincount(np.argmax(X,1),minlength=n)/4000
            srt=np.argsort(-X,1)[:,:6];p6=np.zeros(n)
            for k in range(6): p6+=np.bincount(srt[:,k],minlength=n)/4000
            rk=(X>X[:,[me]]).sum(1);prk=(rk==my_rank).mean()
            R.append(dict(G=G,h=h,M=M,ls=np.mean(ls),br=np.mean(br),c50=np.mean(c50),c80=np.mean(c80),myls=np.mean(myls),myc80=np.mean(myc80),
              lead=-math.log(max(lead[lead_act],1e-3)),t6=np.mean([(p6[i]-(i in top6_act))**2 for i in range(n)]),rank=-math.log(max(prk,1e-3)),pme_win=lead[me],pme6=p6[me]))
json.dump(R,open('evov.json','w'))
def summ(origins,M,key,hs=None):
    v=[r[key] for r in R if r['G'] in origins and r['M']==M and (hs is None or r['h'] in hs)];return np.mean(v),len(v)
print("VALIDATION origins GW5-8 (all horizons): higher log score better; lower Brier / log loss better")
for M in MODELS: print(f" {M:8s} pairLS {summ(VAL,M,'ls')[0]:.4f} myLS {summ(VAL,M,'myls')[0]:.4f} Brier {summ(VAL,M,'br')[0]:.4f} cov50 {summ(VAL,M,'c50')[0]:.2f} cov80 {summ(VAL,M,'c80')[0]:.2f} leaderLL {summ(VAL,M,'lead')[0]:.3f} top6B {summ(VAL,M,'t6')[0]:.4f} rankLL {summ(VAL,M,'rank')[0]:.3f}  n={summ(VAL,M,'ls')[1]}")
