# Architecture

## Who does what

| Layer | Job | What can leave the device |
|---|---|---|
| **On-device model**: Gemini Nano in Chrome and on supported Android phones, Apple Foundation Models on iPhone and iPad | First five guesses, "One is close", short messages, and sentences on the web and iPhone | Nothing |
| **Cloud model**: `gemini-3.5-flash-lite` through Firebase AI Logic | One rescue per word after "Not it", plus sentences and messages when the person asks | The text on the preview screen, with saved words hidden |
| **Plain code**: `web/src/`, `ios/WordbridgeCore`, `android/.../Core.kt` and `Tools.kt` | Cleans and ranks guesses, hides saved words, picks the route, asks for consent, runs the safety check, spaces practice | Nothing |

A small safety model (`shared/safetyModel.json`) also runs on the device, inside the safety check. It never writes text.

## Rules the code enforces

- **Preview equals payload.** The text on the consent screen is the text handed to the SDK. `web/src/network.test.ts` compares the two on the real request.
- **Saved words are hidden.** Each saved word becomes `…` in the description and leaves the list of rejected guesses. Matching covers accents, Hindi, Arabic prefixes, Japanese and Chinese, and regular plurals. It misses irregular ones, such as "knives" for a saved "knife".
- **Emergency ID details are hidden when they are spotted.** Names, contacts, medicines and allergies are matched word by word, phone numbers in any spacing, and conditions as whole phrases. Everyday words such as "none", "daily" and "daughter" stay (`emergencyCommonWords` in `shared/tools.json`). Misspellings, blood type and the "How to help me" note are not covered, so the preview asks people to check the text. All three apps pass the same cases in `shared/tool-vectors.json`.
- **Private words come back.** In sentences the cloud sees `[word]`, and in messages `[word1]`. The device puts the real word back. A message that lost a hidden word is dropped.
- **Never means never.** With Cloud help set to Never, the web app skips Firebase, App Check, and Remote Config completely; Android skips App Check installation; iOS configures FirebaseCore locally for on-device `FirebaseAILogic` sessions without instantiating a cloud model; and no user text or cloud request leaves the device on any platform.
- **On-device fails closed.** With no on-device model, an on-device request fails instead of going to the cloud. We added this after an "only on device" request in the SDK went to the cloud.
- **The small model sees few saved words.** At most three that fit the description. Given the whole list, it repeated the list instead of guessing.
- **The last three words found** help the on-device model with the next one. They live in memory only and are never in a cloud request.

## One source for three apps

`shared/` holds the prompts, safety terms, safety model, picture board, sound data, tool text and icons.

- The web app imports `shared/` directly, and the Android build copies it.
- Xcode only bundles files inside its own folders, so `node scripts/sync-shared.mjs` copies them there. CI runs it with `--check` and fails if a copy is old.
- `shared/safety-vectors.json` holds 676 safety decisions and `shared/tool-vectors.json` holds the expected hints, practice dates, summaries and backups. All three test suites check them.

After changing a safety file, run:

```bash
node scripts/sync-shared.mjs
node --experimental-strip-types web/scripts/safety-vectors.ts
```

After changing a tool rule, run:

```bash
node --experimental-strip-types web/scripts/tool-vectors.ts
```

Then run all three test suites. [`ci.yml`](../.github/workflows/ci.yml) runs them on every push, with both safety benchmarks.

## Backup file (`.wordbridge`)

One JSON file holds My words, clues, photos and practice. Emergency ID is not included. A file made in one app opens in the other two.

| Field | Value |
|---|---|
| `format`, `version` | `wordbridge-backup`, `1` |
| `kdf`, `iterations` | `PBKDF2-SHA-256`, 600,000 (files between 100,000 and 5,000,000 open) |
| `cipher` | `AES-256-GCM` |
| `salt`, `iv` | 16 and 12 random bytes, base64 |
| `data` | The encrypted entries, base64 |

The passphrase needs at least 8 characters and is normalised, so the same words typed on another keyboard still open the file. Every field is checked after unlocking, and one bad entry refuses the whole file. A lost passphrase can't be recovered.

## App Check

| App | Development | Release |
|---|---|---|
| Web | Debug token in a git-ignored file | reCAPTCHA Enterprise, live on the hosted site |
| iPhone and iPad | Debug token passed at launch | App Attest. It needs a paid Apple Developer account, so it is not tested |
| Android | Debug token from `local.properties` | Play Integrity. It must first be linked in Play Console, so it is not tested and release builds get no Cloud help until then |

`web/src/build.test.ts` builds the web app with a fake debug token and fails if the token reaches the output.

## Remote Config (web only)

| Key | Default | Limits |
|---|---|---|
| `default_cloud_model` | `gemini-3.5-flash-lite` | Letters, digits, `.`, `_`, `-` |
| `extra_medicine_keywords` | empty | 2 to 40 characters each. They can only add warnings |
| `cloud_timeout_ms` | 30,000 | 5,000 to 90,000 |
| `retry_delay_ms` | 5,000 | 1,000 to 30,000 |
| `demo_banner_enabled` | true | |

If the fetch fails or the device is offline, the defaults stay in use.

## Web app

Next.js 16 (static export), React 19, TypeScript, Tailwind CSS 4 and Motion, served as plain files by Firebase Hosting. `web/public/sw.js` keeps the app working offline after one visit. State lives in `web/src/store.ts`, screens in `web/src/ui/`, and colours in `web/src/app/tokens.css`.

## Setup

### Web

```bash
cd web
npm ci
cp .env.example .env.local
npm run dev
```

Open http://localhost:3000/judge. The replay needs no key. For live Cloud help, set `NEXT_PUBLIC_RECAPTCHA_SITE_KEY` in `.env.local` and a registered App Check debug token in `.env.development.local`. Live on-device guesses need desktop Chrome with Gemini Nano.

### iPhone and iPad

You need Xcode 27.2 and your own Firebase config. Follow [`ios/README.md`](../ios/README.md).

### Android

You need JDK 17 and Android SDK platform 37.2.

1. Put your Firebase `google-services.json` in `android/app/`.
2. In `android/local.properties`, set `sdk.dir` and `APP_CHECK_DEBUG_TOKEN`. Create the token with `firebase appcheck:debugtokens:create`.
3. Run `./gradlew installDebug` in `android/`.

The debug APK contains that token, so don't share it. For signed builds, see [`android/README.md`](../android/README.md).

### Tests

```bash
cd web && npm test
cd ios/WordbridgeCore && swift test
cd android && ./gradlew testDebugUnitTest
```
