# Wordbridge

**Private first. Rescued with consent. Built for real conversations.**

Word-finding difficulty (anomia) affects millions of adults after a stroke, brain injury, or neurological condition — turning everyday moments like asking for a kettle, a clinic, or a medicine into frustrating dead ends. Yet what someone struggles to say is deeply personal: names, doctors and family details shouldn't be sent to a cloud API just to find one word.

**Wordbridge** is a privacy-first hybrid AI word-finding aid built with **Firebase AI Logic** for the web, iPhone and iPad, and Android:
- **Web (PWA + Chrome Gemini Nano):** instant on-device guesses, local speech recognition, local `My words` autocomplete, optional local visual cue preprocessing, and an offline-first app shell.
- **iPhone & iPad (native SwiftUI + `WordbridgeCore`):** on-device guesses, sentences and messages via **Apple Foundation Models**, with the same routing, redaction and safety check as the web app, small on-device safety model included.
- **Android (Kotlin + Jetpack Compose):** the same private-first flow through Firebase's experimental hybrid API (Gemini Nano on supported phones, Gemini in the cloud). It runs from source; there is no store release.

All three have the same tools: finding a word, step-by-step clues, sentences, messages, practice, the picture board with a pain check, Talk with me, My words with photos, the communication card, Emergency ID, input in several languages, and locked backups that open on any of the three. They read the same prompt, safety files and picture board, and their tests check the same answers (`shared/tool-vectors.json`).

What differs: `/judge`, the inspector, the local photo hint, Remote Config and the display settings are on the web only. The phone apps follow the phone's own text size and dark mode instead. On Android, sentences need Cloud help.

**Quick links:**
- **Live Demo:** https://wordbridge-hybrid-cxeg.web.app *(append `/judge` or click **Open the demo** on the home screen for the zero-download sandbox that works in any browser)*
- **Demo Video:** https://youtu.be/jO8QKaBDNxY

---

## Try It in 60 Seconds (`/judge` Sandbox & Inspector)

On-device models require a one-time browser download, which shouldn't block evaluating the app. Open **`/judge`** (or click **Open the demo** on the home screen) to test all 5 core capabilities immediately in **Guided Replay** mode (real model output, badged as recorded and read straight from [`eval/results/demo-2026-12-24.json`](eval/results/demo-2026-12-24.json); the examples were chosen to show each feature and are not a benchmark) or switch to **Live Model** mode:

1. **Everyday object (on-device hit):** `"the thing... you cut bread with it, in the kitchen"` → 5 local guesses + first-letter constraint verification (`K`).
2. **Near miss (`"One is close"` stays on-device):** the first five guesses miss *padlock*; marking `lock` as close finds it, still on the device. In 10 recorded runs the first pass missed 7 times, and marking `lock` found the word in 5 of the 6 misses that offered it.
3. **On-device miss → consented cloud rescue:** previews exact payload, requires `"Send this once"`, then rescues from Gemini.
4. **Privacy redaction with `My words`:** strips saved personal names (`Meera`, `Dr. Patel`) to `"…"` before anything leaves the device.
5. **Medicine & emergency safety guardrail:** a safety note set by code whenever a medicine or emergency word appears, whatever the model says.

Every screen includes a collapsible **Under the hood** inspector showing the active route (`ONLY_ON_DEVICE`, `PREFER_ON_DEVICE`, `ONLY_IN_CLOUD`, `MY_WORDS_ONLY`), SDK `inferenceSource` / `modelVersion`, latency, a live **raw vs. redacted payload diff**, and interactive **Cloud-policy & Offline simulation** toggles.

| Home | Found on this device, nothing sent (replay) | Medicine check, set by code (replay) |
|---|---|---|
| ![Home screen with a box to describe the word](screenshots/web-2026-12/home.jpg) | ![Five guesses with knife selected](screenshots/web-2026-12/on-device.jpg) | ![Medicine note above five guesses](screenshots/web-2026-12/medicine-check.jpg) |

