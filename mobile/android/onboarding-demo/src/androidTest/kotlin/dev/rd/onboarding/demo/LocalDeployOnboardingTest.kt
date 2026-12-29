package dev.rd.onboarding.demo

import android.Manifest
import android.app.Activity
import android.app.Instrumentation
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.os.SystemClock
import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isEnabled
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextReplacement
import androidx.test.espresso.Espresso
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.rule.GrantPermissionRule
import androidx.test.runner.lifecycle.ActivityLifecycleMonitorRegistry
import androidx.test.runner.lifecycle.Stage
import dev.rd.onboarding.ui.CameraTestFixture
import java.io.File
import java.net.HttpURLConnection
import java.net.Proxy
import java.net.URL
import java.net.URLEncoder
import java.security.MessageDigest
import kotlin.random.Random
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class LocalDeployOnboardingTest {
    @get:Rule(order = 0)
    val permissions: GrantPermissionRule = GrantPermissionRule.grant(
        Manifest.permission.ACCESS_FINE_LOCATION,
        Manifest.permission.ACCESS_COARSE_LOCATION,
        Manifest.permission.CAMERA,
    )

    @get:Rule(order = 1)
    val compose = createAndroidComposeRule<DemoActivity>()

    @Before
    fun injectDocumentPhotos() {
        var photo = 0
        compose.runOnIdle { CameraTestFixture.writePhoto = { file -> writePhoto(file, ++photo) } }
    }

    @After
    fun removeDocumentPhotoHook() {
        compose.runOnIdle { CameraTestFixture.writePhoto = null }
    }

    @Test
    fun newAgentSubmitsAndReturnsPending() {
        val mobile = newMobile()
        val pan = "ABCDE${Random.nextInt(10_000).toString().padStart(4, '0')}A"
        val email = "android-$mobile@example.test"
        val applicant = "Ravi Fictional"

        advanceToAadhaarMethod(mobile, pan, email, applicant)
        tap("choice-AADHAAR_OTP")
        next()
        step("AADHAAR_OTP")
        fill("aadhaar", "234567890124")
        tap("aadhaar-consent")
        next()
        verify("123456")
        step("ADDRESS")
        fill("address-line1", "1 Fictional Lane")
        fill("pincode", "560001")
        choose("postal-tehsil", "Cedar")
        next()
        step("DECLARATIONS")
        tap("choice-false")
        tap("self-declaration")
        next()
        step("BUSINESS_DETAILS")
        fill("business-name", "Fictional Retail")
        choose("business-category", "Retail")
        fill("gstin", "29ABCDE0123A1Z5")
        next()

        step("DOCUMENTS")
        upload("PAN_CARD")
        upload("SHOP_PHOTO")
        upload("SELFIE_WITH_STORE")
        next()
        step("BANK_ACCOUNT")
        tap("choice-BANK_PROOF")
        next()
        step("BANK_PROOF")
        upload("BANK_PROOF")
        fill("account", "120000004562") // The simulator makes this penny drop pending, then successful.
        fill("holder", applicant)
        fill("ifsc", "FICT0000001")
        tap("lookup-ifsc")
        awaitNode("IFSC branch confirmation", hasText("Main Branch", substring = true))
        next()
        step("PENNY_DROP")
        awaitTag("bank-verified")
        next()

        step("REVIEW")
        next()
        step("TERMS")
        tap("consent")
        next()
        step("ESIGN")
        next() // Start eSign: opens simulator page inside the hardened in-app WebView.
        awaitTag("hosted-webview")
        completeSimulatorHostedWebView("/_sim/onboarding/hosted/esign/")
        awaitTag("esign-signed")
        next()
        step("APPLICATION_RECEIVED").assertTextEquals("Application received").assertIsDisplayed()
        next()
        awaitTag("demo-result").assertTextEquals(compose.activity.getString(R.string.demo_status_pending))
        // The panel is still open when this run switched on the local deploy; a click would close it.
        if (compose.onAllNodes(hasTestTag("demo-raw-result")).fetchSemanticsNodes().isEmpty()) {
            compose.onNodeWithTag("demo-dev-settings").performClick()
        }
        val pending = hasTestTag("demo-raw-result") and hasText("Pending (", substring = true)
        val result = awaitNode("Pending result in demo", pending).fetchSemanticsNode().config[SemanticsProperties.Text]
        assertTrue("Demo receives Pending with the application reference",
            Regex("""Pending \([0-9a-f-]{36}\)""").matches(result.single().text))
    }

    @Test
    fun hostedWalletCompletesInsideWebViewWithoutManualSwitching() {
        val mobile = newMobile()
        val pan = "ABCDE${Random.nextInt(10_000).toString().padStart(4, '0')}B"
        val email = "android-$mobile@example.test"
        val applicant = "Ravi Fictional"

        advanceToAadhaarMethod(mobile, pan, email, applicant)
        tap("choice-AADHAAR_WALLET")
        next()
        step("AADHAAR_WALLET")
        awaitTag("wallet-intro").assertIsDisplayed()
        compose.onAllNodes(hasText("Open in browser")).fetchSemanticsNodes().let { assertTrue(it.isEmpty()) }
        tap("consent")
        next()
        awaitTag("hosted-webview")
        completeSimulatorHostedWebView("/_sim/onboarding/hosted/wallet/")
        enabled("step-continue")
        next()
        step("ADDRESS")
    }

    @Test
    fun openInBrowserTrueUsesAuthTabInsteadOfWebView() {
        val mobile = newMobile()
        val pan = "ABCDE${Random.nextInt(10_000).toString().padStart(4, '0')}C"
        val email = "android-$mobile@example.test"
        val applicant = "Ravi Fictional"

        setHostedMode(kind = "wallet", openInBrowser = true, remaining = 1)
        val filter = IntentFilter(Intent.ACTION_VIEW).apply {
            addCategory(Intent.CATEGORY_BROWSABLE)
            addDataScheme("https")
        }
        val monitor = Instrumentation.ActivityMonitor(
            filter,
            Instrumentation.ActivityResult(Activity.RESULT_OK, null),
            true,
        )
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        instrumentation.addMonitor(monitor)
        try {
            advanceToAadhaarMethod(mobile, pan, email, applicant)
            tap("choice-AADHAAR_WALLET")
            next()
            step("AADHAAR_WALLET")
            tap("consent")
            next()
            awaitNode(
                "browser handoff notice",
                hasText("Complete this step in your browser, then return to the app."),
            ).assertIsDisplayed()
            compose.waitUntil(conditionDescription = "Auth Tab activity launch", timeoutMillis = 15_000) {
                monitor.hits >= 1
            }
            assertEquals(1, monitor.hits)
            assertTrue(compose.onAllNodes(hasTestTag("hosted-webview")).fetchSemanticsNodes().isEmpty())
            tapDirect("top-back")
        } finally {
            instrumentation.removeMonitor(monitor)
            runCatching { setHostedMode(kind = "wallet", openInBrowser = false, remaining = 0) }
        }
    }

    /**
     * Wide on purpose: a number from an earlier run is refused with a new PAN.
     * A last digit of 7 or 8 makes the simulator fail or cancel eSign.
     */
    private fun newMobile() =
        "99991${Random.nextInt(10_000).toString().padStart(4, '0')}${Random.nextInt(1, 7)}"

    private fun advanceToAadhaarMethod(mobile: String, pan: String, email: String, applicant: String) {
        ensureLocalDeployChecked()
        compose.onNodeWithTag("demo-new-agent").performClick()
        step("GET_STARTED")
        tap("choice-EN")
        next()
        step("MOBILE_PAN")
        fill("mobile", mobile)
        fill("pan", pan)
        next()
        step("MOBILE_OTP")
        verify(readOtp("mobile", mobile))
        step("AGENT_TYPE")
        tap("choice-AGENT")
        next()

        step("EMAIL")
        fill("email", email)
        next()
        step("EMAIL_OTP")
        verify(readOtp("email", email))
        step("PAN_CHECK")
        fill("pan-name", applicant)
        next()
        awaitTag("pan-verified")
        next()
        step("PERSONAL_DETAILS")
        fill("personal-name", applicant)
        pickDob("01011990")
        choose("education", "Graduate")
        next()
        step("AADHAAR_METHOD")
    }

    private fun ensureLocalDeployChecked() {
        compose.waitUntil(conditionDescription = "demo home screen", timeoutMillis = 15_000) {
            compose.onAllNodes(hasTestTag("demo-dev-settings") or hasTestTag("demo-new-agent"))
                .fetchSemanticsNodes().isNotEmpty()
        }
        if (compose.onAllNodes(hasTestTag("demo-local-deploy")).fetchSemanticsNodes().isEmpty() &&
            compose.onAllNodes(hasTestTag("demo-dev-settings")).fetchSemanticsNodes().isNotEmpty()
        ) {
            compose.onNodeWithTag("demo-dev-settings").performClick()
        }
        if (compose.onAllNodes(hasTestTag("demo-local-deploy")).fetchSemanticsNodes().isNotEmpty()) {
            val checked = compose.onNodeWithTag("demo-local-deploy").fetchSemanticsNode()
                .config[SemanticsProperties.ToggleableState]
            if (checked != androidx.compose.ui.state.ToggleableState.On) {
                compose.onNodeWithTag("demo-local-deploy").performClick()
            }
            compose.onNodeWithTag("demo-local-deploy").assertIsOn()
        }
    }

    @Test
    fun sameMobileAndPanReopenApplication() {
        val mobile = newMobile()
        val pan = "ABCDE${Random.nextInt(10_000).toString().padStart(4, '0')}A"

        ensureLocalDeployChecked()
        compose.onNodeWithTag("demo-new-agent").performClick()
        step("GET_STARTED")
        tap("choice-EN")
        next()
        step("MOBILE_PAN")
        fill("mobile", mobile)
        fill("pan", pan)
        next()
        step("MOBILE_OTP")
        val otp = readOtp("mobile", mobile)
        val firstOtpReadAt = android.os.SystemClock.elapsedRealtime()
        verify(otp)
        step("AGENT_TYPE")
        tap("choice-AGENT")
        next()

        step("EMAIL")
        tapDirect("top-back")
        if (compose.onAllNodes(hasTestTag("back-confirm")).fetchSemanticsNodes().isNotEmpty()) {
            compose.onNodeWithTag("back-confirm").performClick()
        }

        // Both challenges share the default 30-second resend window for this mobile.
        val elapsed = android.os.SystemClock.elapsedRealtime() - firstOtpReadAt
        if (elapsed < 30_000L) Thread.sleep(30_000L - elapsed)
        awaitTag("demo-new-agent").performClick()
        step("GET_STARTED")
        tap("choice-EN")
        next()
        step("MOBILE_PAN")
        fill("mobile", mobile)
        fill("pan", pan)
        next()
        step("MOBILE_OTP")
        verify(readOtp("mobile", mobile))

        step("EMAIL")
        awaitTag("identity-mobile").assertIsDisplayed()
        awaitTag("identity-pan").assertIsDisplayed()
        awaitTag("support-reference").assertIsDisplayed()
    }

    private fun verify(code: String) {
        fill("otp", code)
        next()
    }

    private fun upload(kind: String) {
        tap("capture-$kind")
        tapDirect("capture-fixture")
        tapDirect("upload-photo")
        enabled("replace-$kind")
    }

    private fun pickDob(mmddyyyy: String) {
        tap("dob")
        awaitNode("date input toggle", hasContentDescription("Switch to text input mode")).performClick()
        awaitNode("date text input", hasText("Date", substring = true) and hasSetTextAction()).performTextReplacement(mmddyyyy)
        tapDirect("dob-confirm")
    }

    private fun choose(tag: String, label: String) {
        tap(tag)
        awaitNode(label, hasText(label) and !hasTestTag(tag)).performClick()
    }

    private fun fill(tag: String, text: String) {
        enabled(tag).performScrollTo().performTextReplacement(text)
        Espresso.closeSoftKeyboard()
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
        compose.waitUntil(conditionDescription = description, timeoutMillis = 30_000) {
            val failure = compose.onAllNodes(hasTestTag("step-error")).fetchSemanticsNodes().firstOrNull()
            if (failure != null) {
                val message = failure.config[SemanticsProperties.Text].joinToString(" ") { it.text }
                error("Onboarding showed an error while waiting for $description. $message")
            }
            compose.onAllNodes(matcher).fetchSemanticsNodes().size == 1
        }
        return compose.onNode(matcher)
    }

    private fun completeSimulatorHostedWebView(expectedPathFragment: String) {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val deadline = SystemClock.uptimeMillis() + 20_000L
        var clicked = false
        while (!clicked && SystemClock.uptimeMillis() < deadline) {
            instrumentation.runOnMainSync {
                val activity = ActivityLifecycleMonitorRegistry.getInstance()
                    .getActivitiesInStage(Stage.RESUMED)
                    .firstOrNull()
                val webView = activity?.window?.decorView?.let(::findWebView)
                if (webView != null &&
                    webView.progress == 100 &&
                    webView.url?.contains(expectedPathFragment) == true
                ) {
                    webView.evaluateJavascript(
                        "(function(){var b=document.getElementById('sim-complete');if(b){b.click();return 'clicked';}return 'missing';})()",
                    ) { value ->
                        if (value == "\"clicked\"") clicked = true
                    }
                }
            }
            if (!clicked) SystemClock.sleep(250)
        }
        check(clicked) { "Timed out waiting to submit simulator WebView at $expectedPathFragment" }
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

    private fun setHostedMode(kind: String, openInBrowser: Boolean, remaining: Int) {
        val url = URL("http://localhost:3999/sim/onboarding/hosted-mode")
        val connection = url.openConnection(Proxy.NO_PROXY) as HttpURLConnection
        connection.requestMethod = "POST"
        connection.connectTimeout = 5_000
        connection.readTimeout = 5_000
        connection.instanceFollowRedirects = false
        connection.doOutput = true
        connection.setRequestProperty("Content-Type", "application/json")
        val payload = JSONObject()
            .put("kind", kind)
            .put("openInBrowser", openInBrowser)
            .put("remaining", remaining)
            .toString()
        try {
            connection.outputStream.use { it.write(payload.toByteArray(Charsets.UTF_8)) }
            check(connection.responseCode in 200..299) {
                "Relay hosted-mode switch returned HTTP ${connection.responseCode}"
            }
        } finally {
            connection.disconnect()
        }
    }

    private fun readOtp(channel: String, recipient: String): String {
        val encoded = URLEncoder.encode(recipient, Charsets.UTF_8.name())
        val url = URL("http://localhost:3999/otp?$channel=$encoded")
        val connection = url.openConnection(Proxy.NO_PROXY) as HttpURLConnection
        connection.connectTimeout = 5_000
        connection.readTimeout = 15_000
        connection.instanceFollowRedirects = false
        try {
            check(connection.responseCode == 200) { "$channel OTP relay returned HTTP ${connection.responseCode}" }
            return JSONObject(connection.inputStream.bufferedReader().use { it.readText() })
                .getString("otp").also { check(it.matches(Regex("[0-9]{6}"))) { "Invalid OTP relay response" } }
        } finally {
            connection.disconnect()
        }
    }

    private fun writePhoto(file: File, photo: Int) {
        val bitmap = Bitmap.createBitmap(320, 240, Bitmap.Config.ARGB_8888)
        try {
            val canvas = Canvas(bitmap)
            val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.BLACK; textSize = 22f }
            for (nonce in 0 until 32) {
                canvas.drawColor(Color.WHITE)
                canvas.drawText("Fictional evidence $photo / $nonce", 15f, 110f, paint)
                file.outputStream().use { check(bitmap.compress(Bitmap.CompressFormat.JPEG, 85, it)) }
                // A digest ending in f selects the simulator's bank OCR failure case.
                val digest = MessageDigest.getInstance("SHA-256").digest(file.readBytes())
                if ((digest.last().toInt() and 0xf) != 0xf) return
            }
            error("Could not generate a successful bank OCR fixture")
        } finally {
            bitmap.recycle()
        }
    }
}
