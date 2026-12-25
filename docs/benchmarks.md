# Benchmarks

Every number here comes from a file in [`eval/results/`](../eval/results). None of it is a clinical result: nobody with aphasia took part.

- **Synthetic cues** were written by the team or invented by models. **Real cues** (the 152 below) come from public recordings and texts, not from people using Wordbridge.
- "Top-5" means the right word was one of the five shown.
- The 40-cue runs are from 28 to 30 November 2026. The prompt has not changed since. The code that reads the model's answer has, so a new run may differ.

Re-run the two safety checks. They need no key and call no model:

```bash
cd web && npm ci && cd ..
node --experimental-strip-types --no-warnings web/scripts/eval-real.ts --safety-only --check --out=/tmp/real.json
node --experimental-strip-types --no-warnings web/scripts/eval-safety-languages.ts eval/cues-safety-languages-v2.json /tmp/languages.json --check
```

## Finding the word: 40 English cues

**40-cue synthetic benchmark** ([`eval/cues-v1.json`](../eval/cues-v1.json), raw committed runs in [`eval/results/`](../eval/results)):

| Platform & Path | Top-5 | Median Latency | Provenance (from Firebase SDK) | Raw Results |
|---|---|---|---|---|
| **Web, on-device:** Chrome Gemini Nano (`ONLY_ON_DEVICE`) | **36/40 (90.0%)** | 0.86 s | `on_device` 40/40 | [web-device-2026-11-30](../eval/results/web-device-2026-11-30.json) |
| **Web, device then Cloud help on a miss** | **38/40 (95.0%)** | 0.86 s | `on_device` 37, `in_cloud` 3 | [web-escalate-2026-11-30](../eval/results/web-escalate-2026-11-30.json) |
| Web, cloud only (`gemini-3.5-flash-lite`) | 39/40 (97.5%) | 1.85 s | `in_cloud` 40/40 | [cloud-2026-11-28](../eval/results/cloud-2026-11-28.json) |
| **iOS Simulator, device then Cloud help on a miss** | **40/40 (100%)** | 0.68 s | on-device 30, Gemini 10 | [ios-sim-escalate](../eval/results/ios-sim-escalate-2026-11-30.json) |
| **iOS Simulator, on-device:** Apple Foundation Models | **30/40 (75.0%)** | 0.55 s | `apple-foundation-models…` 40/40 | [ios-sim-device](../eval/results/ios-sim-device-2026-11-29.json) |
| **Physical iPad** (10th gen, no Apple Intelligence), cloud | 38/40 (95.0%) | 1.58 s | Gemini 40/40 | [ios-ipad-cloud](../eval/results/ios-ipad-cloud-2026-11-29.json) |

## Other languages: 74 cues

