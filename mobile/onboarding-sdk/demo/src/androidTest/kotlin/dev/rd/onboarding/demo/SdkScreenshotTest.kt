package dev.rd.onboarding.demo

import android.Manifest
import android.accessibilityservice.AccessibilityServiceInfo
import android.app.Activity
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.os.SystemClock
import android.view.accessibility.AccessibilityNodeInfo
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isEnabled
import androidx.compose.ui.test.isToggleable
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextReplacement
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.rule.GrantPermissionRule
import dev.rd.onboarding.OnboardingBackend
import dev.rd.onboarding.OnboardingContract
import dev.rd.onboarding.OnboardingLocale
import dev.rd.onboarding.OnboardingMode
import dev.rd.onboarding.OnboardingRequest
import dev.rd.onboarding.ui.CameraTestFixture
import java.io.File
import org.junit.After
import org.junit.Assert.assertNotNull
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/**
 * Captures screenshots of every onboarding step (new-agent, camera, preview, and re-KYC)
 * in English and Hindi using the simulated backend and debuggable `secureWindow = false`.
 */
@RunWith(AndroidJUnit4::class)
class SdkScreenshotTest {
    @get:Rule(order = 0)
    val permissions: GrantPermissionRule = GrantPermissionRule.grant(
        Manifest.permission.ACCESS_COARSE_LOCATION,
        Manifest.permission.CAMERA,
    )

    @get:Rule(order = 1)
    val compose = createEmptyComposeRule()

    private var photoIndex = 0

    @After
    fun cleanUp() {
        CameraTestFixture.writePhoto = null
    }

    @Test
    fun captureAllScreensEnglishAndHindi() {
        val dir = outputDir()
        dir.deleteRecursively()
        dir.mkdirs()

        captureNewAgent(OnboardingLocale.EN, "en", dir)
        captureNewAgent(OnboardingLocale.HI, "hi", dir)
        captureReKyc(OnboardingLocale.EN, "en", dir)
        captureReKyc(OnboardingLocale.HI, "hi", dir)
    }

