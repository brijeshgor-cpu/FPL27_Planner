"""Score only complete A5 development runs."""
import json
import random
import numpy as np

for kind,last in [('backtest-clean',14),('hist-2425-clean',38)]:
    weeks=json.load(open(kind+'-a5.json'))
    assert [w['g'] for w in weeks]==list(range(5,last+1))
    n=len(weeks)
    rng=random.Random(20261205)
    draws=np.array([[rng.randrange(n) for _ in weeks] for _ in range(5000)])
    print(kind,'archived s flags',sum(w['flags'] for w in weeks))
    for arm in (1,2):
        print(['off','live','one'][arm])
        for group in ('all','near','other'):
            stats=[]
            for w in weeks:
                rows=[r for r in w['rows'] if group=='all' or r[4][2]==(group=='near')]
                pair=[]
                for i in [0,arm]:
                    errors=[r[3+i][0]-r[1] for r in rows]
                    pair.append([len(rows),sum(map(abs,errors)),sum(x*x for x in errors),sum(errors),
                                 sum((r[3+i][1]-r[2])**2 for r in rows)])
                stats.append(pair)
            a=np.array(stats,float)
            def metrics(s):
                count=s[...,0]
                return np.stack([s[...,1]/count,np.sqrt(s[...,2]/count),s[...,3]/count,s[...,4]/count],axis=-1)
            base,test=metrics(a.sum(0))
            samples=metrics(a[draws].sum(1))
            diff=samples[:,1]-samples[:,0]
            print(group,int(a[:,0,0].sum()),'MAE RMSE bias Brier',base,test,'delta',test-base,
                  'MAE CI',np.sort(diff[:,0])[[250,4749]],'absolute bias delta',abs(test[2])-abs(base[2]))
        print('captain, XI changes',[sum(w['decisions'][arm][k]-w['decisions'][0][k] for w in weeks)/n for k in ('captain','xi')])
