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
            "sdk.chrome.show" to "Show",
            "sdk.chrome.hide" to "Hide",
            "sdk.chrome.details" to "Details",
            "sdk.chrome.recent" to "Recent",
            "sdk.chrome.clear" to "Clear",
            "sdk.chrome.searchPlaceholder" to "Search…",
            "sdk.chrome.noMatchingOptions" to "No matching options",
            "sdk.chrome.closeSheet" to "Close sheet",
            "sdk.location.disclosure.title" to "Location access required",
            "sdk.location.disclosure.body" to "This app collects your precise device location while in use for: {features}. Your coordinates are sent with requests for verification and audit. Background location is never collected unless you explicitly start day tracking.",
            "sdk.location.disclosure.allow" to "Continue",
            "sdk.location.disclosure.dismiss" to "Not now",
            "sdk.location.permission.title" to "Allow location permission",
            "sdk.location.permission.deniedBody" to "Location permission was denied. Allow access to continue.",
            "sdk.location.permission.permanentBody" to "Location permission was permanently denied. Enable it in app settings and return here.",
            "sdk.location.approximate.title" to "Precise location required",
            "sdk.location.approximate.body" to "Approximate location is enabled, but this step requires precise GPS location. Update location accuracy in app settings.",
            "sdk.location.servicesOff.title" to "Turn on location services",
            "sdk.location.servicesOff.body" to "Device location (GPS) is turned off. Enable location services to continue.",
            "sdk.location.servicesOff.action" to "Open location settings",
            "sdk.location.mock.title" to "Mock location detected",
            "sdk.location.mock.body" to "Turn off mock location / GPS spoofing apps and check again to continue.",
            "sdk.location.mock.recheck" to "Check again",
            "sdk.location.mock.exit" to "Exit",
            "sdk.location.acquiring" to "Acquiring location...",
            "sdk.location.unavailable.title" to "Location unavailable",
            "sdk.location.unavailable.body" to "Could not get a location fix in time. Check GPS signal and try again.",
            "sdk.location.nearby.title" to "Select nearby place",
            "sdk.location.nearby.searchHint" to "Search address or landmark",
            "sdk.location.nearby.empty" to "No nearby places found.",
            "sdk.location.nearby.manual" to "Not listed, enter manually",
            "sdk.location.nearby.retry" to "Retry address",
            "sdk.location.tracking.channelName" to "Field route tracking",
            "sdk.location.tracking.notifTitle" to "Route tracking active",
            "sdk.location.tracking.notifBody" to "Recording location points while on duty.",
            "sdk.location.tracking.stop" to "Stop",
            "sdk.camera.permission.title" to "Camera permission required",
            "sdk.camera.permission.body" to "Allow camera access to capture photos, documents, or scan codes.",
            "sdk.camera.permission.permanentBody" to "Camera permission was permanently denied. Enable it in app settings and return here.",
            "sdk.camera.capture" to "Capture",
            "sdk.camera.takePhoto" to "Take photo",
            "sdk.forms.address.selectPostOffice" to "Select post office",
            "sdk.camera.retake" to "Retake",
            "sdk.camera.usePhoto" to "Use photo",
            "sdk.camera.rotate" to "Rotate",
            "sdk.camera.sampleImage" to "Sample image",
            "sdk.camera.gallery" to "Gallery",
            "sdk.camera.flash" to "Flash",
            "sdk.camera.flip" to "Switch camera",
            "sdk.camera.error.noCamera" to "No camera available on this device.",
            "sdk.camera.error.inUse" to "Camera is unavailable or in use by another app. Try again.",
            "sdk.camera.selfie.noFace" to "Position your face inside the oval",
            "sdk.camera.selfie.multipleFaces" to "Only one face should be visible",
            "sdk.camera.selfie.moveCloser" to "Move closer",
            "sdk.camera.selfie.moveBack" to "Move back slightly",
            "sdk.camera.selfie.lookStraight" to "Look straight at the camera",
            "sdk.camera.selfie.openEyes" to "Keep both eyes open",
            "sdk.camera.selfie.tooDark" to "Move to a brighter area",
            "sdk.camera.selfie.tooBlurry" to "Hold still, image is blurry",
            "sdk.camera.selfie.holdStill" to "Hold still...",
            "sdk.camera.liveness.blink" to "Blink your eyes",
            "sdk.camera.liveness.smile" to "Smile",
            "sdk.camera.liveness.turnLeft" to "Turn your head left",
            "sdk.camera.liveness.turnRight" to "Turn your head right",
            "sdk.camera.liveness.lookStraight" to "Look straight for final photo",
            "sdk.camera.scan.hint" to "Align QR or barcode inside the box",
            "sdk.camera.ocr.hint" to "Align document text inside the frame",
            "sdk.camera.ocr.confirmLabel" to "Extracted text",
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
            "sdk.chrome.show" to "दिखाएँ",
            "sdk.chrome.hide" to "छुपाएँ",
            "sdk.chrome.details" to "विवरण",
            "sdk.chrome.recent" to "हाल के",
            "sdk.chrome.clear" to "साफ़ करें",
            "sdk.chrome.searchPlaceholder" to "खोजें…",
            "sdk.chrome.noMatchingOptions" to "कोई मिलान नहीं",
            "sdk.chrome.closeSheet" to "शीट बंद करें",
            "sdk.location.disclosure.title" to "स्थान अनुमति आवश्यक है",
            "sdk.location.disclosure.body" to "यह ऐप उपयोग के दौरान आपका सटीक स्थान निम्नलिखित के लिए एकत्र करता है: {features}। सत्यापन और ऑडिट के लिए आपके निर्देशांक अनुरोधों के साथ भेजे जाते हैं। जब तक आप स्पष्ट रूप से डे ट्रैकिंग शुरू नहीं करते, बैकग्राउंड स्थान कभी एकत्र नहीं किया जाता।",
            "sdk.location.disclosure.allow" to "आगे बढ़ें",
            "sdk.location.disclosure.dismiss" to "अभी नहीं",
            "sdk.location.permission.title" to "स्थान अनुमति दें",
            "sdk.location.permission.deniedBody" to "स्थान अनुमति अस्वीकार की गई। आगे बढ़ने के लिए अनुमति दें।",
            "sdk.location.permission.permanentBody" to "स्थान अनुमति स्थायी रूप से अस्वीकार की गई है। ऐप सेटिंग्स में जाकर अनुमति दें और वापस आएं।",
            "sdk.location.approximate.title" to "सटीक स्थान आवश्यक है",
            "sdk.location.approximate.body" to "अनुमानित स्थान सक्षम है, लेकिन इस चरण के लिए सटीक GPS स्थान आवश्यक है। ऐप सेटिंग्स में स्थान सटीकता अपडेट करें।",
            "sdk.location.servicesOff.title" to "स्थान सेवाएं चालू करें",
            "sdk.location.servicesOff.body" to "डिवाइस स्थान (GPS) बंद है। आगे बढ़ने के लिए स्थान सेवाएं चालू करें।",
            "sdk.location.servicesOff.action" to "स्थान सेटिंग्स खोलें",
            "sdk.location.mock.title" to "नकली स्थान का पता चला",
            "sdk.location.mock.body" to "मॉक लोकेशन / GPS स्पूफिंग ऐप बंद करें और आगे बढ़ने के लिए पुनः जांचें।",
            "sdk.location.mock.recheck" to "पुनः जांचें",
            "sdk.location.mock.exit" to "बाहर निकलें",
            "sdk.location.acquiring" to "स्थान प्राप्त किया जा रहा है...",
            "sdk.location.unavailable.title" to "स्थान अनुपलब्ध",
            "sdk.location.unavailable.body" to "समय पर स्थान प्राप्त नहीं हो सका। GPS सिग्नल जांचें और पुनः प्रयास करें।",
            "sdk.location.nearby.title" to "पास का स्थान चुनें",
            "sdk.location.nearby.searchHint" to "पता या लैंडमार्क खोजें",
            "sdk.location.nearby.empty" to "पास में कोई स्थान नहीं मिला।",
            "sdk.location.nearby.manual" to "सूची में नहीं है, मैन्युअल दर्ज करें",
            "sdk.location.nearby.retry" to "पता पुनः प्रयास करें",
            "sdk.location.tracking.channelName" to "फ़ील्ड रूट ट्रैकिंग",
            "sdk.location.tracking.notifTitle" to "रूट ट्रैकिंग सक्रिय है",
            "sdk.location.tracking.notifBody" to "ड्यूटी के दौरान स्थान बिंदु रिकॉर्ड किए जा रहे हैं।",
            "sdk.location.tracking.stop" to "रोकें",
            "sdk.camera.permission.title" to "कैमरा अनुमति आवश्यक है",
            "sdk.camera.permission.body" to "फ़ोटो, दस्तावेज़ कैप्चर करने या कोड स्कैन करने के लिए कैमरा अनुमति दें।",
            "sdk.camera.permission.permanentBody" to "कैमरा अनुमति स्थायी रूप से अस्वीकार की गई है। ऐप सेटिंग्स में जाकर अनुमति दें और वापस आएं।",
            "sdk.camera.capture" to "कैप्चर करें",
            "sdk.camera.takePhoto" to "फ़ोटो लें",
            "sdk.forms.address.selectPostOffice" to "डाकघर चुनें",
            "sdk.camera.retake" to "पुनः लें",
            "sdk.camera.usePhoto" to "फ़ोटो उपयोग करें",
            "sdk.camera.rotate" to "घुमाएं",
            "sdk.camera.sampleImage" to "नमूना छवि",
            "sdk.camera.gallery" to "गैलरी",
            "sdk.camera.flash" to "फ़्लैश",
            "sdk.camera.flip" to "कैमरा बदलें",
            "sdk.camera.error.noCamera" to "इस डिवाइस पर कोई कैमरा उपलब्ध नहीं है।",
            "sdk.camera.error.inUse" to "कैमरा अनुपलब्ध है या किसी अन्य ऐप द्वारा उपयोग में है। पुनः प्रयास करें।",
            "sdk.camera.selfie.noFace" to "अपना चेहरा ओवल के अंदर रखें",
            "sdk.camera.selfie.multipleFaces" to "केवल एक चेहरा दिखाई देना चाहिए",
            "sdk.camera.selfie.moveCloser" to "थोड़ा पास आएं",
            "sdk.camera.selfie.moveBack" to "थोड़ा पीछे हटें",
            "sdk.camera.selfie.lookStraight" to "कैमरे की ओर सीधे देखें",
            "sdk.camera.selfie.openEyes" to "दोनों आंखें खुली रखें",
            "sdk.camera.selfie.tooDark" to "रोशनी वाली जगह पर जाएं",
            "sdk.camera.selfie.tooBlurry" to "स्थिर रहें, छवि धुंधली है",
            "sdk.camera.selfie.holdStill" to "स्थिर रहें...",
            "sdk.camera.liveness.blink" to "अपनी आंखें झपकाएं",
            "sdk.camera.liveness.smile" to "मुस्कुराएं",
            "sdk.camera.liveness.turnLeft" to "अपना सिर बाईं ओर मोड़ें",
            "sdk.camera.liveness.turnRight" to "अपना सिर दाईं ओर मोड़ें",
            "sdk.camera.liveness.lookStraight" to "अंतिम फ़ोटो के लिए सीधे देखें",
            "sdk.camera.scan.hint" to "QR या बारकोड को बॉक्स के अंदर रखें",
            "sdk.camera.ocr.hint" to "दस्तावेज़ का टेक्स्ट फ़्रेम के अंदर रखें",
            "sdk.camera.ocr.confirmLabel" to "निकाला गया टेक्स्ट",
            "sdk.attendance.error.mocked" to "नकली लोकेशन मिली। फ़ेक-GPS ऐप बंद करें और फिर कोशिश करें।",
            "sdk.attendance.error.outsideGeofence" to "आप उपस्थिति के लिए तय क्षेत्र के बाहर हैं।",
            "sdk.attendance.error.locationStale" to "आपकी लोकेशन नहीं मिली या पुरानी है। नई लोकेशन लेकर फिर कोशिश करें।",
            "sdk.attendance.error.retakeSelfie" to "सेल्फ़ी की जाँच नहीं हो सकी। कृपया दोबारा सेल्फ़ी लें।",
            "sdk.attendance.freshLocation" to "नई लोकेशन लें",
            "sdk.attendance.retakeSelfie" to "सेल्फ़ी दोबारा लें",
            "sdk.attendance.recorded" to "आपकी उपस्थिति दर्ज हो गई है।",
            "sdk.attendance.alreadyRecorded" to "उपस्थिति पहले ही दर्ज है।",
            "sdk.attendance.atTime" to "{time} पर",
            "sdk.attendance.doneTitle" to "उपस्थिति पहले ही दर्ज है",
            "sdk.attendance.doneToday" to "आज आप चेक-इन और चेक-आउट कर चुके हैं।",
            "sdk.attendance.checkInTime" to "चेक-इन",
            "sdk.attendance.checkOutTime" to "चेक-आउट",
            "sdk.attendance.done" to "हो गया",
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

    /** In-memory attendance routes (today, file upload, events) that the demo serves over loopback HTTP. */
    val attendance: SimulatedAttendance = SimulatedAttendance()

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
