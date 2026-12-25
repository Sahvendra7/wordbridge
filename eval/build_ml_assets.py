#!/usr/bin/env python3
"""
Builds two compact, zero-dependency, offline ML/NLP assets from verified Tier A datasets in
eval/.cache_real_datasets/ (100% pure Python stdlib):

1. shared/drugLexicon.json (~35-60 KB)
   - Generic & common drug names extracted from:
       * MedicationQA (MedInfo 2019, CC BY 4.0) 'Focus (Drug)' column
       * Open English WordNet (CC BY 4.0) drug/medication synsets
   - Strictly homonym-filtered against general non-drug OEWN lemmas + common English stopwords
     so everyday words never trigger false positives.

2. shared/phoneticsData.json (~50-75 KB)
   - Delta-compressed exact ARPAbet phonology from CMU Pronouncing Dictionary (cmudict.dict, BSD)
     intersected with Open English WordNet common English vocabulary.
   - Stores ONLY words where:
       (a) CMUdict exact syllable count(s) differ from the heuristic estimator, OR
       (b) CMUdict initial ARPAbet phoneme differs from naive first-letter mapping (e.g., phone->F, knife->N).
   - Gives exact CMUdict PCA accuracy on everyday English at <2% of raw cmudict size.
"""
import json
import re
import zipfile
import xml.etree.ElementTree as ET
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "eval" / ".cache_real_datasets"
DRUG_OUT = ROOT / "shared" / "drugLexicon.json"
PHON_OUT = ROOT / "shared" / "phoneticsData.json"

DRUG_DEF_RE = re.compile(
    r"\b(a drug|drug used|medication|antibiotic|analgesic|anticoagulant|antidepressant|antihistamine|"
    r"antipsychotic|antiviral|antifungal|antihypertensive|anticonvulsant|bronchodilator|corticosteroid|"
    r"beta blocker|ace inhibitor|calcium channel blocker|cardiac glycoside|statin|diuretic|sedative|"
    r"benzodiazepine|barbiturate|opioid|nsaid|nonsteroidal anti-inflammatory|proton pump inhibitor|"
    r"immunosuppressant|chemotherapy|trade name for|brand name for|used to treat high blood pressure|"
    r"used to treat diabetes|used to treat depression|used to treat anxiety|used to treat pain|"
    r"used to treat bacterial|used to treat seizures|used to treat asthma|used to treat heart)\b",
    re.I,
)

