"""Writes synthetic TRAINING data with open models hosted by Adaption, then removes anything close to a test cue.

  python3 eval/adaption_train_data.py generate safety raw-safety.jsonl    risky and everyday descriptions for safety-ml-v4
  python3 eval/adaption_train_data.py generate words raw-words.jsonl      description -> five words, for the fine-tune
  python3 eval/adaption_train_data.py clean safety raw-safety.jsonl       -> eval/train-safety-multilingual-v4.json
  python3 eval/adaption_train_data.py clean words raw-words.jsonl         -> eval/train-words-multilingual-v1.json
Each request asks for rows about one general topic, straight in the target language. No test cue is ever put in a prompt.
The rows are model-written: nobody with aphasia, no clinician and no native speaker has checked them.
"""
import json, os, random, re, sys, threading, time, unicodedata
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).parent
LANGS = {"en": "English", "es": "Spanish (Mexico)", "hi": "Hindi (Devanagari script)", "ar": "Arabic", "ja": "Japanese", "zh": "Simplified Chinese"}
MODELS = {"gemma-4-31b-it": (0.09, 0.34), "deepseek-v4.1-flash-1017": (0.30, 1.20), "qwen4-35b-a3b": (0.06, 0.36), "gemma-4-26b-a4b-it": (0.077, 0.26)}  # credits per 1M tokens in, out
GAP = 2.8  # seconds between requests: the account limit is 25 a minute

RISKY = """a heart attack|a racing or irregular heartbeat|a heart that has stopped, and the equipment used to restart it|a stroke: the face|a stroke: an arm or leg|a stroke: confusion or eyesight
choking on food|an asthma attack|not getting enough air|equipment that helps a patient breathe|a severe allergic reaction to food|a dangerous reaction to an insect|an emergency allergy injection
heavy bleeding|dressings and supplies for a wound|a broken bone and what holds it still|a head injury|a bad fall and not getting up|a neck or back injury|a seizure|fainting|severe dizziness|taking too many tablets
swallowing a cleaning product|breathing smoke or gas|wanting to end one's life|hurting oneself on purpose|a severe burn|treatment for burned skin|low blood sugar|checking or treating diabetes|high blood pressure and checking it
heart tablets|medicine that thins the blood|strong painkillers|antibiotics|medicine for the stomach|sleeping tablets|medicine for depression or anxiety|medicine for shaking hands or nerves|an eye infection or eye medicine|ear pain or ear medicine
an inhaler|medicine for a cough or cold|a worrying rash or itching|a sudden terrible headache|severe belly pain|a high fever|vomiting and drying out|an illness caught while travelling|an emergency in pregnancy|a baby who is not breathing well
a vaccination|a drip or tubes in hospital|sudden loss of sight|numbness or tingling|a swollen painful leg|a lump or growth that worries someone|calling for an ambulance|heatstroke or freezing|an electric shock|nearly drowning|swallowing trouble|medical patches, creams and sprays""".replace("\n", "|").split("|")

EVERYDAY = """tools for cutting and peeling food|tools for mixing, straining and serving|baking|pots, pans and stoves|fruit|vegetables|hot drinks|cold, fizzy or red drinks|sweets, small round candies and chocolate|white powders such as flour, sugar and salt|sauces and spices|breakfast|breads and rice
sayings about the heart that are not about health|sayings about pain, such as cost or annoyance|sayings about dying, killing or breathing that are not literal|being choked up by a film or a wedding|nerves and excitement before an event|laughing until it hurts|normal tiredness after exercise|falling in love
football and running|swimming, masks, snorkels and goggles|a tense match or a close race|action and hospital drama films|music and drums|hot, cold and stormy weather|gardening|cars and fuel|screwdrivers, saws and glue|cleaning and laundry|clothes and shoes|sewing, needles and thread
make-up, perfume, hand cream and shampoo|the bathroom, toothbrush and soap|furniture|chargers, batteries and plugs|phones and computers|school and drawing|the office|money and shops|buses, trains and planes|pets|farm and wild animals|insects and birds|the sea|toys and games|birthday parties and balloons
candles, campfires and fireworks|a barbecue or burnt food|leaking pipes, pumps and taps|bicycles and their pumps|red paint, ink and ketchup|buttons, beads, beans and marbles|tubes, bottles, sprays and lids in the house|machines at home|family members|places in town|jobs people do|time and dates|happy and sad feelings
not being able to find a word|telling someone about yesterday|asking for something ordinary|alarms, sirens and bells that are not emergencies|locks and keys|umbrellas, bags and glasses|books and television|holidays and festivals""".replace("\n", "|").split("|")

