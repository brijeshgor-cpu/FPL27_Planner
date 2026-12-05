import json,statistics as S,math,random
gs={g:json.load(open(f'gs{g}.json'))['els'] for g in range(1,14)}
lp={g:json.load(open(f'lp{g}.json')) for g in range(1,14)}
pts=lambda g,i:(gs[g].get(str(i)) or [0]*26)[24]
mins=lambda g,i:(gs[g].get(str(i)) or [0]*26)[0]
ME=1965328
print("CAPTAIN on the XI actually fielded (extra points from the armband):")
tot={'base':0,'topxp':0,'mine':0,'best':0};
for g in range(5,14):
  rp=json.load(open(f'rp{g}.json'));c=rp['cap'];R=rp['rows']
  mp=[m for m in lp[g]['managers'] if m['entry']==ME][0]['picks'];xi=[p[0] for p in mp if p[1]>0]
  def eff(cid,vid):  # armband passes to vice if captain 0 min
    return pts(g,cid) if mins(g,cid)>0 else pts(g,vid)
  mycap=[p[0] for p in mp if p[1]>=2][0]
  top=max(xi,key=lambda i:R[str(i)]['xp'] if str(i) in R else -1)
  best=max(pts(g,i) for i in xi)
  b=eff(c['id'],c['vc']);tot['base']+=b;tot['topxp']+=pts(g,top);tot['mine']+=pts(g,mycap);tot['best']+=best
  print(f" GW{g}: baseline {c['id']} -> {b}  | top-xP {top} -> {pts(g,top)} | you {mycap} -> {pts(g,mycap)} | best in XI {best} | stance {c['stance']} cands {len(c['cands'])}")
print(" totals",tot)
# League: weekly manager scores from picks x points (before auto-subs), residual correlation vs overlap
print("\nLEAGUE correlation (GW1-13):")
sc={};pk={}
for g in range(1,14):
  for m in lp[g]['managers']:
    w={};[w.__setitem__(p[0],p[1]) for p in m['picks'] if p[1]>0];pk[(g,m['entry'])]=w
    sc[(g,m['entry'])]=sum(pts(g,i)*k for i,k in w.items())
ents=sorted({e for (g,e) in sc});res={}
for g in range(1,14):
  v=[sc[(g,e)] for e in ents if (g,e) in sc];mu=S.mean(v)
  for e in ents:
    if (g,e) in sc: res[(g,e)]=sc[(g,e)]-mu
sd=math.sqrt(S.mean(v*v for v in res.values()));print(" weekly residual SD per manager %.2f"%sd)
# per pair per GW: overlap = sum min(mult) / 12 (captain counts double) ; product of residuals
X=[];Y=[]
for g in range(1,14):
  for i,a in enumerate(ents):
    for b in ents[i+1:]:
      if (g,a) not in sc or (g,b) not in sc: continue
      wa,wb=pk[(g,a)],pk[(g,b)];ov=sum(min(wa.get(p,0),wb.get(p,0)) for p in set(wa)|set(wb))/12
      X.append(ov);Y.append((res[(g,a)]-res[(g,b)])**2)
mx=S.mean(X);bsl=sum((x-mx)*(y-S.mean(Y)) for x,y in zip(X,Y))/sum((x-mx)**2 for x in X)
print(" mean overlap %.2f (sd %.2f). Var(score gap) = %.1f + %.1f x overlap  (independent model assumes %.1f flat)"%(mx,S.pstdev(X),S.mean(Y)-bsl*mx,bsl,2*sd*sd))
for lo,hi in [(0,.3),(.3,.45),(.45,.6),(.6,1.01)]:
  b=[y for x,y in zip(X,Y) if lo<=x<hi]
  if b: print(f"  overlap {lo:.2f}-{hi:.2f}: n={len(b)} SD of weekly gap {math.sqrt(S.mean(b)):.1f} vs independent {math.sqrt(2)*sd:.1f}")
# me vs others overlap now
g=13;print(" my overlap with each rival GW13: mean %.2f"%S.mean(sum(min(pk[(g,ME)].get(p,0),pk[(g,e)].get(p,0)) for p in set(pk[(g,ME)])|set(pk[(g,e)]))/12 for e in ents if e!=ME and (g,e) in pk))
print("\nLEAGUE impact on head-to-head chances (rest of season, 25 GWs, gap mean drift 0):")
H={}
for e in ents:
  f='cache/_api_entry_%d_history_'%e
  try:H[e]=json.load(open(f))
  except: pass
tot13={e:[c for c in H[e]['current'] if c['event']==13][0]['total_points'] for e in H if any(c['event']==13 for c in H[e]['current'])}
# 4-week block SD (as simBase)
ss=n=0
for k in range(0,12,4):
  for e in ents:
    blk=[res.get((g,e)) for g in range(1+k,5+k)]
    if None in blk: continue
    ss+=sum(blk)**2;n+=1
print(" per-week SD from 4-week blocks %.2f (weekly %.2f)"%(math.sqrt(ss/n/4),sd))
order=sorted(tot13,key=lambda e:-tot13[e]);meR=order.index(ME)
from math import erf,sqrt
Phi=lambda z:0.5*(1+erf(z/sqrt(2)))
for e in order[:max(meR,1)+2]:
  if e==ME: continue
  ov=S.mean(sum(min(pk[(g,ME)].get(p,0),pk[(g,e)].get(p,0)) for p in set(pk[(g,ME)])|set(pk[(g,e)]))/12 for g in range(10,14))
  gap=tot13[e]-tot13[ME];vi=2*sd*sd;vo=max(60,S.mean(Y)+bsl*(ov-mx))
  print(f"  rival rank {order.index(e)+1}: {tot13[e]} pts (gap {gap:+d}), overlap last 4 GWs {ov:.2f}: P(you finish above) independent {1-Phi(gap/math.sqrt(25*vi)):.1%} vs overlap-aware {1-Phi(gap/math.sqrt(25*vo)):.1%}")
print(" you: rank",meR+1,"of",len(order),"total",tot13[ME])
