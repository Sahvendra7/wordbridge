// Wordbridge for iPhone and iPad: describe a word → five guesses (on-device first) → confirm → tap to speak.
import SwiftUI
import FirebaseCore
import FirebaseAppCheck

@main struct WordbridgeApp: App {
    @State private var model: AppModel

    init() {
        // App Check must be set before FirebaseApp.configure(), and FirebaseCore must be configured
        // before FirebaseAILogic creates even on-device SystemLanguageModel sessions.
        #if DEBUG
        setvbuf(stdout, nil, _IOLBF, 0) // WBROUTE / WBEVAL evidence lines reach a redirected stdout immediately
        // Simulator and development installs. The token comes from the AppCheckDebugToken environment
        // variable (scheme or launch environment), never from source. See ios/README.md.
        AppCheck.setAppCheckProviderFactory(AppCheckDebugProviderFactory())
        #else
        AppCheck.setAppCheckProviderFactory(AppAttestFactory())
        #endif
        FirebaseApp.configure()
        Font.registerAtkinson()
        _model = State(initialValue: AppModel())
    }

    var body: some Scene {
        WindowGroup { RootView().environment(model) }
    }
}

/// Release builds attest with App Attest (iOS 14+, real devices only).
final class AppAttestFactory: NSObject, AppCheckProviderFactory {
    func createProvider(with app: FirebaseApp) -> AppCheckProvider? { AppAttestProvider(app: app) }
}
