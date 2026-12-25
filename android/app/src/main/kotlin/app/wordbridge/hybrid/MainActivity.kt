package app.wordbridge.hybrid

import android.app.Application
import android.content.Context
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.lifecycle.viewmodel.compose.viewModel

private var appCheckInstalled = false
fun ensureAppCheckInstalled() {
    if (appCheckInstalled) return
    appCheckInstalled = true
    installAppCheck()
}

class WordbridgeApp : Application() {
    override fun onCreate() {
        super.onCreate()
        val mode = getSharedPreferences("wordbridge", Context.MODE_PRIVATE).getString("cloudMode", null)
        if (mode != CloudMode.Never.name) ensureAppCheckInstalled()
    }
}

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent { WordbridgeTheme { WordbridgeScreens(viewModel()) } }
    }
}
