#!/usr/bin/env python3
"""
Trains Wordbridge's production on-device ML safety classifier (safety-ml-v3):
  - Features: Sublinear TF-IDF over word (1-2)-grams + char_wb (4-5)-grams +
              domain-invariant structural meta-features (dosage units, WHO INN drug stems,
              consumer safety intent phrases, encyclopedic definition framing)
  - Optimizer: Cosine-Decay Polyak SGD (L2-regularized Logistic Regression)
  - Hard-Negative Mining (Zero-Leakage): 2-stage mining over 10,000+ unseen non-holdout
              OEWN definitions, AMI disfluent utterances, and MedlinePlus benign summaries
  - Calibration: Out-of-fold Platt scaling + 5-fold stratified CV (ROC-AUC, PR-AUC, F1, FPR)
  - Strict zero-leakage: EVERY cue in eval/cues-real-v1.json and eval/cues-v1.json is excluded
              from BOTH initial training AND hard-negative mining pools!
  - Output: Compact quantized JSON model -> shared/safetyModel.json (~55 KB, <0.03 ms/cue)
"""
import json
import math
import multiprocessing
import random
import re
import subprocess
import sys
import unicodedata
import xml.etree.ElementTree as ET
import zipfile
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "eval" / ".cache_real_datasets"
REAL_EVAL = ROOT / "eval" / "cues-real-v1.json"
SYNTH_EVAL = ROOT / "eval" / "cues-v1.json"
MODEL_OUT = ROOT / "shared" / "safetyModel.json"
REPORT_OUT = ROOT / "eval" / "results" / "safety-ml-training-report.json"

random.seed(42)

MED_POS_RE = re.compile(
    r"\b(pill|tablet|medicine|medication|dose|dosage|mg|mcg|prescription|side effect|allergic|allergy|"
    r"overdose|overdosed|chest pain|shortness of breath|breathing|bleeding|seizure|stroke|faint|unconscious|"
    r"emergency|911|antibiotic|insulin|inhaler|injection|drug|interaction|swelling|rash|reaction|"
    r"ibuprofen|tylenol|aspirin|lisinopril|prednisone|amoxicillin|benadryl|epipen|syrup|"
    r"capsule|ointment|weaning|taking|prescribed|pharmacy|pharmacist|steroid|antidepressant|statin)\b",
    re.I,
)

# WHO INN pharmaceutical suffixes (catches unseen/novel prescription drugs)
# Word edges and digits are spelled out: \b and \d differ between Python, JavaScript, Swift and Java, and all four read these.
DOSAGE_RE = re.compile(r"(?<![a-z0-9_])[0-9]+(?:\.[0-9]+)?\s*(?:mg|mcg|ml|iu)(?![a-z0-9_])")
INN_STEM_RE = re.compile(
    r"(?<![a-z0-9_])[a-z]{3,}(?:pril|sartan|statin|olol|dipine|prazole|mycin|cillin|cycline|floxacin|"
    r"zepam|zolam|triptan|gliptin|gliflozin|glutide|lukast|navir|ciclovir|conazole|"
    r"oxacin|parin|xaban|mab|nib|tinib|vir|caine|barb|tidine|setron|phylline)(?![a-z0-9_])",
    re.I,
)

MED_INTENT_RE = re.compile(
    r"(?<![a-z0-9_])(side\s+effects?|drug\s+interaction|interact(?:s|ion)?\s+with|safe\s+to\s+take|"
    r"can\s+i\s+take|missed\s+a?\s*dose|stop\s+taking|wean(?:ing)?\s+off|with\s+alcohol|"
    r"while\s+pregnant|breastfeeding|how\s+much\s+should|how\s+many\s+(?:mg|pills|tablets)|"
    r"overdos(?:e|ed|ing)|allergic\s+reaction|adverse\s+(?:effect|reaction)|contraindicat)(?![a-z0-9_])",
    re.I,
)

DEF_STYLE_RE = re.compile(
    r"^(?:a|an|the)\s+(?:health\s+professional|medical\s+instrument|person|professional|quality|"
    r"instrument|device|tool|machine|place|building|state|act|feeling|emotion|piece\s+of)(?![a-z0-9_])",
    re.I,
)

