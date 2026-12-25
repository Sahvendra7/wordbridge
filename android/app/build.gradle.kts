import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.plugin.compose")
    id("com.google.gms.google-services")
}

val local = Properties().apply { rootProject.file("local.properties").takeIf { it.exists() }?.inputStream()?.use(::load) }

android {
    namespace = "app.wordbridge.hybrid"
    compileSdk { version = release(37) { minorApiLevel = 2 } }
    defaultConfig {
        applicationId = "app.wordbridge.hybrid"
        minSdk = 26 // Firebase on-device inference
        targetSdk = 37
        versionCode = 1
        versionName = "1.0"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }
    // The upload key and its passwords stay in local.properties. Without them the release build is unsigned.
    val upload = local.getProperty("UPLOAD_STORE_FILE")?.let { path ->
        signingConfigs.create("upload") {
            storeFile = file(path)
            storePassword = local.getProperty("UPLOAD_STORE_PASSWORD")
            keyAlias = local.getProperty("UPLOAD_KEY_ALIAS")
            keyPassword = local.getProperty("UPLOAD_KEY_PASSWORD")
        }
    }
    buildTypes {
        // The private App Check token goes into debug builds only, so a debug APK must never be shared.
        debug { local.getProperty("APP_CHECK_DEBUG_TOKEN")?.let { resValue("string", "firebase_app_check_debug_token", it) } }
        release {
            signingConfig = upload
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
        }
    }
    buildFeatures { compose = true; buildConfig = true; resValues = true }
    // The same rule tests run on the computer and on the phone: Android's regex engine differs from Java's,
    // and hiding private words depends on it.
    sourceSets["androidTest"].kotlin.directories.add("src/test/kotlin")
    for (tests in listOf("test", "androidTest")) sourceSets[tests].resources.directories.add("../../shared") // safety-vectors.json, tool-vectors.json
}

// Prompt, safety terms, medicine names and picture board come from the same files the web app uses.
val sharedFiles = tasks.register<SharedFiles>("sharedFiles") {
    from.from("../../shared/prompt.txt", "../../shared/message-prompt.txt", "../../shared/safety-terms.json", "../../shared/board.json", "../../shared/icons.json", "../../shared/drugLexicon.json", "../../shared/pause-rules.json", "../../shared/safetyModel.json", "../../shared/tools.json", "../../shared/phoneticsData.json")
}
androidComponents.onVariants { it.sources.resources?.addGeneratedSourceDirectory(sharedFiles, SharedFiles::out) }

abstract class SharedFiles : DefaultTask() {
    @get:InputFiles abstract val from: ConfigurableFileCollection
    @get:OutputDirectory abstract val out: DirectoryProperty
    @get:Inject abstract val fs: FileSystemOperations
    @TaskAction fun copy() { fs.sync { from(this@SharedFiles.from); into(out.dir("wordbridge")) } }
}

dependencies {
    implementation(platform("com.google.firebase:firebase-bom:35.3.0"))
    implementation("com.google.firebase:firebase-ai")
    implementation("com.google.firebase:firebase-ai-ondevice:16.0.0-beta09")
    implementation("com.google.firebase:firebase-appcheck")
    debugImplementation("com.google.firebase:firebase-appcheck-debug")
    releaseImplementation("com.google.firebase:firebase-appcheck-playintegrity")

    implementation(platform("androidx.compose:compose-bom:2026.12.00"))
    implementation("androidx.compose.material3:material3")
    implementation("androidx.activity:activity-compose:1.13.1")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.11.1")

    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20250517") // Android has it built in; computer tests do not
    androidTestImplementation("androidx.test:runner:1.7.0")
    androidTestImplementation("junit:junit:4.13.2")
}
