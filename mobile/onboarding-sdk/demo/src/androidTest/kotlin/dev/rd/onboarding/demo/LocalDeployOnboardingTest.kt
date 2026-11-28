package dev.rd.onboarding.demo

import android.Manifest
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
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
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.rule.GrantPermissionRule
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
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class LocalDeployOnboardingTest {
    @get:Rule(order = 0)
    val permissions: GrantPermissionRule = GrantPermissionRule.grant(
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
        val mobile = "99991${Random.nextInt(10_000).toString().padStart(4, '0')}1"
        val email = "android-$mobile@example.test"
        val applicant = "Ravi Fictional"

        compose.onNodeWithTag("demo-local-deploy").performClick().assertIsOn()
        compose.onNodeWithTag("demo-new-agent").performClick()
        step("GET_STARTED")
        tap("choice-EN")
        next()
        step("MOBILE_PAN")
        fill("mobile", mobile)
        fill("pan", "ABCDE0123A")
        next()
        step("AGENT_TYPE")
        tap("choice-AGENT")
        next()
        step("MOBILE_OTP")
        verify(readOtp("mobile", mobile))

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
        next()

        step("AADHAAR_METHOD")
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
        tap("lookup-pincode")
        choose("postal-state", "Karnataka")
        choose("postal-district", "Fictional East")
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
        next() // Start signing. The SDK remains resumed and polls the simulator to success.
        awaitTag("esign-signed")
        next()
        step("APPLICATION_RECEIVED").assertTextEquals("Application received").assertIsDisplayed()
        next()
        val pending = hasTestTag("demo-result") and hasText("Pending (", substring = true)
        val result = awaitNode("Pending result in demo", pending).fetchSemanticsNode().config[SemanticsProperties.Text]
        assertTrue("Demo receives Pending with the application reference",
            Regex("""Pending \([0-9a-f-]{36}\)""").matches(result.single().text))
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
