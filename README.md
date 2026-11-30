# Wordbridge

A word-finding aid for conversation. When you know what you mean but the word won't come, describe it in your own way ("the thing… you cut bread with"). Wordbridge shows five likely words. Tap one to say it out loud, then confirm.

Built for **#BuildHybridAI 2026** with **Firebase AI Logic hybrid inference**. Guesses run on your computer with Chrome's built-in Gemini Nano. Gemini in the cloud is used only if you turn it on.

| Describe | Five guesses, on this device | Medicine safety note |
|---|---|---|
| ![Describe screen](screenshots/describe.jpg) | ![Guesses](screenshots/guesses-on-device.jpg) | ![Medicine warning](screenshots/medicine-warning.jpg) |

## Live demo

**https://wordbridge-hybrid-cxeg.web.app**. Open it in **desktop Chrome** (see [Requirements](#requirements)).

On a first visit, Chrome may need two one-time downloads, and the home screen offers buttons for both: **Get the on-device model** and **Install speech pack**. On our Mac the speech pack was ready on `localhost` but the live site still showed **Install speech pack**, so expect to click it once per site. Until then you can type. Cloud help stays off unless you turn it on.

## Who it is for

- **For:** adults with word-finding difficulty (anomia), for example after a stroke, who can still describe what they mean by speaking or typing. Also for the family members and carers who talk with them.
- **Not for:** diagnosis, therapy, or medical advice. Wordbridge is a conversation aid, not a treatment. It has **not** been tested with people with aphasia or reviewed by a speech-language pathologist.

## How it works

**Describe → Understand → Find → Confirm → Communicate**

1. **Describe:** tap **Tap and talk** and speak, or type. Speech is recognised on this computer by Chrome (`processLocally`), with no server fallback. The transcript stays editable. You can also pick what kind of word it is (thing, person, place…) and its first letter.
2. **Find:** Gemini Nano on this computer returns five candidates. A badge shows where the answer came from ("On this device · 1.2 s" or "Cloud · 2.3 s"), using the SDK's `inferenceSource`.
3. **Confirm:** tap a word and Wordbridge says "I mean: *word*" out loud. Nothing is spoken until you tap. **That's it** saves the word to **My words**, a personal list kept on this device.
4. **Not it:** without cloud help, you're asked to describe it another way. With cloud help on and a connection, the first **Not it** asks Gemini in the cloud once, with your descriptions and the words you rejected.

If a description mentions medicine, every guess shows "Check with your doctor or pharmacist".

### Why on-device first

- **Privacy:** what someone struggles to say is personal (names, medicines, places). On-device guesses never leave the computer.
- **Works offline:** a conversation doesn't wait for Wi-Fi. With Wi-Fi off, the device path keeps working and **Not it** says cloud help can't answer.
- **Speed:** a median of 0.87 s on device in our benchmark. Short waits matter when someone is mid-sentence.
- **Cloud only when it adds something:** the larger model is asked only after the person rejects the on-device guesses, and only with their consent.

### Firebase AI Logic hybrid routing

The app uses the Firebase JS SDK (`firebase/ai`, 13.4.0) with three inference modes:

| Situation | Mode | Can reach the cloud? |
|---|---|---|
| Cloud help off | `ONLY_ON_DEVICE` | No |
| Cloud help on, no saved words | `PREFER_ON_DEVICE` | Only if the on-device model can't answer |
| Cloud help on, saved words exist (they personalise the prompt) | `ONLY_ON_DEVICE` | No |
| **Not it** with cloud help on and online | `ONLY_IN_CLOUD`, once per word search | Yes (`gemini-3.5-flash-lite`) |
| No on-device model, cloud help on and online | `PREFER_ON_DEVICE` (saved words removed first) | Yes |
| No on-device model, cloud help off or offline | No AI: searches My words | No |

The routing rules live in [`web/src/route.ts`](web/src/route.ts) and are unit-tested.

## Privacy design

