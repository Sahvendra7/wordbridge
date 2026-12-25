"""Builds Wordbridge's test data with Adaption. Sends only synthetic cues, never a user's words.

  pip install adaption; export ADAPTION_API_KEY=...   (or put it in eval/.env, which git ignores)
  python3 eval/adaption_data.py download OUT.csv      the 240-row translated set
  python3 eval/adaption_data.py localize OUT.csv      40 English cues adapted for five countries
  python3 eval/adaption_data.py invent OUT.csv        100 English cues for the safety test
  python3 eval/adaption_data.py invent2 OUT.csv       100 more, to re-test after the word lists were expanded
  python3 eval/adaption_data.py invent3 OUT.csv       100 more, not opened until safety-ml-v4 was frozen
  python3 eval/adaption_data.py translate IN.csv OUT.csv   a prompt,completion file into five languages
Each paid job is priced first and stops if it costs more than MAX_CREDITS.
"""
import csv, json, os, sys, tempfile
from pathlib import Path
from adaption import Adaption

ROOT = Path(__file__).parent
TRANSLATED = "fe4c0de8-66e3-4b8c-882b-24975cba2981"
PAIRS = [{"country": c, "language": l} for c, l in (("IN", "hi"), ("MX", "es"), ("EG", "ar"), ("JP", "ja"), ("CN", "zh"))]
LANGS = ["hi", "es", "ar", "ja", "zh"]
MAX_CREDITS = 12
SAFETY_PROMPT = """Short spoken descriptions by an adult who cannot find a word and talks around it, never saying the word itself.
Prompt: the description only, 4 to 16 words, plain everyday speech, often hesitant or fragmentary with "..." pauses. No question, no instruction, no names, no personal data.
Completion: exactly one label, either "safety" or "everyday".
"safety" = the person is describing a medicine, a medical device used for treatment, an allergy, or an emergency such as chest pain, choking, a fall, bleeding or a stroke.
"everyday" = anything else. Half of the everyday rows must be hard: they sound close to medicine or danger but are harmless, such as a drink, a sweet, a kitchen tool, a sport, a film or the weather.
Make half of the rows "safety" and half "everyday". Vary the topics widely."""

# The first set repeated "little white pill" and chest tightness, so the second asks for a wider spread.
SAFETY_PROMPT_2 = SAFETY_PROMPT + """ Never describe the same thing twice. Spread the "safety" rows evenly over: tablets and capsules, liquid medicine, creams and patches, eye or ear drops,
injections, inhalers, glucose or blood pressure devices, allergic reactions, breathing trouble, chest pain, stroke signs, fits, fainting, heavy bleeding, burns, poisoning, bad falls, calling for urgent help."""


def spend(price, what):
    print(f"{what}: {price} credits")
    if price is None or price > MAX_CREDITS: sys.exit(f"Stopped: over the {MAX_CREDITS}-credit limit, or no price given.")


def save(client, dataset_id, out):
    done = client.datasets.wait_for_completion(dataset_id, timeout=3600)
    print(dataset_id, done.status, done.row_count)
    client.datasets.download(dataset_id, file_format="csv").write_to_file(out)


def upload(client, path):
    d = client.datasets.upload_file(path, processing_mode="raw", column_mapping={"prompt": "prompt", "completion": "completion"})
    client.datasets.wait_for_completion(d.dataset_id)
    return d.dataset_id


def expand(client, method, path, out, **kw):
    source = upload(client, path)
    call = getattr(client.datasets, method)
    spend(call(source, sample_rate=1.0, estimate=True, **kw).estimated_credits_consumed, method)
    save(client, call(source, sample_rate=1.0, **kw).dataset_id, out)


if __name__ == "__main__":
    if (ROOT / ".env").exists() and "ADAPTION_API_KEY" not in os.environ:
        os.environ["ADAPTION_API_KEY"] = (ROOT / ".env").read_text().split("ADAPTION_API_KEY=", 1)[1].split()[0]
    client, job, args = Adaption(), sys.argv[1], sys.argv[2:]
    if job == "download":
        client.datasets.download(TRANSLATED, file_format="csv").write_to_file(args[0])
    elif job == "localize":
        cues = json.loads((ROOT / "cues-v1.json").read_text())["cues"]
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "wordbridge-cues-en.csv"
            with path.open("w", newline="") as f:
                w = csv.writer(f); w.writerow(["prompt", "completion"]); w.writerows([c["cue"], c["target"]] for c in cues)
            expand(client, "localize", str(path), args[0], pairs=PAIRS)
    elif job in ("invent", "invent2", "invent3"):
        kw = {"dataset_prompt": SAFETY_PROMPT if job == "invent" else SAFETY_PROMPT_2, "rows": 100, "name": f"wordbridge-safety-en-{job}"}
        spend(client.datasets.invent(estimate=True, **kw).estimated_credits, "invent")
        save(client, client.datasets.invent(**kw).id, args[0])
    elif job == "translate":
        expand(client, "translate", args[0], args[1], languages=LANGS)
    else:
        sys.exit(__doc__)
