plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
}
android {
    namespace = "com.application.rdagent.sandbox"
    compileSdk = 36
    defaultConfig {
        applicationId = "com.application.rdagent.sandbox"
        minSdk = 24
        targetSdk = 35
        versionCode = 1
        versionName = "0.1.0"
    }
    testOptions {
        unitTests.isIncludeAndroidResources = true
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
    buildFeatures { compose = true }
}
androidComponents { beforeVariants { variant -> variant.enable = variant.buildType == "debug" } }
kotlin { jvmToolchain(17) }
dependencies {
    coreLibraryDesugaring(libs.desugar.jdk.libs)
    implementation(project(":agent:common"))
    implementation(project(":agent:dashboard"))
    implementation(project(":agent:recharge"))
    implementation(project(":agent:bbps"))
    implementation(project(":agent:credit"))
    implementation(project(":agent:settlement"))
    implementation(project(":agent:dmt"))
    implementation(project(":agent:aeps"))
    implementation(project(":agent:upi"))
    implementation(project(":agent:pg"))
    implementation(project(":agent:cms"))
    implementation(project(":agent:network"))

    implementation(libs.activity.compose)
    implementation(platform(libs.compose.bom))
    implementation(libs.compose.material3)

    testImplementation(libs.junit)
    testImplementation(libs.coroutines.test)
}
