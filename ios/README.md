# Wordbridge for iPhone and iPad

Native, universal SwiftUI app (iOS/iPadOS 27). Same product as the web app: describe a word → five guesses → confirm → tap to say it.

## How the AI works

| Cloud Help | What runs | Firebase API |
|---|---|---|
| **Ask each time** (default) or **Never** | Apple Foundation Models on this device only. Nothing is sent anywhere. | `ai.generativeModelSession(model: FirebaseAI.SystemLanguageModel.default)` |
| **Always** | Firebase routes: on device first, Gemini in the cloud if the device can't answer (not eligible, model not ready, refusal, error). | `ai.generativeModelSession(model: .hybridModel(primary: system, secondary: ai.geminiModel(name: "gemini-3.5-flash-lite")))` |
| "None of these": **Always**, or **Ask each time** after the person taps **Send this once** on a sheet showing the exact request | Gemini only, once per word, told which words were rejected and any close guess. | `ai.generativeModelSession(model: ai.geminiModel(...))` |
| **One is close** (any setting) | Apple Foundation Models only, asked for words near the guess the person marked. | `SystemLanguageModel.default` |

A Cloud Help "on" setting saved by an earlier version becomes **Always**.

The badge on every answer ("On this device" / "Cloud") comes from Firebase's own `response.rawResponse.modelVersion`: `apple-foundation-models-system-language-model` for on-device, the Gemini model name for cloud.

**My words** stay on the device. A prompt that contains them always runs device-only. Saved words are also removed from any text that can reach the cloud: from the description, and from the list of rejected guesses. See `guessPrompt` and `escalationPrompt` in `WordbridgeCore`, which are tested.

Saved words, their descriptions, practice and Emergency ID live in one file, `Application Support/private.json`, which is left out of iCloud and computer backups. Data saved by an earlier version moves there on first launch.

Sound is never sent anywhere. Speech input uses `SpeechAnalyzer` + `SpeechTranscriber`, which run on the device. Nothing is spoken until the person taps **Say it out loud**.

### Why Firebase SDK 12.19.3, not 13.x

Firebase's documented hybrid API (`HybridModel`, `GenerativeModelSession`, `FirebaseAI.SystemLanguageModel`) shipped in 12.13–12.19.x. **13.0.0 removed it**, in favour of using `GeminiLanguageModel` with Apple's `LanguageModelSession` directly.

- 12.14 doesn't compile with Xcode 27.2.
- **12.19.3** (released 2026-10-22) does.

So the project pins `exactVersion 12.19.3`. That keeps the routing in Firebase rather than in app code. Moving to 13.x means switching to the `GeminiLanguageModel` pattern and routing in app code.

## Run it

1. **Requirements.** Xcode 27.2. iOS/iPadOS 27 on the Simulator or a device. On-device AI needs a device with Apple Intelligence; in the Simulator it uses the Mac's.
2. **Firebase config.** Download `GoogleService-Info.plist` for the iOS app `dev.wordbridge.app` (Firebase console → Project settings) into `ios/Wordbridge/`. It is git-ignored.
3. **App Check.** It is enforced for Firebase AI Logic.
   - **Debug builds** (Simulator and development installs) use the debug provider.
     1. Create a token once: `uuidgen > ios/appcheck-debug-token.txt` (git-ignored).
     2. Register it in Firebase console → App Check → Apps → Wordbridge iOS → Manage debug tokens.
     3. Pass it at launch as the `AppCheckDebugToken` environment variable. In Xcode: Edit Scheme → Run → Environment Variables. With simctl: `SIMCTL_CHILD_AppCheckDebugToken="$(cat ios/appcheck-debug-token.txt)" xcrun simctl launch booted dev.wordbridge.app`.
   - **Release builds** use **App Attest**. Register App Attest for Wordbridge iOS in App Check (it needs the Apple Team ID). The `Wordbridge-Release.entitlements` file requests the App Attest capability (`production`).
     - A signed Release build needs a provisioning profile that includes App Attest: enable **App Attest** for `dev.wordbridge.app` in the Apple Developer portal (Identifiers), then let Xcode refresh the profile. TestFlight also needs a paid Apple Developer Program team and an App Store Connect app record.
     - Check the Release code path without signing: `xcodebuild -project ios/Wordbridge.xcodeproj -scheme Wordbridge -configuration Release -destination 'generic/platform=iOS' CODE_SIGNING_ALLOWED=NO build`.
     - App Attest only works on a real device. The Simulator can't show that Release App Check passes.
