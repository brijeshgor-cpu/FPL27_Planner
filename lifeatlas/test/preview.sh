#!/usr/bin/env bash
# Makes a demo-only copy for previewing: no real vault can be created in it.
set -euo pipefail
cd "$(dirname "$0")/.."; out="$1"; mkdir -p "$out"; cp -r css js "$out/"
sed -e '/Content-Security-Policy/d' -e '/rel="manifest"/d' -e '/rel="icon"/d' -e '/apple-touch-icon/d' -e 's/<html lang="en-GB">/<html lang="en-GB" data-demo-only>/' \
  -e 's|<title>LifeAtlas</title>|<title>LifeAtlas prototype</title>\n<meta name="claude:search" content="A working prototype of a personal life admin app, filled with made-up records. Browse an overview of monthly commitments, a 12-month line of important dates, records with change history, a timeline and a lock screen. Calm, minimal layout in sage green and off-white, with light and dark versions.">|' index.html > "$out/index.html"
