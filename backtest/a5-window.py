"""Single-use adapter for the R-1 restricted import, no external access.
Do not rerun after the registered look. Run in a disposable checkout only.
"""
import gzip
import json
import pathlib
import subprocess
import sys

P=pathlib.Path
cache=P('backtest/cache/r1-validation')
bt=P('backtest/cache/hist/2025-26/bt')
kind='hist-2526-clean'
folder='outcomes-hist/2025-26'
for g in range(1,20):
    dest=P('perf/results',folder,f'gw{g}.json.gz')
    dest.parent.mkdir(parents=True,exist_ok=True)
    if g<5:
        data=json.loads((bt/f'gs{g}.json').read_text())['els']
        raw=gzip.compress(json.dumps({'els':{k:r[:4]+[r[24]] for k,r in data.items()}}).encode())
    else:
        raw=(cache/f'outcome-{g}.json.gz').read_bytes()
        d=P('perf/inputs',kind,f'gw{g}')
        d.mkdir(parents=True,exist_ok=True)
        with (d/'window.json.gz').open('xb') as f:
            f.write((cache/f'bundle-{g}.json.gz').read_bytes())
    with dest.open('xb') as f:
        f.write(raw)
old="[['backtest-clean',14,'outcomes'],['hist-2425-clean',38,'outcomes-hist/2024-25']]"
new="[['hist-2526-clean',19,'outcomes-hist/2025-26']]"
js=P('backtest/a5-clean.cjs').read_text()
py=P('backtest/a5-score.py').read_text()
pairs="[('backtest-clean',14),('hist-2425-clean',38)]"
assert old in js and pairs in py
with P('a5-look.lock').open('x') as f:
    f.write('A5 started. No repeat.')
subprocess.run(['node','-e',js.replace(old,new)],check=True)
subprocess.run([sys.executable,'-c',py.replace(pairs,"[('hist-2526-clean',19)]")],check=True)
