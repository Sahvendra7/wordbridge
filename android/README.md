# Wordbridge for Android

How to run it is in the [setup guide](../docs/architecture.md#android).

## Signed release

Add these to the git-ignored `android/local.properties`, then run `./gradlew bundleRelease`:

```
UPLOAD_STORE_FILE=/path/to/upload.jks
UPLOAD_STORE_PASSWORD=...
UPLOAD_KEY_ALIAS=...
UPLOAD_KEY_PASSWORD=...
```

Without them the bundle is unsigned. Signing was checked with a throwaway key. The release build uses Play Integrity and does not contain the App Check debug token.

## If you ever publish on Google Play

There is no plan to publish now. Only the account owner can do these:

1. Open a Play Console account and create an upload key. Keep the key safe and out of the repo.
2. Link Play Integrity to the Firebase project's Google Cloud project, and add the app signing key's SHA-256 to the Android app in Firebase. Until then, a release build gets no Cloud help.
3. Deploy the website so https://wordbridge-hybrid-cxeg.web.app/privacy.html exists, and enter that address in Play Console.
4. Fill in the health apps declaration, Data safety and content rating.
5. New personal accounts need 12 testers for 14 days before a public release.
6. Decide how people report bad AI answers. The report button opens a public GitHub page that needs an account. Google Play asks for reporting inside the app, so this may not be enough.

Not tested: Gemini Nano on the device, TalkBack, Play Integrity. An earlier build ran on one physical phone (OnePlus Nord 5), including one spoken description; the newest screens were checked on an emulator only.
