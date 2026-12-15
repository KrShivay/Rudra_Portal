package dev.rd.onboarding

import android.content.ClipboardManager
import android.content.Context
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertTextContains
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.core.app.ApplicationProvider
import dev.rd.onboarding.bff.BffClient
import dev.rd.onboarding.bff.BffOnboardingRepository
import dev.rd.onboarding.flow.OnboardingRepository
import dev.rd.onboarding.flow.OnboardingStep
import dev.rd.onboarding.flow.OnboardingViewModel
import dev.rd.onboarding.flow.OutcomeDialogState
import dev.rd.onboarding.flow.OutcomeNotice
import dev.rd.onboarding.flow.OutcomeSeverity
import dev.rd.onboarding.flow.StepError
import dev.rd.onboarding.flow.StepInput
import dev.rd.onboarding.flow.StepState
import dev.rd.onboarding.flow.StepUpdate
import dev.rd.onboarding.theme.OnboardingTheme
import dev.rd.onboarding.ui.HostAppVersion
import dev.rd.onboarding.ui.OutcomeDialog
import dev.rd.onboarding.ui.formatSupportFooterLines
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
class OutcomeDialogTest {
    @get:Rule
    val compose = createComposeRule()

    private val dispatcher = StandardTestDispatcher()

    private fun testRequest(locale: OnboardingLocale = OnboardingLocale.EN) = OnboardingRequest(
        mode = OnboardingMode.NewAgent,
        baseUrl = "https://onboarding.example.invalid",
        locale = locale,
        backend = OnboardingBackend.SIMULATED,
    )

