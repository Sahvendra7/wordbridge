"""Builds eval/cues-languages-v2.json: the 40 synthetic cues in five languages, translated and localized by Adaption.

  python3 eval/adaption_data.py download translated.csv && python3 eval/adaption_data.py localize localized.csv
  python3 eval/build_cues_languages_v2.py translated.csv localized.csv

One accepted-answer list per word and language, used for both versions. The lists were written before any model was run
on the new cues, but after the 74-cue v1 run, whose misses had been seen. Two rules come from that run: Japanese answers
count in kana as well as kanji, and Hindi answers must be in Devanagari.
"""
import csv, json, sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).parent
MORE = {
 "hi": """1 चाकू,छुरी,छुरा|2 अस्पताल,हॉस्पिटल,क्लिनिक|3 प्रेशर कुकर,कुकर|4 दामाद,जमाई|5 -|6 -|7 टूथपेस्ट,मंजन,पेस्ट|8 प्लंबर,नलसाज़,नलसाज|9 कोहनी,कुहनी|10 -
11 थर्मामीटर|12 पेंसिल|13 -|14 बीपी मॉनिटर,बीपी मशीन,ब्लड प्रेशर मॉनिटर,ब्लड प्रेशर मशीन,रक्तचाप मापी,रक्तचाप मॉनिटर,स्फिग्मोमैनोमीटर|15 -|16 -|17 -|18 -|19 बल्ब,लाइट बल्ब,लाइट|20 -
21 छाता,छतरी|22 -|23 चमगादड़|24 कीबोर्ड,की-बोर्ड|25 -|26 फ़ोन,फोन,मोबाइल,मोबाइल फोन,टेलीफोन|27 -|28 टायर,पहिया|29 दादाजी,दादा,दादा जी|30 स्नान,नहाना,नहाने,शावर
31 अखबार,अख़बार,समाचार पत्र,समाचारपत्र,न्यूज़पेपर|32 -|33 बिजली की कड़क|34 तलना,तलने,फ्राई,फ्राई करना,तलें|35 -|36 -|37 अकेलापन,अकेला,तन्हाई,याद,उदासी,तनहाई|38 किराया,भाड़ा,रेंट|39 कुत्ता,कुत्ते|40 अलार्म,अलार्म घड़ी""",
 "es": """1 cuchillo|2 -|3 olla de presión|4 yerno|5 pastilla,comprimido,tableta,aspirina,paracetamol,ibuprofeno,medicina,medicamento,analgésico|6 -|7 pasta de dientes,pasta dental,dentífrico,crema dental|8 -|9 codo|10 -
11 -|12 -|13 roti,tortilla,chapati,tortillas|14 monitor de presión arterial,tensiómetro,baumanómetro,esfigmomanómetro,medidor de presión,monitor de presión|15 -|16 bastón,andadera,andador|17 -|18 -|19 bombilla,foco,bombillo,lámpara|20 -
21 paraguas,sombrilla|22 -|23 -|24 -|25 -|26 teléfono,celular,móvil,teléfono móvil,teléfono celular|27 chile,chile verde,ají,jalapeño,serrano,chile serrano,guindilla|28 -|29 -|30 -
31 -|32 inyección,vacuna|33 trueno|34 freír,frito,fritar|35 -|36 dormir,sueño|37 soledad|38 alquiler,renta|39 perro|40 -""",
 "ar": """1 سكين,سكينة|2 المستشفى,مستشفى,عيادة|3 طنجرة ضغط,طنجرة الضغط,حلة ضغط,حلة الضغط,قدر ضغط,قدر الضغط|4 جوز بنتي|5 -|6 توك توك,توكتوك,تكتك,ريكشا,عربة ريكشا|7 معجون الأسنان,معجون أسنان,معجون|8 سباك,سبّاك|9 مرفق,الكوع,كوع|10 -
11 مقياس الحرارة,تيرمومتر,ترمومتر,ميزان الحرارة,ميزان حرارة,مقياس حرارة|12 قلم رصاص|13 عيش بلدي,عيش|14 جهاز قياس ضغط الدم,جهاز الضغط,جهاز ضغط,جهاز قياس الضغط,مقياس ضغط الدم|15 -|16 -|17 صيدلية,أجزخانة|18 جهاز الصراف الآلي,ماكينه صراف آلي,صراف آلي,ماكينة الصراف الآلي,ماكينة صراف آلي,صراف,ماكينة ATM,ATM|19 -|20 غلاية,كاتل,كتل,براد,إبريق,غلاية كهربائية
21 -|22 -|23 خفاش,خفّاش,وطواط|24 -|25 قهوة|26 -|27 فلفل حار,فلفل,شطة,فلفل أخضر|28 إطار,كفر,عجلة,عجل,كاوتش,إطار السيارة|29 جد,جدّ,جدو|30 حمام,حمّام,استحمام,دش,الاستحمام
31 جريدة,صحيفة,جرنال,جورنال|32 -|33 -|34 يقلى,تقلي,قلي,يقلي,اقلي,تحمير,القلي|35 اغسل,غسيل,غسل,يغسل,الغسيل|36 النوم,نوم,ينام,نام|37 وحيد,وحشة,وحدة,الوحدة,اشتياق,شوق,حنين,الوحشة|38 -|39 -|40 منبه,منبّه,ساعة منبه,المنبه""",
 "ja": """1 ナイフ,包丁,ほうちょう,パン切り包丁,パン切りナイフ|2 病院,びょういん,クリニック|3 圧力鍋,あつりょくなべ,圧力なべ|4 むすめむこ,ぎりのむすこ|5 錠剤,じょうざい,薬,くすり,鎮痛剤,頭痛薬,痛み止め,解熱剤,ロキソニン,バファリン,アスピリン|6 オートリキシャ,リキシャ,トゥクトゥク,三輪タクシー|7 はみがきこ|8 配管工,はいかんこう,水道屋,水道工事,すいどうや|9 -|10 りもこん
11 たいおんけい|12 鉛筆,えんぴつ,シャーペン,シャープペンシル|13 -|14 血圧計,けつあつけい|15 -|16 杖,つえ,ステッキ|17 薬局,やっきょく,ドラッグストア,薬屋,くすりや|18 ATM,エーティーエム,現金自動預け払い機|19 でんきゅう|20 -
21 傘,かさ|22 鏡,かがみ,ミラー|23 コウモリ,こうもり,蝙蝠|24 -|25 コーヒー,珈琲|26 電話,携帯電話,携帯,ケータイ,スマホ,スマートフォン,けいたい,でんわ|27 唐辛子,とうがらし,青唐辛子,チリ|28 タイヤ|29 そふ,お祖父様,お爺さん|30 入浴,お風呂,風呂,ふろ,シャワー
31 新聞,しんぶん|32 注射,ちゅうしゃ,予防接種,ワクチン|33 雷鳴,雷,かみなり,らいめい|34 揚げる,あげる,炒める,揚げ物,いためる|35 あらう|36 すいみん,おやすみ|37 こどく,ひとりぼっち|38 家賃,やちん|39 犬,いぬ|40 目覚まし,めざまし,アラーム,目覚まし時計""",
 "zh": """1 刀,刀子|2 -|3 高压锅,压力锅|4 女婿|5 药片,药,止痛药,布洛芬,阿司匹林,感冒药,退烧药,止疼药|6 -|7 -|8 水管工,修水管|9 手肘,肘,胳膊肘|10 遥控器,遥控
11 体温计,温度计|12 铅笔|13 烤饼,烙饼,饼|14 血压计,血压仪|15 孔雀|16 -|17 药店,药房|18 自动取款机,ATM,取款机,提款机|19 灯泡,电灯,灯|20 水壶,电水壶,热水壶,烧水壶
21 -|22 镜子|23 蝙蝠|24 键盘|25 咖啡|26 -|27 辣椒,青椒|28 轮胎,车胎|29 祖父,爷爷|30 洗澡,淋浴,沐浴
31 -|32 注射,打针,疫苗|33 -|34 炸,煎,油炸|35 洗,洗衣,洗衣服|36 睡觉,睡眠|37 孤独,寂寞,想念,思念|38 租金,房租|39 -|40 闹铃""",
}

