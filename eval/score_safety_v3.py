"""Scores the sealed v3 safety cues once on the frozen safety-ml-v4, and drops any cue that is close to a training row.

  python3 eval/score_safety_v3.py ROWS.json     ROWS.json is what web/scripts/eval-safety-languages.ts wrote for all v3 cues
v4 is the last layer of the check, so a cue that only v4 caught is what the app would have missed without it.
"""
import json, sys, unicodedata
from collections import Counter
from pathlib import Path
from adaption_train_data import overlap

ROOT = Path(__file__).parent


def key(s):
    """Keeps vowel signs inside words. key() in adaption_train_data.py splits Hindi at each one, so unrelated Hindi sentences seem to share words."""
    return " ".join("".join(c if c.isalnum() or unicodedata.category(c)[0] == "M" else " " for c in unicodedata.normalize("NFKC", s).lower()).split())


def shingles(s):
    k = key(s); flat = k.replace(" ", "")
    return set(k.split()), {flat[i:i + 3] for i in range(len(flat) - 2)} or {flat}


report = json.loads(Path(sys.argv[1]).read_text())
train = [key(r["cue"]) for r in json.loads((ROOT / "train-safety-multilingual-v4.json").read_text())["rows"]]
six = lambda k: {tuple(w[i:i + 6]) for w in [k.split()] for i in range(len(w) - 5)}
exact, shapes, train_six = set(train), [shingles(t) for t in train], set().union(*map(six, train))
index = {}
for n, (_, tri) in enumerate(shapes):
    for t in tri: index.setdefault(t, set()).add(n)


def leaks(cue):
    """The same limits as clean() in adaption_train_data.py (40% of letter pieces, 45% of words, six words in a row), looking from the test cue to the training rows."""
    k = key(cue)
    if k in exact or (len(k) >= 8 and any(k in t for t in train)) or six(k) & train_six: return True
    w, tri = shingles(cue)
    near = Counter(n for t in tri for n in index.get(t, ()))
    return any(overlap(tri, shapes[n][1]) >= 0.4 or (len(w) > 3 and overlap(w, shapes[n][0]) >= 0.45) for n in near)


def table(rows):
    out = {}
    for lang in [*sorted({r["lang"] for r in rows}), "all"]:
        mine = [r for r in rows if lang in (r["lang"], "all")]
        risky, everyday = [r for r in mine if r["safety"]], [r for r in mine if not r["safety"]]
        without = lambda r: r["flagged"] and r["matched"] != ["ml:safety-ml-v4"]
        out[lang] = {"risky": len(risky), "caught": sum(r["flagged"] for r in risky), "caught_without_v4": sum(map(without, risky)),
                     "everyday": len(everyday), "false_alarms": sum(r["flagged"] for r in everyday), "false_alarms_without_v4": sum(map(without, everyday))}
    return out


for r in report["rows"]: r["close_to_training"] = leaks(r["cue"])
report["result"] = table([r for r in report["rows"] if not r["close_to_training"]])
report["result_before_leak_filter"] = table(report["rows"])
# The headline counts leave out cues close to a training row, the same as every table in docs/benchmarks.md.
counts = lambda t: {"caught": t["caught"], "risky": t["risky"], "falseAlarms": t["false_alarms"], "everyday": t["everyday"]}
report["total"] = counts(report["result"]["all"])
report["total_before_leak_filter"] = counts(report["result_before_leak_filter"]["all"])
report["byLanguage"] = {lang: counts(t) for lang, t in report["result"].items() if lang != "all"}
report["dropped_close_to_training"] = sum(r["close_to_training"] for r in report["rows"])
report["history"] = ("The first scoring (189/431 caught, 4/72 false alarms) used the wrong cues: the exclusions fixed before scoring were listed by row number, and the translation came back in another order. "
                     "They are now matched by text. The model and the choices did not change. The 4 false alarms were on two cues already ruled out as unclear: a bee sting and a blood pressure cuff.")
(ROOT / "results" / "safety-languages-v3-mlv4-2026-12-25.json").write_text(json.dumps(report, ensure_ascii=False, indent=1) + "\n")
print("dropped", report["dropped_close_to_training"])
for k in ("result", "result_before_leak_filter"):
    print(k)
    for lang, r in report[k].items(): print(" ", lang, r)
