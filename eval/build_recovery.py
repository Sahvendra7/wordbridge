"""Second-try test: takes the cues three models missed and adds what the person might say next.

  python3 eval/build_recovery.py write said.json           second descriptions from a hosted model that is not under test
  python3 eval/build_recovery.py build said.json           -> eval/cues-recovery-v1.json
  CUES=eval/cues-recovery-v1.json node ... web/scripts/eval-languages.ts <models> <runs folder>
  python3 eval/build_recovery.py score <runs folder>       -> eval/results/multiturn-recovery-2026-12-25.json
Adaption's extend_trajectories was tried first (2 credits). It wrote follow-ups that test an assistant's memory ("remind me what I typed first"),
not a new detail about the missing word, so it was not used. The writer is told the target word, and replies that say the word are dropped.
"""
import json, os, sys
from pathlib import Path
from score_languages import hit

ROOT = Path(__file__).parent
MODELS = ("gemini-3.5-flash-lite", "gemma-4-31b-it", "qwen4-35b-a3b")
NAMES = {"es": "Mexican Spanish", "hi": "Hindi", "ar": "Egyptian Arabic", "ja": "Japanese", "zh": "Chinese"}
WRITER = "deepseek-v4.1-flash-1017"
ASK = """An adult with aphasia described a word, and a helper guessed wrong. Write what they say next in {lang}: 3 to 12 words, hesitant, adding ONE new detail about the word
(what it is for, where it is, or how it differs from one of the guesses). Never say the word or part of it. Do not make it too easy. Not a question.
Reply with only a JSON object mapping each key to that text.
{items}"""
key = lambda m, r: f"{m}/{r['version']}/{r['lang']}/{r['id']}"


def misses():
    cues = {(c["version"], c["lang"], c["id"]): c for c in json.loads((ROOT / "cues-languages-v2.json").read_text())["cues"]}
    for m in MODELS:
        for r in json.loads((ROOT / "results" / "languages-models-2026-12-25.json").read_text())["models"][m]["rows"]:
            if r["rank"] is None: yield key(m, r), m, r, cues[r["version"], r["lang"], r["id"]]


job, path = sys.argv[1:3]
if job == "write":
    from adaption import Adaption
    if "ADAPTION_API_KEY" not in os.environ: os.environ["ADAPTION_API_KEY"] = (ROOT / ".env").read_text().split("ADAPTION_API_KEY=", 1)[1].split()[0]
    client, said = Adaption(max_retries=6), {}
    for lang, name in NAMES.items():
        items = [{"key": k, "word": c["accept"][0], "described": c["cue"], "guesses": r["guesses"]} for k, _, r, c in misses() if r["lang"] == lang]
        text = client.responses.create(model=WRITER, input=ASK.format(lang=name, items=json.dumps(items, ensure_ascii=False, indent=1)), max_output_tokens=16000).output_text
        said |= json.loads(text[text.index("{"):text.rindex("}") + 1])
    Path(path).write_text(json.dumps(said, ensure_ascii=False, indent=1))
elif job == "build":
    turns = json.loads(Path(path).read_text())
    cues, dropped = [], []
    for k, m, r, c in misses():
        said = turns.get(k)
        if not said or any(w.lower() in said.lower() for w in c["accept"]): dropped.append([k, said]); continue
        base = {"id": c["id"], "lang": c["lang"], "accept": c["accept"], "rejected": r["guesses"], "only": "gemini" if m.startswith("gemini") else m}
        cues += [{**base, "version": f"{r['version']}, not it", "cue": c["cue"]}, {**base, "version": f"{r['version']}, new words", "cue": f"{c['cue']} … {said}", "said": said}]
    about = "Second tries on cues each model missed in languages-models-2026-12-25.json. The new words were written by deepseek-v4.1-flash-1017, which was told the target word. Synthetic, not checked by native speakers or people with aphasia."
    (ROOT / "cues-recovery-v1.json").write_text(json.dumps({"about": about, "dropped": dropped, "cues": cues}, ensure_ascii=False, indent=1) + "\n")
    print(len(cues) // 2, "misses with a second try,", len(dropped), "dropped", dropped)
else:
    data, out = json.loads((ROOT / "cues-recovery-v1.json").read_text()), {}
    for m in MODELS:
        name = "gemini" if m.startswith("gemini") else m
        rows = {(r["version"], r["lang"], r["id"]): r for r in json.loads((Path(path) / f"{name}.json").read_text())}
        scored = [{**{k: c[k] for k in ("id", "lang", "version", "cue")}, "guesses": (g := rows[c["version"], c["lang"], c["id"]])["cands"], **({"error": g["error"]} if "error" in g else {}),
                   "found": any(hit(c["lang"], w, c["accept"]) for w in g["cands"])} for c in data["cues"] if c["only"] == name]
        part = lambda end: [r for r in scored if r["version"].endswith(end)]
        out[m] = {"missedFirst": len(part("not it")), "foundAfterNotIt": sum(r["found"] for r in part("not it")), "foundAfterNewWords": sum(r["found"] for r in part("new words")), "rows": scored}
        print(m, {k: v for k, v in out[m].items() if k != "rows"})
    (ROOT / "results" / "multiturn-recovery-2026-12-25.json").write_text(json.dumps({"date": "2026-12-25", "cues": "eval/cues-recovery-v1.json", "note": data["about"] + " Very small samples.", "models": out}, ensure_ascii=False, indent=1) + "\n")
