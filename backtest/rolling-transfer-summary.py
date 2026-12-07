"""Summarize paired transfer-policy points with gameweek-block resampling."""
import json
import random
import statistics
import sys
from pathlib import Path


def interval(draws):
    draws = sorted(draws)
    return draws[500], draws[9499]


seeds = [json.loads(Path(path).read_text())['history'] for path in sys.argv[1:]]
end = 19 if all('-validation.json' in f for f in sys.argv[1:]) else 38
if not seeds or any([row['g'] for row in seed] != list(range(5, end + 1)) for seed in seeds):
    raise SystemExit(f'Pass complete GW5–{end} replay results.')
if len(seeds) >= 3 and any(min(len(w['diffs']) for w in s) < 100 for s in seeds):
    raise SystemExit('The expanded review requires at least 100 squads per seed.')

weekly = [statistics.mean(point for row in rows for point in row['diffs'])
          for rows in zip(*seeds)]
for n, rows in enumerate(seeds, 1):
    print(f'Seed {n}, {len(rows[0]["diffs"])} squads: '
          f'{statistics.mean(statistics.mean(row["diffs"]) for row in rows):+.4f} net points/GW')

rng = random.Random(27)
n = len(weekly)
blocks = [[weekly[(start + offset) % n] for offset in range(4)] for start in range(n)]
low, high = interval(statistics.mean(sum(rng.choices(blocks, k=(n+3)//4), [])[:n])
                     for _ in range(10000))
print(f'Pooled: {statistics.mean(weekly):+.4f} net points/GW, 90% four-GW block CI [{low:+.4f}, {high:+.4f}]')
for start in range(0, n, 4):
    block = weekly[start:start+4]
    low, high = interval(statistics.mean(rng.choices(block, k=len(block))) for _ in range(10000))
    print(f'GW{start+5}–{start+4+len(block)}: {statistics.mean(block):+.4f} points/GW '
          f'({sum(block):+.2f} total), descriptive 90% CI [{low:+.4f}, {high:+.4f}]'
          f'{" CLEARLY NEGATIVE" if len(block) == 4 and high < 0 else ""}')