| "One is close" looks again on this device (replay) | Exactly what would be sent, with names hidden (replay) | Cloud help finds it after "Send this once" (replay) |
|---|---|---|
| ![Guesses near lock, including padlock](screenshots/web-2026-12/one-is-close.jpg) | ![Preview with two names replaced by dots](screenshots/web-2026-12/preview-before-send.jpg) | ![Cloud guesses starting with crutches](screenshots/web-2026-12/cloud-rescue.jpg) |

| iOS: guesses made on this device (Apple Foundation Models) | iOS: "None of these" shows exactly what would be sent, once | iOS: Cloud help gives five new guesses, "hook" among them |
|---|---|---|
| ![iOS on-device](screenshots/ios/sim-on-device-firebase.png) | ![Ask once sheet](screenshots/ios/sim-ask-once-sheet.png) | ![iOS cloud rescue](screenshots/ios/sim-on-device-miss-cloud-rescue.png) |

The three iOS pictures above are one live run on an iPhone Simulator, in order. The device had already guessed "wall hook"; we turned its words down to show Cloud help. Guesses change from run to run.

| Web: end of a practice session | iOS: home (Simulator) | Android: end of a practice session (emulator) |
|---|---|---|
| ![A bridge of three planks, two amber and one blue, above the words practised](screenshots/web-2026-12/practice-done.jpg) | ![iOS home with a bridge missing its middle plank](screenshots/ios/home.png) | ![A five-plank bridge, four amber and one blue, above the words practised](screenshots/android/practice-done.png) |

| Android: home | Android: the saved name is hidden before anything is sent | Android: a live Cloud help answer (emulator) |
|---|---|---|
| ![Android home screen](screenshots/android/home.png) | ![Preview with the name replaced by dots](screenshots/android/preview.png) | ![Cloud guesses starting with cane](screenshots/android/guesses.png) |

---

## Two tools that came from real cases

We read published cases and studies from several countries and built for what kept coming up. These links are why the tools exist. They are not evidence that Wordbridge itself works.