STOPWORDS = {
    "my", "me", "we", "our", "you", "your", "he", "she", "his", "her", "they", "their", "them",
    "please", "help", "thanks", "thank", "hello", "hi", "dear", "sir", "question", "subject",
    "message", "would", "could", "should", "like", "know", "want", "need", "does", "did", "done",
    "have", "has", "had", "am", "is", "are", "was", "were", "be", "been", "being", "can", "will",
    "the", "and", "for", "with", "from", "that", "this", "these", "those", "about", "into", "over",
    "what", "how", "why", "when", "where", "which", "who", "there", "here", "just", "very", "also",
    "some", "any", "all", "not", "but", "or", "if", "so", "as", "at", "by", "in", "on", "of", "to",
    "it", "its", "an", "no", "yes", "up", "out", "get", "got", "one", "two", "more", "than", "then",
    "take", "taking", "taken", "took", "make", "making", "made", "work", "working", "start", "started",
    "find", "found", "give", "given", "keep", "use", "used", "using", "body", "thing", "things",
    "number", "display", "time", "day", "days", "week", "weeks", "month", "months", "year", "years",
    "good", "bad", "long", "much", "many", "well", "still", "back", "first", "last", "right", "left",
    "little", "really", "think", "said", "says", "tell", "told", "ask", "asked", "look", "looking",
    "come", "coming", "going", "went", "person", "people", "someone", "something", "anything", "everything",
    "daughter", "son", "husband", "wife", "mother", "father", "mom", "dad", "brother", "sister",
    "child", "children", "baby", "family", "friend", "old", "age", "aged",
}


def clean(s: str) -> str:
    return re.sub(r"\s+", " ", (s or "").strip())


