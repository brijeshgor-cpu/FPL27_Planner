#!/usr/bin/env python3
"""Squad-generator realism check (GW15, docs/validation-framework.md section 7): squads drawn by Gumbel-max sampling with weight
ownership^a (genuine GW1 ownership) under the real rules, compared with the real league squads at GW1 (this season).
Usage: python3 backtest/squad_realism.py 1.2,1.4,1.6,1.8   (prints each setting against the real squads; result: a=1.6, spend >= 99.0m)"""
sys.path.insert(0,'backtest')
C='backtest/cache/'
b=json.load(open(C+'http/_api_bootstrap_static_'))
pool=[]
for e in b['elements']:
    try: h=json.load(open(C+f"http/_api_element_summary_{e['id']}_"))['history']
    except FileNotFoundError: continue
    r=[x for x in h if x['round']==1]
    if r: pool.append({'id':e['id'],'t':e['element_type'],'team':e['team'],'cost':r[0]['value'],'own':r[0]['selected']})
P={p['id']:p for p in pool}; lp=json.load(open(C+'lp1.json'))
top=set(p['id'] for p in sorted(pool,key=lambda p:-p['own'])[:30])
def stats(sq):
    c=[P[i]['cost'] for i in sq]
    return dict(prem=sum(1 for x in c if x>=100), cost=sum(c), clubs=len({P[i]['team'] for i in sq}), tmpl=len(set(sq)&top), cheap=sum(1 for x in c if x<=45))
real=[stats([x[0] for x in m['picks']]) for m in lp['managers']]
R={k:(st.mean([x[k] for x in real]),st.pstdev([x[k] for x in real])) for k in real[0]}
def gen(a,rng,minspend):
    need={1:2,2:5,3:5,4:3}
    for _ in range(500):
        order=sorted(pool,key=lambda p:-(a*math.log(max(p['own'],1))-math.log(-math.log(rng.random()))))
        picked,club,cost,left=[],collections.Counter(),0,dict(need)
        for p in order:
            if left[p['t']]==0 or club[p['team']]>=3: continue
            if cost+p['cost']+(sum(left.values())-1)*40>1000: continue
            picked.append(p['id']); club[p['team']]+=1; cost+=p['cost']; left[p['t']]-=1
            if not sum(left.values()):
                if cost>=minspend: return picked
                break
    return None
for a in map(float,sys.argv[1].split(',')):
  for ms in (980,990):
    rng=random.Random(2); G=[s for s in (gen(a,rng,ms) for _ in range(300)) if s]; G=[stats(s) for s in G]
    dev=sum(abs(st.mean([x[k] for x in G])-R[k][0])/max(R[k][1],0.5) for k in R)
    print(a,ms,len(G), {k:(round(st.mean([x[k] for x in G]),1),round(st.pstdev([x[k] for x in G]),1)) for k in R}, 'score',round(dev,2))
print('real',{k:(round(v[0],1),round(v[1],1)) for k,v in R.items()})