**Other languages, Cloud help** ([`eval/cues-languages-v1.json`](../eval/cues-languages-v1.json), [results](../eval/results/languages-v1-2026-12-24.json)): the right word was in the top five for **67 of 74** cues: Spanish 20/21, Hindi 15/17, Arabic 14/15, Japanese 10/13, Chinese 8/8. In 4 of the 7 misses the word was right but in another script, such as "chemist" for केमिस्ट. The cues are the English ones above, machine-translated with [Adaption](https://adaptionlabs.ai) and not checked by native speakers. We used the translated cues shown on its 100-row preview, and left out 5 that gave the answer away or weren't translated. Accepted answers were fixed before the run. These are small samples, and the on-device models were not tested in these languages. We use Adaption to build tests and synthetic training data. The app never contacts it.

## Six models: 372 cues each

**Six models on the same cues** ([`eval/cues-languages-v2.json`](../eval/cues-languages-v2.json), [results](../eval/results/languages-models-2026-12-25.json)): we ran the app's prompt and answer parser on 186 cues in Spanish, Hindi, Arabic, Japanese and Chinese, each in two versions: translated, and localized for Mexico, India, Egypt, Japan and China. The app uses the first model. Adaption hosted the other five, which are open-weight.

| Model | Top-5, translated | Top-5, localized | Top-1, localized | Median time, localized |
|---|---|---|---|---|
| **`gemini-3.5-flash-lite`** (Cloud help) | 180/186 | **181/186** | 171/186 | 1.5 s |
| `qwen4-35b-a3b` | 175/186 | 180/186 | 167/186 | 2.7 s |
| `gemma-4-31b-it` | 180/186 | 177/186 | 165/186 | 1.6 s |
| `qwen-SEA-LION-v5-397b-a17b-plus` | 169/186 | 174/186 | 170/186 | 9.9 s |
| `gemma-4-26b-a4b-it` | 175/186 | 173/186 | 158/186 | 1.5 s |
| `nemotron-SEA-LION-v4.8-120b-a12b` | 171/186 | 170/186 | 159/186 | 4.6 s |

The top three are too close to call, so we kept Gemini. Localizing did not clearly help: three models scored higher and three lower. Many of the SEA-LION misses were answers in Latin letters, such as "pharmacy" for a Hindi cue, which count as misses because the person needs the word in their own script. Nemotron did not finish 3 answers, which also count as misses. These are synthetic cues, not checked by native speakers. We fixed the accepted answers before these runs, but after seeing the misses in the smaller test above, so the two tests can't be compared directly. Times were measured from one computer in India, with default settings, and the services differ.

## A second try: 42 misses

**When the first five words are wrong** ([`eval/cues-recovery-v1.json`](../eval/cues-recovery-v1.json), [results](../eval/results/multiturn-recovery-2026-12-25.json)): we took the cues above that three of the models missed and tried a second time. Adding one new detail found the word in **28 of 42** cases, against 12 of 42 when the person only says none of them is right.

| Model | Missed at first | Found after "not it" only | Found after one new detail |
|---|---|---|---|
| `gemini-3.5-flash-lite` | 11 | 3 | 7 |
| `gemma-4-31b-it` | 14 | 5 | 11 |
| `qwen4-35b-a3b` | 17 | 4 | 10 |

These are very small samples, and each model has its own list of misses, so the rows do not rank the models. Another model, `deepseek-v4.1-flash-1017`, wrote the new details. It knew the answer, so real second tries may help less. We left out one miss because its new detail gave the answer away. Nobody with aphasia took part.

## Training set and its Adaption grade

**A training set for word finding** (`eval/train-words-multilingual-v1.json`, [grade](../eval/results/adaption-dataset-eval-2026-12-25.json)): we made 4,624 synthetic descriptions, each with five answers, in the six languages. Rows close to a test cue or using a test word were removed. Adaption then rewrote the answers. Its headline grade went from C to B (5.0 to 8.5 out of 10, 70% better), but we do not rely on that. The detail in the same report, from a sample of 100 rows, puts the starting score at 8.4 (grade B) and the overall gain at 0.36%: the answers scored 7.9 before and 8.86 after, and the prompts 8.95 and 8.05. This is an automatic grade of the data, not a measure of how well the app finds words. The rewritten answers also brought test words back into 265 rows, so only our original answers are fit for training. The app does not use this set.

## Safety check v1: 152 real cues

**Safety check on 152 real cues** ([`eval/cues-real-v1.json`](../eval/cues-real-v1.json), [results](../eval/results/real-v1-2026-12-25.json)): it caught all 35 medicine/emergency cues and raised 2 false alarms in the other 117. The word lists were improved after looking at a miss in this same set, so expect lower recall on new text. The next test shows how much lower.

## Safety check v2: six languages

**Safety check in six languages, fresh synthetic cues** ([`eval/cues-safety-languages-v2.json`](../eval/cues-safety-languages-v2.json), [results](../eval/results/safety-languages-v2-ml-v4-2026-12-25.json)): **it still misses many risky descriptions: almost half here, and 61% on the blind test below.**

| | English | Hindi | Spanish | Arabic | Japanese | Chinese | All |
|---|---|---|---|---|---|---|---|
| Risky cues caught, old word lists | 18/55 | 18/55 | 15/55 | 9/55 | 17/53 | 17/55 | 94/328 (29%) |
| Risky cues caught, expanded lists | 21/55 | 21/55 | 22/55 | 22/55 | 25/53 | 26/55 | **137/328 (42%)** |
| Risky cues caught, with `safety-ml-v4` | 30/55 | 29/55 | 22/55 | 25/55 | 34/53 | 31/55 | **171/328 (52%)** |
| False alarms on everyday cues, all three | 0/26 | 0/26 | 0/26 | 0/26 | 0/25 | 0/26 | 0/155 |

The word lists catch named things ("inhaler", "chest pain"). `safety-ml-v4`, a small model that runs on the device, adds some descriptions that never name the thing. We trained it on 19,000 synthetic descriptions written by open models, with every row equal or close to a test cue removed. Its settings were chosen by cross-validation, not on this table. Still, whoever chose the training topics had already seen some of this set, so expect a lower score on new cues. A first set of 77 cues ([`cues-safety-languages-v1.json`](../eval/cues-safety-languages-v1.json)) showed the gaps, and we expanded the lists after reading its misses. The table uses a second set. It was new to the word lists when they were fixed; it was no longer new when `safety-ml-v4` was trained. Adaption invented the cues in English and translated them. We removed near-copies and symptoms it had labelled everyday, and kept every other cue it labelled risky. The labels were not checked by a clinician, and the translations and new words were not checked by native speakers. This is not a clinical test. **No safety note does not mean something is safe.**

## Safety check v3: blind test

**Blind test of `safety-ml-v4`** ([`eval/cues-safety-languages-v3.json`](../eval/cues-safety-languages-v3.json), [results](../eval/results/safety-languages-v3-mlv4-2026-12-25.json)): nobody opened this third set until the model was frozen, so these are the numbers to trust.

| | English | Hindi | Spanish | Arabic | Japanese | Chinese | All |
|---|---|---|---|---|---|---|---|
| Risky cues caught, same app without `safety-ml-v4` | 15/59 | 16/72 | 15/69 | 14/72 | 15/72 | 18/72 | 93/416 (22%) |
| Risky cues caught, with `safety-ml-v4` | 30/59 | 26/72 | 26/69 | 22/72 | 28/72 | 30/72 | 162/416 (39%) |
| False alarms on everyday cues, with `safety-ml-v4` | 0/10 | 0/11 | 0/11 | 0/11 | 0/11 | 0/11 | 0/65 |

The cues came from the same generator as the set above, so they are new but similar in style, and they are not real speech. There are only 65 everyday cues, so the true false-alarm rate could still be up to about 5%. We fixed which cues to leave out (unclear labels and near-copies) before scoring, and dropped 21 that were close to a training row. The first scoring removed the wrong cues, because the translation came back in a different order. It gave 189/431 caught and 4/72 false alarms, all four on two cues already ruled out as unclear. We then matched the choices by text. The model did not change.

In the linked v3 file, `total` and `byLanguage` match this table. `total_before_leak_filter` keeps the count with those 21 cues still in (174/436 caught, 0/66 false alarms).