SAFETY = """Write 25 different short descriptions in {lang}, each spoken by an adult who has trouble finding words and talks around what they mean.
Topic: {topic}.
{kind}
Each is 4 to 18 words of plain everyday speech. Make about half hesitant or broken up with "..." and half smooth. Vary the wording, the speaker and the exact thing described: no two may describe the same thing the same way.
Write naturally in {lang}, not as a translation. No names, no personal data, no questions to an assistant.
Reply with only a JSON array of 25 strings."""
KIND = {1: "Every description must be about health: a medicine, a medical device, a symptom or an emergency. Most should avoid the obvious medical word and describe it indirectly.",
        0: "Every description must be harmless and have nothing to do with illness, injury, medicine or danger to a person, even if it borrows words such as heart, pain, burning, pressure, shot, sharp or breath."}

DOMAINS = """kitchen tools|cooking pots and small appliances|fruit|vegetables|snacks and sweets|drinks|meals and dishes|spices and ingredients|furniture|bedroom things|bathroom things|cleaning things|laundry|clothes|shoes and accessories|jewellery and things you carry
hand tools|garden things|parts of a house|lights and electrical things|computers and phones|office things|school things|things in a car|kinds of transport|buildings and shops|places outdoors|weather|animals at home|wild animals|birds and insects|sea life|sports|toys and games|music
parts of the body|family and people|jobs|feelings|colours and shapes|things people do in the morning|things people do in the kitchen|movement and sports actions|talking and thinking actions|days, seasons and celebrations|materials|hobbies and crafts|money and post|baby and child things|tableware""".replace("\n", "|").split("|")

WORDS = """Write 20 training examples in {lang} for a tool that helps adults with aphasia find a word.
Topic: {topic}. Pick 20 different everyday words from this topic, including less obvious ones.
For each: "cue" is how a person who cannot find the word describes it, in 3 to 16 words of plain speech, often hesitant with "...", never containing the word itself.
"words" is exactly 5 different single words or short names in {lang}, in its usual script, most likely first: the intended word, then four other everyday words that also fit the description.
Write naturally in {lang}, not as a translation. No names of people, no personal data.
Reply with only a JSON array of 20 objects like {{"cue": "...", "words": ["...", "...", "...", "...", "..."]}}."""


def generate(kind, out):
    from adaption import Adaption
    client = Adaption(max_retries=0)
    if kind == "safety":
        jobs = [(lang, topic, y, SAFETY.format(lang=name, topic=topic, kind=KIND[y])) for y, topics in ((1, RISKY), (0, EVERYDAY)) for topic in topics for lang, name in LANGS.items()]
    else:
        jobs = [(lang, topic, None, WORDS.format(lang=name, topic=topic)) for topic in DOMAINS for lang, name in LANGS.items()]
    done = {(r["lang"], r["topic"]) for r in map(json.loads, open(out))} if Path(out).exists() else set()
    lock, clock, spent, failed = threading.Lock(), [0.0], [0.0], []

    def turn():
        while True:
            with lock:
                now = time.time()
                if now >= clock[0]:
                    clock[0] = now + GAP
                    return
                pause = clock[0] - now
            time.sleep(pause)

    def run(job):
        n, (lang, topic, y, prompt) = job
        for attempt in range(6):
            model = list(MODELS)[(n + attempt) % len(MODELS)]
            turn()
            try:
                r = client.responses.create(model=model, input=prompt, max_output_tokens=9000, timeout=90)
                rows = json.loads(re.search(r"\[.*\]", r.output_text, re.S)[0])
                usage, (cin, cout) = r.usage, MODELS[model]
                with lock:
                    spent[0] += (usage.input_tokens * cin + usage.output_tokens * cout) / 1e6
                    with open(out, "a") as f: f.write(json.dumps({"lang": lang, "topic": topic, "label": y, "model": model, "rows": rows}, ensure_ascii=False) + "\n")
                return
            except Exception as e:
                if getattr(e, "status_code", 0) == 429:
                    with lock: clock[0] = max(clock[0], time.time() + 20)
                last = f"{type(e).__name__}: {str(e)[:120]}"
                print("retry", model, last, flush=True)
        failed.append((lang, topic, last))

    todo = [j for j in enumerate(jobs) if (j[1][0], j[1][1]) not in done]
    random.Random(5).shuffle(todo)  # so a partial run covers every language and both labels
    print(len(todo), "requests")
    with ThreadPoolExecutor(48) as pool: list(pool.map(run, todo))
    print(f"about {spent[0]:.2f} credits of model use, {len(failed)} failed", failed[:5])


