#!/usr/bin/env python3
"""Weekly source check for Pulse (v3.8).

Asks the live site for every topic, then lists:
  - sources that failed (the Worker reports them in `failed`),
  - sources that returned no stories at all (feed moved, emptied or blocked),
  - topics with nothing new in the last 24 hours.
Sources with a keyword filter (third field "chk:…"/"kw:…" or a filter name) can legitimately have no matching
stories, so they are listed separately as "filtered, nothing matched".

Usage: python3 pulse/scripts/check_sources.py [--site https://pulsenewstoday.uk]
Exit code 1 when a source failed or a topic went quiet, so a scheduled run can flag it.
"""
import json, re, sys, time, urllib.request, pathlib

SITE = sys.argv[sys.argv.index("--site") + 1] if "--site" in sys.argv else "https://pulsenewstoday.uk"
SRC = (pathlib.Path(__file__).resolve().parent.parent / "src" / "index.js").read_text()


def config():
    """Topic -> [(source, filtered?)] from the FEEDS block of src/index.js."""
    start = SRC.index("\n  top: [")
    block = SRC[start:SRC.index("\n};", start)]
    out = {}
    for part in re.split(r"\n  (?=[a-z0-9]+: \[)", block):
        m = re.match(r"\s*([a-z0-9]+): \[", part)
        if not m:
            continue
        out[m.group(1)] = [(name, bool(extra)) for name, extra in
                           re.findall(r'\["([^"]+)",\s*[^\]\[]*?(?:\([^)]*\))?[^\],]*(,\s*"[^"]*")?\]', part)]
    return out


def get(topic):
    for _ in range(3):
        try:
            req = urllib.request.Request(f"{SITE}/api/news?t={topic}&check={int(time.time())}", headers={"User-Agent": "PulseSourceCheck/1.0"})
            with urllib.request.urlopen(req, timeout=30) as r:
                body, stale = json.load(r), r.headers.get("x-pulse-stale")
            # A saved copy (sent while the server refreshes): ask again for the fresh one.
            for _ in range(3):
                if not stale:
                    break
                time.sleep(8)
                with urllib.request.urlopen(urllib.request.Request(f"{SITE}/api/news?t={topic}", headers={"User-Agent": "PulseSourceCheck/1.0"}), timeout=30) as r:
                    body, stale = json.load(r), r.headers.get("x-pulse-stale")
            return body
        except Exception:
            time.sleep(3)
    return None


def main():
    now = time.time() * 1000
    failed, empty, filtered_empty, quiet = [], [], [], []
    for topic, sources in config().items():
        d = get(topic)
        if d is None:
            failed.append((topic, "whole topic unreachable"))
            continue
        live = [x for x in d.get("items", []) if not x.get("mem")]
        got = {x["source"] for x in live}
        for s in d.get("failed") or []:
            failed.append((topic, s))
        for name, filt in sources:
            if name not in got and name not in (d.get("failed") or []):
                (filtered_empty if filt else empty).append((topic, name))
        if not any(x.get("date") and now - x["date"] < 864e5 for x in live):
            quiet.append(topic)

    # One-off blips are common: report a failure only if the topic fails the same source again a minute later.
    if failed:
        time.sleep(60)
        again = {}
        for t in {t for t, _ in failed}:
            d = get(t)
            again[t] = set(d.get("failed") or []) if d else None
        failed = [(t, s) for t, s in failed if again[t] is None or s in again[t] or s == "whole topic unreachable"]
    print(f"# Pulse source check · {time.strftime('%Y-%m-%d %H:%M', time.gmtime())} UTC\n")
    for title, rows in [("Failed", failed), ("No stories at all", empty)]:
        print(f"## {title}: {len(rows)}")
        for t, s in rows:
            print(f"- {t}: {s}")
        print()
    print(f"## Topics with nothing new in 24 hours: {len(quiet)}")
    for t in quiet:
        print(f"- {t}")
    print(f"\n(Filtered feeds with nothing matching today, usually fine: {', '.join(f'{t}/{s}' for t, s in filtered_empty) or 'none'})")
    sys.exit(1 if failed or empty or quiet else 0)


if __name__ == "__main__":
    main()
