"""Paired gameweek-cluster comparison of the registered scoring arms."""
import json
import math
import random
import sys
from pathlib import Path

data = json.loads(Path(sys.argv[1]).read_text())
labels = data['labels']


def totals(arm):
    errors = arm['errors']
    return (len(errors), sum(errors), sum(map(abs, errors)), sum(x*x for x in errors),
            arm['decisions']['captain'], arm['decisions']['xi'])


weeks = [[totals(arm) for arm in week['arms']] for week in data['gameweeks']]


def metrics(sample):
    out = []
    for arm in zip(*sample):
        n, bias, mae, mse, cap, xi = map(sum, zip(*arm))
        out.append((bias/n, mae/n, math.sqrt(mse/n), cap/len(sample), xi/len(sample)))
    return out


def delta(report, arm):
    return tuple(b-a for a,b in zip(report[0], report[arm]))


rng = random.Random(27)
scores = metrics(weeks)
samples = [metrics(rng.choices(weeks,k=len(weeks))) for _ in range(10000)]
result = {}
for arm, name in enumerate(labels):
    result[name] = {}
    for j, metric in enumerate(('bias','mae','rmse','captain','xi')):
        ordered = sorted(delta(s,arm)[j] for s in samples)
        result[name][metric] = {'value': scores[arm][j], 'delta': delta(scores,arm)[j],
                                'ci90':[ordered[500],ordered[9499]]}
print(json.dumps(result,indent=2))