    @Test
    fun viewModelCapturesErrorWithServerMessagePendingAndSuccessAndDismisses() = runTest(dispatcher) {
        Dispatchers.setMain(dispatcher)
        try {
        val fakeRepo = object : OnboardingRepository {
            var nextUpdate: StepUpdate = StepUpdate.Active(
                StepState(
                    currentStep = OnboardingStep.MOBILE_PAN,
                    allowedNextSteps = setOf(OnboardingStep.MOBILE_OTP),
                    canGoBack = true,
                    applicationRef = "abcd1234-5678-90ef-1234-567890abcdef",
                ),
            )
            override suspend fun start(request: OnboardingRequest) = nextUpdate
            override suspend fun restore(checkpoint: String) = nextUpdate
            override fun checkpoint(): String? = null
            override suspend fun saveStep(step: OnboardingStep, input: StepInput, next: OnboardingStep?) = nextUpdate
            override suspend fun goBack(step: OnboardingStep) = nextUpdate
            override suspend fun edit(step: OnboardingStep, target: OnboardingStep) = nextUpdate
            override suspend fun resendOtp(step: OnboardingStep) = nextUpdate
            override suspend fun lookup(step: OnboardingStep, kind: dev.rd.onboarding.flow.LookupKind, query: String) = nextUpdate
            override suspend fun upload(step: OnboardingStep, type: dev.rd.onboarding.flow.DocumentKind, bytes: ByteArray, subtype: String?) = nextUpdate
            override suspend fun poll(step: OnboardingStep) = nextUpdate
            override suspend fun abandonHosted(step: OnboardingStep) = nextUpdate
            override fun close() {}
        }

        val fixedWallClock = 1_796_880_930_000L // 10 Dec 2026, 11:05:30 IST
        val model = OnboardingViewModel(
            request = testRequest(),
            repository = fakeRepo,
            nowMillis = { 0L },
            wallClockMillis = { fixedWallClock },
        )
        advanceUntilIdle()
        assertNull(model.state.value.outcome)

        // 1. Error with server message
        fakeRepo.nextUpdate = StepUpdate.Invalid(
            error = StepError.REQUEST_FAILED,
            requestId = "req-err-101",
            message = "Server says rate limit exceeded.",
        )
        model.continueStep(OnboardingStep.MOBILE_PAN, StepInput.Identity("9999100001", "ABCDE1234F"))
        advanceUntilIdle()
        val errOutcome = model.state.value.outcome
        assertNotNull(errOutcome)
        assertEquals(OutcomeSeverity.ERROR, errOutcome!!.severity)
        assertEquals("Server says rate limit exceeded.", errOutcome.message)
        assertEquals("abcd1234-5678-90ef-1234-567890abcdef", errOutcome.supportRef)
        assertEquals("req-err-101", errOutcome.requestId)
        assertEquals(fixedWallClock, errOutcome.occurredAtMillis)

        model.dismissOutcome()
        assertNull(model.state.value.outcome)

        // 2. Pending outcome
        fakeRepo.nextUpdate = StepUpdate.Active(
            state = StepState(
                currentStep = OnboardingStep.PENNY_DROP,
                allowedNextSteps = emptySet(),
                canGoBack = false,
                applicationRef = "abcd1234-5678-90ef-1234-567890abcdef",
            ),
            outcome = OutcomeNotice(
                severity = OutcomeSeverity.PENDING,
                message = "Bank verification is in progress.",
                requestId = "req-pen-202",
            ),
        )
        model.continueStep(OnboardingStep.MOBILE_PAN, StepInput.Identity("9999100001", "ABCDE1234F"))
        advanceUntilIdle()
        val pendingOutcome = model.state.value.outcome
        assertNotNull(pendingOutcome)
        assertEquals(OutcomeSeverity.PENDING, pendingOutcome!!.severity)
        assertEquals("Bank verification is in progress.", pendingOutcome.message)
        assertEquals("req-pen-202", pendingOutcome.requestId)

        // 3. Success outcome
        fakeRepo.nextUpdate = StepUpdate.Active(
            state = StepState(
                currentStep = OnboardingStep.PENNY_DROP,
                allowedNextSteps = emptySet(),
                canGoBack = false,
                applicationRef = "abcd1234-5678-90ef-1234-567890abcdef",
            ),
            outcome = OutcomeNotice(
                severity = OutcomeSeverity.SUCCESS,
                message = "Bank account verified.",
                requestId = "req-ok-303",
            ),
        )
        model.poll(OnboardingStep.PENNY_DROP)
        advanceUntilIdle()
        val successOutcome = model.state.value.outcome
        assertNotNull(successOutcome)
        assertEquals(OutcomeSeverity.SUCCESS, successOutcome!!.severity)
        assertEquals("Bank account verified.", successOutcome.message)
        assertEquals("req-ok-303", successOutcome.requestId)
        } finally {
            Dispatchers.resetMain()
        }
    }

    @Test
    fun copyTextFormatIncludesSupportRefFallbackIstSecondsAppSdkAndRequestRef() {
        val context: Context = ApplicationProvider.getApplicationContext()
        val millis = 1_796_880_930_000L // 10 Dec 2026, 11:05:30 IST (UTC+05:30)
        val withAppRef = formatSupportFooterLines(
            context = context,
            outcome = OutcomeDialogState(
                severity = OutcomeSeverity.ERROR,
                message = "Something went wrong",
                supportRef = "abcd1234-5678-90ef-1234-567890abcdef",
                requestId = "req-xyz-999",
                occurredAtMillis = millis,
            ),
            hostVersion = HostAppVersion("2.4.1", 42L),
            sdkVersion = "0.1.0",
        )
        assertEquals(
            listOf(
                "Support ref ABCD1234",
                "10 Dec 2026, 11:05:30 IST",
                "App 2.4.1 (42) · SDK 0.1.0",
                "Ref req-xyz-999",
            ),
            withAppRef,
        )

        // When no session/application supportRef exists, X-Request-ID is used as the support ref.
        val withoutAppRef = formatSupportFooterLines(
            context = context,
            outcome = OutcomeDialogState(
                severity = OutcomeSeverity.ERROR,
                message = "Something went wrong",
                supportRef = null,
                requestId = "req-only-123",
                occurredAtMillis = millis,
            ),
            hostVersion = HostAppVersion("2.4.1", 42L),
            sdkVersion = "0.1.0",
        )
        assertEquals(
            listOf(
                "Support ref req-only-123",
                "10 Dec 2026, 11:05:30 IST",
                "App 2.4.1 (42) · SDK 0.1.0",
                "Ref req-only-123",
            ),
            withoutAppRef,
        )
    }

