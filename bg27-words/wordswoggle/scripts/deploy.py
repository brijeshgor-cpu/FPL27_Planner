"""Deploy dist/ to the Cloudflare Pages project bg27-wordswoggle (production branch main).

Run from bg27-words/wordswoggle after scripts/build.py. It posts straight to the Pages deployments API
(multipart: manifest, branch, _worker.js, files keyed by hash), because `wrangler pages deploy` failed in the
Claude cloud session. The Authorization header is a placeholder: there, the network proxy adds the real
Cloudflare credential. Elsewhere, set CF_API_TOKEN.
"""
import hashlib, json, os, subprocess

ACCOUNT = '32d4d4bcdb3511c48210e711f67006e0'
PROJECT = 'bg27-wordswoggle'
D = 'dist/'
files = {'/index.html': 'index.html', '/words.txt': 'words.txt'}
man, args = {}, []
for p, f in files.items():
    h = hashlib.sha256(open(D + f, 'rb').read()).hexdigest()[:32]
    man[p] = h
    args += ['-F', f'{h}=@{D}{f};filename={f}']
cmd = ['curl', '-sS', '-X', 'POST',
       f'https://api.cloudflare.com/client/v4/accounts/{ACCOUNT}/pages/projects/{PROJECT}/deployments',
       '-H', 'Authorization: Bearer ' + os.environ.get('CF_API_TOKEN', 'x'),
       '--form-string', 'manifest=' + json.dumps(man), '--form-string', 'branch=main',
       '-F', f'_worker.js=@{D}_worker.js;filename=_worker.js;type=application/javascript+module'] + args
r = json.loads(subprocess.run(cmd, capture_output=True, text=True).stdout)
res = r.get('result') or {}
print('success:', r.get('success'), r.get('errors'), res.get('url'))