    private fun captureNewAgent(locale: OnboardingLocale, lang: String, dir: File) {
        val intent = OnboardingContract().createIntent(
            ApplicationProvider.getApplicationContext(),
            OnboardingRequest(
                mode = OnboardingMode.NewAgent,
                baseUrl = "https://onboarding.example.invalid",
                locale = locale,
                backend = OnboardingBackend.SIMULATED,
                secureWindow = false,
            ),
        )
        ActivityScenario.launchActivityForResult<Activity>(intent).use {
            step("GET_STARTED")
            snap(dir, "get_started-$lang")
            tap("choice-$locale")
            next()

            step("MOBILE_PAN")
            fill("mobile", "9999100001")
            fill("pan", "ABCDE0123M")
            snap(dir, "mobile_pan-$lang")
            next()

            step("MOBILE_OTP")
            fill("otp", "123456")
            snap(dir, "mobile_otp-$lang")
            next()

            step("EMAIL")
            fill("email", "agent@example.test")
            snap(dir, "email-$lang")
            next()

            step("EMAIL_OTP")
            fill("otp", "123456")
            snap(dir, "email_otp-$lang")
            next()

            step("AGENT_TYPE")
            tap("choice-AGENT")
            snap(dir, "agent_type-$lang")
            next()

            step("PAN_CHECK")
            fill("pan-name", "Ravi Fictional")
            next() // triggers PAN check
            awaitNode("continue after pan check", hasTestTag("step-continue") and isEnabled())
            snap(dir, "pan_check-$lang")
            next()

            step("NAME_DECLARATION")
            tap("choice-Sample PAN Holder")
            compose.onNode(isToggleable()).performScrollTo().performClick()
            snap(dir, "name_declaration-$lang")
            next()

            step("PERSONAL_DETAILS")
            fill("personal-name", "Ravi Fictional")
            pickDob(locale)
            snap(dir, "personal_details-$lang")
            next()

            step("AADHAAR_METHOD")
            snap(dir, "aadhaar_method-$lang")
            tap("choice-AADHAAR_WALLET")
            next()

            step("AADHAAR_WALLET")
            snap(dir, "aadhaar_wallet-$lang")
            tapDirect("top-back")

            step("AADHAAR_METHOD")
            tap("choice-AADHAAR_OTP")
            next()

            step("AADHAAR_OTP")
            fill("aadhaar", "234567890124")
            tap("aadhaar-consent")
            snap(dir, "aadhaar_otp-$lang")
            next()

            awaitTag("otp")
            fill("otp", "123456")
            snap(dir, "aadhaar_otp_verify-$lang")
            next()

            step("ADDRESS")
            fill("address-line1", "1 Fictional Lane")
            fill("pincode", "110001")
            tap("lookup-pincode")
            choose("postal-state", "Delhi")
            choose("postal-district", "New Delhi")
            choose("postal-tehsil", "Chanakyapuri")
            snap(dir, "address-$lang")
            next()

            step("DECLARATIONS")
            tap("choice-false")
            tap("self-declaration")
            snap(dir, "declarations-$lang")
            next()

            step("BUSINESS_DETAILS")
            fill("business-name", "Fictional Retail")
            choose("business-category", if (locale == OnboardingLocale.HI) "खुदरा" else "Retail")
            fill("gstin", "29ABCDE0123A1Z5")
            snap(dir, "business_details-$lang")
            next()

            step("DOCUMENTS")
            snap(dir, "documents-$lang")

            // Capture real CameraPreview full-screen camera before attaching fixture writer.
            CameraTestFixture.writePhoto = null
            tap("capture-SHOP_PHOTO")
            enabled("camera-shutter")
            SystemClock.sleep(800)
            snap(dir, "camera-$lang")
            val cancelLabel = if (locale == OnboardingLocale.HI) "रद्द करें" else "Cancel"
            awaitNode("close camera", hasContentDescription(cancelLabel)).performClick()
            step("DOCUMENTS")

            CameraTestFixture.writePhoto = { file -> writeSamplePhoto(file, ++photoIndex) }
            uploadWithPreview("SHOP_PHOTO", dir, "preview-$lang")
            upload("BUSINESS_PROOF")
            upload("SELFIE_WITH_STORE")
            next()

            step("BANK_ACCOUNT")
            snap(dir, "bank_account-$lang")
            tap("choice-BANK_MANUAL")
            next()

            step("BANK_MANUAL")
            snap(dir, "bank_manual-$lang")
            tapDirect("top-back")

            step("BANK_ACCOUNT")
            tap("choice-BANK_PROOF")
            next()

            step("BANK_PROOF")
            upload("BANK_PROOF")
            fill("account", "1234567894") // Immediate name mismatch in FakeOnboardingRepository.
            fill("holder", "Ravi Fictional")
            fill("ifsc", "SBIN0000001")
            tap("lookup-ifsc")
            snap(dir, "bank_proof-$lang")
            next()

            step("PENNY_DROP")
            awaitTag("bank-verified")
            snap(dir, "penny_drop-$lang")
            next()

            step("BANK_NAME_MISMATCH")
            tap("choice-BANK_MISMATCH_CONSENT")
            snap(dir, "bank_name_mismatch-$lang")
            next()

            step("BANK_MISMATCH_CONSENT")
            tap("consent")
            snap(dir, "bank_mismatch_consent-$lang")
            next()

            step("REVIEW")
            snap(dir, "review-$lang")
            next()

            step("TERMS")
            tap("consent")
            snap(dir, "terms-$lang")
            next()

            step("ESIGN")
            snap(dir, "esign-$lang")
            next()
            awaitTag("esign-signed")
            snap(dir, "esign_signed-$lang")
            next()

            step("APPLICATION_RECEIVED")
            snap(dir, "application_received-$lang")
            next()
        }
    }

    private fun captureReKyc(locale: OnboardingLocale, lang: String, dir: File) {
        CameraTestFixture.writePhoto = { file -> writeSamplePhoto(file, ++photoIndex) }
        val intent = OnboardingContract().createIntent(
            ApplicationProvider.getApplicationContext(),
            OnboardingRequest(
                mode = OnboardingMode.ReKyc("demo-rekyc"),
                baseUrl = "https://onboarding.example.invalid",
                locale = locale,
                backend = OnboardingBackend.SIMULATED,
                secureWindow = false,
            ),
        )
        ActivityScenario.launchActivityForResult<Activity>(intent).use {
            step("REKYC_REQUIREMENTS")
            snap(dir, "rekyc_requirements-$lang")
            next()

            step("REKYC_CORRECTIONS")
            snap(dir, "rekyc_corrections-$lang")
            tap("edit-ADDRESS")

            step("ADDRESS")
            snap(dir, "rekyc_edit_address-$lang")
            next()

            step("REKYC_CORRECTIONS")
            upload("SHOP_PHOTO")
            snap(dir, "rekyc_corrections_saved-$lang")
            next()

            step("REKYC_REVIEW")
            snap(dir, "rekyc_review-$lang")
            next()

            step("REKYC_SUBMIT")
            snap(dir, "rekyc_submit-$lang")
            next()

            step("REKYC_RECEIVED")
            snap(dir, "rekyc_received-$lang")
            next()
        }
    }

    private fun uploadWithPreview(kind: String, dir: File, previewName: String) {
        tap("capture-$kind")
        tapDirect("capture-fixture")
        awaitTag("upload-photo")
        snap(dir, previewName)
        tapDirect("upload-photo")
        enabled("replace-$kind")
    }

