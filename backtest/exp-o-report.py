"""Compare paired Exp-O forecasts and decisions with gameweek-cluster intervals."""
import gzip
import json
import sys
import math
import random
from pathlib import Path

if sys.argv[1:] == ['--current-coverage']:
    files = sorted(Path('perf/inputs/backtest-clean').glob('gw*/*.json.gz'))
    for path in files:
        with gzip.open(path, 'rt') as stream:
            bundle = json.load(stream)
        odds = bundle['responses'].get('odds', {})
        print(f"GW{bundle['meta']['gw']}: recorded odds HTTP {odds.get('status', 'missing')}")
    sys.exit(0)

rows = json.loads(Path('backtest/cache/exp-o/2425-results.json').read_text())


def stats(arm):
    values = arm['errors']
    matches = arm['fixtures']
    cs = sum((math.exp(-a)-(y == 0))**2 + (math.exp(-h)-(x == 0))**2
             for h, a, x, y in matches)
    deviance = sum(2*(p-y+(y*math.log(y/p) if y else 0))
                   for h, a, x, z in matches for p, y in ((h, x),(a, z)))
    return [sum(values), sum(map(abs, values)), sum(x*x for x in values),
            cs, deviance, arm['decisions']['captain'], arm['decisions']['xi'],
            len(values), 2*len(matches)]


weekly = [[stats(arm) for arm in row['arms']] for row in rows]


def metrics(weeks, arm):
    b, m, mse, cs, dev, cap, xi, n, teams = (sum(x) for x in zip(*(r[arm] for r in weeks)))
    return b/n, m/n, math.sqrt(mse/n), cs/teams, dev/teams, cap/len(weeks), xi/len(weeks)


def comparison(weeks):
    old, new = metrics(weeks, 0), metrics(weeks, 1)
    return [n-o for o,n in zip(old,new)]


rng = random.Random(27)
draws = list(zip(*(comparison(rng.choices(weekly,k=len(weekly))) for _ in range(10000))))
old, new = metrics(weekly, 0), metrics(weekly, 1)
labels = ('bias','MAE','RMSE','clean-sheet Brier','team-goals Poisson deviance','captain points','XI points')
summary = {}
for label, a, b, samples in zip(labels,old,new,draws):
    ordered = sorted(samples)
    summary[label] = {'baseline':a,'odds':b,'delta':b-a,'interval90':[ordered[500],ordered[9499]]}
print(json.dumps({'gameweeks':[r['g'] for r in rows], 'metrics':summary, 'gates':{
    'clean_sheet_brier':summary['clean-sheet Brier']['interval90'][1]<0,
    'rmse':new[2]<=old[2],
    'absolute_bias':abs(new[0])<=abs(old[0]),
    'captain_noninferiority':summary['captain points']['interval90'][0]>-.1,
    'xi_noninferiority':summary['XI points']['interval90'][0]>-.1,
}}, indent=2))
