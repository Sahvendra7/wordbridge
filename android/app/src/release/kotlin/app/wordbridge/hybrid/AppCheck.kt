package app.wordbridge.hybrid

import com.google.firebase.Firebase
import com.google.firebase.appcheck.appCheck
import com.google.firebase.appcheck.playintegrity.PlayIntegrityAppCheckProviderFactory

/** Google Play confirms the app is genuine. It works only for a copy installed from Play, once Play Integrity is set up in Firebase. */
fun installAppCheck() = Firebase.appCheck.installAppCheckProviderFactory(PlayIntegrityAppCheckProviderFactory.getInstance())
