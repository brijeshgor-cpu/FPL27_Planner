"""Build the category word bank (catbank.json) for BG27 WordRush.

Combines the original four categories (categories.json, with their gentle hints from VAGUE in src/logic.js)
with the new ones in catbank_new.py. Checks every word is 4 to 7 letters and appears in only one category.
"""
import json, re, sys, importlib.util, pathlib
here = pathlib.Path(__file__).parent
spec = importlib.util.spec_from_file_location("catbank_new", here / "catbank_new.py"); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
old = json.load(open(here / "categories.json"))
logic = (here / "src/logic.js").read_text()
vague = json.loads(re.search(r"const VAGUE = (\{.*?\});", logic, re.S).group(1)) if "const VAGUE" in logic else json.load(open(here / "vague.json"))
json.dump(vague, open(here / "vague.json", "w"), indent=1)
# Words moved out of the original four so each answer belongs to one category.
MOVED = {"batman", "hulk", "thor", "venom", "blade", "joker", "gravity", "golf"}
# Each answer lives in one category: the brand Boots keeps "boots", Geography keeps "amazon", Science keeps "mars".
DROP = {("football", "boots"), ("brands", "amazon"), ("brands", "mars")}
NAMES = {"football": "Football", "movies": "Movies", "geography": "Geography", "brands": "Brands"}
bank = {}
for key, name in NAMES.items():
    groups = []
    for topic, words in old[key].items():
        ws = [w for w in words.split() if w not in MOVED and (key, w) not in DROP]
        if ws: groups.append([vague[topic], topic, " ".join(ws)])
    bank[key] = {"name": name, "groups": groups}
for key, (name, groups) in m.NEW.items():
    bank[key] = {"name": name, "groups": [list(g) for g in groups]}
seen, bad = {}, []
for key, c in bank.items():
    for hint, topic, words in c["groups"]:
        for w in words.split():
            if not re.fullmatch("[a-z]{4,7}", w): bad.append((key, w))
            seen.setdefault(w, []).append(key)
dups = {w: k for w, k in seen.items() if len(k) > 1}
for key, c in bank.items():
    print(f"{c['name']:<20}{sum(len(g[2].split()) for g in c['groups']):>4} words")
print("total", len(seen), "| bad", bad, "| duplicates", dups)
if bad or dups: sys.exit(1)
json.dump(bank, open(here / "catbank.json", "w"), indent=1)
