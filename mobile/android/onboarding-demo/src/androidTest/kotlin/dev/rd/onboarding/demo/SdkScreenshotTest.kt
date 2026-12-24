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
import android.view.View
import android.view.ViewGroup
import android.view.accessibility.AccessibilityNodeInfo
import android.webkit.WebView
import androidx.activity.compose.setContent
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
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
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextReplacement
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.espresso.Espresso
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.rule.GrantPermissionRule
import dev.rd.onboarding.OnboardingBackend
import dev.rd.onboarding.OnboardingContract
import dev.rd.onboarding.OnboardingLocale
import dev.rd.onboarding.OnboardingMode
import dev.rd.onboarding.OnboardingRequest
import dev.rd.onboarding.ui.CameraTestFixture
import dev.rd.onboarding.ui.DeviceContextTestFixture
import dev.rd.onboarding.ui.HostedWebViewFixture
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
        Manifest.permission.ACCESS_FINE_LOCATION,
        Manifest.permission.ACCESS_COARSE_LOCATION,
        Manifest.permission.CAMERA,
    )

    @get:Rule(order = 1)
    val compose = createEmptyComposeRule()

    private var photoIndex = 0

    @After
    fun cleanUp() {
        CameraTestFixture.writePhoto = null
        HostedWebViewFixture.simulatedPageHtml = null
    }

    @Test
    fun captureAllScreensEnglishAndHindi() {
        val dir = outputDir()
        dir.deleteRecursively()
        dir.mkdirs()

        captureDisclosureAndMockBlock(OnboardingLocale.EN, "en", dir)
        captureDisclosureAndMockBlock(OnboardingLocale.HI, "hi", dir)
        captureNewAgent(OnboardingLocale.EN, "en", dir)
        captureNewAgent(OnboardingLocale.HI, "hi", dir)
        captureReKyc(OnboardingLocale.EN, "en", dir)
        captureReKyc(OnboardingLocale.HI, "hi", dir)
    }

    private fun captureDisclosureAndMockBlock(locale: OnboardingLocale, lang: String, dir: File) {
        ActivityScenario.launch(DemoActivity::class.java).use { scenario ->
            scenario.onActivity { activity ->
                activity.setContent { DeviceContextTestFixture.LocationDisclosurePreview(locale) }
            }
            awaitNode("disclosure $lang", hasTestTag("location-disclosure-title"))
            snap(dir, "${lang}_location_disclosure")

            scenario.onActivity { activity ->
                activity.setContent { DeviceContextTestFixture.MockLocationBlockedPreview(locale) }
            }
            awaitNode("mock block $lang", hasTestTag("mock-location-title"))
            snap(dir, "${lang}_mock_location_blocked")

            scenario.onActivity { activity ->
                activity.setContent { DeviceContextTestFixture.OtpDeliveryFailurePreview(locale) }
            }
            compose.waitUntil(conditionDescription = "otp delivery failure $lang", timeoutMillis = 10_000) {
                compose.onAllNodes(hasTestTag("step-error")).fetchSemanticsNodes().isNotEmpty()
            }
            snap(dir, "otp_delivery_failure-$lang")
        }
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
            fill("otp", "000000")
            next()
            awaitTag("kit-outcome-dialog")
            snap(dir, "outcome_dialog_error-$lang")
            compose.onNode(hasTestTag("kit-outcome-close")).performClick()
            fill("otp", "123456")
            snap(dir, "mobile_otp-$lang")
            next()

            step("AGENT_TYPE")
            tap("choice-AGENT")
            snap(dir, "agent_type-$lang")
            next()

            step("EMAIL")
            fill("email", "agent@example.test")
            snap(dir, "email-$lang")
            next()

            step("EMAIL_OTP")
            fill("otp", "123456")
            snap(dir, "email_otp-$lang")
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
            choose("education", if (locale == OnboardingLocale.HI) "स्नातक" else "Graduate")
            snap(dir, "personal_details-$lang")
            next()

            HostedWebViewFixture.simulatedPageHtml = { kind, returnUrl ->
                val title = if (kind == "wallet") "Identity Wallet Verification" else "Electronic Agreement Signing"
                val subtitle = if (kind == "wallet") {
                    "Review your consent and complete identity verification to return automatically."
                } else {
                    "Review the agreement summary and confirm your Aadhaar eSign to return automatically."
                }
                val buttonLabel = if (kind == "wallet") "Verify with Wallet" else "Sign Agreement"
                """
                <!doctype html>
                <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
                <style>
                body{font-family:sans-serif;margin:0;padding:24px 16px;background:#f6f8fa;color:#111827}
                main{max-width:440px;margin:0 auto;background:#fff;border:1px solid #d0d7de;border-radius:12px;padding:20px}
                h1{font-size:20px;margin:0 0 8px}p{font-size:14px;color:#4b5563;margin:0 0 16px;line-height:1.5}
                .meta{font-size:12px;color:#6b7280;margin-bottom:16px}
                a.btn{display:block;text-align:center;text-decoration:none;background:#1d4ed8;color:#fff;padding:12px 16px;border-radius:8px;font-weight:600;margin-bottom:10px}
                button.sec{width:100%;padding:11px 16px;border-radius:8px;border:1px solid #d1d5db;background:#fff;color:#111827;font-weight:600}
                </style></head>
                <body><main><h1>$title</h1><p>$subtitle</p><div class="meta">In-app hosted session</div>
                <a id="sim-complete" class="btn" href="$returnUrl?attemptId=sim-$kind&outcome=success">$buttonLabel</a>
                <button type="button" class="sec">Cancel</button>
                </main></body></html>
                """.trimIndent()
            }

            step("AADHAAR_METHOD")
            snap(dir, "aadhaar_method-$lang")
            tap("choice-AADHAAR_WALLET")
            next()

            step("AADHAAR_WALLET")
            snap(dir, "aadhaar_wallet-$lang")
            tap("consent")
            next()
            awaitTag("hosted-webview")
            awaitWebViewElement(it, "sim-complete")
            snap(dir, "aadhaar_wallet_webview-$lang")
            tapDirect("hosted-webview-close")
            awaitTag("hosted-leave-confirm").performClick()
            step("AADHAAR_WALLET", allowError = true)
            tapDirect("top-back", allowError = true)
            if (compose.onAllNodes(hasTestTag("back-confirm")).fetchSemanticsNodes().isNotEmpty()) {
                compose.onNodeWithTag("back-confirm").performClick()
            }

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
            choose("postal-tehsil", "Chanakyapuri")
            snap(dir, "address-$lang")
            tap("enter-address-manually")
            tap("postal-state")
            awaitTag("postal-state-search").performTextReplacement("Maharashtra")
            awaitTag("postal-state-option-Maharashtra").performClick()
            fill("manual-district", "Pune")
            fill("manual-tehsil", "Haveli")
            snap(dir, "address_manual-$lang")
            tap("use-pincode-lookup")
            choose("postal-tehsil", "Chanakyapuri")
            next()

            step("DECLARATIONS")
            tap("choice-false")
            tap("self-declaration")
            snap(dir, "declarations-$lang")
            next()

            step("BUSINESS_DETAILS")
            fill("business-name", "Fictional Retail")
            choose("business-category", if (locale == OnboardingLocale.HI) "खुदरा" else "Retail")
            choose("business-area-type", if (locale == OnboardingLocale.HI) "शहरी" else "Urban")
            fill("gstin", "29ABCDE0123A1Z5")
            snap(dir, "business_details-$lang")
            next()

            step("DOCUMENTS")
            snap(dir, "documents-$lang")

            // Capture real CameraPreview full-screen camera before attaching fixture writer.
            CameraTestFixture.writePhoto = null
            tap("capture-SHOP_PHOTO")
            enabled("camera-capture-button")
            SystemClock.sleep(800)
            snap(dir, "camera-$lang")
            val cancelLabel = if (locale == OnboardingLocale.HI) "रद्द करें" else "Cancel"
            awaitNode("close camera", hasContentDescription("Close") or hasContentDescription(cancelLabel)).performClick()
            step("DOCUMENTS")

            CameraTestFixture.writePhoto = { file -> writeSamplePhoto(file, ++photoIndex) }
            uploadWithPreview("SHOP_PHOTO", dir, "preview-$lang")
            upload("PAN_CARD")
            if (compose.onAllNodes(hasTestTag("capture-BUSINESS_PROOF")).fetchSemanticsNodes().isNotEmpty()) {
                upload("BUSINESS_PROOF")
            }
            upload("SELFIE_WITH_STORE")
            next()

            step("BANK_ACCOUNT")
            snap(dir, "bank_account-$lang")
            tap("choice-BANK_MANUAL")
            next()

            step("BANK_MANUAL")
            snap(dir, "bank_manual-$lang")
            tapDirect("top-back")
            if (compose.onAllNodes(hasTestTag("back-confirm")).fetchSemanticsNodes().isNotEmpty()) {
                compose.onNodeWithTag("back-confirm").performClick()
            }

            step("BANK_ACCOUNT")
            tap("choice-BANK_PROOF")
            next()

            step("BANK_PROOF")
            upload("BANK_PROOF")
            choose("bank-account-type", if (locale == OnboardingLocale.HI) "बचत" else "Savings")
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
            awaitTag("hosted-webview")
            awaitWebViewElement(it, "sim-complete")
            snap(dir, "esign_webview-$lang")
            clickWebViewElement(it, "sim-complete")
            compose.waitUntil(conditionDescription = "hosted-webview closes after sim-complete", timeoutMillis = 10_000) {
                compose.onAllNodes(hasTestTag("hosted-webview")).fetchSemanticsNodes().isEmpty()
            }
            val checkStatusLabel = if (locale == OnboardingLocale.HI) "स्थिति जाँचें" else "Check status"
            if (compose.onAllNodes(hasTestTag("esign-signed")).fetchSemanticsNodes().isEmpty()) {
                compose.onAllNodes(hasText(checkStatusLabel) and isEnabled()).fetchSemanticsNodes().firstOrNull()?.let {
                    compose.onNode(hasText(checkStatusLabel) and isEnabled()).performClick()
                }
            }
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
        repeat(3) {
            val node = enabled(tag).performScrollTo()
            node.performTextReplacement(text)
            compose.waitForIdle()
            val current = enabled(tag).fetchSemanticsNode().config.getOrNull(SemanticsProperties.EditableText)?.text
            if (current.equals(text, ignoreCase = true)) return
            SystemClock.sleep(150)
        }
    }

    private fun next() = tapDirect("step-continue")

    private fun tapDirect(tag: String, allowError: Boolean = false) {
        enabled(tag, allowError).performClick()
    }

    private fun tap(tag: String) {
        enabled(tag).performScrollTo().performClick()
    }

    private fun enabled(tag: String, allowError: Boolean = false) =
        awaitNode("enabled control $tag", hasTestTag(tag) and isEnabled(), allowError)

    private fun step(name: String, allowError: Boolean = false) = awaitTag("step-$name", allowError)

    private fun awaitTag(tag: String, allowError: Boolean = false) = awaitNode(tag, hasTestTag(tag), allowError)

    private fun awaitNode(
        description: String,
        matcher: SemanticsMatcher,
        allowError: Boolean = false,
    ): SemanticsNodeInteraction {
        var lastAnrCheck = 0L
        compose.waitUntil(conditionDescription = description, timeoutMillis = 20_000) {
            val now = SystemClock.uptimeMillis()
            if (now - lastAnrCheck > 2_000L) {
                lastAnrCheck = now
                dismissSystemAnrIfPresent()
            }
            if (!allowError) {
                val failure = compose.onAllNodes(hasTestTag("step-error")).fetchSemanticsNodes().firstOrNull()
                if (failure != null) {
                    val message = failure.config[SemanticsProperties.Text].joinToString(" ") { it.text }
                    error("Onboarding showed an error while waiting for $description. $message")
                }
            }
            compose.onAllNodes(matcher).fetchSemanticsNodes().size == 1
        }
        return compose.onNode(matcher)
    }

    private fun snap(dir: File, name: String) {
        runCatching { Espresso.closeSoftKeyboard() }
        dismissSystemAnrIfPresent()
        compose.waitForIdle()
        SystemClock.sleep(300)
        dismissSystemAnrIfPresent()
        val uiAutomation = InstrumentationRegistry.getInstrumentation().uiAutomation
        var bitmap: Bitmap? = null
        for (attempt in 1..6) {
            bitmap = uiAutomation.takeScreenshot()
            if (bitmap != null) break
            dismissSystemAnrIfPresent()
            SystemClock.sleep(400)
        }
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

    private fun awaitWebViewElement(scenario: ActivityScenario<Activity>, elementId: String) {
        val deadline = SystemClock.uptimeMillis() + 15_000L
        var ready = false
        while (!ready && SystemClock.uptimeMillis() < deadline) {
            scenario.onActivity { activity ->
                val webView = findWebView(activity.window.decorView)
                if (webView != null && webView.progress == 100) {
                    webView.evaluateJavascript("Boolean(document.getElementById('$elementId'))") { value ->
                        if (value == "true") ready = true
                    }
                }
            }
            if (!ready) SystemClock.sleep(200)
        }
        check(ready) { "Timed out waiting for WebView element #$elementId" }
    }

    private fun clickWebViewElement(scenario: ActivityScenario<Activity>, elementId: String) {
        var clicked = false
        scenario.onActivity { activity ->
            val webView = findWebView(activity.window.decorView)
            if (webView != null) {
                webView.evaluateJavascript(
                    "(function(){ var el = document.getElementById('$elementId'); if (!el) return false; if (el.href) { window.location.assign(el.href); } else { el.click(); } return true; })()",
                ) { clicked = true }
            }
        }
        val deadline = SystemClock.uptimeMillis() + 5_000L
        while (!clicked && SystemClock.uptimeMillis() < deadline) SystemClock.sleep(50)
    }

    private fun findWebView(view: View): WebView? {
        if (view is WebView) return view
        if (view is ViewGroup) {
            for (i in 0 until view.childCount) {
                findWebView(view.getChildAt(i))?.let { return it }
            }
        }
        return null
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
