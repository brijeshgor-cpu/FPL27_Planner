#!/usr/bin/env python3
"""Build the site from site/src/ and wrap it in a full HTML document.

Sources (edit these):
  site/src/head.html    title and fonts
  site/src/styles.css   all the CSS
  site/src/body.html    the page shell (header, tabs, #app)
  site/src/js/*.js      the script, in file-name order; the parts share one scope (an IIFE that opens in
                        01-core.js and closes at the end of the last file), so they're joined, not loaded separately.

Writes site/index.html (the joined page, used for the claude.ai snapshot), worker/public/ (committed; what
Cloudflare serves) and dist/ (local preview).
"""
import glob
import os
import shutil

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SITE = os.path.join(ROOT, "site")
SRC = os.path.join(SITE, "src")
HEAD = ('<!doctype html><html lang="en"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">'
        '<meta name="robots" content="noindex">'
        '<style>:root{padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}'
        'body{margin:0}img{max-width:100%}[hidden]{display:none!important}</style></head><body>')


def read(*p):
    with open(os.path.join(SRC, *p)) as f:
        return f.read()


js = "".join(read("js", os.path.basename(f)) for f in sorted(glob.glob(os.path.join(SRC, "js", "*.js"))))
inner = read("head.html") + "<style>\n" + read("styles.css") + "</style>\n" + read("body.html") + "<script>\n" + js + "</script>\n"
with open(os.path.join(SITE, "index.html"), "w") as f:
    f.write(inner)
page = HEAD + inner + "</body></html>"

for out in ("worker/public", "dist"):
    d = os.path.join(ROOT, out)
    os.makedirs(d, exist_ok=True)
    with open(os.path.join(d, "index.html"), "w") as f:
        f.write(page)
    shutil.copy(os.path.join(SITE, "data.json"), os.path.join(d, "data.json"))
    if out == "worker/public":  # imported as text by the Worker
        shutil.copy(os.path.join(SITE, "data.json"), os.path.join(d, "data.json.txt"))
    with open(os.path.join(d, "robots.txt"), "w") as f:
        f.write("User-agent: *\nDisallow: /\n")
print("built site/index.html, worker/public/ and dist/ from site/src/")
