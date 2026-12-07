"""Attribute the paired GW32 result to lineup, armband, hits and individual players."""
import gzip
import json
import sys
from collections import Counter
from pathlib import Path


def read(path):
    with gzip.open(path, 'rt') as f:
        return json.load(f)


bundle = read(next(Path('perf/inputs/hist-2425-clean/gw32').glob('*.json.gz')))
boot = json.loads(bundle['responses']['bootstrap-static/']['body'])
names = {e['id']: e['web_name'] for e in boot['elements']}
types = {e['id']: e['element_type'] for e in boot['elements']}
outcome = read('perf/results/outcomes-hist/2024-25/gw32.json.gz')['els']


def stat(player, column):
    return outcome.get(str(player), [0] * 5)[column]


def score(row):
    xi = row['xi'].copy()
    used = set()
    for i, player in enumerate(xi):
        if stat(player, 0):
            continue
        for sub in row['bench']:
            if sub in used or not stat(sub, 0) or (types[player] == 1) != (types[sub] == 1):
                continue
            trial = xi.copy()
            trial[i] = sub
            if any(sum(types[p] == position for p in trial) < minimum
                   for position, minimum in ((2, 3), (3, 2), (4, 1))):
                continue
            used.add(sub)
            xi[i] = sub
            break
    armband = row['cap'] if stat(row['cap'], 0) else row['vc']
    lineup = sum(stat(p, 4) for p in xi)
    captain = stat(armband, 4) if stat(armband, 0) else 0
    assert lineup + captain - row['hits'] == row['total']
    return xi, lineup, armband, captain


for path in sys.argv[1:]:
    results = json.loads(Path(path).read_text())
    print(path)
    for week in results['history']:
        if not week.get('diagnostic'):
            continue
        buys = [Counter(), Counter()]
        for i, row in enumerate(week['diagnostic']):
            buys[i % 2].update(names[inn] for _, inn, _ in row['moves'])
        print('GW', week['g'], 'most bought old/new', [c.most_common(5) for c in buys])
        if week['g'] != 32:
            continue
        fielded = [Counter(), Counter()]
        captained = [Counter(), Counter()]
        components = [[0, 0, 0], [0, 0, 0]]
        for i, row in enumerate(week['diagnostic']):
            xi, lineup, armband, captain = score(row)
            arm = i % 2
            fielded[arm].update(xi)
            captained[arm][armband] += 1
            for k, value in enumerate((lineup, captain, -row['hits'])):
                components[arm][k] += value
        n = len(week['diffs'])
        print('mean lineup, armband, hit delta:', [(b-a)/n for a, b in zip(*components)])
        shifts = {p: (fielded[1][p]-fielded[0][p]+captained[1][p]-captained[0][p])*stat(p,4)/n
                  for p in set(fielded[0]) | set(fielded[1])}
        for p in sorted(shifts, key=shifts.get)[:6]:
            print(names[p], 'actual pts', stat(p,4), 'fielded', [f[p] for f in fielded],
                  'armband', [c[p] for c in captained], 'contribution', round(shifts[p], 2))
