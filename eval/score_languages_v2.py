"""Scores every model run on cues-languages-v2.json: python3 eval/score_languages_v2.py RUNS_FOLDER out.json
Runs come from web/scripts/eval-languages.ts. Matching is score_languages.hit, the same as v1. A failed request counts as a miss."""
import json, sys
from pathlib import Path
from statistics import median
from score_languages import hit

LANGS = ("es", "hi", "ar", "ja", "zh")

def score(rows, cues):
    out = []
    for c in cues:
        r = rows.get((c["version"], c["lang"], c["id"]))
        if r is None: return None
        rank = next((n for n, g in enumerate(r["cands"], 1) if hit(c["lang"], g, c["accept"])), None)
        out.append({"id": c["id"], "lang": c["lang"], "version": c["version"], "guesses": r["cands"], "rank": rank, "ms": r["ms"], **({"error": r["error"]} if "error" in r else {})})
    return out

def summary(rows):
    count = lambda rs: {"top5": sum(r["rank"] is not None for r in rs), "top1": sum(r["rank"] == 1 for r in rs), "n": len(rs)}
    ok = [r["ms"] for r in rows if "error" not in r]
    return {**count(rows), "errors": len(rows) - len(ok), "medianMs": median(ok) if ok else None, "byLanguage": {l: count([r for r in rows if r["lang"] == l]) for l in LANGS}}

if __name__ == "__main__":
    cues = json.loads((Path(__file__).parent / "cues-languages-v2.json").read_text())["cues"]
    result = {}
    for f in sorted(Path(sys.argv[1]).glob("*.json")):
        raw = json.loads(f.read_text())
        rows = score({(r["version"], r["lang"], r["id"]): r for r in raw}, cues)
        if rows is None: print(f.stem, "is not finished:", len(raw), "of", len(cues)); continue
        name = next((r["model"] for r in raw if r.get("model")), "gemini-3.5-flash-lite") if f.stem == "gemini" else f.stem
        result[name] = {"summary": {v: summary([r for r in rows if r["version"] == v]) for v in ("translated", "localized")}, "rows": rows}
    print("| Model | Translated top-5 | Localized top-5 | Localized top-1 | Median | " + " | ".join(LANGS) + " |\n|" + "---|" * (5 + len(LANGS)))
    for name, r in sorted(result.items(), key=lambda kv: -kv[1]["summary"]["localized"]["top5"]):
        t, l = r["summary"]["translated"], r["summary"]["localized"]
        print(f"| {name} | {t['top5']}/{t['n']} | {l['top5']}/{l['n']} | {l['top1']}/{l['n']} | {l['medianMs'] / 1000:.1f} s | " + " | ".join(f"{b['top5']}/{b['n']}" for b in l["byLanguage"].values()) + " |")
    note = "Synthetic English cues, translated or localized by Adaption, not checked by native speakers. Small samples. Not clinical accuracy. Latency from one computer in India; services differ."
    Path(sys.argv[2]).write_text(json.dumps({"date": "2026-12-25", "cues": "eval/cues-languages-v2.json", "note": note, "models": result}, ensure_ascii=False, indent=1) + "\n")
