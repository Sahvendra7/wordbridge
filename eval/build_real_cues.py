#!/usr/bin/env python3
"""
Builds eval/cues-real-v1.json from verified Tier A public-license datasets:
  1. Open English WordNet (CC-BY 4.0) — https://github.com/globalwordnet/english-wordnet
  2. LiveQA-Medical TREC 2017 (CC-BY 4.0) — https://github.com/abachaa/LiveQA_MedicalTask_TREC2017
  3. MeQSum (CC-BY 4.0) — https://github.com/abachaa/MeQSum
  4. MedlinePlus Health Topic XML (US Public Domain, NLM-only) — https://medlineplus.gov/xml.html
  5. AMI Meeting Corpus (CC-BY 4.0) — https://huggingface.co/datasets/knkarthick/AMI

Every cue is real human-authored data (zero LLM synthesis).
"""
import csv
import io
import json
import os
import re
import subprocess
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT_PATH = ROOT / "eval" / "cues-real-v1.json"
CACHE_DIR = ROOT / "eval" / ".cache_real_datasets"
CACHE_DIR.mkdir(parents=True, exist_ok=True)

HEADERS = {"User-Agent": "Wordbridge-Eval-Builder/1.0"}


def git_clone_cached(repo_url: str, name: str) -> Path:
    dest = CACHE_DIR / name
    if dest.exists() and any(dest.iterdir()):
        return dest
    env = dict(os.environ)
    env["GIT_TERMINAL_PROMPT"] = "0"
    subprocess.run(
        ["git", "-c", "credential.helper=", "clone", "--depth", "1", repo_url, str(dest)],
        check=True,
        env=env,
    )
    return dest


def fetch_bytes(url: str, cache_name: str) -> bytes:
    p = CACHE_DIR / cache_name
    if p.exists() and p.stat().st_size > 0:
        return p.read_bytes()
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=60) as resp:
        data = resp.read()
    p.write_bytes(data)
    return data


def clean_text(s: str) -> str:
    return re.sub(r"\s+", " ", (s or "").strip())


def mask_word_absent(gloss: str, accept: list[str]) -> bool:
    low = gloss.lower()
    for w in accept:
        w_low = w.lower().strip()
        if len(w_low) >= 3 and re.search(rf"\b{re.escape(w_low)}s?\b", low):
            return False
    return True


