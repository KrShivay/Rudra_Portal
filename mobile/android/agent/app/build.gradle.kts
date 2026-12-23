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
    alias(libs.plugins.kotlin.serialization)
}

val debugHostAddress: String = (project.findProperty("rdagent.debugHostAddress") as String?)
    ?.takeIf { it.isNotBlank() } ?: "10.0.2.2"
val releaseBaseUrlProp: String? = (project.findProperty("rdagent.baseUrl") as String?)
    ?.takeIf { it.isNotBlank() }
// Diagnostics are opt-in: with no DSN the Sentry SDK is never initialised.
val sentryDsn: String = (project.findProperty("rdagent.sentryDsn") as String?)?.trim().orEmpty()
val sentryEnvironment: String? = (project.findProperty("rdagent.sentryEnvironment") as String?)
    ?.trim()?.takeIf { it.isNotEmpty() }
val integrityCloudProject: Long = (project.findProperty("rdagent.integrityCloudProject") as String?)
    ?.trim()?.toLongOrNull() ?: 0L
val integritySimKey: String = (project.findProperty("rdagent.integritySimKey") as String?)
    ?.trim()?.takeIf { it.isNotEmpty() } ?: "dev-integrity-sim-key-change-me"
val requestedReleaseTask: Boolean = gradle.startParameter.taskNames.any {
    it.contains("release", ignoreCase = true)
}

if (requestedReleaseTask && releaseBaseUrlProp == null) {
    throw GradleException(
        "Missing required Gradle property 'rdagent.baseUrl' for release builds. " +
            "Pass -Prdagent.baseUrl=https://<your-bff-host>.",
    )
}

android {
    namespace = "com.application.rdagent"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.application.rdagent"
        minSdk = 24
        targetSdk = 35
        versionCode = 1
        versionName = "0.1.0"
        buildConfigField("long", "INTEGRITY_CLOUD_PROJECT_NUMBER", "${integrityCloudProject}L")
    }

    buildTypes {
        debug {
            buildConfigField("String", "DEBUG_HOST_ADDRESS", "\"$debugHostAddress\"")
            buildConfigField("String", "DEFAULT_BASE_URL", "\"https://api.v2.localhost:8443\"")
            buildConfigField("String", "SENTRY_DSN", "\"$sentryDsn\"")
            buildConfigField("String", "SENTRY_ENVIRONMENT", "\"${sentryEnvironment ?: "debug"}\"")
            buildConfigField("String", "INTEGRITY_SIM_KEY", "\"$integritySimKey\"")
        }
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro",
            )
            buildConfigField("String", "DEFAULT_BASE_URL", "\"${releaseBaseUrlProp ?: ""}\"")
            buildConfigField("String", "SENTRY_DSN", "\"$sentryDsn\"")
            buildConfigField("String", "SENTRY_ENVIRONMENT", "\"${sentryEnvironment ?: "production"}\"")
        }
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
        val bundledCa = resources.resolve("raw/rdagent_local_ca.der")
        val caConfig = localCa.orNull?.asFile?.let { source ->
            val cert = source.inputStream().use {
                CertificateFactory.getInstance("X.509").generateCertificate(it) as X509Certificate
            }
            require(cert.basicConstraints >= 0) { "rdagentLocalCa must be a CA certificate" }
            bundledCa.parentFile.mkdirs()
            bundledCa.writeBytes(cert.encoded)
            """
                <domain-config>
                    <domain>api.v2.localhost</domain>
                    <trust-anchors>
                        <certificates src="system" />
                        <certificates src="@raw/rdagent_local_ca" />
                    </trust-anchors>
                </domain-config>
            """.trimIndent()
        } ?: run {
            bundledCa.delete()
            ""
        }
        val config = resources.resolve("xml/rdagent_debug_network_security.xml")
        config.parentFile.mkdirs()
        config.writeText(template.get().asFile.readText().replace("<!-- local-deploy-ca -->", caConfig))
    }
}

val debugNetworkResources = tasks.register<GenerateDebugNetworkResources>("generateDebugNetworkResources") {
    template.set(layout.projectDirectory.file("src/debug/network_security.xml"))
    // Defaults to the local deploy CA when it exists, so debug builds reach it without a flag.
    val defaultLocalCa = File(System.getProperty("user.home"), ".rudra-local/ca/ca.pem")
    localCa.set(
        layout.file(
            providers.gradleProperty("rdagentLocalCa").map { rootProject.file(it) }
                .orElse(providers.provider { defaultLocalCa.takeIf { it.isFile } }),
        ),
    )
    output.set(layout.buildDirectory.dir("generated/rdagentDebugNetwork/res"))
}

androidComponents.onVariants(androidComponents.selector().withBuildType("debug")) { variant ->
    variant.sources.res?.addGeneratedSourceDirectory(debugNetworkResources, GenerateDebugNetworkResources::output)
}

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
    implementation(project(":agent:registration"))

    implementation(libs.activity.compose)
    implementation(libs.androidx.biometric)
    constraints {
        implementation("androidx.fragment:fragment:1.8.5") {
            because("biometric:1.1.0 pulls fragment:1.2.5, whose FragmentActivity rejects 32-bit ActivityResultRegistry requestCodes from activity:1.10.1")
        }
    }
    implementation(libs.lifecycle.process)
    implementation(libs.lifecycle.runtime.compose)
    implementation(libs.lifecycle.viewmodel.ktx)
    implementation(libs.serialization.json)
    implementation(libs.sentry.android.core)
    implementation(platform(libs.compose.bom))
    implementation(libs.compose.material3)
    implementation(libs.compose.material.icons.core)

    debugImplementation(libs.compose.ui.test.manifest)
    testImplementation(libs.compose.ui.test.manifest)
    testImplementation(libs.junit)
    testImplementation(libs.coroutines.test)
    testImplementation(libs.robolectric)
    testImplementation(libs.compose.ui.test.junit4)
}
