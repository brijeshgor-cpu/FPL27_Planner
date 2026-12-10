"""Build BG27 WordsWoggle into dist/: run from bg27-words/wordswoggle with `python3 scripts/build.py`.

dist/index.html  = base.html's <head> and styles + extra.css + body.html (with LAUNCH and BOARDS filled in)
dist/_worker.js  = the server, self-contained: the page and the dictionary are embedded in it, so the deploy
                   doesn't depend on uploaded asset files (the separate upload never served the page).
"""
import json, os, shutil

LAUNCH = '20797'  # UTC day of 2026-12-10, Daily Grid #1 (moved from 12-09 before any score was posted). Never change it: every published board depends on it.
os.makedirs('dist', exist_ok=True)
src = open('src/base.html').read()
boards = open('src/boards.txt').read()
head = src[:src.index('<style>')]
style = src[src.index('<style>'):src.index('</style>')]
style += open('src/extra.css').read() + '</style>\n</head>\n'
head = (head.replace('with power-ups for extra time, shuffling and hints.',
                     'with a free shuffle and a daily, weekly, monthly and all-time leaderboard.')
            .replace('Bright purple and orange mobile game look',
                     'Lavender and purple arcade look with glossy white letter tiles'))
body = open('src/body.html').read().replace('__LAUNCH__', LAUNCH).replace('__BOARDS__', boards)
page = head + style + body
open('dist/index.html', 'w').write(page)
shutil.copy('src/words.txt', 'dist/words.txt')

w = open('src/_worker.js').read().replace('__LAUNCH__', LAUNCH).replace('__BOARDS__', boards)
a = '''  const r = await env.ASSETS.fetch(new URL("/words.txt", req.url));
  DICT = "\\n" + (await r.text()).replace(/\\r/g, "").trim() + "\\n";'''
b = '    return env.ASSETS.fetch(req);'
assert a in w and b in w
w = w.replace(a, '  DICT = "\\n" + WORDS_TXT.replace(/\\r/g, "").trim() + "\\n";')
w = w.replace(b, '''    if (url.pathname === "/words.txt") return new Response(WORDS_TXT, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=86400" } });
    if (url.pathname === "/" || url.pathname === "/index.html") return new Response(PAGE_HTML, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
    return Response.redirect(new URL("/", req.url).toString(), 302);''')
w += '\nconst PAGE_HTML = ' + json.dumps(page) + ';\nconst WORDS_TXT = ' + json.dumps(open('src/words.txt').read()) + ';\n'
open('dist/_worker.js', 'w').write(w)
print('built dist/: index.html', len(page), 'bytes; _worker.js', len(w), 'bytes')