    private fun upload(kind: String) {
        tap("capture-$kind")
        tapDirect("capture-fixture")
        tapDirect("upload-photo")
        enabled("replace-$kind")
    }

    private fun pickDob(locale: OnboardingLocale) {
        tap("dob")
        awaitTag("dob-picker")
        awaitNode(
            "date input toggle",
            hasContentDescription("Switch to text input mode") or hasContentDescription("टेक्स्ट इनपुट मोड पर स्विच करें"),
        ).performClick()
        awaitNode("date text input", hasAnyAncestor(hasTestTag("dob-picker")) and hasSetTextAction())
            .performTextReplacement("01011990")
        tapDirect("dob-confirm")
    }

    private fun choose(tag: String, label: String) {
        tap(tag)
        awaitNode(label, hasText(label) and !hasTestTag(tag)).performClick()
    }

    private fun fill(tag: String, text: String) {
        enabled(tag).performScrollTo().performTextReplacement(text)
    }

    private fun next() = tapDirect("step-continue")

    private fun tapDirect(tag: String) {
        enabled(tag).performClick()
    }

    private fun tap(tag: String) {
        enabled(tag).performScrollTo().performClick()
    }

    private fun enabled(tag: String) = awaitNode("enabled control $tag", hasTestTag(tag) and isEnabled())

    private fun step(name: String) = awaitTag("step-$name")

    private fun awaitTag(tag: String) = awaitNode(tag, hasTestTag(tag))

    private fun awaitNode(description: String, matcher: SemanticsMatcher): SemanticsNodeInteraction {
        compose.waitUntil(conditionDescription = description, timeoutMillis = 20_000) {
            val failure = compose.onAllNodes(hasTestTag("step-error")).fetchSemanticsNodes().firstOrNull()
            if (failure != null) {
                val message = failure.config[SemanticsProperties.Text].joinToString(" ") { it.text }
                error("Onboarding showed an error while waiting for $description. $message")
            }
            compose.onAllNodes(matcher).fetchSemanticsNodes().size == 1
        }
        return compose.onNode(matcher)
    }

    private fun snap(dir: File, name: String) {
        dismissSystemAnrIfPresent()
        compose.waitForIdle()
        SystemClock.sleep(300)
        dismissSystemAnrIfPresent()
        val bitmap = InstrumentationRegistry.getInstrumentation().uiAutomation.takeScreenshot()
        assertNotNull("Expected non-null screenshot for $name (FLAG_SECURE must be off in debug)", bitmap)
        val out = File(dir, "$name.png")
        out.outputStream().use { stream ->
            check(bitmap!!.compress(Bitmap.CompressFormat.PNG, 100, stream)) {
                "Failed to write screenshot $out"
            }
        }
        bitmap!!.recycle()
    }

    private fun dismissSystemAnrIfPresent() {
        val uiAutomation = InstrumentationRegistry.getInstrumentation().uiAutomation
        val info = uiAutomation.serviceInfo
        if (info != null && (info.flags and AccessibilityServiceInfo.FLAG_RETRIEVE_INTERACTIVE_WINDOWS) == 0) {
            info.flags = info.flags or AccessibilityServiceInfo.FLAG_RETRIEVE_INTERACTIVE_WINDOWS
            uiAutomation.serviceInfo = info
        }
        for (window in uiAutomation.windows) {
            val root = window.root ?: continue
            if (root.packageName?.toString() != "android") continue
            val waitNodes = root.findAccessibilityNodeInfosByViewId("android:id/aerr_wait")
                .ifEmpty {
                    if (root.findAccessibilityNodeInfosByText("isn't responding").isNotEmpty()) {
                        root.findAccessibilityNodeInfosByText("Wait")
                    } else emptyList()
                }
            for (node in waitNodes) {
                var target: AccessibilityNodeInfo? = node
                while (target != null) {
                    if (target.isClickable && target.performAction(AccessibilityNodeInfo.ACTION_CLICK)) {
                        SystemClock.sleep(400)
                        return
                    }
                    target = target.parent
                }
            }
        }
    }

    private fun outputDir(): File {
        val context: Context = ApplicationProvider.getApplicationContext()
        val base = context.getExternalFilesDir(null) ?: context.filesDir
        return File(base, "sdk-screens")
    }

    private fun writeSamplePhoto(file: File, index: Int) {
        val bitmap = Bitmap.createBitmap(320, 240, Bitmap.Config.ARGB_8888)
        try {
            val canvas = Canvas(bitmap)
            val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.BLACK; textSize = 22f }
            canvas.drawColor(Color.WHITE)
            canvas.drawText("Sample document $index", 15f, 110f, paint)
            file.outputStream().use { check(bitmap.compress(Bitmap.CompressFormat.JPEG, 85, it)) }
        } finally {
            bitmap.recycle()
        }
    }
}
