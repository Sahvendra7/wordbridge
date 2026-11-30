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

## Benchmark

Settings → Benchmark runs the published 40-cue set (`eval/cues-v1.json`, bundled) through the app's own Firebase client and App Check, on-device, in the cloud, hybrid, or **device then Cloud Help on a miss** (the app's own None-of-these loop). For automated runs, launch with `-wbEval deviceOnly|cloudOnly|hybrid|escalate`. Each run writes `Documents/eval-<route>-<time>.json`.

All cues are synthetic, written by the team, not by people with aphasia. This is not a clinical measure.

## Layout

```
ios/
  WordbridgeCore/   pure logic + XCTest (mirrors web/src/*.ts)
  Wordbridge/       app: WordbridgeApp (Firebase + App Check), AIService (Firebase AI Logic),
                    AppModel (lookup flow), Speech (SpeechAnalyzer, TTS), Views, EvalView
```

Debug builds also accept `-wbCue "text"`, which prefills the description, and print `WBROUTE` lines (the route and the Firebase `modelVersion`) for test evidence. They also print `WBPROMPT` lines, the prompt text of cloud-capable calls; Release builds never print it.
