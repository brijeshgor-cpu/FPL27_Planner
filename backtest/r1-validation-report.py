"""Report the registered validation gates and attribute losing GW blocks."""
import gzip
import json
import random
import sys
from collections import Counter
from pathlib import Path
from statistics import mean

runs = [json.loads(Path(name).read_text()) for name in sys.argv[1:]]
if len(runs) != 3 or any([w['g'] for w in r['history']] != list(range(5, 20))
                        or any(len(w['diffs']) != 100 for w in r['history']) for r in runs):
    raise SystemExit('Expected three complete 100-squad GW5–19 validation runs.')

weeks = [mean(score for run in runs for score in run['history'][i]['diffs']) for i in range(15)]
blocks = [[weeks[(i+j) % len(weeks)] for j in range(4)] for i in range(len(weeks))]
rng = random.Random(27)
draws = sorted(mean(sum(rng.choices(blocks, k=4), [])[:15]) for _ in range(10000))
interval = [draws[500], draws[9499]]
hit_points = [mean(s['hits'] for r in runs for s, candidate in r['states'] if candidate == arm)
              for arm in (False, True)]
print('Summary', json.dumps({'mean':mean(weeks),'ci90':interval,'hit_points':hit_points,
    'passes':[mean(weeks)>0, interval[0]>-.5, hit_points[1]<=hit_points[0]]}))


def read(file):
    with gzip.open(f'backtest/cache/r1-validation/{file}.json.gz', 'rt') as source:
        return json.load(source)


total_components = [0, 0, 0]
for i in range(0, 15, 4):
    block = weeks[i:i+4]
    print(f'GW{i+5}–{i+4+len(block)}: {mean(block):+.4f} per GW ({sum(block):+.2f} total)')
    components = [0, 0, 0]
    attribution = Counter()
    for g in range(i+5, i+5+len(block)):
        outcome = read(f'outcome-{g}')['els']
        players = json.loads(read(f'bundle-{g}')['responses']['bootstrap-static/']['body'])['elements']
        types = {p['id']:p['element_type'] for p in players}
        names = {p['id']:p['web_name'] for p in players}

        def played(pid):
            return outcome.get(str(pid), [0])[0] > 0

        def points(pid):
            return outcome.get(str(pid), [0]*5)[4]

        for run in runs:
            for j, row in enumerate(run['history'][g-5]['diagnostic']):
                sign = 1 if j % 2 else -1
                xi, used = row['xi'].copy(), set()
                for k, pid in enumerate(xi):
                    if played(pid):
                        continue
                    for sub in row['bench']:
                        if sub in used or not played(sub) or (types[sub] == 1) != (types[pid] == 1):
                            continue
                        trial = xi[:k]+[sub]+xi[k+1:]
                        if any(sum(types[p]==t for p in trial)<n for t,n in ((2,3),(3,2),(4,1))):
                            continue
                        xi[k] = sub
                        used.add(sub)
                        break
                captain = row['cap'] if played(row['cap']) else row['vc']
                armband = points(captain) if played(captain) else 0
                lineup = sum(map(points, xi))
                assert lineup + armband - row['hits'] == row['total']
                components[0] += sign * lineup
                components[1] += sign * armband
                components[2] -= sign * row['hits']
                for pid in xi:
                    attribution[(g, names[pid])] += sign * points(pid)
                if armband:
                    attribution[(g, names[captain])] += sign * armband
    for k, delta in enumerate(components):
        total_components[k] += delta
    print('  XI, armband, hits per squad across block:', [round(x/300, 3) for x in components])
    if mean(block) < 0:
        print('  Largest losses:', [(g,name,round(delta/300,3)) for (g,name),delta in
              sorted(attribution.items(), key=lambda item:item[1])[:5]])
print('Mean XI, armband and hit-point contribution per squad per GW:', [round(x/(300*15), 5) for x in total_components])
