package dev.rd.kit.core

import dev.rd.kit.core.config.BrandConfig
import dev.rd.kit.core.config.BrandLocales
import dev.rd.kit.core.config.BrandRadii
import dev.rd.kit.core.config.BrandTypography
import dev.rd.kit.core.config.FontConfig
import dev.rd.kit.core.config.FontPreset
import dev.rd.kit.core.config.HttpStatusMatcher
import dev.rd.kit.core.config.JourneyConfig
import dev.rd.kit.core.config.JourneyEntry
import dev.rd.kit.core.config.NextTarget
import dev.rd.kit.core.config.OfflineConfig
import dev.rd.kit.core.config.ReviewStep
import dev.rd.kit.core.config.SubmitBodyFormat
import dev.rd.kit.core.config.SubmitMethod
import dev.rd.kit.core.config.SubmitSuccessConfig
import dev.rd.kit.core.config.SubmitTarget
import dev.rd.kit.core.config.TextRef
import dev.rd.kit.core.i18n.KitStrings
import dev.rd.kit.core.i18n.LocaleDescriptor
import dev.rd.kit.core.i18n.MessagePack
import dev.rd.kit.core.repo.BundledBrand

/**
 * Debug-only in-memory simulated backend for demos and offline development.
 * Provides responses for brand, sample journeys (`attendance`, `shop_visit`), and EN/HI packs.
 */
object SimulatedBackend : SimulatedBackendHandle {

    val defaultBrand: BrandConfig = BundledBrand.default

    val partnerBrand: BrandConfig = BrandConfig(
        key = "sahayog-partner",
        palette = "emerald-green",
        appName = TextRef(key = "brand.sahayog.appName", en = "Sahayog Field"),
        logoUrl = "https://partner.sahayog.example/assets/logo.png",
        radii = BrandRadii(xs = 4.0, sm = 8.0, md = 10.0, lg = 14.0, xl = 18.0, pill = 999.0),
        typography = BrandTypography(
            font = FontConfig.Preset(FontPreset.SYSTEM),
            pageTitle = 22.0,
            sectionTitle = 16.0,
            body = 14.0,
            small = 13.0,
            caption = 12.0,
        ),
        locales = BrandLocales(default = "en", enabled = listOf("en", "hi")),
    )

    val locales: List<LocaleDescriptor> = listOf(
        LocaleDescriptor(tag = "en", englishName = "English", nativeName = "English", script = "Latn", direction = "ltr"),
        LocaleDescriptor(tag = "hi", englishName = "Hindi", nativeName = "हिन्दी", script = "Deva", direction = "ltr", fallbackChain = listOf("en")),
    )

    val chromePackEn: MessagePack = MessagePack(
        namespace = KitStrings.NAMESPACE_CHROME,
        locale = "en",
        messages = mapOf(
            "sdk.chrome.continue" to "Continue",
            "sdk.chrome.back" to "Back",
            "sdk.chrome.cancel" to "Cancel",
            "sdk.chrome.close" to "Close",
            "sdk.chrome.retry" to "Try again",
            "sdk.chrome.copy" to "Copy",
            "sdk.chrome.copied" to "Copied",
            "sdk.chrome.loading" to "Loading...",
            "sdk.chrome.typeInEnglish" to "Type in English",
            "sdk.chrome.permission.allow" to "Continue",
            "sdk.chrome.permission.openSettings" to "Open settings",
            "sdk.chrome.permission.deniedTitle" to "Permission required",
            "sdk.chrome.permission.deniedBody" to "Please allow the requested permission to continue.",
            "sdk.chrome.permission.permanentlyDeniedBody" to "Permission was permanently denied. Enable it in app settings and return here.",
            "sdk.chrome.outcome.successTitle" to "Completed",
            "sdk.chrome.outcome.pendingTitle" to "Pending",
            "sdk.chrome.outcome.failedTitle" to "Request failed",
            "sdk.chrome.outcome.reversedTitle" to "Reversed",
        ),
    )

