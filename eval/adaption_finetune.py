"""Grades the word-finding training set with Adaption and prepares an AutoScientist fine-tune.

  python3 eval/adaption_finetune.py adapt       uploads eval/train-words-multilingual-v1.json, prices and runs Adaptive Data
  python3 eval/adaption_finetune.py evaluate    waits for the grade -> eval/results/adaption-dataset-eval-2026-12-25.json
  python3 eval/adaption_finetune.py recommend   prints the settings AutoScientist would use. Starts nothing.
  python3 eval/adaption_finetune.py launch      starts training. Neither the API nor the app's confirm screen (2026-12-25) gives a price.
  python3 eval/adaption_finetune.py status      state of the run
Dataset and run ids are kept in eval/results/adaption-finetune-2026-12-25.json. The training set shares no cue or target word with the test sets.
"""
import csv, json, os, random, sys, tempfile
from pathlib import Path
from adaption import Adaption

ROOT = Path(__file__).parent
STATE = ROOT / "results" / "adaption-finetune-2026-12-25.json"
GRADE = ROOT / "results" / "adaption-dataset-eval-2026-12-25.json"
MODEL = "Qwen/Qwen3.5-4B"  # small enough to run on one machine; needs at least 1,000 rows
MAX_CREDITS = 25  # the adapt job of 2026-12-25 ran at 47, when this was 50
# What a good answer looks like, given to Adaption when it rewrites the completions.
BLUEPRINT = """The prompt quotes how a person with aphasia described a word they cannot find. Reply with only a JSON array of exactly 5 different everyday words or short names, most likely first,
in the language and script of the description. No explanations, no numbering, and never only repeat a word the person already said."""

if "ADAPTION_API_KEY" not in os.environ: os.environ["ADAPTION_API_KEY"] = (ROOT / ".env").read_text().split("ADAPTION_API_KEY=", 1)[1].split()[0]
client, job = Adaption(), sys.argv[1] if len(sys.argv) > 1 else ""
state = json.loads(STATE.read_text()) if STATE.exists() else {}


def save(**kw):
    state.update(kw)
    STATE.write_text(json.dumps(state, ensure_ascii=False, indent=1, default=str) + "\n")


if job == "adapt":
    rows = json.loads((ROOT / "train-words-multilingual-v1.json").read_text())["rows"]
    random.Random(0).shuffle(rows)
    template = (ROOT.parent / "shared" / "prompt.txt").read_text()
    ask = lambda cue: template.replace("{cue}", cue).replace(", one per line.", ", as a JSON array.")
    assert "JSON array" in ask("x")
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "wordbridge-words-train.csv"
        with path.open("w", newline="", encoding="utf-8") as f:
            w = csv.writer(f); w.writerow(["prompt", "completion"]); w.writerows([ask(r["cue"]), json.dumps(r["words"], ensure_ascii=False)] for r in rows)
        dataset = state.get("dataset_id") or client.datasets.upload_file(str(path)).dataset_id
    save(dataset_id=dataset, rows=len(rows))
    client.datasets.wait_for_completion(dataset)
    kw = {"column_mapping": {"prompt": "prompt", "completion": "completion"}, "brand_controls": {"blueprint": BLUEPRINT}, "recipe_specification": {"recipes": {"deduplication": True, "prompt_rephrase": False}}}
    quote = client.datasets.adapt(dataset, estimate=True, **kw)
    print("adapt:", quote.estimated_credits_consumed, "credits for", len(rows), "rows")
    save(adapt_estimate_credits=quote.estimated_credits_consumed)
    if quote.estimated_credits_consumed is None or quote.estimated_credits_consumed > MAX_CREDITS: sys.exit(f"Stopped: over {MAX_CREDITS} credits, or no price given.")
    save(adapt_run_id=client.datasets.adapt(dataset, **kw).run_id)
    print("started", state["adapt_run_id"])
elif job == "evaluate":
    done = client.datasets.wait_for_completion(state["dataset_id"], timeout=7200)
    print(done.status, done.row_count)
    result = client.datasets.wait_for_evaluation(state["dataset_id"], timeout=3600)
    GRADE.write_text(json.dumps({"date": "2026-12-25", "dataset": "eval/train-words-multilingual-v1.json", "note": "Adaption's own automatic grade of a synthetic training set. It says nothing about accuracy for people with aphasia.",
                                 "adapt_estimate_credits": state["adapt_estimate_credits"], "evaluation": result.model_dump(mode="json", exclude_none=True)}, ensure_ascii=False, indent=1) + "\n")
    print(GRADE.read_text())
elif job == "recommend":
    r = client.autoscientist.recommend_hyperparams(dataset_id=state["dataset_id"], model=MODEL).model_dump(mode="json", exclude_none=True)
    save(recommended=r); print(json.dumps(r, indent=1))
elif job == "launch":
    # Only the original answers: the rewritten ones brought test words back into 265 rows. No added rows either: they could not be checked against the tests.
    if state.get("autoscientist_id"): sys.exit("Already launched: " + state["autoscientist_id"])
    run = client.autoscientist.create(dataset_id=state["dataset_id"], model=MODEL, max_iterations=1, augmentation_domain_rows=0, augmentation_general_rows=0,
                                          column_mapping={"prompt": "original_prompt", "completion": "original_completion"})
    save(autoscientist_id=run.id, autoscientist=run.model_dump(mode="json", exclude_none=True)); print(run.id, run.status)
elif job == "status":
    run = client.autoscientist.get(state["autoscientist_id"])
    save(autoscientist=run.model_dump(mode="json", exclude_none=True)); print(json.dumps(state["autoscientist"], indent=1))
else: sys.exit(__doc__)
