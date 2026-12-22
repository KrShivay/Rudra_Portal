package dev.rd.kit.forms

import androidx.lifecycle.SavedStateHandle
import dev.rd.kit.core.config.HttpStatusMatcher
import dev.rd.kit.core.config.JourneyConfig
import dev.rd.kit.core.config.JourneyEntry
import dev.rd.kit.core.config.NextTarget
import dev.rd.kit.core.config.OfflineConfig
import dev.rd.kit.core.config.ResultAction
import dev.rd.kit.core.config.ResultActionKind
import dev.rd.kit.core.config.ResultMessageSource
import dev.rd.kit.core.config.ResultStep
import dev.rd.kit.core.config.SubmitBodyFormat
import dev.rd.kit.core.config.SubmitMethod
import dev.rd.kit.core.config.SubmitStep
import dev.rd.kit.core.config.SubmitSuccessConfig
import dev.rd.kit.core.config.SubmitTarget
import dev.rd.kit.core.config.TextRef
import dev.rd.kit.core.http.KitHttpClient
import dev.rd.kit.forms.submit.FormSubmitter
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.SocketPolicy
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class SubmitIdempotencyRestoreTest {
    private lateinit var server: MockWebServer
    private val stepKey = "forms_submit_key_submit"

    @Before
    fun setUp() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
        server = MockWebServer().apply { start() }
    }

    @After
    fun tearDown() {
        server.shutdown()
        Dispatchers.resetMain()
    }

    private fun journey() = JourneyConfig(
        id = "idem-test",
        version = 1,
        minSdkVersion = "0.1.0",
        title = TextRef("t", "Idem"),
        entry = JourneyEntry(TextRef("et", "E"), TextRef("ep", "P")),
        allowedOrigins = emptyList(),
        offline = OfflineConfig(drafts = false, queue = false, maxAgeHours = 1),
        submitTargets = mapOf(
            "default" to SubmitTarget(
                endpoint = "bff:/sdk/forms/v1/submissions/idem-test",
                method = SubmitMethod.POST,
                body = SubmitBodyFormat.JSON,
                success = SubmitSuccessConfig(HttpStatusMatcher.TwoXx),
            ),
        ),
        startStep = "submit",
        steps = listOf(
            SubmitStep(
                id = "submit",
                title = TextRef("s.t", "Submitting"),
                targetId = "default",
                next = NextTarget.Direct("done"),
            ),
            ResultStep(
                id = "done",
                title = TextRef("r.t", "Done"),
                messageSource = ResultMessageSource.SERVER_OR_DEFAULT,
                defaultMessage = TextRef("r.m", "Saved"),
                actions = listOf(ResultAction(TextRef("r.a", "Finish"), ResultActionKind.DONE)),
            ),
        ),
    )

    private fun viewModel(handle: SavedStateHandle) = JourneyViewModel(
        journey = journey(),
        submitter = FormSubmitter(httpClient = KitHttpClient.forLocalhostTest(
            baseUrl = server.url("/").toString(),
            authProvider = { mapOf("Authorization" to "Bearer tok") },
        )),
        savedStateHandle = handle,
    )

    @Suppress("DEPRECATION")
    @Test
    fun restoreOnSubmitStepResendsWithTheSameIdempotencyKey() {
        // First attempt: the connection drops, so the outcome is unknown and the key must survive.
        server.enqueue(MockResponse().setSocketPolicy(SocketPolicy.DISCONNECT_AFTER_REQUEST))
        val handle = SavedStateHandle()
        viewModel(handle)
        val first = server.takeRequest(5, TimeUnit.SECONDS)
        val firstKey = first?.getHeader("Idempotency-Key")
        assertNotNull(firstKey)
        assertEquals(firstKey, handle.get<String>(stepKey))

        // "Process death": Bundle round trip, then a new ViewModel re-runs the submit step.
        val restored = SavedStateHandle.createHandle(handle.savedStateProvider().saveState(), null)
        server.enqueue(MockResponse().setResponseCode(200).setBody("{}"))
        viewModel(restored)
        val second = server.takeRequest(5, TimeUnit.SECONDS)
        assertEquals(firstKey, second?.getHeader("Idempotency-Key"))
    }

    @Test
    fun keyIsClearedAfterSuccess() {
        server.enqueue(MockResponse().setResponseCode(200).setBody("{}"))
        val handle = SavedStateHandle()
        viewModel(handle)
        server.takeRequest(5, TimeUnit.SECONDS)
        // Success path runs on the unconfined test dispatcher; give the response a moment.
        val deadline = System.currentTimeMillis() + 3000
        while (handle.get<String>(stepKey) != null && System.currentTimeMillis() < deadline) Thread.sleep(20)
        assertNull(handle.get<String>(stepKey))
    }
}