4. Open `ios/Wordbridge.xcodeproj` and run the **Wordbridge** scheme.

Tests for the pure logic (prompt, parser, routing, privacy, safety, My words):

```bash
cd ios/WordbridgeCore && swift test
```

## Before the App Store

Ready in the project: privacy manifest, export-compliance answer, app category, privacy policy and report links in Settings, App Attest in Release, no test code in Release.

Only the account owner can do these:

1. Join the paid Apple Developer Program and turn on App Attest for `dev.wordbridge.app`.
2. Register App Attest for the app in Firebase App Check, then test Cloud Help on a real device.
3. Deploy the website so https://wordbridge-hybrid-cxeg.web.app/privacy.html exists, and enter that address in App Store Connect.
4. Fill in App Privacy, age rating and screenshots, then run a TestFlight build on an iPhone.

## Benchmark

Settings → Benchmark (Debug builds only) runs the published 40-cue set (`eval/cues-v1.json`, bundled) through the app's own Firebase client and App Check, on-device, in the cloud, hybrid, or **device then Cloud Help on a miss** (the app's own None-of-these loop). For automated runs, launch with `-wbEval deviceOnly|cloudOnly|hybrid|escalate`. Each run writes `Documents/eval-<route>-<time>.json`.

With Cloud Help set to **Never**, only the on-device run is available: the other buttons are disabled, and `-wbEval cloudOnly|hybrid|escalate` does nothing (`benchmarkAllowed` in `WordbridgeCore`, tested).

All cues are synthetic, written by the team, not by people with aphasia. This is not a clinical measure.

## Demo in the Simulator

Debug build with the App Check debug token (steps 1–4 above). Results vary between runs; record what actually happens.

1. Settings → Cloud Help → **Ask each time** (the default on a new install).
2. Type "the thing you cut bread with" → **Find my word**. Guesses appear with the **On this device** badge.
3. **One is close** → tap a near guess. New guesses come from this device again; nothing is sent.
4. **None of these** → the "Ask Cloud Help for this word?" sheet shows exactly what would be sent and the free-tier note.
5. **Not now** → "Nothing was sent", and your description stays in the box.
6. **Find my word** → **None of these** → **Send this once** → guesses with the **Cloud** badge (one request).
7. Optional: add a saved word in My words and describe something that uses it. The sheet shows it as "…".
8. Settings → **Always**: Home shows "Cloud Help: always" and the free-tier note. **Never**: None of these offers to describe it another way, and nothing is sent.

## What is and isn't verified

| | Status |
|---|---|
| Simulator, Debug, App Check debug provider | Flows above checked in the iPhone Simulator. iPad Simulator: layout checked in landscape and dark mode |
| Physical iPad (10th gen, no Apple Intelligence), Debug, debug provider | Installs and runs. With no on-device model, Find opens the send sheet and nothing is sent before consent |
| Messages, sentences, practice, clues, pictures and pain check, Talk with me, communication card, therapist summary, backups, My words, Emergency ID | Checked in the iPhone Simulator (on device, plus a few live Cloud Help requests), in light, dark and large text. Home and guesses also checked at iPad width. Share sheet and VoiceOver not checked |
| Release code path | Compiles unsigned. It selects only `AppAttestProvider`, with no debug provider or debug log lines |
| Signed Release, App Attest at runtime, archive, TestFlight | **Not verified.** The team is a free Personal Team, whose profile doesn't include App Attest. Distribution needs a paid Apple Developer Program team |

## Layout

```
ios/
  WordbridgeCore/   pure logic + XCTest (mirrors web/src/*.ts)
  Wordbridge/       app: WordbridgeApp (Firebase + App Check), AIService (Firebase AI Logic),
                    AppModel (lookup and message flow, saved words), Tools (messages, practice), Aids (pictures, talk, card, backups), Speech (SpeechAnalyzer, TTS), Views, EvalView
```

Debug builds also accept `-wbCue "text"`, which prefills the description, and print `WBROUTE` lines (the route and the Firebase `modelVersion`) for test evidence. They also print `WBPROMPT` lines, the prompt text of cloud-capable calls; Release builds never print it.
