plugins {
    alias(libs.plugins.android.library)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
}
android {
    namespace = "com.application.rdagent.common"
    compileSdk = 36
    defaultConfig { minSdk = 24; consumerProguardFiles("consumer-rules.pro") }
    testOptions {
        targetSdk = 35
        unitTests.isIncludeAndroidResources = true
    }
    lint { targetSdk = 35; abortOnError = true; warningsAsErrors = false; checkDependencies = true }
    compileOptions { isCoreLibraryDesugaringEnabled = true; sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    buildFeatures { compose = true }
}
kotlin { jvmToolchain(17) }
dependencies {
    coreLibraryDesugaring(libs.desugar.jdk.libs)
    api(project(":ui"))
    api(project(":core"))
    api(project(":session"))
    api(project(":biometric"))
    api(project(":location"))
    implementation(libs.play.integrity)
    api(libs.navigation.compose)
    implementation(libs.coroutines.android)
    implementation(libs.serialization.json)
    debugImplementation(libs.compose.ui.test.manifest)
    testImplementation(libs.compose.ui.test.manifest)
    testImplementation(libs.junit)
    testImplementation(libs.coroutines.test)
    testImplementation(libs.robolectric)
    testImplementation(libs.compose.ui.test.junit4)
}