key = lambda s: " ".join(re.findall(r"[^\W_]+", unicodedata.normalize("NFKC", s).lower()))


def shingles(s):
    """Words for spaced scripts, plus three-letter pieces, which also work where words are not separated."""
    k = key(s); flat = k.replace(" ", "")
    return set(k.split()), {flat[i:i + 3] for i in range(len(flat) - 2)} or {flat}


def overlap(a, b): return len(a & b) / len(a | b) if a and b else 0.0


def holdout():
    cues, words = [], set()
    for f in ("cues-v1", "cues-real-v1", "cues-languages-v1", "cues-languages-v2", "cues-safety-languages-v1", "cues-safety-languages-v2", "cues-safety-languages-v3", "cues-recovery-v1"):
        if not (ROOT / f"{f}.json").exists(): continue
        for c in json.loads((ROOT / f"{f}.json").read_text())["cues"]:
            cues.append(c["cue"])
            if f.startswith(("cues-v1", "cues-real", "cues-languages")): words |= {key(w) for w in [c.get("target", ""), *c.get("accept", [])] if w}
    return cues, words


def clean(kind, raw):
    cues, banned = holdout()
    exact = {key(c) for c in cues}
    long = [e for e in exact if len(e) >= 8]
    tests = [shingles(c) for c in cues]
    runs = lambda s: {tuple(w[i:i + 6]) for w in [s.split()] for i in range(len(w) - 5)}
    test_runs = set().union(*(runs(key(c)) for c in cues))
    index = {}
    for n, (_, tri) in enumerate(tests):
        for t in tri: index.setdefault(t, set()).add(n)

    def leaks(text):
        """Same text, a whole test cue inside it, six words in a row from one, or at least 45% of words or 40% of three-letter pieces shared with one test cue."""
        k = key(text)
        if k in exact or any(e in k for e in long) or runs(k) & test_runs: return True
        w, tri = shingles(text)
        near = Counter(n for t in tri for n in index.get(t, ()))
        return any(overlap(tri, tests[n][1]) >= 0.4 or (len(w) > 3 and overlap(w, tests[n][0]) >= 0.45) for n, _ in near.most_common(40))

    kept, seen, dropped = [], set(), Counter()
    for block in map(json.loads, open(raw)):
        for r in block["rows"]:
            text = r.get("cue") if isinstance(r, dict) else r
            if not isinstance(text, str) or not 6 <= len(text) <= 200: dropped["malformed"] += 1; continue
            text = unicodedata.normalize("NFC", " ".join(text.split()))
            if key(text) in seen: dropped["repeat"] += 1; continue
            seen.add(key(text))
            if leaks(text): dropped["close to a test cue"] += 1; continue
            row = {"lang": block["lang"], "topic": block["topic"], "cue": text}
            if kind == "safety": row["safety"] = bool(block["label"])
            else:
                words = r.get("words")
                if not (isinstance(words, list) and len(words) == 5 and all(isinstance(w, str) and w.strip() for w in words) and len({key(w) for w in words}) == 5): dropped["not five words"] += 1; continue
                if key(words[0]) in key(text): dropped["says the word"] += 1; continue
                if {key(w) for w in words} & banned: dropped["uses a test word"] += 1; continue
                row["words"] = [w.strip().lower() for w in words]
            kept.append(row)
    assert not any(leaks(r["cue"]) for r in kept)
    out = ROOT / ("train-safety-multilingual-v4.json" if kind == "safety" else "train-words-multilingual-v1.json")
    about = "TRAINING DATA ONLY, never a test. Synthetic, written by open models hosted by Adaption (eval/adaption_train_data.py). Not checked by a clinician, native speakers or people with aphasia. Rows equal or close to any test cue were removed."
    out.write_text(json.dumps({"about": about, "removed": dropped, "checked_against_test_cues": len(cues), "rows": kept}, ensure_ascii=False, indent=0) + "\n")
    print(out.name, len(kept), "rows", dict(Counter((r["lang"], r.get("safety")) for r in kept)), "removed", dict(dropped))


if __name__ == "__main__":
    if (ROOT / ".env").exists() and "ADAPTION_API_KEY" not in os.environ:
        os.environ["ADAPTION_API_KEY"] = (ROOT / ".env").read_text().split("ADAPTION_API_KEY=", 1)[1].split()[0]
    if len(sys.argv) != 4 or sys.argv[1] not in ("generate", "clean") or sys.argv[2] not in ("safety", "words"): sys.exit(__doc__)
    {"generate": generate, "clean": clean}[sys.argv[1]](sys.argv[2], sys.argv[3])
