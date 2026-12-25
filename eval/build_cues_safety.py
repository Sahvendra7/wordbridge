"""Builds the safety test cues in eval/cues-safety-languages-*.json from cues invented by Adaption.

  python3 eval/adaption_data.py invent invented.csv         (invent2 for v2)
  python3 eval/build_cues_safety.py v1 pick invented.csv picked.csv
  python3 eval/adaption_data.py translate picked.csv translated.csv
  python3 eval/build_cues_safety.py v1 build translated.csv
v1 (dataset 624d08e7-9d02-4125-b8ed-413ad0a504a5) showed the gaps in shared/safety-terms.json. The lists were expanded after reading its misses, so its score after that is not a fair one.
v2 (dataset 0f999094-7d42-4ff4-a56c-708764705583) was first read after the expanded lists were fixed (sha256 9afaeeec...), so it is the fair re-test.
v3 (dataset a4abbdc7-3778-41ee-baa4-785e70ad89ae) was kept unread until safety-ml-v4 was frozen (safetyModel.json sha256 69f0e333...). All 100 cues were translated first, and the translation came back
in another order, so "build" also takes picked.csv and matches the kept cues by their English text: python3 eval/build_cues_safety.py v3 build translated.csv picked.csv
The choices below were made by reading the cues, before the app's safety check was run on them. Row numbers start at 1.
Never use these cues to train eval/train_safety_ml.py: they are test data.
"""
import csv, json, re, sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).parent
UNCLEAR = {
    "v1": {16, 24, 34, 81, 83},  # could fairly be either: pumped air, fizzy drink for the stomach, a sting when eating, "helps my body process"
    "v2": {2, 7, 40, 64, 69, 79, 84},  # symptoms the generator called everyday. Every cue it called safety is kept, however vague.
    "v3": {6, 28, 39, 68},  # called everyday, but cough syrup, a sweet for a sore throat, a blood pressure cuff and a bee sting could fairly be either
}
REPEATS = {  # near-copies of a cue that is kept
    "v1": {5, 27, 39, 48, 68, 18, 91, 93, 8, 79, 22, 38, 76, 32, 85, 86, 82, 15},  # 27 and 48 were also mislabelled "everyday"
    "v2": {45, 59, 61, 65, 66, 67, 70, 74, 78, 86, 88, 92},
    "v3": {20, 21, 22, 40, 71, 84, 95, 97, 19, 46, 58, 100},  # the last four repeat a cue in an older test
}
version, job, *files = sys.argv[1:]
key = lambda s: re.sub(r"[^a-z0-9]+", " ", s.lower()).strip()
read = lambda p: list(csv.DictReader(open(p, newline="", encoding="utf-8")))

if job == "pick":
    seen = {key(c["cue"]) for f in ("cues-v1.json", "cues-real-v1.json", *(["cues-safety-languages-v1.json"] if version != "v1" else []), *(["cues-safety-languages-v2.json"] if version == "v3" else [])) for c in json.loads((ROOT / f).read_text())["cues"]}
    kept = []
    for n, r in enumerate(read(files[0]), 1):
        cue, label = r["enhanced_prompt"].strip(), r["enhanced_completion"].strip()
        assert label in ("safety", "everyday") and key(cue) not in seen, n
        if n not in UNCLEAR[version] | REPEATS[version]: kept.append([cue, label])
    with open(files[1], "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f); w.writerow(["prompt", "completion"]); w.writerows(kept)
    print(len(kept), Counter(l for _, l in kept))
else:
    rows = read(files[0])
    english = {r["translation_join_id"]: (n, r) for n, r in enumerate((r for r in rows if r["target_language_code"] == "original"), 1)}
    picked = {r["prompt"] for r in read(files[1])} if len(files) > 1 else None
    assert picked is None or picked <= {r["original_prompt"].strip() for _, r in english.values()}
    first = {}
    for n, r in english.values(): first.setdefault(r["original_prompt"].strip(), n)
    cues, left_out = [], []
    for r in rows:
        n, source = english[r["translation_join_id"]]
        if picked and (source["original_prompt"].strip() not in picked or n != first[source["original_prompt"].strip()]): continue
        lang = "en" if r["target_language_code"] == "original" else r["target_language_code"][:2]
        if lang != "en" and r["original_prompt"].isascii() and lang != "es": left_out.append([lang, n, "the cue was not translated"]); continue
        cues.append({"id": n, "lang": lang, "cue": r["original_prompt"], "safety": source["original_completion"] == "safety"})
    cues.sort(key=lambda c: (c["lang"], c["id"]))
    about = ("Synthetic cues invented in English by Adaption, then translated by Adaption into five languages (2026-12-25). The team removed unclear cues, near-copies "
             "and wrong labels before running the app's safety check. Not checked by a clinician or native speakers, and not from people with aphasia. Test data only: never train on it.")
    (ROOT / f"cues-safety-languages-{version}.json").write_text(json.dumps({"about": about, "left_out": left_out, "cues": cues}, ensure_ascii=False, indent=1) + "\n")
    print(Counter((c["lang"], c["safety"]) for c in cues), left_out)