accept = {}
for lang, blob in MORE.items():
    for part in blob.replace("\n", "|").split("|"):
        cue_id, words = part.strip().split(" ", 1)
        accept[(lang, int(cue_id))] = [] if words == "-" else words.split(",")
for c in json.loads((ROOT / "cues-languages-v1.json").read_text())["cues"]:
    accept[(c["lang"], c["id"])] = c["accept"] + accept[(c["lang"], c["id"])]

english = {c["cue"]: c["id"] for c in json.loads((ROOT / "cues-v1.json").read_text())["cues"]}
read = lambda p: list(csv.DictReader(open(p, newline="", encoding="utf-8")))

# The translated file has no join column. Adaption's answers name the word, so match on those, then on v1.
translated, localized = read(sys.argv[1]), read(sys.argv[2])
def word_id(lang, answer):
    ids = [i for (l, i), words in accept.items() if l == lang and words and answer in words]
    return ids[0] if len(ids) == 1 else ANSWER_IDS[(lang, answer)]
ANSWER_IDS = {("hi", "बल्ब"): 19, ("ja", "孤独"): 37, ("hi", "रोटी"): 13, ("es", "periódico"): 31, ("zh", "牙膏"): 7, ("zh", "报纸"): 31}
source = {r["translation_join_id"]: english[r["original_prompt"]] for r in localized if r["target_language_code"] == "original"}

