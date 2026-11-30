# Wordbridge

**Private first. Rescued with consent.**

A word-finding aid for conversation. When you know what you mean but the word won't come, describe it in your own way ("the thing… you cut bread with"). Wordbridge shows five likely words. Tap one to say it out loud, then confirm.

Built for **#BuildHybridAI 2026** with **Firebase AI Logic hybrid inference**, as one product on two platforms:

- **Web (Chrome):** guesses run on your computer with Chrome's built-in **Gemini Nano**.
- **iPhone and iPad (native SwiftUI):** guesses run on the device with **Apple Foundation Models**.

On both, Gemini in the cloud is used only with your consent, and every answer says where it ran. By default Cloud help **asks each time**: when the on-device guesses are wrong, you see **exactly the words that would be sent** and tap **Send this once**, or **Not now**.

**In one run per platform, on 40 synthetic descriptions:** the device answered first; on a miss, Cloud help was asked once with the words already turned down. **iOS Simulator: 40/40** (30 on the device, the cloud rescued all 10 misses). **Web (Chrome): 38/40** (37 on the device, the cloud rescued 1 of 3). Details in [Tests and results](#tests-and-results).

**Demo video:** https://youtu.be/jO8QKaBDNxY

| Web: describe | Web: five guesses, on this device | Web: medicine safety note |
|---|---|---|
| ![Describe screen](screenshots/describe.jpg) | ![Guesses](screenshots/guesses-on-device.jpg) | ![Medicine warning](screenshots/medicine-warning.jpg) |

| Web: "One is close" asks again on this device | Web: "Not it" shows exactly what would be sent, once | Web: after "Send this once", Cloud help rescues |
|---|---|---|
| ![One is close, on device](screenshots/web/one-is-close-on-device.jpg) | ![Ask once preview](screenshots/web/ask-once-preview.jpg) | ![Cloud rescue](screenshots/web/cloud-rescue.jpg) |

Web Settings: [Ask each time / Always / Never](screenshots/web/settings-cloud-modes.jpg). Web screenshots: production build on `localhost`, Chrome 158 with Gemini Nano, real model output (2026-12-01).

| iOS: on this device (Apple Foundation Models) | iOS: "None of these" shows exactly what would be sent, once | iOS: device missed, Cloud help rescues |
|---|---|---|
| ![iOS on-device](screenshots/ios/sim-on-device-firebase.png) | ![Ask once sheet](screenshots/ios/sim-ask-once-sheet.png) | ![iOS cloud rescue](screenshots/ios/sim-on-device-miss-cloud-rescue.png) |

## Live demo

**https://wordbridge-hybrid-cxeg.web.app**. Open it in **desktop Chrome** (see [Requirements](#requirements)).

On a first visit, Chrome may need two one-time downloads, and the home screen offers buttons for both: **Get the on-device model** and **Install speech pack**. On our Mac the speech pack was ready on `localhost` but the live site still showed **Install speech pack**, so expect to click it once per site. Until then you can type. Nothing is sent to the cloud until you tap **Send this once** (or set Cloud help to **Always** in Settings).

## Who it is for

- **For:** adults with word-finding difficulty (anomia), for example after a stroke, who can still describe what they mean by speaking or typing. Also for the family members and carers who talk with them.
- **Not for:** diagnosis, therapy, or medical advice. Wordbridge is a conversation aid, not a treatment. It has **not** been tested with people with aphasia or reviewed by a speech-language pathologist.

## How it works

**Describe → Understand → Find → Confirm → Communicate**

1. **Describe:** tap **Tap and talk** and speak, or type. Speech is recognised on this computer by Chrome (`processLocally`), with no server fallback. The transcript stays editable. You can also pick what kind of word it is (thing, person, place…) and its first letter.
2. **Find:** Gemini Nano on this computer returns five candidates. A badge shows where the answer came from ("On this device · 1.2 s" or "Cloud · 2.3 s"), using the SDK's `inferenceSource`.
3. **Confirm:** tap a word and Wordbridge says "I mean: *word*" out loud. Nothing is spoken until you tap. **That's it** saves the word to **My words**, a personal list kept on this device.
4. **Not it → Ask once:** Wordbridge shows **exactly what would be sent** to Gemini: what you said, the guesses you turned down, and any close guess. Saved words are taken out and shown as "…". **Send this once** makes one cloud request for this word. **Not now** sends nothing and keeps your description. Cloud help can be set to **Ask each time** (default), **Always** (no question), or **Never**.
5. **One is close:** if a guess is near your word (say "couch" when you mean "sofa"), tap **One is close**, then that guess. Wordbridge asks again **on this device only**, for other whole words with a similar meaning or sound. Nothing is sent.

If a description mentions medicine, every guess shows "Check with your doctor or pharmacist".

### Architecture

```mermaid
flowchart LR
  D[Describe: speech on device, or type] --> L[On-device model via Firebase AI Logic<br/>web: Gemini Nano · iOS: Apple Foundation Models]
  L --> T[Five suggestions + where it ran]
  T -->|tap| S[Say it out loud, then That's it]
  T -->|One is close| L
  T -->|Not it| C{Cloud help}
  C -->|Never, or offline| A[Describe it another way<br/>nothing sent]
  C -->|Ask each time| P[Show exactly what would be sent<br/>Send this once / Not now]
  P -->|Not now| A
  P -->|Send this once| G
  C -->|Always| G[Gemini via Firebase AI Logic, once per word<br/>App Check, My words removed]
  G --> T
```

On iOS the **Not it** button is labelled **None of these**.

### Why this needs hybrid

- **Small models miss sometimes.** An assistive tool can't just be wrong. Wordbridge shows **five** candidates, **never speaks until the person taps one**, and on **Not it** asks the larger Gemini model once, only if they allowed it.
- This is the app's own logic. The Firebase SDK's `PREFER_ON_DEVICE` falls back to the cloud only when no local model is *available*, not when the local answer is *wrong*, and it doesn't ask. Wordbridge routes on the **person's rejection**, and by default asks for **one request at a time**, showing the exact text. A unit test checks that the text shown is the text sent ([`web/src/prompt.test.ts`](web/src/prompt.test.ts), [`CoreTests.swift`](ios/WordbridgeCore/Tests/WordbridgeCoreTests/CoreTests.swift)).
- **A near miss stays on the device.** **One is close** turns a near guess into a better on-device question, so some words are found without any cloud call.
- **Not every device has a local model.** On the tested iPad (no Apple Intelligence) and in browsers without Nano, Cloud help is how the person gets guesses at all.
- **Conversations happen offline.** With no signal, the on-device path keeps working, and the app says plainly that cloud help can't answer.

### Why on-device first

- **Privacy:** what someone struggles to say is personal (names, medicines, places). On-device guesses never leave the computer.
- **Works offline:** a conversation doesn't wait for Wi-Fi. With Wi-Fi off, the device path keeps working and **Not it** says cloud help can't answer.
- **Speed:** a median of 0.86 s (web) and 0.55 s (iOS Simulator) on device in our benchmark. Short waits matter when someone is mid-sentence.
- **Cloud only when it adds something:** the larger model is asked only after the person rejects the on-device guesses, and only with their consent: per request by default, or standing if they choose **Always**.

### Firebase AI Logic hybrid routing

The app uses the Firebase JS SDK (`firebase/ai`, 13.4.0) with three inference modes:

| Situation | Mode | Can reach the cloud? |
|---|---|---|
| Cloud help **Ask each time** (default) or **Never** | `ONLY_ON_DEVICE` | No |
| Cloud help **Always**, no saved words | `PREFER_ON_DEVICE` | Only if the on-device model can't answer |
| Cloud help **Always**, saved words exist (they personalise the prompt) | `ONLY_ON_DEVICE` | No |
| **One is close** | `ONLY_ON_DEVICE` | No |
| **Not it**, Ask each time, online | Shows the request; `ONLY_IN_CLOUD` only after **Send this once** | Yes, once per word |
| **Not it**, Always, online | `ONLY_IN_CLOUD`, once per word | Yes (`gemini-3.5-flash-lite`) |
| No on-device model, Always, online | `PREFER_ON_DEVICE` (saved words removed first) | Yes |
| No on-device model, Ask each time, online | My words first; if nothing, shows the request; `ONLY_IN_CLOUD` after **Send this once** | Yes, once per word |
| No on-device model, Never or offline | No AI: searches My words | No |

The routing rules live in [`web/src/route.ts`](web/src/route.ts) and are unit-tested. Firebase AI Logic is called in [`web/src/ai.ts`](web/src/ai.ts) (`getGenerativeModel` with `InferenceMode`). The badge text comes from the response's `inferenceSource`.

**iOS** ([`ios/Wordbridge/AIService.swift`](ios/Wordbridge/AIService.swift), Firebase Apple SDK 12.19.3; details in [`ios/README.md`](ios/README.md)):

| Situation | Firebase model | Can reach the cloud? |
|---|---|---|
| Cloud help Ask each time (default) or Never; **One is close** | `FirebaseAI.SystemLanguageModel.default` (Apple Foundation Models) | No |
| Cloud help Always | `.hybridModel(primary: SystemLanguageModel, secondary: gemini-3.5-flash-lite)` | Only if the device can't answer |
| **None of these**: Always, or Ask each time after **Send this once** | `geminiModel(gemini-3.5-flash-lite)`, told the rejected and close words | Yes, once per word |

The iOS badge comes from Firebase's `rawResponse.modelVersion`. The prompt, routing and privacy rules are in the tested [`WordbridgeCore`](ios/WordbridgeCore) package, which mirrors the web rules.

## Privacy design

- **Nothing goes to the cloud without consent, and by default you see exactly what goes.** Cloud help asks each time: the sheet shows the words that would be sent, and **Send this once** covers that one request. You can choose **Always** or **Never** in Settings. A stored "Cloud help on" from an earlier version becomes **Always**, so nothing changes silently for that person.
- **My words never leave the device.** Saved words go only into on-device prompts. Before anything is sent to the cloud, saved words are removed both from the description (replaced with "…") and from the list of rejected guesses. Matching is whole-word, ignores case and punctuation, and covers phrases and regular plurals (`-s`, `-es`). It does not cover irregular plurals such as "knives". See [`web/src/mywords.ts`](web/src/mywords.ts).
- **No audio is recorded or stored.** Chrome turns speech into text on this computer. Descriptions are kept in memory only for the current search. Only My words and the Cloud help setting are saved, in this browser's `localStorage`.
- **No accounts, analytics or server of our own.** Cloud requests go from the app to Firebase AI Logic (Gemini Developer API) and are protected by App Check. Firebase AI monitoring is **off** for this project (checked 2026-11-30), so the project keeps no log of prompts.
- **What Google may do with a Cloud help request.** The project is on Firebase's no-cost Spark plan, so Cloud help uses the Gemini API's **unpaid** tier. Under the [Gemini API terms](https://ai.google.dev/gemini-api/terms), Google may use what is sent (the description, turned-down and close guesses) to improve its products, and human reviewers may read it; Google says it disconnects it from the account first. The send screen, Settings and the Always status say this in plain words. The same terms allow only the paid tier for apps offered to people in the EEA, Switzerland or the UK, which this deployment does not meet yet; a billing-enabled (Blaze) project would.
- **One thing does load with Cloud help off:** on the web, Firebase App Check starts Google reCAPTCHA Enterprise when the page opens (bot protection for the cloud path). It carries none of your words (checked on the live site on 2026-11-30: with Cloud help off, the only other hosts contacted were `www.google.com/recaptcha` and `www.gstatic.com/recaptcha`, and no AI request was made; a 2026-12-01 check of the local production build also saw the App Check token exchange at `content-firebaseappcheck.googleapis.com`, which carries no words either). Google receives the usual signals reCAPTCHA collects. Loading it only after Cloud help is turned on is planned.

## Requirements

Wordbridge needs **Chrome on desktop** for the on-device features. What we checked:

| Item | Value |
|---|---|
| Browser | Google Chrome **158.0.8127.88** (macOS) |
| Hardware | MacBook Air, Apple **M4**, 16 GB RAM, macOS 27.0.1 |
| Chrome flags | **None needed for text** on Chrome 158. A brand-new profile with no flags exposes `LanguageModel`, which reports `downloadable`. (During development we enabled `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input`, which only matters for image or audio input.) |
| On-device model | A brand-new profile must download Gemini Nano once. The app shows **Get the on-device model** for this. The download is large and needs a click. Chrome publishes its own hardware and disk requirements for built-in AI. |
| Speech | A brand-new profile must install Chrome's English speech pack once (**Install speech pack**). Until then you type. |
| Microphone | Chrome asks the first time you tap **Tap and talk**. On macOS, Chrome also needs microphone access in System Settings → Privacy & Security. |

In other browsers, or if the model can't run, the app says so. You can still type, search your saved words, or turn on cloud help.

## Run it locally

```bash
cd web
npm install
cp .env.example .env.local              # then set VITE_RECAPTCHA_SITE_KEY
npm run dev                             # http://localhost:5173
```

**iOS:** open `ios/Wordbridge.xcodeproj` in Xcode 27.2 and run the **Wordbridge** scheme. You need your own `GoogleService-Info.plist` and an App Check debug token; the steps are in [`ios/README.md`](ios/README.md).

The Firebase project config (public by design) is in `web/src/firebase-config.json`. To use your own project, replace it, enable Firebase AI Logic with the Gemini Developer API, and set up App Check as described below.

## App Check

Cloud requests are protected by **Firebase App Check** with the **reCAPTCHA Enterprise** provider. The only code that reads App Check settings is [`web/src/appcheck.ts`](web/src/appcheck.ts).

| Variable | File (git-ignored) | Used by | Notes |
|---|---|---|---|
| `VITE_RECAPTCHA_SITE_KEY` | `web/.env.local` | dev server **and** production build | A public reCAPTCHA Enterprise site key (score-based, no checkbox). It ships in the bundle by design. If it is missing, App Check is skipped and the console shows an error. Once enforcement is on, cloud calls then fail closed. |
| `VITE_APPCHECK_DEBUG_TOKEN` | `web/.env.development.local` | dev server **only** | `vite build` never loads this file. Production code returns `{ siteKey }` only, and the debug token is only applied on `localhost` / `127.0.0.1`. |

Debug-token flow for development:
1. Put a UUID in `web/.env.development.local` (for example `printf 'VITE_APPCHECK_DEBUG_TOKEN=%s\n' "$(uuidgen | tr A-Z a-z)" > web/.env.development.local`). Alternatively, set it to `true` and the SDK prints a generated token in the browser console.
2. In the Firebase console, open App Check → Apps → your web app → ⋮ → **Manage debug tokens**, and add that exact value.
3. Restart `npm run dev`. The App Check exchange (`exchangeDebugToken`) should return 200.

The Firebase SDK also prints the debug token in the browser console during development, so don't paste local console logs into issues or chats.

A test (`web/src/build.test.ts`) builds the app with a fake debug token in the environment and fails if that token appears in the bundle.

**Enforcement:** App Check is **enforced** for Firebase AI Logic in the Wordbridge project (Basic enforcement; replay protection off). Firebase now enforces it for AI Logic by default; this table shows that our setup passes it. Checked on 2026-11-29:

| Request | Result |
|---|---|
| Production build, reCAPTCHA Enterprise token | 200 |
| Dev server, registered debug token | 200 |
| No App Check token | **401** "Firebase App Check token is invalid." |
| Made-up App Check token | **401** "Firebase App Check token is invalid." |

The Node script `web/scripts/eval-cloud.ts` sends no App Check token, so it is blocked under enforcement. Use the in-app eval screen instead.

## Tests and results

```bash
cd web && npm test        # node --test, 59 tests: routing, Cloud help default and upgrade, privacy filters, prompt, parser, speech, eval loop, App Check build check, and network-boundary tests that count real outgoing requests through the Firebase SDK
cd ios/WordbridgeCore && swift test   # iOS logic: prompts, routing, privacy, safety, My words
```

**Benchmark: 40 synthetic typed descriptions** ([`eval/cues-v1.json`](eval/cues-v1.json)), written by the team. A hit means a correct word is in the top five. Every run uses the same prompt ([`shared/prompt.txt`](shared/prompt.txt)). Each result file is in [`eval/results/`](eval/results).

| Platform and path | Top-5 | Median latency | Where it ran (from Firebase) | Results |
|---|---|---|---|---|
| **Web, on this device:** Chrome Gemini Nano (`ONLY_ON_DEVICE`) | **36/40 (90.0%)** | 0.86 s | `on_device` 40/40 | [web-device-2026-11-30](eval/results/web-device-2026-11-30.json) |
| **Web, device then Cloud help on a miss** (the app's own loop, below) | **38/40 (95.0%)** | 0.86 s | `on_device` 37, `in_cloud` 3 | [web-escalate-2026-11-30](eval/results/web-escalate-2026-11-30.json) |
| Web, cloud only: `gemini-3.5-flash-lite` (`ONLY_IN_CLOUD`) | 39/40 (97.5%) | 1.85 s | `in_cloud` 40/40 | [cloud-2026-11-28](eval/results/cloud-2026-11-28.json) |
| **iOS Simulator, device then Cloud help on a miss** (same loop, one run) | **40/40 (100%)** | 0.68 s | on-device 30, Gemini 10 | [ios-sim-escalate](eval/results/ios-sim-escalate-2026-11-30.json) |
| **iOS Simulator, on this device:** Apple Foundation Models via Firebase | **30/40 (75.0%)** | 0.55 s | `apple-foundation-models…` 40/40 | [ios-sim-device](eval/results/ios-sim-device-2026-11-29.json) |
| iOS Simulator, hybrid (`.hybridModel`, Cloud help on) | 31/40 (77.5%) | 0.64 s | on-device 40/40 (no fallback needed) | [ios-sim-hybrid](eval/results/ios-sim-hybrid-2026-11-29.json) |
| iOS Simulator, cloud only | 39/40 (97.5%) | 1.41 s | Gemini 40/40 | [ios-sim-cloud](eval/results/ios-sim-cloud-2026-11-29.json) |
| **Physical iPad** (10th gen, no Apple Intelligence), cloud | 38/40 (95.0%) | 1.58 s | Gemini 40/40 | [ios-ipad-cloud](eval/results/ios-ipad-cloud-2026-11-29.json) |

- **Device, then Cloud help on a miss:** the eval screen replays the app's loop.
  - Each description goes on-device first.
  - When the right word isn't in the five, it acts as if the person tapped **Not it**: it asks the cloud once, using the same escalation prompt and the words they turned down ([`web/src/eval.ts`](web/src/eval.ts)).
  - In this run, **37 of 40 were answered without anything leaving the laptop**, and the cloud found 1 of the 3 the device missed.
  - The two it missed (ids 24 and 26) are descriptions where the person corrects themselves mid-sentence ("you put it in the lock… no, the one on the computer"). The cloud-only runs also miss id 24.
- **iOS, same loop** (Settings → Benchmark → **Run device, then Cloud Help on a miss**, [`EvalView.swift`](ios/Wordbridge/EvalView.swift)): 30 of 40 answered on the device; Gemini found all 10 the device missed. Median 0.68 s; the 10 rescued lookups took 1.7–2.3 s in total.
- **Why web and iOS differ:** Chrome's Gemini Nano answered more cues itself (37 vs 30), so fewer reached the cloud; the two web misses are self-corrections that the cloud also struggles with. Both are single runs on 40 cues.
- **Variation:** on-device results vary a little between runs: Chrome's Gemini Nano answered 36 of 40 in the device-only run and 37 of 40 in the device-then-cloud run.
- **Safety by design:** nothing is spoken until the person taps a word.
- **Rerun them yourself:** in the app, under **Settings** (the Cloud help button at the top) **→ Run the 40-cue eval**. Each run can be downloaded as JSON. The cloud runs send only the 40 published synthetic descriptions; nothing you typed is used. With Cloud help set to **Never**, the cloud runs are turned off.
- **Machines:** web on one M4 MacBook Air (Chrome 158); iOS on Xcode 27.2 Simulators (the Mac's Apple Intelligence) and a physical iPad. **No iPhone was used.**

**What these numbers are not:** the descriptions are synthetic and were typed, not spoken by people with aphasia. This is not clinical accuracy and not a measure of how well Wordbridge helps any real user.

**Live interaction testing:** the full speech workflow was tested in Chrome on one Mac, with one team member speaking: microphone, editable transcript, on-device guess, text-to-speech, saving, consent-gated cloud help, and saved words kept out of cloud requests. Some error states (microphone denied, speech pack missing, recognition ending unexpectedly) are covered by unit tests and copy review, not physical reproduction.

## Known limitations

- Desktop Chrome only for on-device guesses and speech. Not tested in mobile browsers.
- First use needs one-time downloads (Gemini Nano, speech pack) that Chrome controls.
- English only.
- Saved-word filtering doesn't catch irregular plurals ("knives" for "knife").
- Medicine detection is a keyword list, not a classifier.
- Not tested with people with aphasia or reviewed by a clinician.
- No screen-reader pass (spoken VoiceOver or a desktop screen reader) or formal accessibility audit has been done yet.
- **iOS:**
  - On-device guesses need a device with Apple Intelligence; others use Cloud help.
  - Tested in Simulators and on one physical iPad, **not on an iPhone**.
  - The demo builds use the App Check debug provider. Release builds use only App Attest, which is registered for the iOS app in App Check (Team ID set, 2026-11-30). The Release configuration compiles unsigned, but a signed Release build, App Attest at runtime, an archive and TestFlight have **not** been verified: the team is a free Apple Personal Team.
- The web page can't be reloaded while offline yet (no service worker). An already-open page keeps working.

## Project layout

```
web/        the web app (Vite + TypeScript, no framework)
ios/        the native iPhone/iPad app (SwiftUI) and WordbridgeCore, its tested logic package; see ios/README.md
shared/     the prompt used by the apps and the benchmark
eval/       the 40-cue set and every committed run (web and iOS)
screenshots/
```

## Disclosure

AI coding assistants were used to build this project.

## License

[Apache License 2.0](LICENSE)
