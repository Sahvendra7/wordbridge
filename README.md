# Wordbridge

**After a stroke, you can know exactly what you mean and still lose the word; Wordbridge guesses it on your own device, and asks before anything goes to the cloud, with your saved names hidden.**

[Live demo](https://wordbridge-hybrid-cxeg.web.app) | [`/judge` replay, no account or download](https://wordbridge-hybrid-cxeg.web.app/judge)

[Watch the demo video](https://youtu.be/sHzDfIx-3D0) (under 2 minutes)

<img src="screenshots/web-2026-12/preview-before-send.jpg" width="430" alt="A screen titled What will be sent. The names Meera and Dr. Patel are replaced by dots, above the buttons Send this once and Not now">

*The moment that matters: the names Meera and Dr. Patel are gone before anything is sent. (Recorded replay in the web app.)*

## The problem

Picture a woman at a pharmacy counter, a few months after a stroke. She can see the thing in her mind: metal, two of them, they go under the arms. The word "crutches" won't come, and the queue is getting longer.

This is aphasia. The mind is intact, but the word is out of reach. A chatbot could guess it, but what she is trying to say often holds a name, a doctor or a medicine, and she should decide who gets to read that.

## What it does

Wordbridge runs on the web, on iPhone and iPad, and on Android, with the same main tools on each.

### 1. Describe it, get five words

<img src="screenshots/ios/sim-on-device-firebase.png" width="210" align="right" alt="iPhone screen with five guesses for the thing you hang your coat on, marked On this device, nothing sent">

1. **She says or types** what she can: "the thing you hang your coat on".
2. **The AI on her device** makes five guesses, usually in about a second.
3. **Code** cleans the list and puts words with the right first letter on top.
4. **She taps a word** to hear it or show it in large letters.

If one guess is near, **One is close** looks again around that word, still on the device. If she would rather find it herself, **Give me clues instead** offers a clue, then letters, then the word.

*Nothing is sent, so there is nothing to approve. (Live run, iPhone Simulator.)*

<br clear="right">

### 2. Not it? Ask the cloud once

<img src="screenshots/android/guesses.png" width="210" align="right" alt="Android screen with five Cloud help guesses starting with cane, marked Cloud help, sent once">

1. **She taps "Not it".**
2. **Code** hides her saved words and shows the exact text that would be sent.
3. **She decides:** "Send this once" or "Not now".
4. **Gemini** gives five new guesses, marked as coming from the cloud.

The same consent step covers **sentences** built around the word and **short messages** built from a few loose words.

*Here the saved name "meera" stayed on the phone, and Gemini saw "… gave me the thing you lean on to walk". (Live run, Android emulator.)*

<br clear="right">

### 3. Keep the word

<img src="screenshots/ios/practice.png" width="210" align="right" alt="A practice card that says it goes up when it rains, under a bridge with two of five planks built">

1. **She taps "Practise my words".**
2. **Code, with no AI,** shows her own description as the clue: "it goes up when it rains".
3. **She says the word,** or asks for a hint: beats, first sound, then half the word.
4. **A plank is added to the bridge.** Amber means she said it alone, blue means she had help.

Words she misses come back sooner. There are no points or badges, and "Stop here" ends it at any time.

*Works offline. (iPhone Simulator.)*

<br clear="right">

### The hard case: a private name inside the clue

> She says: "**Meera** holds it, **Dr. Patel** said, for walking after the fall, two of them under the arms"
>
> Gemini sees: "**…** holds it, **…** said, for walking after the fall, two of them under the arms"
>
> Gemini answers: **crutches**, walker, slings, canes, casts

The names never leave the device, and the word is still found. Try it as example 4 in the [replay](https://wordbridge-hybrid-cxeg.web.app/judge). When the found word is itself private, the cloud sees only `[word]`, and the device puts the real word back into the sentence.

**Also included, all offline:** a picture board with a pain check, a "Talk with me" screen for the other person, a communication card, an Emergency ID, and locked backups that move between the three apps.

## For judges

| Criterion | Where to look |
|---|---|
| **Innovation and Originality, 25%** | Device first, one consented rescue, names hidden: examples 2, 3 and 4 in [`/judge`](https://wordbridge-hybrid-cxeg.web.app/judge) |
| **Technical Implementation, 25%** | Web, SwiftUI and Kotlin apps that read the same [`shared/`](shared) files, with [CI](https://github.com/Sahvendra7/wordbridge/actions/workflows/ci.yml) checking the same 676 safety decisions in each: [architecture](docs/architecture.md) |
| **Real World Impact, 20%** | Built from published aphasia studies in the UK, US, Australia, Canada and South Africa: [design notes](docs/clinical-design.md) |
| **AI Integration and Responsible Use, 15%** | [`network.test.ts`](web/src/network.test.ts) proves that the text sent is the text previewed, with no saved word in it. Misses are published too: [benchmarks](docs/benchmarks.md) |
| **User Experience and Presentation, 15%** | The [live app](https://wordbridge-hybrid-cxeg.web.app), and the replay with **Under the hood** open to see the route, timing and payload |

## How it uses Firebase AI Logic

| Feature | What it does here | What breaks without it |
|---|---|---|
| **On-device inference** | One SDK runs Gemini Nano in Chrome, Apple Foundation Models on iPhone, and Gemini Nano on supported Android phones | Private first guesses, "One is close" and offline guessing stop working |
| **Hybrid routing** | "Always" mode tries the device first and falls back to Gemini. The app reads back which model answered, so the label on each answer is true | We would have to write and test our own fallback on each platform |
| **Cloud inference** | Gemini 3.5 Flash-Lite, called straight from the app with no server of ours | The rescue after "Not it" and cloud sentences are gone |
| **App Check** | Blocks AI requests that don't come from our apps | Anyone could use up the Gemini quota |
| **Remote Config** (web) | Changes the cloud model or adds medicine words without a new release | Each change needs a new deploy |

Practice, pictures and Emergency ID would still work. Guessing a word would not.

**Slay Hacks sponsor Adaption** translated and invented our synthetic test descriptions in six languages, and hosted the five open models we compared with Gemini. Those descriptions showed that our word lists missed most risky descriptions, which led us to train a small safety model. No user text ever goes to Adaption.

## How it works

```mermaid
flowchart TD
  P1([Person describes the word]) --> D[AI on the device<br/>five guesses]
  D --> C1[Code<br/>cleans, ranks, safety check]
  C1 --> P2([Person picks a word])
  P2 -->|One is close| D
  P2 -->|Not it| C2[Code<br/>hides saved words, shows exact text]
  C2 --> P3([Person decides])
  P3 -->|Not now| P1
  P3 -->|Send this once| G[Gemini in the cloud<br/>five new guesses]
  G --> C1
  classDef ai fill:#dbe6ff,stroke:#2b3a67,color:#111
  classDef code fill:#fdf0d5,stroke:#a35c00,color:#111
  classDef person fill:#e3f1e6,stroke:#1f7a4d,color:#111
  class D,G ai
  class C1,C2 code
  class P1,P2,P3 person
```

- **AI (blue)** guesses words, and writes sentences and messages. That is all it does.
- **Code (amber)** hides names, picks the route, checks first letters, spaces practice, and adds medicine and emergency notes. The notes come from word lists and a small on-device model we trained, never from the model that guesses.
- **The person (green)** chooses the word and approves each cloud request. In Settings, "Always" skips the question, and "Never" stops the web app from contacting Google at all.

## Try it

**1. In your browser, 1 minute.** Open [`/judge`](https://wordbridge-hybrid-cxeg.web.app/judge) and step through five examples. They replay real recorded model output, and nothing needs installing.

**2. On your computer, no install or key.** With Node 24, this runs 42 tests on the safety, privacy, prompt and practice rules in a few seconds:

```bash
git clone https://github.com/Sahvendra7/wordbridge.git
cd wordbridge/web
node --test --experimental-strip-types --no-warnings \
  src/safety.test.ts src/mywords.test.ts \
  src/prompt.test.ts src/practice.test.ts
```

**3. The web app, still no key.** From the same `web` folder, run this, then open http://localhost:3000/judge:

```bash
npm ci
cp .env.example .env.local
npm run dev
```

**4. Every test,** from the main folder. The second needs a Mac with Xcode, and the third needs the Android setup below:

```bash
npm --prefix web test
swift test --package-path ios/WordbridgeCore
android/gradlew -p android testDebugUnitTest
```

**Live AI on your own copy** needs Firebase keys:

| App | You need | Steps |
|---|---|---|
| **Web** | reCAPTCHA site key and an App Check debug token. Chrome on a computer for on-device guesses | [Web setup](docs/architecture.md#web) |
| **iPhone and iPad** | Xcode 27.2, a Firebase config file. App Attest, for release builds, needs a paid Apple account | [iOS setup](ios/README.md) |
| **Android** | JDK 17, SDK 37.2, a Firebase config file. Release builds need Play Integrity linked first | [Android setup](docs/architecture.md#android) |

## Results

**38 of 40 descriptions had the right word in the top five, and 37 of the 40 never left the device.** The other three went to Gemini after a miss, and it found one. The descriptions are synthetic. [Raw run](eval/results/web-escalate-2026-11-30.json).

| Test | Result | Evidence |
|---|---|---|
| On the device only, Chrome (separate run) | 36 of 40, median 0.86 s | [Raw run](eval/results/web-device-2026-11-30.json) |
| iPhone Simulator, device then cloud | 40 of 40, with 10 from the cloud (30 of 40 on the device alone) | [Raw run](eval/results/ios-sim-escalate-2026-11-30.json) |
| Cloud help in Spanish, Hindi, Arabic, Japanese and Chinese | 361 of 372 | [Raw run](eval/results/languages-models-2026-12-25.json) |
| Medicine and emergency notes, blind test in six languages | 162 of 416 caught, up from 93 without our model, and 0 false alarms in 65 | [Raw run](eval/results/safety-languages-v3-mlv4-2026-12-25.json) |
| Automated tests | 151 web, 37 iPhone, 21 Android | [CI runs](https://github.com/Sahvendra7/wordbridge/actions/workflows/ci.yml) |

Methods, other models and weaker results are in [benchmarks](docs/benchmarks.md).

## Scope

- **Not a medical tool.** No one with aphasia and no speech therapist has tested it yet. That is the next step.
- **A missing safety note does not mean something is safe.** The check still misses most risky descriptions in the blind test above.
- **AI can be wrong.** Sentences sometimes add a detail, so the app asks people to check them. Translations and non-English safety words have not been checked by native speakers.
- **Where it has run:** Chrome, iPhone and iPad Simulators, one physical iPad, an Android emulator and, in an earlier build, one Android phone. Not a physical iPhone. On-device guessing on Android is built but untested, because neither Android device had Gemini Nano, and sentences there need Cloud help.
- **Free Gemini tier.** Google may review text sent to the cloud. The app says so before each send.

We used AI coding assistants to build and test Wordbridge.

## Deeper docs

- [Benchmarks](docs/benchmarks.md): every test, table and method
- [Design and studies](docs/clinical-design.md): the research behind each tool
- [Architecture](docs/architecture.md): layers, shared files, backup format, App Check, setup
- [iPhone and iPad app](ios/README.md) and [Android app](android/README.md)

[Apache License 2.0](LICENSE). Icons from [Phosphor](https://phosphoricons.com) (MIT) and the [Atkinson Hyperlegible Next](https://www.brailleinstitute.org/freefont) font (OFL): [licences](web/public/licenses.txt).
