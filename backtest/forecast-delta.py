"""Print paired, gameweek-clustered error changes from a replay JSON."""
import json
import random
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
    for column in (0, 1):
        for metric in (0, 1):
            report(weeks, metric, column)
