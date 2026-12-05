import json,math,numpy as np
H={}
def tot(e,g):
    if e not in H: H[e]=json.load(open(f'cache/_api_entry_{e}_history_'))
    c=[x for x in H[e]['current'] if x['event']==g];return c[0]['total_points'] if c else None
def W(g):
    return {m['entry']:{p[0]:p[1] for p in m['picks'] if p[1]>0} for m in json.load(open(f'lp{g}.json'))['managers']}
out={M:{'hi':[],'mid':[],'lo':[]} for M in ['base','flat','m4']}
for G in range(5,14):
    rx=json.load(open(f'rx{G}.json'));w=W(G-1)
    for h,o in rx['hz'].items():
        h=int(h);tg=G+h-1;ents=o['entries'];n=len(ents);T=np.array(o['totals'],float);mu=np.array(o['mu']);A=np.array([tot(e,tg) for e in ents],float)
        for M in out:
            raw=o['base'] if M=='base' else o[M];S=np.array([[r[str(k)] if isinstance(r,dict) else r[k] for k in range(n)] for r in raw],float)
            for i in range(n):
                for j in range(i+1,n):
                    a,b=w.get(ents[i],{}),w.get(ents[j],{});ov=sum(min(a.get(p,0),b.get(p,0)) for p in a)/12
                    v=S[i,i]+S[j,j]-2*S[i,j];z=((A[i]-A[j])-(T[i]+mu[i]-T[j]-mu[j]))/math.sqrt(v)
                    out[M]['hi' if ov>=0.6 else 'mid' if ov>=0.4 else 'lo'].append((G,-0.5*math.log(2*math.pi*v)-z*z/2,abs(z)<1.2816))
for split,orig in [('validation 5-8',range(5,9)),('test 9-13',range(9,14))]:
    print(split)
    for b in ['hi','mid','lo']:
        print(f"  overlap {b}: n={len([x for x in out['base'][b] if x[0] in orig])} "+" | ".join(f"{M} LS {np.mean([x[1] for x in out[M][b] if x[0] in orig]):.3f} cov80 {np.mean([x[2] for x in out[M][b] if x[0] in orig]):.2f}" for M in out))
