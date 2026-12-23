plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
}

android {
    namespace = "dev.rd.kit.demo"
    compileSdk = 36

    defaultConfig {
        applicationId = "dev.rd.kit.demo"
        minSdk = 24
        targetSdk = 35
        versionCode = 1
        versionName = "0.1.0"
    }

    lint {
        abortOnError = true
        warningsAsErrors = false
        checkDependencies = true
    }

    compileOptions {
        isCoreLibraryDesugaringEnabled = true
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        compose = true
    }

    // The shop-visit journey is read from the shared contract samples (single source, no copy).
    sourceSets["main"].assets.srcDir(rootProject.file("../../contracts/sdk-config/samples"))
}

androidComponents {
    beforeVariants { variant ->
        variant.enable = variant.buildType == "debug"
    }
}

kotlin {
    jvmToolchain(17)
}

dependencies {
    coreLibraryDesugaring(libs.desugar.jdk.libs)
    implementation(project(":ui"))
    implementation(project(":core"))
    implementation(project(":camera"))
    implementation(project(":location"))
    implementation(project(":forms"))
    implementation(project(":biometric"))
    implementation(libs.serialization.json)
    implementation(libs.activity.compose)
    implementation(platform(libs.compose.bom))
    implementation(libs.compose.material3)
}
