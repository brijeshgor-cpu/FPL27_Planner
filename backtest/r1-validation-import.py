"""Prepare only the registered R-1 outcome window using the historical importer."""
import csv
import gzip
import io
import json
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import hist_import

SEASON = '2025-26'
LAST = 19
root = Path(hist_import.HIST) / SEASON
root.mkdir(parents=True, exist_ok=True)
templates = Path(hist_import.TPL)
templates.mkdir(parents=True, exist_ok=True)
bundle = sorted(Path('perf/inputs/backtest-clean/gw14').glob('*.json.gz'))[0]
with gzip.open(bundle, 'rt') as f:
    responses = json.load(f)['responses']
for key, name in [('bootstrap-static/', '_api_bootstrap_static_'), ('fixtures/', '_api_fixtures_'),
                  (next(key for key, value in responses.items() if key.startswith('element-summary/')
                        and json.loads(value['body']).get('history')), '_api_element_summary_100_')]:
    (templates / name).write_text(responses[key]['body'])


def fetch(name):
    url = hist_import.VA.format(s=SEASON, f=name)
    with urllib.request.urlopen(url, timeout=60) as response:
        rows = list(csv.DictReader(io.TextIOWrapper(response, encoding='utf-8-sig')))
    if not rows:
        raise ValueError(f'Empty archive file: {name}')
    return rows


def week(g):
    rows = fetch(f'gws/gw{g}.csv')
    for row in rows:
        if row.get('round') != str(g):
            raise ValueError(f'Wrong archive week for GW{g}')
        row['GW'] = str(g)
    return rows


def write(name, rows):
    fields = list(dict.fromkeys(k for row in rows for k in row))
    with (root / name).open('w') as file:
        writer = csv.DictWriter(file, fieldnames=fields)
        writer.writeheader()
        writer.writerows(rows)


with ThreadPoolExecutor(max_workers=6) as executor:
    weeks = list(executor.map(week, range(1, LAST + 1)))
write('merged_gw.csv', [row for rows in weeks for row in rows])
fixtures = fetch('fixtures.csv')
for fixture in fixtures:
    if not fixture['event'] or int(fixture['event']) > LAST:
        for key in ('team_h_score', 'team_a_score', 'stats', 'finished', 'finished_provisional', 'started', 'minutes'):
            fixture[key] = ''
write('fixtures.csv', fixtures)
write('teams.csv', fetch('teams.csv'))
identity = ('id', 'code', 'first_name', 'second_name', 'web_name', 'team', 'team_code', 'element_type', 'now_cost')
write('players_raw.csv', [{k: row[k] for k in identity if k in row} for row in fetch('players_raw.csv')])
hist_import.build(SEASON)