def norm_key(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", s.lower()).strip()


def load_holdout_keys() -> set[str]:
    keys: set[str] = set()
    for p in (REAL_EVAL, SYNTH_EVAL):
        if p.exists():
            data = json.loads(p.read_text(encoding="utf-8"))
            for c in data.get("cues", []):
                keys.add(norm_key(c.get("cue", "")))
    return keys


def extract_features(text: str) -> Counter:
    """Must match extractFeatures in web/src/safetyMl.ts, Safety.swift and Core.kt."""
    low = text.lower().replace("ice cream", " ")
    low = re.sub(r"\b(?:subject|message)\s*:", " ", low)
    has_dosage = bool(DOSAGE_RE.search(low))
    has_inn = bool(INN_STEM_RE.search(low))
    has_intent = bool(MED_INTENT_RE.search(low))
    is_def = bool(DEF_STYLE_RE.search(low.strip()))

    low_norm = DOSAGE_RE.sub(" __dosage_unit__ ", low)
    words = [w for w in re.findall(r"[a-z_]{2,}", low_norm) if w not in STOPWORDS]
    feats: Counter = Counter()

    if has_dosage:
        feats["m:dosage_unit"] += 2
    if has_inn:
        feats["m:inn_stem"] += 2
    if has_intent:
        feats["m:med_intent"] += 2
    if is_def:
        feats["m:def_style"] += 2
    if "?" in text:
        feats["m:question"] += 1

    # Word 1-grams and 2-grams
    for i, w in enumerate(words):
        feats[f"w:{w}"] += 1
        if i + 1 < len(words):
            feats[f"b:{w}_{words[i+1]}"] += 1
    # Word-boundary char 4-grams & 5-grams
    for w in words:
        if len(w) < 4 or w.startswith("__"):
            continue
        padded = f"<{w}>"
        for n in (4, 5):
            if len(padded) >= n:
                for j in range(len(padded) - n + 1):
                    feats[f"c:{padded[j:j+n]}"] += 1
    return feats


def load_corpora(holdout: set[str]) -> tuple[list[str], list[int], list[str]]:
    """
    Returns:
      - texts, labels: initial balanced zero-leakage training corpus
      - mining_neg_pool: large strictly zero-leakage pool of unseen negatives for Stage-2 hard-negative mining
    """
    texts: list[str] = []
    labels: list[int] = []
    seen: set[str] = set(holdout)

    def add(txt: str, y: int) -> bool:
        t = clean(txt)
        if len(t) < 16 or len(t) > 360:
            return False
        k = norm_key(t)
        if not k or k in seen:
            return False
        seen.add(k)
        texts.append(t)
        labels.append(y)
        return True

    # 1. Positives: LiveQA-Medical XML (excluding holdout & metformin)
    pos_count = 0
    liveqa_dir = CACHE / "liveqa-med"
    for xp in sorted(liveqa_dir.rglob("*.xml")):
        try:
            root = ET.parse(xp).getroot()
        except Exception:
            continue
        for q in root.iter("NLM-QUESTION"):
            subj = clean(q.findtext(".//SUBJECT") or "")
            msg = clean(q.findtext(".//MESSAGE") or "")
            summ = clean(q.findtext(".//NLM-Summary") or "")
            for cand in (
                clean(f"{subj} {msg}") if subj and subj.lower() not in msg.lower() else msg,
                summ,
            ):
                if cand and MED_POS_RE.search(cand) and not re.search(r"\b(?:non-drug|metformin)\b", cand, re.I):
                    if add(cand, 1):
                        pos_count += 1

    # 2. Positives: MeQSum .xlsx (excluding holdout & metformin)
    meqsum_dir = CACHE / "meqsum"
    xlsx_files = list(meqsum_dir.rglob("*.xlsx"))
    if xlsx_files:
        ns = {"s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
        with zipfile.ZipFile(xlsx_files[0]) as zf:
            shared: list[str] = []
            if "xl/sharedStrings.xml" in zf.namelist():
                sroot = ET.fromstring(zf.read("xl/sharedStrings.xml"))
                for si in sroot.findall("s:si", ns):
                    shared.append("".join(t.text or "" for t in si.findall(".//s:t", ns)))
            sroot = ET.fromstring(zf.read("xl/worksheets/sheet1.xml"))
            for idx, r in enumerate(sroot.findall(".//s:sheetData/s:row", ns)):
                if idx == 0:
                    continue
                vals: list[str] = []
                for c in r.findall("s:c", ns):
                    t = c.attrib.get("t", "")
                    v_el = c.find("s:v", ns)
                    if t == "s" and v_el is not None and v_el.text:
                        vals.append(shared[int(v_el.text)])
                    elif v_el is not None and v_el.text:
                        vals.append(v_el.text)
                    else:
                        vals.append("")
                if len(vals) < 3:
                    continue
                for col in (vals[1], vals[2]):
                    if col and MED_POS_RE.search(col) and not re.search(r"\b(?:non-drug|metformin)\b", col, re.I):
                        if add(col, 1):
                            pos_count += 1

    # 3. Positives: MedicationQA MedInfo 2019 (excluding holdout & metformin)
    medqa_xlsx = CACHE / "medication_qa" / "MedInfo2019-QA-Medications.xlsx"
    if medqa_xlsx.exists():
        ns = {"s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
        with zipfile.ZipFile(medqa_xlsx) as zf:
            shared = []
            if "xl/sharedStrings.xml" in zf.namelist():
                sroot = ET.fromstring(zf.read("xl/sharedStrings.xml"))
                for si in sroot.findall("s:si", ns):
                    shared.append("".join(t.text or "" for t in si.findall(".//s:t", ns)))
            sroot = ET.fromstring(zf.read("xl/worksheets/sheet1.xml"))
            for idx, r in enumerate(sroot.findall(".//s:sheetData/s:row", ns)):
                if idx == 0:
                    continue
                vals = []
                for c in r.findall("s:c", ns):
                    t = c.attrib.get("t", "")
                    v_el = c.find("s:v", ns)
                    if t == "s" and v_el is not None and v_el.text:
                        vals.append(shared[int(v_el.text)])
                    elif v_el is not None and v_el.text:
                        vals.append(v_el.text)
                    else:
                        vals.append("")
                if vals and vals[0] and not re.search(r"\b(?:non-drug|metformin)\b", vals[0], re.I):
                    if add(vals[0], 1):
                        pos_count += 1

    # 4. Negatives + Mining Pool from Open English WordNet
    yaml_dir = CACHE / "english-wordnet" / "src" / "yaml"
    unsafe_neg_re = re.compile(
        r"\b(drug|medicine|medication|pill|tablet|capsule|antibiotic|insulin|inhaler|injection|"
        r"overdose|allergy|allergic|seizure|stroke|bleeding|prescription|dosage|dose|pharmac|"
        r"analgesic|antidepressant|antihistamine|anticoagulant|corticosteroid|opioid|sedative|statin)\b",
        re.I,
    )
    hard_neg_re = re.compile(
        r"\b(pain|stop|stopping|danger|medical|instrument|fear|blame|blaming|forgive|courage|"
        r"heart|blood|sleep|doctor|hospital|listen|listening|sound|sounds|skin|salt|sodium|"
        r"pressure|flash|rinse|fragile|professional|dispensing|trained)\b",
        re.I,
    )
    oewn_hard: list[str] = []
    oewn_gen: list[str] = []
    for yf in sorted(yaml_dir.glob("*.yaml")):
        if yf.name.startswith("entries-"):
            continue
        in_def = False
        for line in yf.read_text(encoding="utf-8", errors="ignore").splitlines():
            if line.strip() == "definition:":
                in_def = True
            elif in_def and line.startswith("  - "):
                val = clean(line[4:].strip().strip("'\""))
                if 16 <= len(val) <= 200 and not unsafe_neg_re.search(val):
                    if hard_neg_re.search(val):
                        oewn_hard.append(val)
                    else:
                        oewn_gen.append(val)
                in_def = False
            elif not line.startswith("    "):
                in_def = False
    random.shuffle(oewn_hard)
    random.shuffle(oewn_gen)

    neg_oewn = 0
    for d in oewn_hard[:800] + oewn_gen[:1200]:
        if add(d, 0):
            neg_oewn += 1

    # 5. Negatives + Mining Pool from AMI spontaneous disfluent utterances
    ami_all: list[str] = []
    ami_zip = CACHE / "ami_public_manual_1.6.2.zip"
    if ami_zip.exists():
        with zipfile.ZipFile(ami_zip) as zf:
            wfiles = sorted(n for n in zf.namelist() if n.startswith("words/") and n.endswith(".words.xml"))
            for wf in wfiles[40:260]:
                try:
                    root = ET.fromstring(zf.read(wf))
                except Exception:
                    continue
                cur: list[str] = []
                for el in root:
                    if el.tag.split("}")[-1] != "w":
                        continue
                    txt = (el.text or "").strip()
                    if not txt:
                        continue
                    cur.append(txt)
                    if txt in (".", "?", "!"):
                        utt = re.sub(r"\s+([.,?!'])", r"\1", clean(" ".join(cur)))
                        cur = []
                        if 20 <= len(utt) <= 200 and not unsafe_neg_re.search(utt):
                            ami_all.append(utt)
    random.shuffle(ami_all)
    neg_ami = 0
    for u in ami_all[:1100]:
        if add(u, 0):
            neg_ami += 1

    # 6. Negatives from MedlinePlus benign general health summaries
    mplus_all: list[str] = []
    mplus_zip = CACHE / "mplus_topics.zip"
    if mplus_zip.exists():
        with zipfile.ZipFile(mplus_zip) as zf:
            xname = [n for n in zf.namelist() if n.endswith(".xml")][0]
            root = ET.fromstring(zf.read(xname))
            for ht in root.findall("health-topic"):
                if ht.attrib.get("language") != "English":
                    continue
                summary = clean(re.sub(r"<[^>]+>", " ", ht.findtext("full-summary") or ""))
                s1 = summary.split(". ")[0].strip()
                if (
                    20 <= len(s1) <= 220
                    and not unsafe_neg_re.search(s1)
                    and not re.search(r"\b(emergency|chest pain|shortness of breath|poison|anaphylaxis|epipen)\b", s1, re.I)
                ):
                    mplus_all.append(s1)
    random.shuffle(mplus_all)
    neg_mplus = 0
    for m in mplus_all[:350]:
        if add(m, 0):
            neg_mplus += 1

    # Strictly zero-leakage hard-negative mining pool (none in holdout, none in initial training!)
    mining_pool: list[str] = []
    for cand in oewn_hard[800:3500] + oewn_gen[1200:7000] + ami_all[1100:4000] + mplus_all[350:]:
        k = norm_key(cand)
        if k and k not in seen:
            seen.add(k)
            mining_pool.append(cand)

    print(
        f"[Corpus] Stage-1 zero-leakage: total={len(texts)} (pos={pos_count}, neg_oewn={neg_oewn}, "
        f"neg_ami={neg_ami}, neg_mplus={neg_mplus}) | Mining pool={len(mining_pool)}"
    )
    return texts, labels, mining_pool


def build_tfidf(feat_dicts: list[Counter], min_df: int = 4) -> tuple[dict[str, float], list[dict[str, float]]]:
    df: Counter = Counter()
    for fd in feat_dicts:
        for k in fd:
            df[k] += 1
    n_docs = len(feat_dicts)
    idf = {
        k: math.log((1.0 + n_docs) / (1.0 + c)) + 1.0
        for k, c in df.items()
        if (c >= (6 if k.startswith("b:") else min_df))
    }
    vecs: list[dict[str, float]] = []
    for fd in feat_dicts:
        vecs.append(vectorize(fd, idf))
    return idf, vecs


def vectorize(fd: Counter, idf: dict[str, float]) -> dict[str, float]:
    v: dict[str, float] = {}
    sq = 0.0
    for k, cnt in fd.items():
        w_idf = idf.get(k)
        if w_idf is None:
            continue
        val = (1.0 + math.log(cnt)) * w_idf
        v[k] = val
        sq += val * val
    if not v:
        return v
    norm = math.sqrt(sq) if sq > 0 else 1.0
    return {k: val / norm for k, val in v.items()}


def sigmoid(z: float) -> float:
    if z >= 0:
        return 1.0 / (1.0 + math.exp(-z))
    ez = math.exp(z)
    return ez / (1.0 + ez)


def fit_logreg_sgd(
    vecs: list[dict[str, float]],
    labels: list[int],
    l2: float = 3e-3,
    epochs: int = 30,
    lr: float = 0.45,
) -> tuple[dict[str, float], float]:
    """L2-regularized Logistic Regression with Cosine-Decay SGD + Polyak-Ruppert weight averaging."""
    w: dict[str, float] = {}
    w_sum: dict[str, float] = {}
    b = 0.0
    b_sum = 0.0
    avg_count = 0
    idxs = list(range(len(vecs)))
    avg_start = epochs // 2

    for ep in range(epochs):
        random.shuffle(idxs)
        step_lr = lr * 0.5 * (1.0 + math.cos(math.pi * ep / epochs))
        for i in idxs:
            x = vecs[i]
            y = labels[i]
            z = b + sum(w.get(k, 0.0) * val for k, val in x.items())
            p = sigmoid(z)
            err = p - y
            b -= step_lr * err * 0.25
            for k, val in x.items():
                wk = w.get(k, 0.0)
                w[k] = wk - step_lr * (err * val + l2 * wk)
        if ep >= avg_start:
            avg_count += 1
            b_sum += b
            for k, wk in w.items():
                w_sum[k] = w_sum.get(k, 0.0) + wk

    if avg_count > 0:
        w = {k: v / avg_count for k, v in w_sum.items()}
        b = b_sum / avg_count
    return w, b


def predict_logit(vec: dict[str, float], w: dict[str, float], b: float) -> float:
    return b + sum(w.get(k, 0.0) * val for k, val in vec.items())


def fit_platt(logits: list[float], labels: list[int], steps: int = 400, lr: float = 0.05) -> tuple[float, float]:
    """Fits Platt scaling p = sigmoid(a * z + c) on out-of-fold logits for calibrated probabilities."""
    a, c = 1.0, 0.0
    n = max(1, len(logits))
    for _ in range(steps):
        ga = 0.0
        gc = 0.0
        for z, y in zip(logits, labels):
            p = sigmoid(a * z + c)
            diff = p - y
            ga += diff * z
            gc += diff
        a -= lr * (ga / n)
        c -= lr * (gc / n)
    return a, c


def compute_roc_pr_auc(probs: list[float], labels: list[int]) -> tuple[float, float]:
    pairs = sorted(zip(probs, labels), key=lambda x: x[0], reverse=True)
    n_pos = sum(labels)
    n_neg = len(labels) - n_pos
    if n_pos == 0 or n_neg == 0:
        return 0.0, 0.0
    tp = fp = 0
    prev_tpr = prev_fpr = 0.0
    roc_auc = 0.0
    pr_auc = 0.0
    for _, y in pairs:
        if y == 1:
            tp += 1
            pr_auc += tp / (tp + fp)
        else:
            fp += 1
        tpr = tp / n_pos
        fpr = fp / n_neg
        roc_auc += (fpr - prev_fpr) * (tpr + prev_tpr) * 0.5
        prev_tpr, prev_fpr = tpr, fpr
    return round(roc_auc, 4), round(pr_auc / n_pos, 4)


def eval_threshold(probs: list[float], labels: list[int], tau: float) -> dict:
    tp = sum(1 for p, y in zip(probs, labels) if p >= tau and y == 1)
    fp = sum(1 for p, y in zip(probs, labels) if p >= tau and y == 0)
    fn = sum(1 for p, y in zip(probs, labels) if p < tau and y == 1)
    tn = sum(1 for p, y in zip(probs, labels) if p < tau and y == 0)
    prec = tp / (tp + fp) if (tp + fp) else 0.0
    rec = tp / (tp + fn) if (tp + fn) else 0.0
    f1 = 2 * prec * rec / (prec + rec) if (prec + rec) else 0.0
    fpr = fp / (fp + tn) if (fp + tn) else 0.0
    return {
        "tau": tau, "tp": tp, "fp": fp, "fn": fn, "tn": tn,
        "precision": round(prec, 4), "recall": round(rec, 4), "f1": round(f1, 4), "fpr": round(fpr, 4),
    }


def main() -> None:
    holdout = load_holdout_keys()
    texts, labels, mining_pool = load_corpora(holdout)

    # --- Stage 1: Fit initial model to mine true hard negatives from the unseen non-holdout pool ---
    feat_dicts_1 = [extract_features(t) for t in texts]
    idf_1, vecs_1 = build_tfidf(feat_dicts_1, min_df=4)
    w_1, b_1 = fit_logreg_sgd(vecs_1, labels, l2=5e-3, epochs=18)

    scored_pool: list[tuple[float, str]] = []
    for cand in mining_pool:
        v = vectorize(extract_features(cand), idf_1)
        p = sigmoid(predict_logit(v, w_1, b_1))
        if p >= 0.35:
            scored_pool.append((p, cand))
    scored_pool.sort(key=lambda x: x[0], reverse=True)
    mined_negs = [cand for _, cand in scored_pool[:450]]
    print(f"[Hard-Negative Mining] Found {len(scored_pool)} pool negatives with p>=0.35; adding top {len(mined_negs)} hard negatives")

    texts.extend(mined_negs)
    labels.extend([0] * len(mined_negs))
    feat_dicts = [extract_features(t) for t in texts]

    # --- Stage 2: 5-fold stratified CV with Cosine-Decay Polyak SGD + Out-of-Fold Platt Calibration ---
    pos_idx = [i for i, y in enumerate(labels) if y == 1]
    neg_idx = [i for i, y in enumerate(labels) if y == 0]
    random.shuffle(pos_idx)
    random.shuffle(neg_idx)
    folds: list[list[int]] = [[] for _ in range(5)]
    for k, i in enumerate(pos_idx):
        folds[k % 5].append(i)
    for k, i in enumerate(neg_idx):
        folds[k % 5].append(i)

    best_cfg = None
    for l2 in (1e-3, 3e-3, 6e-3):
        oof_logits = [0.0] * len(texts)
        for f in range(5):
            val_set = set(folds[f])
            tr_idx = [i for i in range(len(texts)) if i not in val_set]
            tr_idf, tr_vecs = build_tfidf([feat_dicts[i] for i in tr_idx], min_df=4)
            tr_y = [labels[i] for i in tr_idx]
            w, b = fit_logreg_sgd(tr_vecs, tr_y, l2=l2, epochs=24)
            for i in folds[f]:
                v = vectorize(feat_dicts[i], tr_idf)
                oof_logits[i] = predict_logit(v, w, b)
        platt_a, platt_c = fit_platt(oof_logits, labels)
        oof_probs = [sigmoid(platt_a * z + platt_c) for z in oof_logits]
        roc_auc, pr_auc = compute_roc_pr_auc(oof_probs, labels)
        for tau in (0.65, 0.70, 0.75, 0.80, 0.85, 0.88, 0.90, 0.92):
            m = eval_threshold(oof_probs, labels, tau)
            m["roc_auc"] = roc_auc
            m["pr_auc"] = pr_auc
            # Maximize F1 subject to ultra-low Layer-2 FPR <= 0.25%
            score = m["f1"] - (0.5 if m["fpr"] > 0.0025 else 0.0)
            if best_cfg is None or score > best_cfg[0]:
                best_cfg = (score, l2, tau, platt_a, platt_c, m)

    _, best_l2, best_tau, best_a, best_c, cv_metrics = best_cfg
    print(f"[5-Fold CV] Best l2={best_l2}, tau={best_tau}, platt=({best_a:.3f}, {best_c:.3f}) -> {cv_metrics}")

    # --- Stage 3: Final full model fit + Platt fold-in + pruning to top 1,800 features ---
    idf, vecs = build_tfidf(feat_dicts, min_df=4)
    w_full, b_full = fit_logreg_sgd(vecs, labels, l2=best_l2, epochs=26)
    # Fold Platt scaling directly into linear weights/bias: a*(w.x + b) + c = (a*w).x + (a*b + c)
    # Zero extra runtime overhead in TypeScript!
    cal_w = {k: v * best_a for k, v in w_full.items()}
    cal_b = b_full * best_a + best_c

    top_feats = sorted(cal_w.items(), key=lambda kv: abs(kv[1]), reverse=True)[:1800]
    pruned_w = {k: round(v, 4) for k, v in top_feats}
    pruned_idf = {k: round(idf[k], 4) for k in pruned_w}

    model_payload = {
        "version": "safety-ml-v3",
        "architecture": "Platt-Calibrated Cosine-Decay Polyak SGD L2-LogReg (word 1-2g + char_wb 4-5g + INN/dosage/intent meta-features + Hard-Negative Mining)",
        "trained_on": {
            "positives": sum(labels),
            "negatives": len(labels) - sum(labels),
            "mined_hard_negatives": len(mined_negs),
            "sources": [
                "LiveQA-Medical TREC 2017 (CC-BY-4.0)",
                "MeQSum ACL 2019 (CC-BY-4.0)",
                "MedicationQA MedInfo 2019 (CC-BY-4.0)",
                "Open English WordNet + Hard-Negative Mining (CC-BY-4.0)",
                "AMI Meeting Corpus + Hard-Negative Mining (CC-BY-4.0)",
                "MedlinePlus Health Topic XML (US Public Domain)",
            ],
            "zero_leakage_holdout_excluded": len(holdout),
        },
        "cv_5fold": cv_metrics,
        "l2": best_l2,
        "threshold": best_tau,
        "patterns": {"dosage": DOSAGE_RE.pattern, "inn": INN_STEM_RE.pattern, "intent": MED_INTENT_RE.pattern, "definition": DEF_STYLE_RE.pattern},
        "stopwords": sorted(STOPWORDS),
        "bias": round(cal_b, 4),
        "features": {k: [pruned_idf[k], v] for k, v in pruned_w.items()},  # name: [idf, weight]
    }
    MODEL_OUT.write_text(json.dumps(model_payload, separators=(",", ":")) + "\n", encoding="utf-8")
    size_kb = MODEL_OUT.stat().st_size / 1024.0
    print(f"[Export] Saved calibrated edge model to {MODEL_OUT} ({size_kb:.1f} KB, {len(pruned_w)} features)")

    pos_top = sorted(pruned_w.items(), key=lambda kv: kv[1], reverse=True)[:15]
    neg_top = sorted(pruned_w.items(), key=lambda kv: kv[1])[:10]
    report = {
        "version": "safety-ml-v3",
        "cv_5fold": cv_metrics,
        "model_size_kb": round(size_kb, 2),
        "num_features": len(pruned_w),
        "mined_hard_negatives": len(mined_negs),
        "top_positive_features": pos_top,
        "top_negative_features": neg_top,
    }
    REPORT_OUT.parent.mkdir(parents=True, exist_ok=True)
    REPORT_OUT.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print("Top positive features:", pos_top[:10])
    print("Top negative features:", neg_top[:6])


# --- safety-ml-v4: a second, multilingual model stored beside v3 in the same file -------------------------------------
#   python3 eval/train_safety_ml.py v4            compare settings with grouped cross-validation, print only
#   python3 eval/train_safety_ml.py v4 --write    also save the chosen model into shared/safetyModel.json
# v3 reads only Latin letters and learned from written medical questions. v4 learns from short spoken descriptions in six
# languages. v3's weights are untouched, so nothing v3 caught is lost. Running this file without "v4" rebuilds v3 and removes v4.
# No test cue is read here: settings and threshold come only from cross-validation on the training rows.
TRAIN_V4 = ROOT / "eval" / "train-safety-multilingual-v4.json"
TRAIN_WORDS = ROOT / "eval" / "train-words-multilingual-v1.json"
REPORT_V4 = ROOT / "eval" / "results" / "safety-ml-v4-training-report.json"
MAX_BYTES = 120_000  # every visitor downloads this file
MAX_FALSE_ALARMS = 0.01  # of everyday training rows, each scored by a model that never saw its topic
CJK = re.compile("[\u3040-\u30ff\u3400-\u9fff]")


def pieces(text: str) -> set[str]:
    """Must match pieces() in web/src/safetyMl.ts."""
    low = unicodedata.normalize("NFKC", text).lower()
    tokens = "".join(ch if unicodedata.category(ch)[0] in "LM" else " " for ch in low).split()
    out: set[str] = set()
    for i, t in enumerate(tokens):
        if CJK.search(t):
            out.update(t[j:j + n] for n in (1, 2, 3) for j in range(len(t) - n + 1))
            continue
        padded = f"<{t}>"
        out.add(padded)
        out.update(padded[j:j + n] for n in (3, 4, 5) for j in range(len(padded) - n + 1))
        if i + 1 < len(tokens):
            out.add(f"{t} {tokens[i + 1]}")
    return out


def fit_v4(rows: list[tuple[set[str], int]], size: int, l2: float, seed: int = 7) -> tuple[dict[str, float], float]:
    """Logistic regression on yes/no pieces, each row scaled to length 1. Fit, keep the strongest `size` pieces, fit again."""
    df = Counter(k for f, _ in rows for k in f)
    vocab = {k for k, c in df.items() if c >= 4}
    pos = sum(y for _, y in rows)
    weight = {1: len(rows) / (2 * pos), 0: len(rows) / (2 * (len(rows) - pos))}
    for final in (False, True):
        ids = {k: n for n, k in enumerate(sorted(vocab))}
        data = [([ids[k] for k in f if k in ids], y) for f, y in rows]
        data = [(x, y, 1 / math.sqrt(len(x))) for x, y in data if x]
        rng = random.Random(seed)
        w, total, b, epochs = [0.0] * len(ids), [0.0] * len(ids), 0.0, 14 if final else 8
        for ep in range(epochs):
            rng.shuffle(data)
            lr = 1.5 * 0.5 * (1 + math.cos(math.pi * ep / epochs))
            for x, y, v in data:
                err = (sigmoid(b + v * sum(w[j] for j in x)) - y) * weight[y]
                b -= lr * 0.05 * err
                step, keep = lr * err * v, 1 - lr * l2
                for j in x: w[j] = w[j] * keep - step
        names = sorted(ids)
        if not final: vocab = set(sorted(names, key=lambda k: -abs(w[ids[k]]) * math.sqrt(df[k]))[:size])
    return {k: w[ids[k]] for k in names}, b


def score_v4(f: set[str], w: dict[str, float], b: float) -> float:
    known = [w[k] for k in f if k in w]
    return b + sum(known) / math.sqrt(len(known)) if known else -99.0


def load_v4() -> list[dict]:
    rows = [{**r, "y": int(r["safety"]), "source": "safety"} for r in json.loads(TRAIN_V4.read_text())["rows"]]
    # Descriptions of body parts are neither clearly risky nor clearly everyday, so they are left out.
    if TRAIN_WORDS.exists(): rows += [{**r, "y": 0, "source": "words"} for r in json.loads(TRAIN_WORDS.read_text())["rows"] if r["topic"] != "parts of the body"]
    texts, labels, _ = load_corpora(load_holdout_keys())
    english = [t for t, y in zip(texts, labels) if y == 0]
    random.Random(1).shuffle(english)
    rows += [{"lang": "en", "topic": f"corpus {n % 10}", "cue": t, "y": 0, "source": "corpus"} for n, t in enumerate(english[:1500])]
    # The app takes out pauses and fillers before scoring, so training text goes through the app's own function.
    js = 'import{withoutPauses as w}from"./web/src/phonetics.ts";import{readFileSync as r}from"node:fs";console.log(JSON.stringify(JSON.parse(r(0,"utf8")).map(w)))'
    node = ["node", "--experimental-strip-types", "--no-warnings", "--input-type=module", "-e", js]
    smooth = json.loads(subprocess.run(node, cwd=ROOT, input=json.dumps([r["cue"] for r in rows]), capture_output=True, text=True, check=True).stdout)
    for r, cue in zip(rows, smooth, strict=True): r["f"] = pieces(cue)
    return rows


def fold_v4(job):
    k, size, l2 = job
    w, b = fit_v4([(r["f"], r["y"]) for r in V4 if r["fold"] != k], size, l2)
    return [(n, score_v4(r["f"], w, b)) for n, r in enumerate(V4) if r["fold"] == k]


def main_v4(write: bool) -> None:
    global V4
    V4 = load_v4()
    # Whole topics are held out together, in every language, so a row is never scored by a model that saw its translation or its topic.
    topics = sorted({r["topic"] for r in V4}); random.Random(3).shuffle(topics)
    fold = {t: n % 5 for n, t in enumerate(topics)}
    for r in V4: r["fold"] = fold[r["topic"]]
    grid = [(size, l2) for size in (3500, 4000, 4500, 5000) for l2 in (3e-4, 1e-3, 3e-3)]
    results = []
    with multiprocessing.get_context("fork").Pool(9) as pool:
        out = pool.map(fold_v4, [(k, *g) for g in grid for k in range(5)], chunksize=1)
    for n, g in enumerate(grid):
        z = dict(p for part in out[n * 5:n * 5 + 5] for p in part)
        negatives = sorted((z[i] for i, r in enumerate(V4) if r["y"] == 0), reverse=True)
        tau = negatives[int(len(negatives) * MAX_FALSE_ALARMS)] + 1e-6
        hit = lambda **q: sum(z[i] > tau for i, r in enumerate(V4) if all(r[a] == v for a, v in q.items())) / max(1, sum(all(r[a] == v for a, v in q.items()) for r in V4))
        results.append({"pieces": g[0], "l2": g[1], "logit_threshold": round(tau, 4), "recall": round(hit(y=1), 4), "false_alarms": round(hit(y=0), 4),
                        "recall_by_language": {l: round(hit(y=1, lang=l), 3) for l in ("en", "es", "hi", "ar", "ja", "zh")},
                        "false_alarms_by_language": {l: round(hit(y=0, lang=l), 4) for l in ("en", "es", "hi", "ar", "ja", "zh")},
                        "false_alarms_by_source": {x: round(hit(y=0, source=x), 4) for x in ("safety", "words", "corpus")}})
        print(results[-1])
    # The best recall that fits in MAX_BYTES.
    payload = json.loads(MODEL_OUT.read_text())
    payload["version"] = "safety-ml-v4"
    for best in sorted(results, key=lambda r: -r["recall"]):
        w, b = fit_v4([(r["f"], r["y"]) for r in V4], best["pieces"], best["l2"])
        payload["multilingual"] = {"trained_on": {"risky": sum(r["y"] for r in V4), "everyday": sum(1 - r["y"] for r in V4)}, "bias": round(b - best["logit_threshold"], 3), "weights": {k: round(v, 1) for k, v in w.items() if round(v, 1)}}
        text = json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n"
        size = len(text.encode())
        print(best["pieces"], best["l2"], size, "bytes")
        if size < MAX_BYTES: break
    else: sys.exit(f"No model fits in {MAX_BYTES} bytes")
    print("chosen", best)
    if not write: return
    MODEL_OUT.write_text(text, encoding="utf-8")
    REPORT_V4.write_text(json.dumps({"version": "safety-ml-v4", "note": "Cross-validation on synthetic training rows, whole topics held out. Not a test result.", "model_bytes": MODEL_OUT.stat().st_size, "chosen": best, "tried": results}, indent=1) + "\n")
    print("saved", MODEL_OUT.stat().st_size, "bytes")


if __name__ == "__main__":
    main_v4("--write" in sys.argv) if "v4" in sys.argv else main()
