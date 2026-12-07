"""Build fixture-matched football-data pre-closing inputs for clean 2024/25."""
import csv
import datetime as dt
import gzip
import io
import json
import urllib.request
from pathlib import Path
from zoneinfo import ZoneInfo

from hist_audit import FD_NAMES

UK = ZoneInfo('Europe/London')
URL = 'https://www.football-data.co.uk/mmz4281/2425/E0.csv'
OUT = Path('backtest/cache/exp-o')
OUT.mkdir(parents=True, exist_ok=True)


def european_time(value):
    return dt.datetime.fromisoformat(value.replace('Z', '+00:00')).astimezone(UK)


def margin_removed(row, names):
    weights = [1 / float(row[name]) for name in names]
    return [value / sum(weights) for value in weights]


with urllib.request.urlopen(URL, timeout=45) as response:
    odds = {}
    for row in csv.DictReader(io.TextIOWrapper(response, encoding='utf-8-sig')):
        if not row.get('Date'):
            continue
        key = tuple(FD_NAMES.get(row[col], row[col]) for col in ('HomeTeam', 'AwayTeam'))
        if key in odds:
            raise ValueError(f'Duplicate fixture {key}')
        odds[key] = row

eligible, dropped = {}, {}
for g in range(5, 39):
    bundle = sorted(Path(f'perf/inputs/hist-2425-clean/gw{g}').glob('*.json.gz'))[0]
    with gzip.open(bundle, 'rt') as file:
        data = json.load(file)
    deadline = european_time(data['meta']['deadline']).date()
    response = data['responses']
    teams = {team['id']: team['name'] for team in json.loads(response['bootstrap-static/']['body'])['teams']}
    fixtures = [f for f in json.loads(response['fixtures/']['body']) if f['event'] == g]
    if not fixtures:
        raise ValueError(f'No fixtures for GW{g}')
    events, results, reasons = [], {}, []
    for fixture in fixtures:
        home, away = teams[fixture['team_h']], teams[fixture['team_a']]
        row = odds.get((home, away))
        kickoff = european_time(fixture['kickoff_time'])
        weekday = kickoff.weekday()
        days = (weekday-4) % 7 if weekday in (4,5,6,0) else weekday-1
        collection = kickoff.date() - dt.timedelta(days=days)
        if collection >= deadline:
            reasons.append(f'{home}–{away}: collection {collection} versus deadline {deadline}')
            continue
        if not row or dt.datetime.strptime(row['Date'], '%d/%m/%Y').date() != kickoff.date():
            reasons.append(f'{home}–{away}: missing match on kickoff date')
            continue
        try:
            h2h = margin_removed(row, ('AvgH','AvgD','AvgA'))
            over, _ = margin_removed(row, ('Avg>2.5','Avg<2.5'))
            results[fixture['id']] = [int(row['FTHG']),int(row['FTAG'])]
        except (KeyError, ValueError, ZeroDivisionError):
            reasons.append(f'{home}–{away}: missing pre-closing market')
            continue
        events.append({'home':home,'away':away,'h2h':h2h,'over25':over})
    if reasons:
        dropped[g] = reasons
    else:
        eligible[g] = {'events':events,'outcomes':results}
(OUT/'2425-inputs.json').write_text(json.dumps({'eligible':eligible,'dropped':dropped},indent=2))
print('Eligible GWs:', list(eligible), 'fixtures:',sum(len(w['events']) for w in eligible.values()))