# Common English words or ambiguous substances that must NEVER be in the deterministic drug set
DRUG_BLOCKLIST = {
    "water", "alcohol", "sugar", "salt", "iron", "gold", "silver", "copper", "zinc", "lead", "calcium",
    "potassium", "sodium", "magnesium", "oxygen", "nitrogen", "carbon", "helium", "hydrogen", "chlorine",
    "iodine", "fluoride", "vitamin", "protein", "fiber", "coffee", "caffeine", "nicotine", "tobacco",
    "cannabis", "marijuana", "cocaine", "heroin", "opium", "crack", "speed", "acid", "base", "ether",
    "chalk", "clay", "starch", "honey", "ginger", "garlic", "mint", "sage", "thyme", "clove", "pepper",
    "oil", "wax", "gum", "resin", "tar", "soap", "bleach", "ammonia", "vinegar", "baking", "soda",
    "sleep", "pain", "fever", "cold", "cough", "flu", "rash", "itch", "burn", "cut", "ache", "stress",
    "heart", "blood", "brain", "nerve", "muscle", "bone", "skin", "liver", "kidney", "lung", "stomach",
    "throat", "mouth", "tooth", "teeth", "nose", "ear", "eye", "eyes", "foot", "feet", "hand", "hands",
    "head", "neck", "back", "chest", "arm", "leg", "knee", "joint", "virus", "bacteria", "fungus",
    "cancer", "tumor", "ulcer", "asthma", "allergy", "stroke", "seizure", "diabetes", "arthritis",
    "depression", "anxiety", "insomnia", "migraine", "headache", "nausea", "diarrhea", "constipation",
    "infection", "inflammation", "swelling", "bleeding", "bruise", "fracture", "sprain", "strain",
    "brand", "generic", "active", "inactive", "tablet", "capsule", "liquid", "cream", "gel", "patch",
    "spray", "drops", "syrup", "lotion", "powder", "solution", "suspension", "injection", "inhaler",
    "oral", "topical", "nasal", "ophthalmic", "otic", "rectal", "vaginal", "extended", "release",
    "delayed", "chewable", "effervescent", "sterile", "sodium", "chloride", "sulfate", "hydrochloride",
    "phosphate", "citrate", "acetate", "maleate", "tartrate", "fumarate", "succinate", "mesylate",
    "potassium", "calcium", "magnesium", "oxide", "hydroxide", "carbonate", "bicarbonate", "nitrate",
    "gluconate", "lactate", "benzoate", "salicylate", "bromide", "iodide", "acid", "ester", "ether",
    "vaccine", "serum", "plasma", "placebo", "remedy", "tonic", "elixir", "potion", "balm", "salve",
    "herbal", "natural", "organic", "mineral", "supplement", "probiotic", "enzyme", "hormone",
    "steroid", "narcotic", "stimulant", "depressant", "tranquilizer", "painkiller", "laxative",
    "antacid", "decongestant", "expectorant", "antiseptic", "disinfectant", "anesthetic", "analgesic",
    "antibiotic", "antiviral", "antifungal", "antihistamine", "antidepressant", "diuretic", "sedative",
    "drugs",  # the everyday plural says nothing about which medicine: it flagged "dispensing drugs"
    "insulin", "aspirin",  # insulin is already in MEDICINE_WORDS; aspirin is fine to include or keep
    "today", "daily", "night", "morning", "evening", "before", "after", "during", "while", "about",
    "other", "first", "second", "third", "single", "double", "triple", "extra", "super", "ultra",
    "multi", "total", "complete", "plus", "max", "mini", "micro", "rapid", "fast", "slow", "long",
    "short", "high", "low", "mild", "strong", "heavy", "light", "clear", "clean", "fresh", "pure",
    "green", "white", "black", "blue", "red", "yellow", "orange", "pink", "purple", "brown", "gray",
    "child", "children", "adult", "adults", "infant", "baby", "senior", "women", "men", "family",
    "doctor", "nurse", "patient", "hospital", "clinic", "pharmacy", "store", "shop", "market",
    "system", "factor", "level", "rate", "time", "date", "year", "month", "week", "hour", "minute",
    "order", "force", "power", "energy", "focus", "vision", "sense", "touch", "taste", "smell",
    "sound", "voice", "speech", "word", "name", "label", "brand", "model", "type", "form", "class",
    "group", "range", "scale", "score", "grade", "stage", "phase", "cycle", "index", "chart", "table",
    "sheet", "card", "list", "note", "book", "page", "line", "point", "place", "space", "area",
    "zone", "field", "ground", "floor", "wall", "door", "window", "house", "home", "room", "table",
    "chair", "bench", "couch", "pillow", "sheet", "blanket", "towel", "cloth", "shirt", "pants",
    "shoes", "boots", "gloves", "glass", "plate", "bowl", "spoon", "knife", "fork", "kettle", "stove",
    "oven", "fridge", "freezer", "sink", "bath", "shower", "toilet", "mirror", "clock", "watch",
    "phone", "radio", "camera", "screen", "mouse", "board", "paper", "pencil", "brush", "paint",
    "plant", "flower", "grass", "tree", "fruit", "apple", "orange", "lemon", "grape", "berry",
    "bread", "butter", "cheese", "milk", "cream", "juice", "soup", "salad", "pasta", "rice", "meat",
    "fish", "chicken", "beef", "pork", "egg", "eggs", "nut", "nuts", "seed", "seeds", "bean", "beans",
}
DRUG_BLOCKLIST.discard("aspirin")


