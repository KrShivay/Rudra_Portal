package com.application.rdagent.signin

import androidx.activity.ComponentActivity
import androidx.compose.material3.Text
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import com.application.rdagent.AppStrings
import com.application.rdagent.FakeAppTransport
import com.application.rdagent.common.api.generated.AppAcceptProfileTermsRequest
import com.application.rdagent.common.api.generated.AppGetProfileTermsResponse
import com.application.rdagent.common.api.generated.AppGetProfileTermsResponseDocumentsItem
import com.application.rdagent.common.api.generated.AppGetProfileTermsResponseDocumentsItemDocument
import com.application.rdagent.common.money.PendingMoneyRecord
import com.application.rdagent.common.money.PendingMoneyStore
import com.application.rdagent.common.net.AgentCallException
import com.application.rdagent.common.net.AppJson
import dev.rd.kit.core.store.SecureStore
import dev.rd.kit.core.store.StoreCipherEngine
import dev.rd.kit.ui.theme.KitTheme
import java.io.IOException
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.encodeToString
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class TermsGateTest {
    @get:Rule
    val composeRule = createAndroidComposeRule<ComponentActivity>()

    @get:Rule
    val folder = TemporaryFolder()

    private var current = "2.0"
    private var accepted: String? = null
    private var loads = 0
    private var loadFailure: Exception? = null
    private var acceptFailure: Exception? = null
    private val sent = mutableListOf<String>()
    private var signedOut = 0
    private var expired = 0

    private val viewModel = TermsViewModel(
        load = {
            loads += 1
            loadFailure?.let { throw it }
            terms(current, accepted)
        },
        accept = { request: AppAcceptProfileTermsRequest ->
            sent += request.version
            acceptFailure?.let { throw it }
            accepted = request.version
        },
        onSessionExpired = { expired += 1 },
    )

    private fun terms(version: String, acceptedVersion: String?) = AppGetProfileTermsResponse(
        listOf(
            AppGetProfileTermsResponseDocumentsItem(
                AppGetProfileTermsResponseDocumentsItemDocument.TERMS,
                version,
                acceptedVersion,
                null,
            ),
        ),
    )

    private fun show() {
        composeRule.setContent {
            KitTheme {
                TermsGate(viewModel, onSignOut = { signedOut += 1 }) {
                    Text("app", modifier = Modifier.testTag("app-content"))
                }
            }
        }
        composeRule.waitForIdle()
    }

    private fun tap(tag: String) {
        composeRule.onNodeWithTag(tag).performScrollTo().performClick()
        composeRule.waitForIdle()
    }

    @Test
    fun asksBeforeTheAppOpensAndAcceptsTheVersionShown() {
        show()

        composeRule.onNodeWithTag("app-content").assertDoesNotExist()
        composeRule.onNodeWithTag("terms-body").assertTextEquals(AppStrings.termsBody)
        composeRule.onNodeWithTag("terms-version").assertTextEquals("Version 2.0")

        tap("terms-accept")

        assertEquals(listOf("2.0"), sent)
        composeRule.onNodeWithTag("app-content").assertIsDisplayed()
        viewModel.check()
        composeRule.waitForIdle()
        assertEquals("not asked again in the same session", 1, loads)
    }

    @Test
    fun anOlderAcceptedVersionSaysTheTermsChanged() {
        accepted = "1.0"
        show()

        composeRule.onNodeWithTag("terms-body").assertTextEquals(AppStrings.termsUpdatedBody)
    }

    @Test
    fun theCurrentVersionAlreadyAcceptedOpensTheApp() {
        accepted = "2.0"
        show()

        composeRule.onNodeWithTag("app-content").assertIsDisplayed()
    }

    @Test
    fun readingTheTermsReturnsHereOnBack() {
        show()

        tap("terms-read")
        composeRule.onNodeWithTag("legal-screen-terms").assertIsDisplayed()

        composeRule.runOnUiThread { composeRule.activity.onBackPressedDispatcher.onBackPressed() }
        composeRule.waitForIdle()

        composeRule.onNodeWithTag("terms-page").assertIsDisplayed()
        assertTrue(sent.isEmpty())
    }

    @Test
    fun aNewerVersionIsLoadedAndShownOnVersionChanged() {
        show()
        current = "3.0"
        acceptFailure = AgentCallException("TERMS_VERSION_CHANGED", "These terms have been updated", null, 409)

        tap("terms-accept")

        composeRule.onNodeWithTag("terms-version").assertTextEquals("Version 3.0")
        composeRule.onNodeWithTag("terms-error").assertTextEquals("These terms have been updated")

        acceptFailure = null
        tap("terms-accept")

        assertEquals(listOf("2.0", "3.0"), sent)
        composeRule.onNodeWithTag("app-content").assertIsDisplayed()
    }

    @Test
    fun otherErrorsStayInPlaceAndRetry() {
        show()
        acceptFailure = IOException("offline")

        tap("terms-accept")

        composeRule.onNodeWithTag("terms-error").assertTextEquals(AppStrings.termsAcceptFailed)
        composeRule.onNodeWithTag("app-content").assertDoesNotExist()

        acceptFailure = null
        tap("terms-accept")

        composeRule.onNodeWithTag("app-content").assertIsDisplayed()
    }

    @Test
    fun anExpiredSessionOnAcceptGoesToTheSessionHandler() {
        show()
        acceptFailure = AgentCallException("SESSION_EXPIRED", "Session expired", null, 401)

        tap("terms-accept")

        assertEquals(1, expired)
    }

    @Test
    fun aFailedLoadOpensTheAppAndTheNextUnlockAsksAgain() {
        loadFailure = IOException("offline")
        show()

        composeRule.onNodeWithTag("app-content").assertIsDisplayed()

        loadFailure = null
        composeRule.runOnUiThread { viewModel.reset() }
        composeRule.waitForIdle()

        composeRule.onNodeWithTag("terms-page").assertIsDisplayed()
        assertEquals(2, loads)
    }

    @Test
    fun signOutAndAcceptKeepASavedPendingPayment() {
        val store = SecureStore(folder.newFolder("pending"), PlainCipher)
        val record = PendingMoneyRecord("recharge", "key-1", "/app/transactions/v1/transactions", "{}", System.currentTimeMillis())
        store.putString("agent.pending-money", AppJson.encodeToString(listOf(record)))
        val pending = PendingMoneyStore(store)
        show()

        tap("terms-logout")
        assertEquals(1, signedOut)
        assertTrue(sent.isEmpty())
        assertEquals(listOf("key-1"), pending.records().map { it.idempotencyKey })

        tap("terms-accept")
        composeRule.onNodeWithTag("app-content").assertIsDisplayed()
        assertEquals(listOf("key-1"), pending.records().map { it.idempotencyKey })
    }

    @Test
    fun theFakeBackendAsksOnlyForTheNewTermsSignIn() = runBlocking {
        val fake = FakeAppTransport()
        suspend fun acceptedAfterSignIn(password: String): String? {
            val captcha = AppJson.parseToJsonElement(fake.get("/app/auth/v1/captcha", false, emptyMap()).bodyText)
            val id = (captcha as kotlinx.serialization.json.JsonObject).getValue("id").toString()
            fake.postJson(
                "/app/auth/v1/login",
                """{"mobile":"9876543210","password":"$password","captcha":{"id":$id,"answer":"12345"},"installId":"install-1"}""",
                null,
                false,
                emptyMap(),
            )
            val body = fake.get("/app/profile/v1/me/profile/terms", true, emptyMap()).bodyText
            return AppJson.decodeFromString<AppGetProfileTermsResponse>(body).documents.first().acceptedVersion
        }

        assertEquals("2.0", acceptedAfterSignIn("secret"))
        assertEquals(null, acceptedAfterSignIn("newterms"))
    }
}

private object PlainCipher : StoreCipherEngine {
    override fun encrypt(aad: ByteArray, plaintext: ByteArray): ByteArray = plaintext
    override fun decrypt(aad: ByteArray, payload: ByteArray): ByteArray = payload
}