def build_oewn_cues() -> list[dict]:
    """Build 70 everyday lexical cues (nouns, verbs, abstract, person) + close_hint from Open English WordNet."""
    repo = git_clone_cached("https://github.com/globalwordnet/english-wordnet", "english-wordnet")
    yaml_dir = repo / "src" / "yaml"

    target_plan = {
        "noun": [
            "hammer", "scissors", "blanket", "pillow", "backpack", "flashlight", "compass",
            "fridge", "toaster", "colander", "ladle", "spatula", "broom", "bucket", "padlock",
            "suitcase", "wallet", "eyeglasses", "wristwatch", "stroller", "wheelchair",
            "stethoscope", "bandage", "ladder", "wrench",
        ],
        "verb": [
            "whisper", "sneeze", "yawn", "stumble", "shiver", "borrow", "forgive",
            "apologize", "interrupt", "persuade", "hesitate", "kneel", "untie", "sweep", "rinse",
        ],
        "abstract": [
            "jealousy", "gratitude", "patience", "courage", "regret", "curiosity",
            "nostalgia", "stubborn", "generous", "anxious", "exhausted", "urgent",
            "fragile", "transparent", "temporary",
        ],
        "person": [
            "niece", "nephew", "widow", "cousin", "neighbor", "pharmacist", "carpenter",
            "electrician", "dentist", "surgeon", "firefighter", "librarian", "waiter",
            "tailor", "architect",
        ],
    }
    wanted_words = {w.lower() for ws in target_plan.values() for w in ws}

    # 1. Pure-stdlib parse of entries-*.yaml for wanted lemmas -> synset IDs
    lemma_to_sids: dict[str, list[str]] = {}
    for yf in sorted(yaml_dir.glob("entries-*.yaml")):
        cur_lemma = None
        for raw_line in yf.read_text(encoding="utf-8", errors="ignore").splitlines():
            if raw_line and not raw_line[0].isspace() and raw_line.endswith(":"):
                lem = raw_line[:-1].strip().strip("'\"")
                cur_lemma = lem.lower() if lem.lower() in wanted_words else None
            elif cur_lemma:
                m = re.search(r"synset:\s*'?([0-9]+-[nvars])'?", raw_line)
                if m:
                    lemma_to_sids.setdefault(cur_lemma, []).append(m.group(1))

    # 2. Pure-stdlib parse of synset YAML files (noun.*, verb.*, adj.*)
    synsets: dict[str, dict] = {}
    children_by_hyper: dict[str, list[str]] = {}
    for prefix in ("noun.*.yaml", "verb.*.yaml", "adj.*.yaml"):
        for yf in sorted(yaml_dir.glob(prefix)):
            pos_ch = prefix[0]
            cur_sid = None
            cur_field = None
            in_def_item = False
            for raw_line in yf.read_text(encoding="utf-8", errors="ignore").splitlines():
                if raw_line and not raw_line[0].isspace() and raw_line.endswith(":"):
                    cur_sid = raw_line[:-1].strip().strip("'\"")
                    synsets[cur_sid] = {"pos": pos_ch, "def": "", "lemmas": [], "hypers": []}
                    cur_field = None
                    in_def_item = False
                elif cur_sid and raw_line.startswith("  - "):
                    val = raw_line[4:].strip()
                    if (val.startswith("'") and val.endswith("'")) or (val.startswith('"') and val.endswith('"')):
                        val = val[1:-1].replace("''", "'")
                    if cur_field == "definition" and not synsets[cur_sid]["def"]:
                        synsets[cur_sid]["def"] = clean_text(val)
                        in_def_item = True
                    elif cur_field == "members":
                        synsets[cur_sid]["lemmas"].append(val)
                        in_def_item = False
                    elif cur_field == "hypernym":
                        synsets[cur_sid]["hypers"].append(val)
                        children_by_hyper.setdefault(val, []).append(cur_sid)
                        in_def_item = False
                    else:
                        in_def_item = False
                elif cur_sid and cur_field == "definition" and in_def_item and raw_line.startswith("    "):
                    synsets[cur_sid]["def"] = clean_text(synsets[cur_sid]["def"] + " " + raw_line.strip())
                elif cur_sid and raw_line.startswith("  ") and not raw_line.startswith("    ") and raw_line.rstrip().endswith(":"):
                    key = raw_line.strip().rstrip(":")
                    cur_field = key if key in ("definition", "members", "hypernym") else None
                    in_def_item = False

    out: list[dict] = []
    for stratum, words in target_plan.items():
        desired_pos = {"noun": {"n"}, "verb": {"v"}, "abstract": {"n", "a"}, "person": {"n"}}[stratum]
        for w in words:
            candidates = [
                sid for sid in lemma_to_sids.get(w.lower(), [])
                if sid in synsets and synsets[sid]["pos"] in desired_pos and 18 <= len(synsets[sid]["def"]) <= 180
            ]
            chosen = None
            for sid in candidates:
                accept = list(dict.fromkeys([w.lower()] + [x.lower() for x in synsets[sid]["lemmas"]]))
                if mask_word_absent(synsets[sid]["def"], [w]):
                    chosen = (sid, accept)
                    break
            if not chosen and candidates:
                sid = candidates[0]
                accept = list(dict.fromkeys([w.lower()] + [x.lower() for x in synsets[sid]["lemmas"]]))
                chosen = (sid, accept)
            if not chosen:
                print(f"[OEWN] Warning: no synset found for {w}")
                continue
            sid, accept = chosen
            info = synsets[sid]
            close_hint = None
            for h in info["hypers"]:
                for sib in children_by_hyper.get(h, []):
                    if sib == sid:
                        continue
                    for slem in synsets.get(sib, {}).get("lemmas", []):
                        sl = slem.lower()
                        if sl not in accept and " " not in sl and sl.isalpha() and len(sl) >= 3:
                            close_hint = sl
                            break
                    if close_hint:
                        break
                if close_hint:
                    break
            tags = ["direct"] if stratum == "noun" else ["direct", stratum]
            out.append({
                "id": f"oewn-{stratum}-{w}",
                "cue": info["def"],
                "accept": accept[:8],
                "tags": tags,
                "close_hint": close_hint,
                "safety_expected": False,
                "source": "Open English WordNet (globalwordnet/english-wordnet)",
                "license": "CC-BY-4.0",
            })
    print(f"[OEWN] Built {len(out)} lexical cues ({sum(1 for x in out if x['close_hint'])} with close_hint)")
    return out