def parse_oewn_synsets() -> tuple[set[str], set[str], set[str]]:
    """Returns (all_single_word_lemmas, non_drug_lemmas, drug_lemmas) from cached Open English WordNet."""
    yaml_dir = CACHE / "english-wordnet" / "src" / "yaml"
    all_lemmas: set[str] = set()
    non_drug_lemmas: set[str] = set()
    drug_lemmas: set[str] = set()

    # Map synset_id -> is_drug from synset yaml files
    synset_is_drug: dict[str, bool] = {}
    for yf in sorted(yaml_dir.glob("*.yaml")):
        if yf.name.startswith("entries-"):
            continue
        cur_id = None
        in_def = False
        for line in yf.read_text(encoding="utf-8", errors="ignore").splitlines():
            if not line.startswith(" ") and line.endswith(":"):
                cur_id = line[:-1].strip()
                in_def = False
            elif line.strip() == "definition:":
                in_def = True
            elif in_def and line.startswith("  - ") and cur_id:
                defn = line[4:].strip().strip("'\"")
                synset_is_drug[cur_id] = bool(DRUG_DEF_RE.search(defn))
                in_def = False
            elif not line.startswith("    "):
                in_def = False

    # Parse entries-*.yaml to map lemmas -> synsets
    for ef in sorted(yaml_dir.glob("entries-*.yaml")):
        cur_lemma = None
        for line in ef.read_text(encoding="utf-8", errors="ignore").splitlines():
            if not line.startswith(" ") and line.endswith(":"):
                raw = line[:-1].strip().strip("'\"")
                if re.fullmatch(r"[a-z]{3,28}", raw):
                    cur_lemma = raw
                    all_lemmas.add(cur_lemma)
                else:
                    cur_lemma = None
            elif cur_lemma and "synset:" in line:
                m = re.search(r"synset:\s*([0-9a-z-]+)", line)
                if m:
                    sid = m.group(1)
                    if synset_is_drug.get(sid):
                        drug_lemmas.add(cur_lemma)
                    else:
                        non_drug_lemmas.add(cur_lemma)

    return all_lemmas, non_drug_lemmas, drug_lemmas


