"""Run python backtest/r12_check.py from repository root. No writes."""
import gzip
import json
from statistics import mean
from math import sqrt

published = json.load(open('perf/results/proj_diag.json'))['verdict']['xp_view']
for kind, last, folder in [('backtest-clean',14,'outcomes'),('hist-2425-clean',38,'outcomes-hist/2024-25')]:
    def read(name):
        return json.load(gzip.open(f'perf/results/{name}.json.gz'))
    r7, diag = [read(f'{p}/{kind}')['gameweeks'] for p in ('xp_components','proj_diag')]
    prior = {g:read(f'{folder}/gw{g}')['els'] for g in range(1,last)}
    errors = {'as_is':[], 'target_ppm':[]}
    for g in range(5,last+1):
        d = diag[str(g)]
        for i,r in r7[str(g)]['rows'].items():
            if not any(prior[h].get(i,[0,0])[1] for h in range(g-4,g)):
                continue
            q = d['rows'][i]
            for name, target in [('as_is',q['target']),('target_ppm',q['mpa']*d['pos'][str(q['t'])]['allPtsPerMin'])]:
                base = (q['gpN']*q['raw'] + q['k']*target)/(q['gpN']+q['k'])
                proj = (base*q['nfx']+max(base-2,0)*(q['sumFac']-q['nfx']))*q['mf']*q['mrest']
                if name == 'as_is':
                    assert abs(proj-r['p']) < 5.1e-7
                errors[name].append(r['xp']-r['pts']+r['wP']*(proj-r['p']))
    for name,e in errors.items():
        metrics = dict(bias=mean(e),mae=mean(map(abs,e)),rmse=sqrt(mean(x*x for x in e)))
        print(kind,name,len(e),metrics)
        assert all(round(v,4)==published[name][kind][k] for k,v in metrics.items())
    print('absolute bias change',abs(mean(errors['target_ppm']))-abs(mean(errors['as_is'])))
