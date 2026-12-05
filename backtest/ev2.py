import json,math,statistics as S,random
rows=json.load(open('rows.json'));P=[r for r in rows if r['pool']]
GW=sorted({r['g'] for r in P})
# reliability of start prob
print("START reliability (pool): bin, n, mean pred, actual")
for lo,hi in [(0,.4),(.4,.6),(.6,.75),(.75,.85),(.85,.95),(.95,1.01)]:
  b=[r for r in P if lo<=r['ps']<hi]
  if b: print(f" {lo:.2f}-{hi:.2f} n={len(b):4d} pred={S.mean(r['ps'] for r in b):.3f} act={S.mean(r['st'] for r in b):.3f} naive={S.mean(r['nst'] for r in b):.3f}")
# bootstrap by GW: brier diff model - naive
def bri(rs,k):return sum((r[k]-r['st'])**2 for r in rs)
random.seed(1);D=[]
by={g:[r for r in P if r['g']==g] for g in GW}
for _ in range(4000):
  s=[random.choice(GW) for _ in GW];rs=[r for g in s for r in by[g]];D.append((bri(rs,'ps')-bri(rs,'nst'))/len(rs))
D.sort();print("Brier(model)-Brier(naive) start: mean %.4f 90%% CI [%.4f, %.4f]"%(S.mean(D),D[200],D[3800]))
# error decomposition: squared error by minutes outcome
cats={'no-show (0 min)':lambda r:r['m']==0,'cameo (1-59)':lambda r:0<r['m']<60,'60+':lambda r:r['m']>=60}
tot=sum((r['xp']-r['pts'])**2 for r in P)
print("\nSquared-error share by minutes outcome (pool):")
for k,f in cats.items():
  b=[r for r in P if f(r)];se=sum((r['xp']-r['pts'])**2 for r in b)
  print(f" {k:16s} n={len(b):4d} ({len(b)/len(P):.0%}) mean xp={S.mean(r['xp'] for r in b):.2f} mean pts={S.mean(r['pts'] for r in b):.2f} bias={S.mean(r['xp']-r['pts'] for r in b):+.2f} SE share={se/tot:.0%}")
# oracle minutes headroom: if we knew whether he plays 60+/cameo/0, scale xp by conditional means estimated in-sample (upper bound)
# conditional expectation given (pp) : xp_if_play = xp/pp
o=[]
for r in P:
  xc=r['xp']/max(r['pp'],0.05) if r['m']>0 else 0
  o.append(abs(xc-r['pts']))
print(" MAE now %.3f, with minutes known (xp/pPlay if he played, else 0): %.3f"%(S.mean(abs(r['xp']-r['pts']) for r in P),S.mean(o)))
# no-shows the model had as likely starters
ns=[r for r in P if r['m']==0 and r['ps']>=0.6];print(" likely starters (ps>=60%%) who didn't play: %d of %d (%.1f%%); their xp summed %.1f per GW"%(len(ns),len([r for r in P if r['ps']>=.6]),100*len(ns)/len([r for r in P if r['ps']>=.6]),sum(r['xp'] for r in ns)/len(GW)))
# haul calibration
def haul(r): return (r['g_']+r['a_']>=2) if r['t']>=3 else (r['cs']>=1 and r['g_']+r['a_']>=1)
print("\nHAUL (2+ returns / CS+return) reliability:")
for lo,hi in [(0,.05),(.05,.1),(.1,.15),(.15,.25),(.25,1)]:
  b=[r for r in P if lo<=r['hc']<hi]
  if b: print(f" {lo:.2f}-{hi:.2f} n={len(b):4d} pred={S.mean(r['hc'] for r in b):.3f} act={S.mean(haul(r) for r in b):.3f}")
print("\nPoints shape by xP band (pool): P(blank<=2), P(10+), SD")
for lo,hi in [(0,3),(3,4),(4,5),(5,6),(6,20)]:
  b=[r for r in P if lo<=r['xp']<hi]
  if b: print(f" xP {lo}-{hi} n={len(b):4d} mean xp={S.mean(r['xp'] for r in b):.2f} pts={S.mean(r['pts'] for r in b):.2f} P(<=2)={S.mean(r['pts']<=2 for r in b):.2f} P(10+)={S.mean(r['pts']>=10 for r in b):.3f} sd={S.pstdev([r['pts'] for r in b]):.2f}")
# position bias
print("\nBias by position (xp-pts):",{t:round(S.mean(r['xp']-r['pts'] for r in P if r['t']==t),2) for t in [1,2,3,4]})
