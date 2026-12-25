"""Builds eval/cues-languages-v1.json from the rows shown on Adaption's result page.

Input: a text file with that page's rows (cue, answer, language, code, separated by blank lines).
The accepted answers below were written before any model was run on these cues.
"""
import json, re, sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).parent
# (language, Adaption's translated answer): (id of the English cue in cues-v1.json, other everyday words for it)
A = {
 "hi": {"गोली": (5, "गोलियां,गोलियाँ,टैबलेट,पैरासिटामोल,क्रोसिन,दवा,दवाई,एस्पिरिन,डोलो,पेरासिटामोल"), "पेंसिल": (12, ""), "दामाद": (4, "जमाई"), "मिर्च": (27, "मिर्ची,हरी मिर्च"),
        "कॉफ़ी": (25, "कॉफी"), "एटीएम": (18, "ATM"), "फार्मेसी": (17, "मेडिकल,मेडिकल स्टोर,केमिस्ट,दवाखाना,दवाखाने,फार्मसी,फार्मेसी"), "केतली": (20, "इलेक्ट्रिक केतली,केटल"),
        "धोएं": (35, "धोना,धुलाई,कपड़े धोना,धोओ,धो,लॉन्ड्री,वॉशिंग मशीन"), "गड़गड़ाहट": (33, "बिजली,गरज,बादल गरजना,बादलों की गड़गड़ाहट,तूफान,गर्जना,गरजना"), "मोर": (15, ""),
        "ऑटो-रिक्शा": (6, "ऑटो,ऑटो रिक्शा,रिक्शा,ऑटोरिक्शा"), "नींद": (36, "सोना,सो,आराम"), "रिमोट": (10, "रिमोट कंट्रोल"), "रोटी": (13, "चपाती,फुलका,पराठा"),
        "इंजेक्शन": (32, "सुई,टीका,वैक्सीन,टीकाकरण"), "चलने की छड़ी": (16, "छड़ी,लाठी,बैसाखी,डंडा"), "दर्पण": (22, "आईना,शीशा,आइना")},
 "es": {"pavo real": (15, "pavorreal"), "teclado": (24, ""), "termómetro": (11, ""), "hospital": (2, "clínica"), "alarma": (40, "despertador,reloj despertador"), "neumático": (28, "llanta,rueda,goma,cubierta"),
        "periódico": (31, "diario"), "autorickshaw": (6, "rickshaw,tuk-tuk,tuktuk,tuk tuk,mototaxi,auto-rickshaw,auto rickshaw"), "tetera": (20, "tetera eléctrica,hervidor,pava,pava eléctrica"),
        "solitario": (37, "soledad,solo,sola,nostalgia,añoranza,tristeza,triste,extrañar"), "cajero automático": (18, "cajero"), "espejo": (22, ""), "lavar": (35, "lavado,lavadora,colada,lavar la ropa"),
        "baño": (30, "ducha,bañarse,ducharse,bañera"), "murciélago": (23, ""), "lápiz": (12, ""), "abuelo": (29, ""), "olla a presión": (3, "olla exprés,olla express,olla rápida"),
        "fontanero": (8, "plomero,gasfitero,gásfiter"), "control remoto": (10, "mando,mando a distancia,control"), "café": (25, ""), "farmacia": (17, "botica,droguería")},
 "ar": {"مظلة": (21, "شمسية"), "حقن": (32, "حقنة,إبرة,تطعيم,لقاح"), "مصباح": (19, "لمبة,مصباح كهربائي,ضوء"), "رعد": (33, "برق,عاصفة,عاصفة رعدية"), "رغيف خبز": (13, "خبز,رغيف,شباتي,روتي,تشاباتي,جباتي,شاباتي,باراتا"),
        "كلب": (39, "جرو"), "مرآة": (22, "مراية"), "إيجار": (38, "أجار,أجرة"), "عصا مشي": (16, "عصا,عكاز,عكازة,عصاية"), "لوحة المفاتيح": (24, "لوحة مفاتيح,كيبورد"), "طاووس": (15, ""),
        "هاتف": (26, "جوال,موبايل,محمول,تليفون,تلفون"), "جهاز التحكم عن بُعد": (10, "ريموت,ريموت كنترول,جهاز التحكم,جهاز تحكم,جهاز التحكم عن بعد"), "قرص": (5, "أقراص,بنادول,باراسيتامول,أسبرين,مسكن,حبوب,حبة,دواء"), "صهر": (4, "نسيب,زوج ابنتي,زوج البنت,زوج الابنة")},
 "ja": {"リモコン": (10, ""), "肘": (9, "ひじ,ヒジ"), "祖父": (29, "おじいさん,おじいちゃん,じいちゃん,お祖父"), "睡眠": (36, "寝る,眠る,ねる,ねむる,眠り,寝"), "キーボード": (24, ""), "クジャク": (15, "孔雀,くじゃく"),
        "電気ケトル": (20, "ケトル,やかん,ポット"), "ロティ": (13, "チャパティ,ナン,フラットブレッド"), "体温計": (11, ""), "歯磨き粉": (7, "歯みがき粉,はみがき粉,歯磨き,ハミガキ"), "義理の息子": (4, "婿,むこ,義息,娘婿"), "電球": (19, "照明,ランプ"),
        "洗う": (35, "洗濯,せんたく"), "孤独": (37, "寂しい,さびしい,さみしい")},
 "zh-Hans": {"自动人力车": (6, "三轮车,嘟嘟车,突突车,三轮,电动三轮车"), "狗": (39, "小狗"), "牙膏": (7, ""), "雷声": (33, "打雷,雷,闪电,暴风雨"), "闹钟": (40, ""), "雨伞": (21, "伞"), "手机": (26, "电话"), "报纸": (31, ""), "拐杖": (16, "手杖,拐棍"), "医院": (2, "诊所")},
}
text = Path(sys.argv[1]).read_text()
cells = [c.strip() for c in re.split(r"\n\s*\n", text.split("TARGET LANGUAGE CODE", 1)[1]) if c.strip()]
rows = [cells[i:i + 4] for i in range(0, len(cells) - 3, 4)]
cues, left_out = [], []
for cue, answer, _, code in rows:
    if code == "original": continue
    cue_id, more = A[code][answer]
    accept = [answer] + [w for w in more.split(",") if w]
    if code == "ja" and cue.isascii(): left_out.append([code, answer, "the cue was not translated"]); continue
    if answer in cue: left_out.append([code, answer, "the translated cue already says the answer"]); continue
    cues.append({"id": cue_id, "lang": code[:2], "cue": cue, "accept": accept})
about = ("40 synthetic English cues (cues-v1.json) machine-translated by Adaption Expand on 2026-12-24. Its result page shows 100 of the 240 rows; these are the translated ones among them. "
         "Not written or checked by native speakers, and not from people with aphasia.")
(ROOT / "cues-languages-v1.json").write_text(json.dumps({"about": about, "left_out": left_out, "cues": cues}, ensure_ascii=False, indent=1) + "\n")
print(len(rows), Counter(c["lang"] for c in cues), left_out)
