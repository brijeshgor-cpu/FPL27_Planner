import json,statistics as S,math
gs={g:json.load(open(f'gs{g}.json'))['els'] for g in range(1,14)}
lp={g:json.load(open(f'lp{g}.json')) for g in range(1,14)}
pts=lambda g,i:(gs[g].get(str(i)) or [0]*26)[24]
TUNE=range(1,10);VAL=range(10,14)
# player weekly variance known before GW g: variance of a player's points over his earlier appearances, shrunk to the pool's
def pvar(g):
  allv=[];per={}
  for h in range(1,g):
    for i,r in gs[h].items():
      if r[0]>0: per.setdefault(i,[]).append(r[24]);allv.append(r[24])
  V0=S.pvariance(allv);out={}
  for i,l in per.items():
    n=len(l);v=S.pvariance(l) if n>1 else V0;out[i]=(n*v+4*V0)/(n+4)
  return out,V0
D=[]  # (g, x=sum (wi-wj)^2 var_p, y=gap residual^2)
for g in range(2,14):
  V,V0=pvar(g);ms=lp[g]['managers'];sc={};W={}
  for m in ms:
    w={p[0]:p[1] for p in m['picks'] if p[1]>0};W[m['entry']]=w;sc[m['entry']]=sum(pts(g,i)*k for i,k in w.items())
  mu=S.mean(sc.values());E=list(sc)
  for a in range(len(E)):
    for b in range(a+1,len(E)):
      wa,wb=W[E[a]],W[E[b]];x=sum((wa.get(p,0)-wb.get(p,0))**2*V.get(str(p),V0) for p in set(wa)|set(wb))
      D.append((g,x,(sc[E[a]]-sc[E[b]])**2))
def fit(rows):  # least squares y = k x + c
  X=[r[1] for r in rows];Y=[r[2] for r in rows];mx,my=S.mean(X),S.mean(Y)
  k=sum((x-mx)*(y-my) for x,y in zip(X,Y))/sum((x-mx)**2 for x in X);return k,my-k*mx
def ll(rows,f):  # mean Gaussian log-lik of the gap
  return S.mean(-0.5*math.log(2*math.pi*f(x))-y/(2*f(x)) for g,x,y in rows)
tr=[r for r in D if r[0] in TUNE];va=[r for r in D if r[0] in VAL]
k,c=fit(tr);flat=S.mean(r[2] for r in tr)
print(f"fitted on GW2-9: Var(gap) = {k:.3f} x Σ(w_i-w_j)²·var_p + {c:.1f};  flat (independent) = {flat:.1f}")
print(f"validation GW10-13 log-lik per pair-week: overlap model {ll(va,lambda x:max(20,k*x+c)):.4f}  vs independent {ll(va,lambda x:flat):.4f}   (n={len(va)})")
# walk-forward: fit on <g, score g
wf_m=wf_f=0;n=0
for g in range(5,14):
  t=[r for r in D if r[0]<g];v=[r for r in D if r[0]==g];k2,c2=fit(t);fl=S.mean(r[2] for r in t)
  wf_m+=ll(v,lambda x:max(20,k2*x+c2))*len(v);wf_f+=ll(v,lambda x:fl)*len(v);n+=len(v)
print(f"walk-forward GW5-13: overlap {wf_m/n:.4f} vs independent {wf_f/n:.4f}")
# per-GW wins
w=0
for g in range(5,14):
  t=[r for r in D if r[0]<g];v=[r for r in D if r[0]==g];k2,c2=fit(t);fl=S.mean(r[2] for r in t)
  w+=ll(v,lambda x:max(20,k2*x+c2))>ll(v,lambda x:fl)
print("overlap model better in",w,"of 9 gameweeks")
# overlap persistence: how much do pair differences persist over 4 GWs
ov=[]
for g in range(2,10):
  for m in lp[g]['managers']:
    a={p[0] for p in m['picks']};b=[x for x in lp[g+4]['managers'] if x['entry']==m['entry']]
    if b: ov.append(len(a&{p[0] for p in b[0]['picks']})/15)
print("share of a manager's 15 kept after 4 GWs: %.2f"%S.mean(ov))