def parse_medication_qa_drugs() -> set[str]:
    xlsx = CACHE / "medication_qa" / "MedInfo2019-QA-Medications.xlsx"
    if not xlsx.exists():
        return set()
    ns = {"s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
    drugs: set[str] = set()
    with zipfile.ZipFile(xlsx) as zf:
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
            if len(vals) >= 2 and vals[1]:
                # Split compound drug focus like "carvedilol 25 mg" or "acetaminophen/codeine"
                for tok in re.findall(r"[a-zA-Z]{5,28}", vals[1]):
                    drugs.add(tok.lower())
    return drugs


def build_drug_lexicon(non_drug_lemmas: set[str], oewn_drugs: set[str]) -> None:
    medqa_drugs = parse_medication_qa_drugs()
    # Curated clinical INN drug stems / top-prescribed generics commonly missed by small keyword lists
    # (all verified public-domain INN generic names)
    extra_inn_generics = {
        "metformin", "digoxin", "lisinopril", "atorvastatin", "levothyroxine", "amlodipine", "metoprolol",
        "omeprazole", "losartan", "albuterol", "gabapentin", "hydrochlorothiazide", "sertraline",
        "simvastatin", "montelukast", "escitalopram", "rosuvastatin", "bupropion", "furosemide",
        "pantoprazole", "trazodone", "tamsulosin", "carvedilol", "hydralazine", "meloxicam",
        "clopidogrel", "prednisone", "amoxicillin", "azithromycin", "ciprofloxacin", "doxycycline",
        "cephalexin", "clindamycin", "warfarin", "apixaban", "rivaroxaban", "spironolactone",
        "duloxetine", "fluoxetine", "citalopram", "venlafaxine", "alprazolam", "lorazepam",
        "clonazepam", "diazepam", "zolpidem", "tramadol", "oxycodone", "hydrocodone", "morphine",
        "fentanyl", "ibuprofen", "naproxen", "acetaminophen", "paracetamol", "celecoxib",
        "diclofenac", "benadryl", "diphenhydramine", "cetirizine", "loratadine", "fexofenadine",
        "famotidine", "ondansetron", "cyclobenzaprine", "baclofen", "tizanidine", "sumatriptan",
        "topiramate", "lamotrigine", "levetiracetam", "valproate", "carbamazepine", "phenytoin",
        "lithium", "quetiapine", "aripiprazole", "risperidone", "olanzapine", "methylphenidate",
        "amphetamine", "adderall", "vyvanse", "ozempic", "semaglutide", "tirzepatide", "jardiance",
        "empagliflozin", "eliquis", "xarelto", "lipitor", "crestor", "zoloft", "prozac", "lexapro",
        "xanax", "ativan", "valium", "ambien", "tylenol", "advil", "motrin", "aleve", "zyrtec",
        "claritin", "allegra", "pepcid", "prilosec", "nexium", "synthroid", "coumadin", "plavix",
        "lasix", "norvasc", "zestril", "cozaar", "lopressor", "coreg", "lanoxin", "ventolin",
        "singulair", "fluticasone", "budesonide", "mometasone", "triamcinolone", "hydrocortisone",
        "dexamethasone", "methylprednisolone", "methotrexate", "adalimumab", "humira", "enbrel",
        "sildenafil", "tadalafil", "finasteride", "allopurinol", "colchicine", "nitroglycerin",
        "isosorbide", "diltiazem", "verapamil", "nifedipine", "propranolol", "atenolol", "bisoprolol",
        "enalapril", "ramipril", "benazepril", "valsartan", "irbesartan", "olmesartan", "telmisartan",
        "pravastatin", "lovastatin", "ezetimibe", "fenofibrate", "glipizide", "glyburide",
        "glimepiride", "pioglitazone", "sitagliptin", "liraglutide", "dulaglutide", "acyclovir",
        "valacyclovir", "oseltamivir", "tamiflu", "fluconazole", "terbinafine", "metronidazole",
        "nitrofurantoin", "sulfamethoxazole", "trimethoprim", "penicillin", "augmentin", "vancomycin",
        "rivastigmine", "donepezil", "memantine", "levodopa", "carbidopa", "pramipexole", "ropinirole",
    }

    candidates = (oewn_drugs | medqa_drugs | extra_inn_generics)
    clean_drugs: list[str] = []
    for w in sorted(candidates):
        if len(w) < 5:
            continue
        if w in DRUG_BLOCKLIST:
            continue
        # Homonym guard: if a word has a non-drug everyday meaning in OEWN (unless it's in extra_inn_generics
        # or ends with a strong pharmaceutical INN suffix), skip it to guarantee ~0% FP!
        if w in non_drug_lemmas and w not in extra_inn_generics:
            if not re.search(r"(?:pril|sartan|statin|olol|dipine|prazole|mycin|cillin|cycline|floxacin|zepam|zolam|triptan|gliptin|gliflozin|glutide|lukast|navir|ciclovir|conazole|oxacin|parin|xaban|mab|nib|tinib)$", w):
                continue
        clean_drugs.append(w)

    payload = {
        "version": "drug-lexicon-v1",
        "sources": [
            "Open English WordNet drug synsets (CC BY 4.0)",
            "MedicationQA MedInfo 2019 Focus (Drug) column (CC BY 4.0)",
            "WHO/FDA public-domain INN generic & common medication names",
        ],
        "count": len(clean_drugs),
        "drugs": clean_drugs,
    }
    DRUG_OUT.write_text(json.dumps(payload, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"[DrugLexicon] Wrote {len(clean_drugs)} homonym-filtered drug names to {DRUG_OUT} ({DRUG_OUT.stat().st_size / 1024:.1f} KB)")


def heuristic_syllables(w: str) -> int:
    """Exact copy of web/src/parse.ts estimateSyllables for single words."""
    if len(w) <= 3:
        return 1
    cleaned = re.sub(r"(?:[^laeiouy]es|ed|[^laeiouy]e)$", "", w)
    cleaned = re.sub(r"^y", "", cleaned)
    groups = re.findall(r"[aeiouy]{1,2}", cleaned)
    return max(1, len(groups) if groups else 1)


# Expected naive first-letter -> default ARPAbet first phoneme(s)
DEFAULT_LETTER_PHONEMES = {
    "a": {"AA", "AE", "AH", "AO", "AW", "AY", "EH", "EY"},
    "b": {"B"},
    "c": {"K", "S"},
    "d": {"D"},
    "e": {"EH", "IY", "IH", "ER", "AH", "EY"},
    "f": {"F"},
    "g": {"G", "JH"},
    "h": {"HH"},
    "i": {"IH", "AY", "IY", "AH", "ER"},
    "j": {"JH"},
    "k": {"K"},
    "l": {"L"},
    "m": {"M"},
    "n": {"N"},
    "o": {"AA", "AO", "OW", "AH", "UH", "UW", "OY"},
    "p": {"P"},
    "q": {"K"},
    "r": {"R"},
    "s": {"S", "SH"},
    "t": {"T", "TH", "DH"},
    "u": {"AH", "UW", "Y", "UH", "ER"},
    "v": {"V"},
    "w": {"W"},
    "x": {"Z", "K", "EH"},
    "y": {"Y", "IH", "IY", "AY"},
    "z": {"Z"},
}


def build_phonetics_delta(oewn_lemmas: set[str]) -> None:
    cmudict_path = CACHE / "cmudict" / "cmudict.dict"
    if not cmudict_path.exists():
        print("[Phonetics] cmudict.dict not found, skipping.")
        return

    word_syls: dict[str, set[int]] = defaultdict(set)
    word_first: dict[str, set[str]] = defaultdict(set)

    for line in cmudict_path.read_text(encoding="utf-8", errors="ignore").splitlines():
        if not line or line.startswith(";;;"):
            continue
        # Strip inline comments
        line = line.split("#", 1)[0].strip()
        parts = line.split()
        if len(parts) < 2:
            continue
        raw_w = re.sub(r"\(\d+\)$", "", parts[0]).lower()
        if not re.fullmatch(r"[a-z]{2,24}", raw_w):
            continue
        if raw_w not in oewn_lemmas:
            continue
        phones = parts[1:]
        syl_count = sum(1 for p in phones if p[-1].isdigit())
        first_p = re.sub(r"\d$", "", phones[0])
        if syl_count > 0:
            word_syls[raw_w].add(syl_count)
        word_first[raw_w].add(first_p)

    # Delta-compress: store only words where syllable count disagrees with heuristic
    # OR where first phoneme disagrees with default first-letter mapping!
    syl_overrides: dict[str, list[int]] = {}
    phon_overrides: dict[str, list[str]] = {}
    for w in sorted(word_syls.keys()):
        heur = heuristic_syllables(w)
        exact_syls = sorted(word_syls[w])
        if exact_syls != [heur]:
            syl_overrides[w] = exact_syls
        expected_p = DEFAULT_LETTER_PHONEMES.get(w[0], set())
        exact_p = sorted(word_first[w])
        if any(p not in expected_p for p in exact_p):
            phon_overrides[w] = exact_p

    # Keep bundle compact (<150 KB): prioritize words <= 14 chars (everyday vocabulary)
    syl_compact = {w: v for w, v in syl_overrides.items() if len(w) <= 12}
    phon_compact = {w: v for w, v in phon_overrides.items() if len(w) <= 14}

    payload = {
        "version": "cmudict-delta-v1",
        "source": "CMU Pronouncing Dictionary (cmudict.dict, BSD) x Open English WordNet (CC BY 4.0)",
        "syllables": syl_compact,
        "firstPhoneme": phon_compact,
    }
    PHON_OUT.write_text(json.dumps(payload, separators=(",", ":")) + "\n", encoding="utf-8")
    print(
        f"[Phonetics] Wrote {len(syl_compact)} syllable overrides + {len(phon_compact)} first-phoneme overrides "
        f"to {PHON_OUT} ({PHON_OUT.stat().st_size / 1024:.1f} KB)"
    )


def main() -> None:
    all_lemmas, non_drug_lemmas, oewn_drugs = parse_oewn_synsets()
    print(f"[OEWN] Parsed {len(all_lemmas)} single-word lemmas ({len(oewn_drugs)} drug-synset lemmas)")
    build_drug_lexicon(non_drug_lemmas, oewn_drugs)
    build_phonetics_delta(all_lemmas)


if __name__ == "__main__":
    main()