| Where | What was reported | What we built |
|---|---|---|
| UK, [Big CACTUS trial](https://pubmed.ncbi.nlm.nih.gov/32369007/) | 278 people practised their own chosen words on a computer. Word finding improved by about 16% compared with usual care. Conversation and quality of life did not improve. | **Practise my words** |
| US, [case report](https://www.frontiersin.org/journals/rehabilitation-sciences/articles/10.3389/fresc.2025.1600145/full) | A 75-year-old man used ChatGPT to write. He wrote more, but disliked long, complex answers. One person only. | **Write a message**, at most two short sentences |
| Australia, [Nathan's story](https://www.uts.edu.au/news/2025/07/ai-helps-stroke-survivors-find-their-voice) | AI made his posts so elaborate that friends thought he had been hacked. He now marks them as AI-assisted. | A switch that adds "Written with AI help." |
| US, [design study](https://arxiv.org/html/2504.09435v1) | 11 people with aphasia found AI text too long, too formal, or not what they meant. | Three short choices, and a flag on any number you didn't write |
| South Africa, [caregiver study](https://pubmed.ncbi.nlm.nih.gov/29535917/) | Caregivers of 14 people had not been told what aphasia is. | **Talk with me**, a screen to show the other person |

- **Write a message** turns a few loose words ("meera cake sunday lunch thanks") into three short messages. It runs on the device where it can. With Cloud help, each saved word leaves as `[word1]` and the device puts it back. A message that lost a hidden word, or only repeats your list, is dropped.
- **Practise my words** uses no AI and sends nothing. The clue is your own description of the word. Hints are the number of beats and the first sound, then half the word, and you can hear the first sound. A word you say alone comes back after 1 day, then 3, then longer (SM-2 spacing); a word you miss comes back straight away. You can print a summary for a speech therapist. You can add your own photo to a saved word, and it becomes part of the clue. Photos stay on the device. "Stop here" ends a session at any time.

| Android: picture board | Android: Talk with me |
|---|---|
| <img src="screenshots/android/pictures.png" width="260" alt="Large labelled pictures such as Water, Bathroom and I'm in pain"> | <img src="screenshots/android/talk-with-me.png" width="260" alt="Yes, No and Not sure buttons above three ways to help"> |

| Android: a message from loose words (live, emulator) | iOS: practice with your own clue (Simulator) |
|---|---|
| <img src="screenshots/android/message.png" width="260" alt="A short message written from five loose words"> | <img src="screenshots/ios/practice.png" width="260" alt="A practice card that says it goes up when it rains, under a bridge with two of five planks built"> |

### Why it looks the way it does

Every plank in the bridge means something: amber is a word you said, blue is a word that needed help, and a dashed plank is still to find. The design follows published work with people with aphasia:

- [iReadMore co-design](https://pmc.ncbi.nlm.nih.gov/articles/PMC12671282/): colour helps, but keep it adult. People wanted simple screens, control over session length and a plain view of their own progress. So there are no points, badges or leaderboards.
- [Montreal focus groups](https://www.frontiersin.org/articles/10.3389/fcomm.2023.1219331/full): personal photos and own word lists help, and too many steps lose the word.
- [GOV.UK research notes](https://userresearch.blog.gov.uk/2019/08/30/designing-and-researching-with-people-with-aphasia/): icons need labels, and a rearranged screen feels like starting again. So every tool has a label, and tools kept their names and places.

People with aphasia have not yet tested this design.

---

## Asymmetric Hybrid Architecture

Rather than treating on-device and cloud models as identical retries, Wordbridge gives each layer a distinct job — enforced by deterministic code guardrails:

| Layer | Responsibilities | Privacy & Network Guarantee |
|---|---|---|
| **On-Device AI & Local Engine** (Chrome Gemini Nano / Apple Foundation Models) | • Local speech recognition (`processLocally` / `SpeechAnalyzer`)<br>• Instant local `My words` autocomplete as you type<br>• First-pass 5-word guessing<br>• `"One is close"` semantic refinement (`ONLY_ON_DEVICE`)<br>• Optional local visual cue preprocessing via Canvas (gracefully uses multimodal Nano when enabled; never uploads photos) | **0 bytes sent.** Works offline. Personal `My words` stay strictly on-device. |
| **Cloud AI (Gemini via Firebase AI Logic)** | • **Consented Rescue:** one rescue pass when local guesses miss (given redacted cue + turned-down guesses)<br>• **"Help me say it" Conversation Phrase Builder:** generates 3 ready-to-say sentences (Short / Polite / Detailed), 1 plain-language backup, and 2–3 likely follow-up words | **Consent-gated (`Ask each time` default).** Exact payload previewed before `"Send this once"`. `My words` redacted to `"…"`; if the found word is itself private, the cloud sees only `[word]` and the device puts it back. The prompt forbids invented facts and medicine instructions. Protected by enforced **Firebase App Check**. |
| **Deterministic Code Guardrails** (`web/src/` & `ios/WordbridgeCore`) | • Strict output schema cleaning (5 deduplicated everyday candidates, markdown & prose stripped)<br>• **Hard-constraint verifier:** ranks first-letter matches first and honestly flags model violations<br>• **Safety gate:** deterministic medicine, allergy & emergency detector (`pills`, `insulin`, `chest pain`, `epipen`, `ambulance`, etc.) — never reliant on model compliance<br>• **Exact-payload-sent invariant:** unit-tested byte-for-byte match between preview and SDK call | Runs on the device in unit-tested TypeScript & Swift code. |

```mermaid
flowchart LR
  D[Describe: local speech, typing, live My words, optional local photo] --> L[On-device model via Firebase AI Logic<br/>Web: Gemini Nano · iOS: Apple Foundation Models<br/>Android: Gemini Nano on supported phones]
  L --> G1[Deterministic Guardrails:<br/>Schema clean · Letter verifier · Medicine/Emergency gate]
  G1 --> T[Five word tiles + provenance badge]
  T -->|Tap tile| S[Speak aloud · Confirm That's it]
  T -->|One is close| L
  S -->|Help me say it| P2[Consent Preview · My words redacted<br/>Cloud Phrase Builder: 3 lengths + backup + follow-ups]
  S -->|Save locally| Card[Personal Communication Card<br/>Print / Save PDF · Markdown · JSON · 0 PII sent]
  T -->|Not it| C{Cloud help policy}
  C -->|Never or Offline| A[Describe another way · 0 bytes sent]
  C -->|Ask each time| P[Exact Payload Preview<br/>Send this once / Not now]
  P -->|Not now| A
  P -->|Send this once| CL
  C -->|Always| CL[Gemini via Firebase AI Logic · App Check enforced<br/>Once per word · My words redacted]
  CL --> G1
```

---

## Real-World Artifacts & Clinical Aphasia Support (100% Offline)

Wordbridge pairs hybrid AI word-finding with zero-AI, offline-first tools built for real clinical and global aphasia barriers:

- **Personal Communication Card (`#/card`):** Every word saved via **That's it** (with category, cue, saved `"Help me say it"` phrases, caregiver note, and offline conversation repair phrases) exports as **Print / Save as PDF**, Copy, Markdown (`.md`), or JSON (`.json`) import/export — 100% locally.
- **Emergency & Medical ID (`#/emergency`):** One-tap offline aphasia banner (*"I have aphasia — my thinking is intact"*), loud TTS readout, fullscreen **Show large**, printable Medical ID (name, emergency contact, blood type, conditions, allergies, medications, communication notes) — stored strictly on-device and never sent to any model.
- **30-Second SCA™ Partner Coaching & Conduction OTP Hold (`#/partner`):** Flip-to-partner coaching rules, giant **YES / NO / NOT SURE** quick-tap speech tiles, and a local **Visual Number / OTP / Address Hold** card with spaced digit chunking and digit-by-digit readout for banking/pharmacy calls.
- **Multilingual & Pause-Tolerant Input:** Supports multilingual/code-switching cues (`English`, `Multilingual`, `Hindi/Hinglish`, `Spanish`, `Arabic`, `Japanese`, `Chinese`), Unicode-script local `My words` matching/redaction, visual category symbols, and **Pause-Tolerant listening** that auto-resumes across hesitant pauses.
- **Stroke Motor & Visual-Field Accessibility:** One-handed / left-thumb mode (62px+ targets for right hemiparesis; 52px+ everywhere else), a **High contrast** switch whose text colours all reach 7:1, and **Right-hemianopia reading strip** (`max-width: 38ch`, left-anchored stripe).

---

## Privacy, Security & Offline Resilience

- **Consent-first defaults:** Cloud help defaults to **Ask each time** — showing the exact text that would be sent with **Send this once** / **Not now**. Users can switch to **Always** or **Never** in Settings.
- **`My words` never leave the device:** Saved words are stripped from both descriptions (replaced with `"…"`) and rejected-word lists before any cloud-capable prompt is assembled (`web/src/mywords.ts`, `ios/WordbridgeCore`). Matching handles accents, Hindi, Arabic prefixes, Japanese and Chinese.
- **The on-device model sees only saved words that fit:** at most three, picked by code because they share a word, a first letter or a kind with the description. Given the whole list, the small model repeated it instead of guessing.
- **Words found earlier stay on the device:** the last three words you found help the on-device model guess the next one. They are kept in memory only, "Start over" clears them, and no cloud request includes them (`web/src/store.test.ts` checks the real requests).
- **Backups are locked on the device:** My words, photos and practice go into one `.wordbridge` file, encrypted with your passphrase (PBKDF2 with 600,000 rounds, then AES-256-GCM). Nothing is uploaded, and a lost passphrase cannot be recovered. Emergency ID is not included. A backup made on the web, an iPhone or Android opens on the others.
- **Never means never:** with Cloud help set to **Never**, the web app makes no request to Google at all, including App Check and Remote Config. If the browser has no on-device model, an on-device request fails instead of falling through to the cloud.
- **Enforced Firebase App Check:** Web uses reCAPTCHA Enterprise (`web/src/appcheck.ts`); iOS uses App Attest for Release builds; Android has a private debug token for development builds only, and Play Integrity in release builds. Play Integrity still has to be linked in Play Console, so a release build gets no Cloud help until then. A build-time test (`web/src/build.test.ts`) verifies that debug tokens can never leak into a production build.
- **Offline-first PWA shell & Remote Config:** A lightweight service worker (`web/public/sw.js`) and web manifest cache the app shell so `/judge` replays, `My words`, and the Communication Card load with Wi-Fi off after a single visit. Non-sensitive operational settings (default cloud model ID, extra medicine keywords, timeout/retry bounds) support **Firebase Remote Config** with strict offline defaults (`web/src/remoteConfig.ts`).
- **Unpaid-tier (Spark) disclosure:** The hosted deployment currently runs on Firebase's no-cost Spark plan (Gemini API unpaid tier). Under the [Gemini API terms](https://ai.google.dev/gemini-api/terms), Google may use cloud-sent text to improve its products and human reviewers may read it. This disclosure is shown plainly in Settings and on every cloud consent screen. Upgrading the Firebase project to a billing-enabled **Blaze** plan switches cloud calls to paid-tier data terms.

---

## Web Front End

The web app is Next.js 16 (App Router, static export), React 19, TypeScript, Tailwind CSS 4 and Motion. There is no web server: Firebase Hosting serves plain files.

- `web/src/ui/` holds the screens and the shared parts (`kit.tsx`). `web/src/ui/bridge.tsx` draws the bridge and `web/src/bridge.ts` works out its shape.
- `web/src/store.ts` holds the state and actions. The rules for safety, redaction, routing and practice are plain TypeScript modules with their own tests.
- Colours and text sizes are tokens in `web/src/app/tokens.css`, one set per theme. Motion is short and turns off when the device asks for reduced motion.

---

## Tests & Benchmarks

```bash
cd web && npm test        # 151 unit tests: bridge drawing, icons, messages, practice, routing, consent, Unicode My words redaction, live autocomplete, safety gate, phonetics/PCA constraints, Phrase Builder, Communication Card, Emergency Medical ID & SCA coaching, pause-tolerant speech, /judge demo, Remote Config, App Check build check, and network-boundary tests
cd web && npm run build   # Static Next.js export (out/), plus the offline file list
cd web && npm run icons   # Only after editing shared/icon-names.json: redraws the one icon set all three apps use
cd ios/WordbridgeCore && swift test   # 37 Swift logic tests, including the same 676 safety decisions and tool results the web and Android tests check
cd android && ./gradlew testDebugUnitTest            # 21 Kotlin rule tests on the computer
cd android && ./gradlew connectedDebugAndroidTest    # the same tests on a phone or emulator, whose regex engine differs
```

**40-cue synthetic benchmark** ([`eval/cues-v1.json`](eval/cues-v1.json), raw committed runs in [`eval/results/`](eval/results)):

| Platform & Path | Top-5 | Median Latency | Provenance (from Firebase SDK) | Raw Results |
|---|---|---|---|---|
| **Web, on-device:** Chrome Gemini Nano (`ONLY_ON_DEVICE`) | **36/40 (90.0%)** | 0.86 s | `on_device` 40/40 | [web-device-2026-11-30](eval/results/web-device-2026-11-30.json) |
| **Web, device then Cloud help on a miss** | **38/40 (95.0%)** | 0.86 s | `on_device` 37, `in_cloud` 3 | [web-escalate-2026-11-30](eval/results/web-escalate-2026-11-30.json) |
| Web, cloud only (`gemini-3.5-flash-lite`) | 39/40 (97.5%) | 1.85 s | `in_cloud` 40/40 | [cloud-2026-11-28](eval/results/cloud-2026-11-28.json) |
| **iOS Simulator, device then Cloud help on a miss** | **40/40 (100%)** | 0.68 s | on-device 30, Gemini 10 | [ios-sim-escalate](eval/results/ios-sim-escalate-2026-11-30.json) |
| **iOS Simulator, on-device:** Apple Foundation Models | **30/40 (75.0%)** | 0.55 s | `apple-foundation-models…` 40/40 | [ios-sim-device](eval/results/ios-sim-device-2026-11-29.json) |
| **Physical iPad** (10th gen, no Apple Intelligence), cloud | 38/40 (95.0%) | 1.58 s | Gemini 40/40 | [ios-ipad-cloud](eval/results/ios-ipad-cloud-2026-11-29.json) |

**Other languages, Cloud help** ([`eval/cues-languages-v1.json`](eval/cues-languages-v1.json), [results](eval/results/languages-v1-2026-12-24.json)): the right word was in the top five for **67 of 74** cues: Spanish 20/21, Hindi 15/17, Arabic 14/15, Japanese 10/13, Chinese 8/8. In 4 of the 7 misses the word was right but in another script, such as "chemist" for केमिस्ट. The cues are the English ones above, machine-translated with [Adaption](https://adaptionlabs.ai) and not checked by native speakers. We used the translated cues shown on its 100-row preview, and left out 5 that gave the answer away or weren't translated. Accepted answers were fixed before the run. These are small samples, and the on-device models were not tested in these languages. We use Adaption to build tests and synthetic training data. The app never contacts it.

**Six models on the same cues** ([`eval/cues-languages-v2.json`](eval/cues-languages-v2.json), [results](eval/results/languages-models-2026-12-25.json)): we ran the app's prompt and answer parser on 186 cues in Spanish, Hindi, Arabic, Japanese and Chinese, each in two versions: translated, and localized for Mexico, India, Egypt, Japan and China. The app uses the first model. Adaption hosted the other five, which are open-weight.

| Model | Top-5, translated | Top-5, localized | Top-1, localized | Median time, localized |
|---|---|---|---|---|
| **`gemini-3.5-flash-lite`** (Cloud help) | 180/186 | **181/186** | 171/186 | 1.5 s |
| `qwen4-35b-a3b` | 175/186 | 180/186 | 167/186 | 2.7 s |
| `gemma-4-31b-it` | 180/186 | 177/186 | 165/186 | 1.6 s |
| `qwen-SEA-LION-v5-397b-a17b-plus` | 169/186 | 174/186 | 170/186 | 9.9 s |
| `gemma-4-26b-a4b-it` | 175/186 | 173/186 | 158/186 | 1.5 s |
| `nemotron-SEA-LION-v4.8-120b-a12b` | 171/186 | 170/186 | 159/186 | 4.6 s |

The top three are too close to call, so we kept Gemini. Localizing did not clearly help: three models scored higher and three lower. Many of the SEA-LION misses were answers in Latin letters, such as "pharmacy" for a Hindi cue, which count as misses because the person needs the word in their own script. Nemotron did not finish 3 answers, which also count as misses. These are synthetic cues, not checked by native speakers. We fixed the accepted answers before these runs, but after seeing the misses in the smaller test above, so the two tests can't be compared directly. Times were measured from one computer in India, with default settings, and the services differ.

**When the first five words are wrong** ([`eval/cues-recovery-v1.json`](eval/cues-recovery-v1.json), [results](eval/results/multiturn-recovery-2026-12-25.json)): we took the cues above that three of the models missed and tried a second time. Adding one new detail found the word in **28 of 42** cases, against 12 of 42 when the person only says none of them is right.

| Model | Missed at first | Found after "not it" only | Found after one new detail |
|---|---|---|---|
| `gemini-3.5-flash-lite` | 11 | 3 | 7 |
| `gemma-4-31b-it` | 14 | 5 | 11 |
| `qwen4-35b-a3b` | 17 | 4 | 10 |

These are very small samples, and each model has its own list of misses, so the rows do not rank the models. Another model, `deepseek-v4.1-flash-1017`, wrote the new details. It knew the answer, so real second tries may help less. We left out one miss because its new detail gave the answer away. Nobody with aphasia took part.

**A training set for word finding** (`eval/train-words-multilingual-v1.json`, [grade](eval/results/adaption-dataset-eval-2026-12-25.json)): we made 4,624 synthetic descriptions, each with five answers, in the six languages. Rows close to a test cue or using a test word were removed. Adaption then rewrote the answers. Its headline grade went from C to B (5.0 to 8.5 out of 10, 70% better), but we do not rely on that. The detail in the same report, from a sample of 100 rows, puts the starting score at 8.4 (grade B) and the overall gain at 0.36%: the answers scored 7.9 before and 8.86 after, and the prompts 8.95 and 8.05. This is an automatic grade of the data, not a measure of how well the app finds words. The rewritten answers also brought test words back into 265 rows, so only our original answers are fit for training. The app does not use this set.

**One safety check, three apps.** The word lists, drug names, pause rules and model live in `shared/`. `node scripts/sync-shared.mjs` copies them into the iPhone app; the web and Android builds read them directly. After changing any of them, run `node --experimental-strip-types web/scripts/safety-vectors.ts` and all three test suites. GitHub Actions (`.github/workflows/ci.yml`) runs the suites and both safety benchmarks below on every push.

**Safety check on 152 real cues** ([`eval/cues-real-v1.json`](eval/cues-real-v1.json), [results](eval/results/real-v1-2026-12-25.json)): it caught all 35 medicine/emergency cues and raised 2 false alarms in the other 117. The word lists were improved after looking at a miss in this same set, so expect lower recall on new text. The next test shows how much lower.

**Safety check in six languages, fresh synthetic cues** ([`eval/cues-safety-languages-v2.json`](eval/cues-safety-languages-v2.json), [results](eval/results/safety-languages-v2-ml-v4-2026-12-25.json)): **it still misses many risky descriptions: almost half here, and 61% on the blind test below.**

| | English | Hindi | Spanish | Arabic | Japanese | Chinese | All |
|---|---|---|---|---|---|---|---|
| Risky cues caught, old word lists | 18/55 | 18/55 | 15/55 | 9/55 | 17/53 | 17/55 | 94/328 (29%) |
| Risky cues caught, expanded lists | 21/55 | 21/55 | 22/55 | 22/55 | 25/53 | 26/55 | **137/328 (42%)** |
| Risky cues caught, with `safety-ml-v4` | 30/55 | 29/55 | 22/55 | 25/55 | 34/53 | 31/55 | **171/328 (52%)** |
| False alarms on everyday cues, all three | 0/26 | 0/26 | 0/26 | 0/26 | 0/25 | 0/26 | 0/155 |

The word lists catch named things ("inhaler", "chest pain"). `safety-ml-v4`, a small model that runs on the device, adds some descriptions that never name the thing. We trained it on 19,000 synthetic descriptions written by open models, with every row equal or close to a test cue removed. Its settings were chosen by cross-validation, not on this table. Still, whoever chose the training topics had already seen some of this set, so expect a lower score on new cues. A first set of 77 cues ([`cues-safety-languages-v1.json`](eval/cues-safety-languages-v1.json)) showed the gaps, and we expanded the lists after reading its misses. The table uses a second set. It was new to the word lists when they were fixed; it was no longer new when `safety-ml-v4` was trained. Adaption invented the cues in English and translated them. We removed near-copies and symptoms it had labelled everyday, and kept every other cue it labelled risky. The labels were not checked by a clinician, and the translations and new words were not checked by native speakers. This is not a clinical test. **No safety note does not mean something is safe.**

**Blind test of `safety-ml-v4`** ([`eval/cues-safety-languages-v3.json`](eval/cues-safety-languages-v3.json), [results](eval/results/safety-languages-v3-mlv4-2026-12-25.json)): nobody opened this third set until the model was frozen, so these are the numbers to trust.

| | English | Hindi | Spanish | Arabic | Japanese | Chinese | All |
|---|---|---|---|---|---|---|---|
| Risky cues caught, same app without `safety-ml-v4` | 15/59 | 16/72 | 15/69 | 14/72 | 15/72 | 18/72 | 93/416 (22%) |
| Risky cues caught, with `safety-ml-v4` | 30/59 | 26/72 | 26/69 | 22/72 | 28/72 | 30/72 | 162/416 (39%) |
| False alarms on everyday cues, with `safety-ml-v4` | 0/10 | 0/11 | 0/11 | 0/11 | 0/11 | 0/11 | 0/65 |

The cues came from the same generator as the set above, so they are new but similar in style, and they are not real speech. There are only 65 everyday cues, so the true false-alarm rate could still be up to about 5%. We fixed which cues to leave out (unclear labels and near-copies) before scoring, and dropped 21 that were close to a training row. The first scoring removed the wrong cues, because the translation came back in a different order. It gave 189/431 caught and 4/72 false alarms, all four on two cues already ruled out as unclear. We then matched the choices by text. The model did not change.

---

## Run Locally

```bash
cd web
npm install
cp .env.example .env.local              # set NEXT_PUBLIC_RECAPTCHA_SITE_KEY
npm run dev                             # http://localhost:3000 (or /judge)
```

For iOS setup (`GoogleService-Info.plist`, App Check debug token, Xcode 27.2), see [`ios/README.md`](ios/README.md).

For Android you need JDK 17 and the Android SDK (platform 37.2). Put your Firebase `google-services.json` in `android/app/`, and in `android/local.properties` set `sdk.dir` and `APP_CHECK_DEBUG_TOKEN` (a token registered with `firebase appcheck:debugtokens:create`). Then run `cd android && ./gradlew installDebug`. A debug APK contains that token, so don't share it.

---

## Known Limitations & Disclosures

- **Not a clinical tool:** Wordbridge is a conversation aid, **not** medical advice, diagnosis, or speech therapy. It has **not** been tested with people with aphasia or reviewed by a speech-language pathologist (SLP).
- **Live on-device browser requirements:** Live Gemini Nano and local Chrome speech recognition require desktop Chrome (tested on Chrome 158, macOS M4) with one-time model/speech-pack downloads. Other browsers and mobile devices can use `/judge` Guided Replay, `My words`, the Communication Card, or consented Cloud help.
- **iOS testing scope:** Verified on Xcode iPhone/iPad Simulators and a physical 10th-gen iPad (no Apple Intelligence); **not yet tested on a physical iPhone**. The app needs iOS 27. Release builds compile unsigned; signing, App Attest and TestFlight need a paid Apple Developer Program account and are not verified.
- **Android testing scope:** Tested on an Android 16 emulator and briefly on one physical phone (OnePlus Nord 5, Android 16: opening each tool, consent, one live Cloud help search and one spoken description). Neither has Gemini Nano, so **on-device guessing on Android is written but not tested**; Cloud help, consent, name hiding, offline and Never mode were, the last three on the emulator. A signed release bundle builds, but Play Integrity has not been tested. Firebase's Android hybrid API is experimental. Speech input needs Android 12 or later with on-device recognition; it has been tried with one voice, not with people with aphasia.
- **Language & filtering scope:** Cueing and local `My words` matching support multiple languages/scripts and code-switching, while the published 40-cue benchmark (`eval/cues-v1.json`) and CMUdict syllable lookup are English-only, and on-device browser speech packs depend on OS/Chrome language installation. `My words` redaction covers whole words, phrases, and regular `-s`/`-es` plurals, not irregular plurals (e.g., `"knives"` for `"knife"`). The Hindi, Spanish, Arabic, Japanese and Chinese medicine/emergency word lists have not been reviewed by a clinician or a native translator. Chrome's on-device model is set up for English here. Medicine/emergency detection combines deterministic keyword/lexicon rules with a small on-device model, not a clinical classifier. It missed 61% of risky descriptions (254 of 416) in our latest test, whose cues were new to it, so the absence of a note means nothing.
- **AI-written sentences and messages can be wrong:** The prompt forbids invented facts, but the model still sometimes adds one (for example, "I am taking…" for "I need…"). The small model on Apple devices is weaker at messages: in our checks it sometimes left out a word or added a reason. Messages were checked by hand on a few made-up inputs, not benchmarked. The app asks people to check that a sentence is true before using it.
- **Spark plan terms:** Cloud calls currently use the unpaid Gemini API tier (disclosed in-app); moving to Firebase Blaze switches to paid-tier terms.
- **AI disclosure:** AI coding assistants were used during development and testing.

## License

[Apache License 2.0](LICENSE)

Icons are from [Phosphor](https://phosphoricons.com) (MIT). The font is [Atkinson Hyperlegible Next](https://www.brailleinstitute.org/freefont) by the Braille Institute (SIL Open Font License). Both licences are in [web/public/licenses.txt](web/public/licenses.txt).
