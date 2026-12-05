import json,numpy as np
R=json.load(open('evov.json'));TEST=[9,10,11,12,13]
K=['ls','myls','br','c50','c80','lead','t6','rank']
def get(M,key,G=None,hs=None):return [r[key] for r in R if r['M']==M and r['G'] in (G or TEST) and (hs is None or r['h'] in hs)]
print("TEST origins GW9-13, all horizons (n=origin×horizon):")
for M in ['base','flat','m4','norho','nodrift']:
    print(f" {M:8s}"+" ".join(f"{k} {np.mean(get(M,k)):.4f}" for k in K),"n",len(get(M,'ls')))
print("\nBy horizon (TEST), pair log score / my-gap log score / 80% coverage:")
for h in sorted({r['h'] for r in R if r['G'] in TEST}):
    print(f" h={h}: "+" | ".join(f"{M} {np.mean(get(M,'ls',hs=[h])):.3f}/{np.mean(get(M,'myls',hs=[h])):.3f}/{np.mean(get(M,'c80',hs=[h])):.2f}" for M in ['base','flat','m4','norho']),"n",len(get('base','ls',hs=[h])))
# paired bootstrap by origin: mean difference vs base
rng=np.random.default_rng(3)
print("\nPaired difference vs baseline, bootstrap over the 5 test origins (90% interval):")
for M in ['flat','m4','norho']:
  for k,sgn in [('ls',1),('myls',1),('br',-1),('lead',-1),('t6',-1),('rank',-1)]:
    per={G:np.mean(get(M,k,[G]))-np.mean(get('base',k,[G])) for G in TEST}
    bs=[np.mean([per[g] for g in rng.choice(TEST,5)]) for _ in range(5000)]
    print(f" {M:6s} {k:5s} diff {np.mean(list(per.values()))*sgn:+.4f} (better if +)  90% [{np.percentile(bs,5)*sgn:+.4f}, {np.percentile(bs,95)*sgn:+.4f}]  origins better {sum(1 for v in per.values() if v*sgn>0)}/5")
print("\nPer test origin, my win / top-6 chance (to GW13 horizon not meaningful; shown h=1 leader prob):")
