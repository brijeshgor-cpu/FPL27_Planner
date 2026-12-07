"""Print paired, gameweek-clustered error changes from a replay JSON."""
import json
import random
import math
import sys

def report(weeks, metric, column):
    gameweeks = [(sum(row[metric] for row in week['samples'][column]), len(week['samples'][column]))
                 for week in weeks if week['samples'][column]]
    if not gameweeks:
        return
    def mean(rows):
        return sum(x for x, _ in rows) / sum(n for _, n in rows)
    rng = random.Random(27)
    draws = sorted(mean(rng.choices(gameweeks, k=len(gameweeks))) for _ in range(10000))
    print(f'group={column} metric={metric} player_weeks={sum(n for _, n in gameweeks)} '
          f'delta={mean(gameweeks):+.5f} 90% CI [{draws[500]:+.5f}, {draws[9499]:+.5f}]')

if __name__ == '__main__':
    with open(sys.argv[1]) as source:
        weeks = json.load(source)
    if any(len(row) >= 6 for week in weeks for row in week['samples'][0]):
        groups = []
        for week in weeks:
            rows = week['samples'][0]
            if rows:
                groups.append((len(rows), [[sum(row[arm] for row in rows),
                                            sum(abs(row[arm]) for row in rows),
                                            sum(row[arm] ** 2 for row in rows)]
                                           for arm in (3, 4, 5)]))
        def levels(group):
            n = sum(count for count, _ in group)
            return [[sum(row[arm][metric] for _, row in group) / n if metric < 2
                     else math.sqrt(sum(row[arm][metric] for _, row in group) / n)
                     for metric in range(3)] for arm in range(3)]
        scores = levels(groups)
        rng = random.Random(27)
        draws = [levels(rng.choices(groups, k=len(groups))) for _ in range(10000)]
        for arm, name in enumerate(('baseline', 'scaled', 'level-matched')):
            print(name)
            for metric, label in enumerate(('bias (forecast − actual)', 'MAE', 'RMSE')):
                delta = scores[arm][metric] - scores[0][metric]
                ci = sorted(d[arm][metric] - d[0][metric] for d in draws)
                print(f'  {label}: {scores[arm][metric]:.5f}, delta {delta:+.5f}, 90% CI [{ci[500]:+.5f}, {ci[9499]:+.5f}]')
    for column in (0, 1):
        for metric in (0, 1):
            report(weeks, metric, column)
