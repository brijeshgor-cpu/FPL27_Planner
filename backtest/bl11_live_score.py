"""Score the BL-11 frozen candidate (d66c2bc) in shadow on live GW15+ (perf/results/bl11/live-raw.json from bl11-live.cjs).
Arms: B = live model with no odds, C = 0.5 x (B + O x sum(B)/sum(O)). Candidate minus baseline; player bootstrap within
gameweeks and gameweek blocks, 10,000 draws, seed 17 (as R-13 b). Shadow only: no promotion can follow from this."""
import json, math, random
R = json.load(open("perf/results/bl11/live-raw.json"))
W = [w for w in R if w.get("coverage") == "complete"]
def m(e): n = len(e); return dict(n=n, mae=sum(map(abs, e)) / n, rmse=math.sqrt(sum(x * x for x in e) / n), bias=sum(e) / n)
per, allB, allC = [], [], []
for w in W:
    b, c = w["arms"][0]["errors"], w["arms"][1]["errors"]
    allB += [(w["g"], x) for x in b]; allC += [(w["g"], x) for x in c]
    mb, mc = m(b), m(c)
    per.append(dict(gw=w["g"], bundle=w["bundle"], players=mb["n"], mae_diff=round(mc["mae"] - mb["mae"], 4), rmse_diff=round(mc["rmse"] - mb["rmse"], 4),
                    bias=[round(mb["bias"], 4), round(mc["bias"], 4)], captain=w["captain"],
                    captain_pts=[w["arms"][0]["decisions"]["captain"], w["arms"][1]["decisions"]["captain"]],
                    xi_pts=[w["arms"][0]["decisions"]["xi"], w["arms"][1]["decisions"]["xi"]]))
B = m([x for _, x in allB]); C = m([x for _, x in allC])
d = {}; [d.setdefault(g, []).append(abs(c) - abs(b)) for (g, b), (_, c) in zip(allB, allC)]
rng = random.Random(17); gws = sorted(d); pl, bl = [], []
for _ in range(10000):
    s = [x for g in gws for x in (rng.choice(d[g]) for _ in d[g])]; pl.append(sum(s) / len(s))
    pick = [rng.choice(gws) for _ in gws]; s = [x for g in pick for x in d[g]]; bl.append(sum(s) / len(s))
pl.sort(); bl.sort()
cap = sum(p["captain_pts"][1] - p["captain_pts"][0] for p in per) / len(per)
xi = sum(p["xi_pts"][1] - p["xi_pts"][0] for p in per) / len(per)
res = dict(experiment="BL-11 frozen odds-to-points candidate (d66c2bc)", source="live shadow, models/exp-m-v0.1, last pre-deadline live bundle",
           gws=gws, players=B["n"], baseline={k: round(v, 4) for k, v in B.items()}, candidate={k: round(v, 4) for k, v in C.items()},
           mae_diff=round(C["mae"] - B["mae"], 4), ci90_players=[round(pl[500], 4), round(pl[9499], 4)], ci90_gw_blocks=[round(bl[500], 4), round(bl[9499], 4)],
           rmse_diff=round(C["rmse"] - B["rmse"], 4), abs_bias_diff=round(abs(C["bias"]) - abs(B["bias"]), 4),
           captain_pts_per_gw=round(cap, 2), xi_pts_per_gw=round(xi, 2), per_week=per,
           incomplete=[w["g"] for w in R if w.get("coverage") != "complete"])
res["verdict"] = "better" if pl[9499] < 0 else "worse" if pl[500] > 0 else "no clear difference"
json.dump(res, open("perf/results/bl11/live-gw15-18.json", "w"), indent=1); open("perf/results/bl11/live-gw15-18.json", "a").write("\n")
print(json.dumps({k: v for k, v in res.items() if k != "per_week"}, indent=1)); [print(p) for p in per]
