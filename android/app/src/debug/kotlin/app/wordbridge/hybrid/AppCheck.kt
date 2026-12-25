package app.wordbridge.hybrid

import com.google.firebase.Firebase
import com.google.firebase.appcheck.appCheck
import com.google.firebase.appcheck.debug.DebugAppCheckProviderFactory

/** Uses the private token from local.properties. */
fun installAppCheck() = Firebase.appCheck.installAppCheckProviderFactory(DebugAppCheckProviderFactory.getInstance())