    @Test
    fun composeOutcomeDialogRendersMessageFooterCopiesAndDismisses() {
        var dismissed = false
        val outcome = OutcomeDialogState(
            severity = OutcomeSeverity.ERROR,
            message = "Server problem detail message",
            supportRef = "abcd1234-5678-90ef-1234-567890abcdef",
            requestId = "req-ui-777",
            occurredAtMillis = 1_796_880_930_000L,
        )
        compose.setContent {
            OnboardingTheme {
                OutcomeDialog(outcome = outcome, onDismiss = { dismissed = true })
            }
        }
        compose.onNodeWithTag("outcome-dialog").assertIsDisplayed()
        compose.onNodeWithTag("outcome-title").assertTextEquals("Request failed").assertIsDisplayed()
        compose.onNodeWithTag("outcome-message").assertTextEquals("Server problem detail message").assertIsDisplayed()
        compose.onNodeWithTag("outcome-support-footer").assertIsDisplayed()
        compose.onNodeWithText("Support ref ABCD1234").assertIsDisplayed()
        compose.onNodeWithText("10 Dec 2026, 11:05:30 IST").assertIsDisplayed()
        compose.onNodeWithText("Ref req-ui-777").assertIsDisplayed()

        compose.onNodeWithTag("outcome-copy").performClick()
        val clipboard = ApplicationProvider.getApplicationContext<Context>()
            .getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        val copied = clipboard.primaryClip?.getItemAt(0)?.text?.toString().orEmpty()
        assertTrue(copied.contains("Support ref ABCD1234"))
        assertTrue(copied.contains("10 Dec 2026, 11:05:30 IST"))
        assertTrue(copied.contains("Ref req-ui-777"))
        compose.onNodeWithTag("outcome-copy").assertTextContains("Copied")

        assertFalse(dismissed)
        compose.onNodeWithTag("outcome-close").performClick()
        assertTrue(dismissed)
    }

    @Test
    fun bffClientSendsAcceptLanguageFromRepositoryLocale() = runTest {
        val server = MockWebServer()
        server.start()
        try {
            server.enqueue(
                MockResponse().setResponseCode(503).setBody(
                    """{"type":"about:blank","title":"Service Unavailable","status":503,"code":"PROVIDER_UNAVAILABLE","detail":"अभी SMS नहीं भेज सके। कृपया बाद में फिर कोशिश करें।","requestId":"req-hi-1"}""",
                ),
            )
            val repo = BffOnboardingRepository({ 0L }) { req ->
                BffClient(req.baseUrl, { 0L }, allowInsecureForTests = true)
            }
            repo.start(
                OnboardingRequest(
                    mode = OnboardingMode.NewAgent,
                    baseUrl = server.url("/").toString(),
                    locale = OnboardingLocale.HI,
                    backend = OnboardingBackend.LIVE,
                ),
            )
            repo.saveStep(
                OnboardingStep.GET_STARTED,
                StepInput.Language(OnboardingLocale.HI),
                OnboardingStep.MOBILE_PAN,
            )
            val update = repo.saveStep(
                OnboardingStep.MOBILE_PAN,
                StepInput.Identity("9999100001", "ABCDE1234F"),
                OnboardingStep.MOBILE_OTP,
            )
            val recorded = server.takeRequest()
            assertEquals("hi", recorded.getHeader("Accept-Language"))
            val invalid = update as StepUpdate.Invalid
            assertEquals("अभी SMS नहीं भेज सके। कृपया बाद में फिर कोशिश करें।", invalid.message)
            assertEquals("req-hi-1", invalid.requestId)
        } finally {
            server.shutdown()
        }
    }
}
