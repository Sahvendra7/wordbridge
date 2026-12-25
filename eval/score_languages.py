"""Scores a run of cues-languages-v1.json: python3 eval/score_languages.py rows.json out.json
rows.json is [[id, lang, ms, [guess, ...]], ...]. The accepted answers were written before the run and are not changed afterwards."""
import json, re, sys, unicodedata
from collections import OrderedDict
from statistics import median

norm = lambda s: unicodedata.normalize("NFC", s).lower().strip()

def hit(lang, guess, accept):
    g = norm(guess)
    for a in map(norm, accept):
        if lang in ("ja", "zh"):  # written without spaces
            if a in g: return True
            continue
        words = lambda s: [w[2:] if lang == "ar" and w.startswith("ال") and len(w) > 4 else w for w in re.split(r"[\s/,،()\-]+", s) if w]
        gw, aw = words(g), words(a)
        if any(gw[i:i + len(aw)] == aw for i in range(len(gw) - len(aw) + 1)): return True
    return False

assert hit("ar", "كلمة السر", ["كلمة السر"]) and hit("es", "el espejo", ["espejo"]) and hit("zh", "电动牙刷", ["牙刷"]) and not hit("es", "pavoroso", ["pavo"])

if __name__ == "__main__":
    data = json.load(open("eval/cues-languages-v1.json")); cues = {(c["id"], c["lang"]): c for c in data["cues"]}
    rows = json.load(open(sys.argv[1])); assert len(rows) == len(cues) == len({(r[0], r[1]) for r in rows})
    out, per = [], OrderedDict((l, [0, 0, 0]) for l in ("es", "hi", "ar", "ja", "zh"))
    for i, lang, ms, cands in rows:
        c = cues[(i, lang)]; rank = next((n for n, g in enumerate(cands, 1) if hit(lang, g, c["accept"])), None)
        per[lang][0] += rank is not None; per[lang][1] += rank == 1; per[lang][2] += 1
        out.append({"id": i, "lang": lang, "cue": c["cue"], "accept": c["accept"], "guesses": cands, "rank": rank, "ms": ms})
    s = {"top5": sum(p[0] for p in per.values()), "top1": sum(p[1] for p in per.values()), "n": len(out), "medianMs": median(r["ms"] for r in out),
         "byLanguage": {l: {"top5": p[0], "top1": p[1], "n": p[2]} for l, p in per.items()}}
    json.dump({"date": sys.argv[2][-15:-5], "model": "gemini-3.5-flash-lite", "path": "cloud", "cues": "eval/cues-languages-v1.json",
               "note": "English synthetic cues, machine-translated with Adaption, not checked by native speakers. Small samples. Not clinical accuracy.",
               "summary": s, "rows": out}, open(sys.argv[2], "w"), ensure_ascii=False, indent=1)
    print(json.dumps(s)); [print(r["lang"], r["id"], r["accept"], "|", r["guesses"]) for r in out if not r["rank"]]