- **Cloud help is off until you turn it on.** You're asked once ("Send what you said to Google's Gemini…?"), and you can change it any time in Settings.
- **My words never leave the device.** Saved words go only into on-device prompts. Before anything is sent to the cloud, saved words are removed both from the description (replaced with "…") and from the list of rejected guesses. Matching is whole-word, ignores case and punctuation, and covers phrases and regular plurals (`-s`, `-es`). It does not cover irregular plurals such as "knives". See [`web/src/mywords.ts`](web/src/mywords.ts).
- **No audio is recorded or stored.** Chrome turns speech into text on this computer. Descriptions are kept in memory only for the current search. Only My words and the cloud-help setting are saved, in this browser's `localStorage`.
- **No accounts, analytics or server of our own.** Cloud requests go from the browser to Firebase AI Logic and are protected by App Check.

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

**Enforcement:** App Check is **enforced** for Firebase AI Logic in the Wordbridge project (Basic enforcement; replay protection off). Checked on 2026-11-29:

| Request | Result |
|---|---|
| Production build, reCAPTCHA Enterprise token | 200 |
| Dev server, registered debug token | 200 |
| No App Check token | **401** "Firebase App Check token is invalid." |
| Made-up App Check token | **401** "Firebase App Check token is invalid." |

The Node script `web/scripts/eval-cloud.ts` sends no App Check token, so it is blocked under enforcement. Use the in-app eval screen instead.

## Tests and results

```bash
cd web && npm test        # node --test, 40 tests: routing, privacy filters, prompt, parser, speech, App Check build check
```

**Benchmark: 40 synthetic typed descriptions** ([`eval/cues-v1.json`](eval/cues-v1.json)), written by the team. A hit means a correct word is in the top five. The same prompt ([`shared/prompt.txt`](shared/prompt.txt)) was used for both paths, on one M4 MacBook Air.

| Path | Top-5 | Median latency | Source check |
|---|---|---|---|
| On this device: Chrome Gemini Nano via Firebase AI Logic (`ONLY_ON_DEVICE`) | **36/40 (90.0%)** | 0.87 s (first call after launch 11–18 s, so the app warms up on open) | `inferenceSource = on_device` for 40/40 |
| Cloud: `gemini-3.5-flash-lite` via Firebase AI Logic (`ONLY_IN_CLOUD`) | **39/40 (97.5%)** | 1.85 s | `inferenceSource = in_cloud` for 40/40 ([results](eval/results/cloud-2026-11-28.json)) |

An earlier on-device run with the same prompt scored 38/40, so expect a little variation between runs. You can rerun both in the app under **Settings** (the Cloud help button at the top) **→ Run the 40-cue eval**.

**What these numbers are not:** the descriptions are synthetic and were typed, not spoken by people with aphasia. This is not clinical accuracy and not a measure of how well Wordbridge helps any real user.

**Live interaction testing:** the full speech workflow was tested in Chrome on one Mac, with one team member speaking: microphone, editable transcript, on-device guess, text-to-speech, saving, consent-gated cloud help, and saved words kept out of cloud requests. Some error states (microphone denied, speech pack missing, recognition ending unexpectedly) are covered by unit tests and copy review, not physical reproduction.

## Known limitations

- Desktop Chrome only for on-device guesses and speech. Not tested in mobile browsers.
- First use needs one-time downloads (Gemini Nano, speech pack) that Chrome controls.
- English only.
- Saved-word filtering doesn't catch irregular plurals ("knives" for "knife").
- Medicine detection is a keyword list, not a classifier.
- Not tested with people with aphasia or reviewed by a clinician.
- The iOS version is not part of this submission.

## Project layout

```
web/        the app (Vite + TypeScript, no framework)
shared/     the prompt used by the app and the benchmark
eval/       the 40-cue set and the committed cloud run
screenshots/
```

## Disclosure

AI coding assistants were used to build this project.

## License

[Apache License 2.0](LICENSE)
