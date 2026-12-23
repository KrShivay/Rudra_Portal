import java.security.cert.CertificateFactory
import java.security.cert.X509Certificate
import org.gradle.api.file.DirectoryProperty
import org.gradle.api.file.RegularFileProperty
import org.gradle.api.tasks.InputFile
import org.gradle.api.tasks.Optional
import org.gradle.api.tasks.OutputDirectory
import org.gradle.api.tasks.PathSensitive
import org.gradle.api.tasks.PathSensitivity
import org.gradle.api.tasks.TaskAction

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
}

android {
    namespace = "dev.rd.onboarding.demo"
    compileSdk = 36

    defaultConfig {
        applicationId = "dev.rd.onboarding.demo"
        minSdk = 24
        targetSdk = 35
        versionCode = 1
        versionName = "0.1.0"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        // Host address for api.v2.localhost in the local-deploy demo: the emulator's host alias by
        // default; 127.0.0.1 on a physical device with `adb reverse tcp:8443 tcp:8443`.
        val localHost = providers.gradleProperty("onboardingLocalHost").getOrElse("10.0.2.2")
        require(Regex("""^\d{1,3}(\.\d{1,3}){3}$""").matches(localHost)) { "onboardingLocalHost must be an IPv4 address" }
        resValue("string", "demo_local_host_address", localHost)
    }

    compileOptions {
        isCoreLibraryDesugaringEnabled = true
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }
}

abstract class GenerateDebugNetworkResources : DefaultTask() {
    @get:InputFile
    @get:PathSensitive(PathSensitivity.NONE)
    abstract val template: RegularFileProperty

    @get:Optional
    @get:InputFile
    @get:PathSensitive(PathSensitivity.NONE)
    abstract val localCa: RegularFileProperty

    @get:OutputDirectory
    abstract val output: DirectoryProperty

    @TaskAction
    fun generate() {
        val resources = output.get().asFile
        val bundledCa = resources.resolve("raw/onboarding_local_ca.der")
        val caConfig = localCa.orNull?.asFile?.let { source ->
            val cert = source.inputStream().use {
                CertificateFactory.getInstance("X.509").generateCertificate(it) as X509Certificate
            }
            require(cert.basicConstraints >= 0) { "onboardingLocalCa must be a CA certificate" }
            bundledCa.parentFile.mkdirs()
            bundledCa.writeBytes(cert.encoded)
            """
                <domain-config>
                    <domain>api.v2.localhost</domain>
                    <trust-anchors>
                        <certificates src="system" />
                        <certificates src="@raw/onboarding_local_ca" />
                    </trust-anchors>
                </domain-config>
            """.trimIndent()
        } ?: run {
            bundledCa.delete()
            ""
        }
        val config = resources.resolve("xml/demo_debug_network_security.xml")
        config.parentFile.mkdirs()
        config.writeText(template.get().asFile.readText().replace("<!-- local-deploy-ca -->", caConfig))
    }
}

val debugNetworkResources = tasks.register<GenerateDebugNetworkResources>("generateDebugNetworkResources") {
    template.set(layout.projectDirectory.file("src/debug/network_security.xml"))
    localCa.set(layout.file(providers.gradleProperty("onboardingLocalCa").map { rootProject.file(it) }))
    output.set(layout.buildDirectory.dir("generated/onboardingDebugNetwork/res"))
}

androidComponents.onVariants(androidComponents.selector().withBuildType("debug")) { variant ->
    variant.sources.res?.addGeneratedSourceDirectory(debugNetworkResources, GenerateDebugNetworkResources::output)
}

kotlin {
    jvmToolchain(17)
}

dependencies {
    coreLibraryDesugaring(libs.desugar.jdk.libs)
    implementation(project(":onboarding"))
    implementation(libs.activity.compose)
    implementation(libs.core.splashscreen)
    implementation(platform(libs.compose.bom))
    implementation(libs.compose.material3)
    androidTestImplementation(platform(libs.compose.bom))
    androidTestImplementation(libs.compose.ui.test.junit4)
    androidTestImplementation(libs.junit)
    androidTestImplementation(libs.espresso.core)
    androidTestImplementation(libs.test.runner)
    androidTestImplementation(libs.test.rules)
    androidTestImplementation(libs.test.ext.junit)
}