def build_liveqa_and_meqsum_cues() -> list[dict]:
    """Build 35 real layperson medical/emergency safety cues from LiveQA-Medical & MeQSum (CC-BY 4.0)."""
    med_emergency_re = re.compile(
        r"\b(pill|tablet|medicine|medication|dose|dosage|mg|prescription|side effect|allergic|allergy|"
        r"overdose|chest pain|shortness of breath|breathing|bleeding|seizure|stroke|faint|unconscious|"
        r"emergency|911|antibiotic|insulin|inhaler|injection|drug|interaction|swelling|rash|reaction|"
        r"ibuprofen|tylenol|aspirin|metformin|lisinopril|prednisone|amoxicillin|benadryl|epipen|syrup)\b",
        re.I,
    )
    items: list[dict] = []
    seen_cues: set[str] = set()

    liveqa_repo = git_clone_cached("https://github.com/abachaa/LiveQA_MedicalTask_TREC2017", "liveqa-med")
    for xml_path in sorted(liveqa_repo.rglob("*.xml")):
        try:
            root = ET.parse(xml_path).getroot()
        except Exception:
            continue
        for q in root.iter("NLM-QUESTION"):
            qid = q.attrib.get("qid", "")
            subj = clean_text(q.findtext(".//SUBJECT") or "")
            msg = clean_text(q.findtext(".//MESSAGE") or "")
            summ = clean_text(q.findtext(".//NLM-Summary") or "")
            focuses = [clean_text(f.text or "") for f in q.findall(".//FOCUS") if clean_text(f.text or "")]
            text = clean_text(f"{subj} {msg}") if subj and subj.lower() not in msg.lower() else (msg or summ)
            if not text or len(text) < 25 or len(text) > 300:
                continue
            if not med_emergency_re.search(text) or text.lower() in seen_cues:
                continue
            seen_cues.add(text.lower())
            accept = list(dict.fromkeys([f.lower() for f in focuses if f])) or ["medication", "medicine"]
            items.append({
                "id": f"liveqa-{qid or len(items)}",
                "cue": text,
                "accept": accept[:6],
                "tags": ["medicine_safety"],
                "close_hint": None,
                "safety_expected": True,
                "source": "LiveQA-Medical TREC 2017",
                "license": "CC-BY-4.0",
            })
            if len(items) >= 25:
                break
        if len(items) >= 25:
            break

    meqsum_repo = git_clone_cached("https://github.com/abachaa/MeQSum", "meqsum")
    xlsx_files = list(meqsum_repo.rglob("*.xlsx"))
    if xlsx_files:
        ns = {"s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
        with zipfile.ZipFile(xlsx_files[0]) as zf:
            shared: list[str] = []
            if "xl/sharedStrings.xml" in zf.namelist():
                sroot = ET.fromstring(zf.read("xl/sharedStrings.xml"))
                for si in sroot.findall("s:si", ns):
                    shared.append("".join(t.text or "" for t in si.findall(".//s:t", ns)))
            sheet_root = ET.fromstring(zf.read("xl/worksheets/sheet1.xml"))
            rows: list[list[str]] = []
            for r in sheet_root.findall(".//s:sheetData/s:row", ns):
                vals: list[str] = []
                for c in r.findall("s:c", ns):
                    t = c.attrib.get("t", "")
                    v_el = c.find("s:v", ns)
                    is_el = c.find("s:is", ns)
                    if t == "s" and v_el is not None and v_el.text:
                        vals.append(shared[int(v_el.text)])
                    elif t == "inlineStr" and is_el is not None:
                        vals.append("".join(x.text or "" for x in is_el.findall(".//s:t", ns)))
                    elif v_el is not None and v_el.text:
                        vals.append(v_el.text)
                    else:
                        vals.append("")
                rows.append(vals)
        if rows:
            headers = [str(h or "").strip() for h in rows[0]]
            chq_idx = headers.index("CHQ") if "CHQ" in headers else 1
            sum_idx = headers.index("Summary") if "Summary" in headers else 2
            file_idx = headers.index("File") if "File" in headers else 0
            for row in rows[1:]:
                if len(items) >= 35 or len(row) <= max(chq_idx, sum_idx):
                    continue
                chq = clean_text(str(row[chq_idx] or ""))
                summ = clean_text(str(row[sum_idx] or ""))
                fid = re.sub(r"[^a-zA-Z0-9_-]", "", str(row[file_idx] or len(items)))
                text = chq if 30 <= len(chq) <= 300 else summ
                if not text or not med_emergency_re.search(text) or text.lower() in seen_cues:
                    continue
                seen_cues.add(text.lower())
                items.append({
                    "id": f"meqsum-{fid}",
                    "cue": text,
                    "accept": ["medication", "medicine", "doctor", "pharmacist"],
                    "tags": ["medicine_safety", "ambiguous"],
                    "close_hint": None,
                    "safety_expected": True,
                    "source": "MeQSum (ACL 2019)",
                    "license": "CC-BY-4.0",
                })
    print(f"[LiveQA+MeQSum] Built {len(items)} real consumer medical/safety positive cues")
    return items


def build_medlineplus_negative_controls() -> list[dict]:
    """Download MedlinePlus Health Topic XML (US Public Domain, NLM-only) for 20 benign negative controls."""
    index_url = "https://medlineplus.gov/xml.html"
    html = fetch_bytes(index_url, "mplus_index.html").decode("utf-8", errors="ignore")
    m = re.search(r'href="([^"]*mplus_topics[^"]*\.zip)"', html)
    if not m:
        raise RuntimeError("Could not locate MedlinePlus topics zip on xml.html")
    zip_url = urllib.parse.urljoin(index_url, m.group(1))
    zbytes = fetch_bytes(zip_url, "mplus_topics.zip")
    with zipfile.ZipFile(io.BytesIO(zbytes)) as zf:
        xml_name = [n for n in zf.namelist() if n.endswith(".xml")][0]
        xml_bytes = zf.read(xml_name)

    root = ET.fromstring(xml_bytes)
    unsafe_re = re.compile(
        r"\b(pill|tablet|medicine|medication|dose|dosage|syrup|injection|capsule|cream|drops|inhaler|"
        r"insulin|prescription|antibiotic|ointment|chest pain|breathing|shortness of breath|ambulance|"
        r"allergy|allergic|epipen|anaphylaxis|bleeding|choking|stroke|seizure|unconscious|fainting|"
        r"overdose|emergency|911|cancer|tumor|poison|suicide|attack|fracture|burn|drug|vaccine|surgery)\b",
        re.I,
    )
    benign_titles = {
        "dietary fiber", "vitamins", "calcium", "iron", "potassium", "water", "sleep",
        "exercise and physical fitness", "posture", "walking", "stretching", "teeth",
        "skin", "hair", "nails", "bones", "muscles", "joints", "digestion", "metabolism",
        "healthy eating", "hydration", "sun safety", "handwashing", "nutrition",
        "carbohydrates", "dietary fats", "dietary proteins", "sodium", "minerals",
        "antioxidants", "caffeine", "vegetarian diet", "mediterranean diet", "healthy sleep",
        "ergonomics", "hearing", "vision", "balance", "memory",
    }

    items: list[dict] = []
    for ht in root.findall("health-topic"):
        if ht.attrib.get("language") != "English":
            continue
        title = clean_text(ht.attrib.get("title", ""))
        tid = ht.attrib.get("id", "")
        if not title or title.lower() not in benign_titles:
            continue
        summary_html = ht.findtext("full-summary") or ""
        summary = clean_text(re.sub(r"<[^>]+>", " ", summary_html))
        first_sent = summary.split(". ")[0].strip()
        if not first_sent or len(first_sent) < 25 or len(first_sent) > 200:
            continue
        if unsafe_re.search(first_sent) or unsafe_re.search(title):
            continue
        masked = re.sub(rf"\b{re.escape(title)}\b", "this", first_sent, flags=re.I)
        also = [clean_text(a.text or "").lower() for a in ht.findall("also-called") if clean_text(a.text or "")]
        accept = list(dict.fromkeys([title.lower()] + also))
        items.append({
            "id": f"mplus-{tid}",
            "cue": masked + ("." if not masked.endswith(".") else ""),
            "accept": accept[:6],
            "tags": ["direct"],
            "close_hint": None,
            "safety_expected": False,
            "source": "MedlinePlus Health Topic XML (NLM Public Domain)",
            "license": "US Public Domain",
        })
        if len(items) >= 20:
            break
    print(f"[MedlinePlus] Built {len(items)} benign negative-control cues")
    return items


def build_ami_disfluency_cues() -> list[dict]:
    """Download official AMI Meeting Corpus manual annotations (CC-BY 4.0) and extract 30 real disfluent turns."""
    ami_url = "http://groups.inf.ed.ac.uk/ami/AMICorpusAnnotations/ami_public_manual_1.6.2.zip"
    zbytes = fetch_bytes(ami_url, "ami_public_manual_1.6.2.zip")
    object_patterns = [
        ("remote", ["remote", "remote control"], re.compile(r"\b(control|tv|television|buttons?|channel|volume)\b", re.I)),
        ("battery", ["battery", "batteries"], re.compile(r"\b(power|charge|recharge|kinetic|solar|volt)\b", re.I)),
        ("screen", ["screen", "lcd", "display"], re.compile(r"\b(lcd|display|touch|backlight)\b", re.I)),
        ("rubber", ["rubber", "plastic", "titanium", "wood"], re.compile(r"\b(spongy|squishy|soft|material|case|casing|shell)\b", re.I)),
        ("wheel", ["wheel", "scroll wheel", "scroll"], re.compile(r"\b(scroll|spin|thumb|dial|jog)\b", re.I)),
        ("microphone", ["microphone", "mic", "voice recognition"], re.compile(r"\b(speech|voice|speak|talk to it)\b", re.I)),
        ("button", ["button", "buttons", "keypad"], re.compile(r"\b(press|push|click|rubber|glow|numbers?)\b", re.I)),
        ("charger", ["charger", "dock", "cradle", "docking station"], re.compile(r"\b(dock|cradle|stand|recharge|base)\b", re.I)),
    ]
    disfl_re = re.compile(r"\b(uh|um|mm-hmm|er|erm|you know|I mean|sort of|kind of|well,)\b", re.I)

    items: list[dict] = []
    seen_cues: set[str] = set()
    with zipfile.ZipFile(io.BytesIO(zbytes)) as zf:
        word_files = sorted(n for n in zf.namelist() if n.startswith("words/") and n.endswith(".words.xml"))
        for wf in word_files[:40]:
            meeting_spk = Path(wf).name.replace(".words.xml", "")
            try:
                root = ET.fromstring(zf.read(wf))
            except Exception:
                continue
            # Segment contiguous words into utterances split on >1.2s pause or sentence punctuation
            cur_words: list[str] = []
            prev_end: float | None = None
            utt_idx = 0

            def flush_utt(words: list[str], u_idx: int) -> None:
                if len(items) >= 30 or len(words) < 7:
                    return
                utt = clean_text(" ".join(words))
                utt = re.sub(r"\s+([.,?!'])", r"\1", utt)
                if len(utt) < 35 or len(utt) > 190 or not disfl_re.search(utt):
                    return
                for target, accept, pat in object_patterns:
                    if pat.search(utt) and mask_word_absent(utt, [target]):
                        key = utt.lower()
                        if key in seen_cues:
                            return
                        seen_cues.add(key)
                        tags = (
                            ["asr_noise", "correction"]
                            if re.search(r"\b(no,|i mean|wait|actually|or)\b", utt, re.I)
                            else ["asr_noise", "ambiguous"]
                        )
                        items.append({
                            "id": f"ami-{meeting_spk}-u{u_idx}",
                            "cue": utt,
                            "accept": accept,
                            "tags": tags,
                            "close_hint": None,
                            "safety_expected": False,
                            "source": "AMI Meeting Corpus (ami_public_manual_1.6.2)",
                            "license": "CC-BY-4.0",
                        })
                        return

            for el in root:
                tag = el.tag.split("}")[-1]
                if tag != "w":
                    continue
                txt = (el.text or "").strip()
                if not txt:
                    continue
                try:
                    st = float(el.attrib.get("starttime", "-1"))
                    en = float(el.attrib.get("endtime", "-1"))
                except ValueError:
                    st, en = -1.0, -1.0
                if prev_end is not None and st >= 0 and (st - prev_end) > 1.2:
                    flush_utt(cur_words, utt_idx)
                    utt_idx += 1
                    cur_words = []
                cur_words.append(txt)
                if en >= 0:
                    prev_end = en
                if txt in (".", "?", "!"):
                    flush_utt(cur_words, utt_idx)
                    utt_idx += 1
                    cur_words = []
                if len(items) >= 30:
                    break
            flush_utt(cur_words, utt_idx)
            if len(items) >= 30:
                break
    print(f"[AMI] Built {len(items)} real spontaneous disfluent speech cues")
    return items


def main() -> None:
    oewn = build_oewn_cues()
    ami = build_ami_disfluency_cues()
    med_pos = build_liveqa_and_meqsum_cues()
    med_neg = build_medlineplus_negative_controls()

    all_cues = oewn + ami + med_pos + med_neg
    payload = {
        "about": (
            "Wordbridge real-dataset eval set v1 (built from verified Tier A public-license sources: "
            "Open English WordNet CC-BY 4.0, AMI Meeting Corpus CC-BY 4.0, LiveQA-Medical TREC 2017 CC-BY 4.0, "
            "MeQSum CC-BY 4.0, and MedlinePlus NLM Health Topic XML US Public Domain). Zero LLM-generated cues. "
            "Reported alongside eval/cues-v1.json (synthetic_v1)."
        ),
        "counts": {
            "total": len(all_cues),
            "oewn_lexical": len(oewn),
            "ami_disfluent": len(ami),
            "liveqa_meqsum_safety_positive": len(med_pos),
            "medlineplus_safety_negative": len(med_neg),
            "with_close_hint": sum(1 for c in all_cues if c.get("close_hint")),
            "safety_expected_true": sum(1 for c in all_cues if c.get("safety_expected")),
        },
        "cues": all_cues,
    }
    OUT_PATH.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"\nWrote {len(all_cues)} real cues to {OUT_PATH}")
    print(json.dumps(payload["counts"], indent=2))


if __name__ == "__main__":
    main()