    val chromePackHi: MessagePack = MessagePack(
        namespace = KitStrings.NAMESPACE_CHROME,
        locale = "hi",
        messages = mapOf(
            "sdk.chrome.continue" to "आगे बढ़ें",
            "sdk.chrome.back" to "वापस",
            "sdk.chrome.cancel" to "रद्द करें",
            "sdk.chrome.close" to "बंद करें",
            "sdk.chrome.retry" to "पुनः प्रयास करें",
            "sdk.chrome.copy" to "कॉपी करें",
            "sdk.chrome.copied" to "कॉपी हो गया",
            "sdk.chrome.loading" to "लोड हो रहा है...",
            "sdk.chrome.typeInEnglish" to "कृपया अंग्रेज़ी में लिखें",
            "sdk.chrome.permission.allow" to "आगे बढ़ें",
            "sdk.chrome.permission.openSettings" to "सेटिंग्स खोलें",
            "sdk.chrome.permission.deniedTitle" to "अनुमति आवश्यक है",
            "sdk.chrome.permission.deniedBody" to "आगे बढ़ने के लिए कृपया आवश्यक अनुमति दें।",
            "sdk.chrome.permission.permanentlyDeniedBody" to "अनुमति स्थायी रूप से अस्वीकार की गई है। ऐप सेटिंग्स में जाकर अनुमति दें और वापस आएं।",
            "sdk.chrome.outcome.successTitle" to "पूर्ण हुआ",
            "sdk.chrome.outcome.pendingTitle" to "प्रक्रिया में",
            "sdk.chrome.outcome.failedTitle" to "अनुरोध विफल रहा",
            "sdk.chrome.outcome.reversedTitle" to "रिवर्स किया गया",
        ),
    )

    val journeyPackHi: MessagePack = MessagePack(
        namespace = KitStrings.NAMESPACE_JOURNEYS,
        locale = "hi",
        messages = mapOf(
            "journey.attendance.title" to "दैनिक उपस्थिति",
            "journey.shopVisit.title" to "दुकान विज़िट",
            "journey.collection.title" to "कलेक्शन विवरण",
        ),
    )

    val sampleJourneys: List<JourneyConfig> = listOf(
        JourneyConfig(
            id = "attendance",
            version = 1,
            minSdkVersion = "0.1.0",
            title = TextRef("journey.attendance.title", "Daily attendance"),
            entry = JourneyEntry(
                title = TextRef("journey.attendance.entry.title", "Daily attendance"),
                purpose = TextRef("journey.attendance.entry.purpose", "Selfie and location verification"),
            ),
            allowedOrigins = listOf("https://sdk.example.invalid"),
            offline = OfflineConfig(drafts = false, queue = false, maxAgeHours = 24),
            submitTargets = mapOf(
                "default" to SubmitTarget(
                    endpoint = "bff:/sdk/attendance/v1/events",
                    method = SubmitMethod.POST,
                    body = SubmitBodyFormat.JSON,
                    success = SubmitSuccessConfig(httpStatus = HttpStatusMatcher.TwoXx),
                ),
            ),
            steps = listOf(
                ReviewStep(
                    id = "confirm",
                    title = TextRef("journey.attendance.confirm", "Confirm attendance"),
                    next = NextTarget.Direct("confirm"),
                ),
            ),
            startStep = "confirm",
        ),
    )

    override fun seedInto(strings: KitStrings) {
        strings.registerLocales(locales)
        strings.registerPack(chromePackEn)
        strings.registerPack(chromePackHi)
        strings.registerPack(journeyPackHi)
    }
}

internal fun createSimulatedBackend(): SimulatedBackendHandle = SimulatedBackend

internal fun ensureInsecureAllowedInBuild() {
    // Allowed in debug builds for unit tests and local test harnesses.
}