rows = [("translated", r["target_language_code"][:2], None, r["prompt"], r["completion"]) for r in translated if r["target_language_code"] != "original"]
rows += [("localized", r["target_language_code"][:2], source[r["translation_join_id"]], r["original_prompt"], r["original_completion"]) for r in localized if r["target_language_code"] != "original"]
found, left_out = {}, []
for version, lang, cue_id, cue, answer in rows:
    cue_id = cue_id or word_id(lang, answer)
    words = list(dict.fromkeys([answer] + accept[(lang, cue_id)]))
    assert (version, lang, cue_id) not in found, (version, lang, cue_id, answer)
    why = "the cue was not translated" if cue.isascii() and lang != "es" else "the cue already says the answer" if answer.lower() in cue.lower() else None
    found[(version, lang, cue_id)] = {"id": cue_id, "lang": lang, "version": version, "cue": cue, "accept": words}
    if why: left_out.append([version, lang, cue_id, why])
assert len(found) == 400, len(found)
dropped = {(l, i) for _, l, i, _ in left_out}  # a cue unusable in one version is left out of both, so the two can be compared
cues = []
for (version, lang, i), c in found.items():
    if (lang, i) in dropped: continue
    other = found[("localized" if version == "translated" else "translated", lang, i)]
    cues.append({**c, "accept": list(dict.fromkeys(c["accept"] + other["accept"]))})
cues.sort(key=lambda c: (c["version"], c["lang"], c["id"]))
about = ("40 synthetic English cues (cues-v1.json) in five languages, made by Adaption: 'translated' (Expand, 2026-12-24) and 'localized' for India, Mexico, Egypt, Japan "
         "and China (2026-12-25). Both versions share accepted answers, written before any model ran on this file. A cue unusable in one version is left out of both. "
         "Not written or checked by native speakers, and not from people with aphasia.")
(ROOT / "cues-languages-v2.json").write_text(json.dumps({"about": about, "left_out": left_out, "cues": cues}, ensure_ascii=False, indent=1) + "\n")
print(len(cues), Counter((c["version"], c["lang"]) for c in cues)); print(left_out)
