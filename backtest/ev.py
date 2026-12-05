import json,math,statistics as S
M,ST,Gi,A,CS,PTS=0,1,2,3,7,24
GW=list(range(5,14));TUNE=[5,6,7,8,9];VAL=[10,11,12,13]
gs={g:json.load(open(f'gs{g}.json'))['els'] for g in range(1,14)}
rp={g:json.load(open(f'rp{g}.json')) for g in GW}
def act(g,i):
  r=gs[g].get(str(i)); 
  return r if r else [0]*26
def spear(x,y):
  def rk(v):
    o=sorted(range(len(v)),key=lambda i:v[i]);r=[0]*len(v);i=0
    while i<len(o):
      j=i
      while j+1<len(o) and v[o[j+1]]==v[o[i]]: j+=1
      for k in range(i,j+1): r[o[k]]=(i+j)/2
      i=j+1
    return r
  a,b=rk(x),rk(y);ma,mb=S.mean(a),S.mean(b)
  return sum((p-ma)*(q-mb) for p,q in zip(a,b))/math.sqrt(sum((p-ma)**2 for p in a)*sum((q-mb)**2 for q in b))
def slope(x,y):
  mx,my=S.mean(x),S.mean(y);return sum((a-mx)*(b-my) for a,b in zip(x,y))/sum((a-mx)**2 for a in x)
rows=[]
for g in GW:
  R=rp[g]['rows'];pool=sorted(R,key=lambda i:-R[i]['xp'])[:200]
  for i in R:
    a=act(g,i);l4=[act(h,i)[PTS] for h in range(g-4,g)];st3=[act(h,i)[ST] for h in range(g-3,g)]
    rows.append(dict(g=g,id=i,pool=i in pool,t=R[i]['t'],xp=R[i]['xp'],ps=R[i]['ps'],p60=R[i]['p60'],pp=R[i]['pp'],hc=R[i]['hc'],
      naive=sum(l4)/4,nst=(sum(st3)+0.5)/4,pts=a[PTS],m=a[M],st=1 if a[ST] else 0,g_=a[Gi],a_=a[A],cs=a[CS]))
def pts_metrics(rs,key):
  e=[r[key]-r['pts'] for r in rs];x=[r[key] for r in rs];y=[r['pts'] for r in rs]
  return dict(n=len(rs),MAE=round(S.mean(abs(v) for v in e),3),RMSE=round(math.sqrt(S.mean(v*v for v in e)),3),bias=round(S.mean(e),3),slope=round(slope(x,y),3),rho=round(spear(x,y),3))
out={}
for nm,gs_ in [('tune',TUNE),('val',VAL),('all',GW)]:
  P=[r for r in rows if r['g'] in gs_ and r['pool']]
  out[nm]={'xp':pts_metrics(P,'xp'),'naive_last4':pts_metrics(P,'naive')}
  # per-GW spearman average
  out[nm]['rho_gw_xp']=round(S.mean(spear([r['xp'] for r in P if r['g']==g],[r['pts'] for r in P if r['g']==g]) for g in gs_),3)
  out[nm]['rho_gw_naive']=round(S.mean(spear([r['naive'] for r in P if r['g']==g],[r['pts'] for r in P if r['g']==g]) for g in gs_),3)
  # top-20 picked by model: mean actual
  t20=lambda k:S.mean(S.mean(r['pts'] for r in sorted([r for r in P if r['g']==g],key=lambda r:-r[k])[:20]) for g in gs_)
  out[nm]['top20_xp']=round(t20('xp'),2);out[nm]['top20_naive']=round(t20('naive'),2)
  # minutes
  def brier(k,y):return round(S.mean((r[k]-y(r))**2 for r in P),4)
  out[nm]['brier_start']=brier('ps',lambda r:r['st']);out[nm]['brier_start_naive']=brier('nst',lambda r:r['st'])
  out[nm]['brier_60']=brier('p60',lambda r:r['m']>=60);out[nm]['brier_play']=brier('pp',lambda r:r['m']>0)
  out[nm]['base_rate_start']=round(S.mean(r['st'] for r in P),3)
print(json.dumps(out,indent=1))
json.dump(rows,open('rows.json','w'))
