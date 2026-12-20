package com.application.rdagent.dashboard

import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsNode
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.junit4.createComposeRule
import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.AgentNavigator
import com.application.rdagent.common.AgentSession
import com.application.rdagent.common.ServiceConfig
import com.application.rdagent.common.SessionState
import com.application.rdagent.common.WalletBalance
import com.application.rdagent.common.api.generated.AppGetNetworkConsentResponse
import com.application.rdagent.common.api.generated.AppGetNetworkConsentResponseReversal
import com.application.rdagent.common.money.MoneySubmitter
import com.application.rdagent.common.money.TpinPrompter
import com.application.rdagent.common.net.AppTransport
import dev.rd.kit.core.http.RawHttpResponse
import dev.rd.kit.ui.theme.KitTheme
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

private class FakeConsentHost(
    private val handler: (method: String, path: String, body: String?) -> RawHttpResponse,
) : AgentHost {
    override val session: AgentSession = object : AgentSession {
        override val state: StateFlow<SessionState> = MutableStateFlow(SessionState.Active("10000001"))
        override suspend fun authHeaders(): Map<String, String> = mapOf("Authorization" to "Bearer test")
    }

    override val transport: AppTransport = object : AppTransport {
        override suspend fun get(pathOrUrl: String, requiresAuth: Boolean, headers: Map<String, String>) =
            handler("GET", pathOrUrl, null)

        override suspend fun postJson(
            pathOrUrl: String,
            jsonBody: String,
            idempotencyKey: String?,
            requiresAuth: Boolean,
            headers: Map<String, String>,
        ) = handler("POST", pathOrUrl, jsonBody)

        override suspend fun putJson(
            pathOrUrl: String,
            jsonBody: String,
            idempotencyKey: String?,
            requiresAuth: Boolean,
            headers: Map<String, String>,
        ) = handler("PUT", pathOrUrl, jsonBody)

        override suspend fun delete(
            pathOrUrl: String,
            idempotencyKey: String?,
            requiresAuth: Boolean,
            headers: Map<String, String>,
        ) = handler("DELETE", pathOrUrl, null)
    }

    override val tpin: TpinPrompter = TpinPrompter { null }
    override val money: MoneySubmitter get() = error("Unused")
    override val wallet: StateFlow<WalletBalance?> = MutableStateFlow(null)
    override val services: StateFlow<ServiceConfig> = MutableStateFlow(ServiceConfig(emptySet()))
    override val navigator: AgentNavigator = object : AgentNavigator {
        override fun openService(serviceId: String, route: String?) = Unit
        override fun back() = Unit
        override fun sessionExpired() = Unit
        override suspend fun signOut() = Unit
    }
}

private fun consentRaw(status: Int, body: String) = RawHttpResponse(
    status = status,
    body = body.toByteArray(Charsets.UTF_8),
    etag = null,
    requestId = "req-consent",
    durationMs = 5L,
)

@RunWith(RobolectricTestRunner::class)
class NetworkConsentTest {
    @get:Rule
    val rule = createComposeRule()

    private val managerId = "11111111-1111-4111-8111-111111111111"
    private val challengeId = "22222222-2222-4222-8222-222222222222"

    private fun consentJson(reversalAccepted: Boolean) = """
        {
          "accepted": true,
          "termsVersion": "v1",
          "terms": "Credit terms",
          "updatedAt": "2026-12-12T10:00:00Z",
          "managerId": "$managerId",
          "reversal": {
            "accepted": $reversalAccepted,
            "termsVersion": "reversal-1",
            "terms": "Reversal terms",
            "updatedAt": ${if (reversalAccepted) "\"2026-12-12T10:00:00Z\"" else "null"}
          }
        }
    """.trimIndent()

    @Test
    fun wrongOtpShowsAttemptsLeftAndResendLimitUpdatesState() = runTest {
        var now = 1_000_000L
        var otpAttempt = 0
        val host = FakeConsentHost { method, path, _ ->
            when {
                method == "GET" && path == "/app/network/v1/consent" ->
                    consentRaw(200, consentJson(reversalAccepted = false))
                method == "POST" && path == "/app/network/v1/consent/otp" -> {
                    otpAttempt++
                    if (otpAttempt == 1) {
                        consentRaw(
                            200,
                            """{"challengeId":"$challengeId","expiresIn":300,"resendIn":0,"sendsLeft":0}""",
                        )
                    } else {
                        consentRaw(
                            429,
                            """{"type":"about:blank","title":"Limit","status":429,"code":"OTP_LIMIT_REACHED","detail":"Maximum OTP sends reached.","requestId":"req-limit"}""",
                        )
                    }
                }
                method == "POST" && path == "/app/network/v1/consent" -> consentRaw(
                    400,
                    """{"type":"about:blank","title":"Invalid OTP","status":400,"code":"OTP_INVALID","detail":"Invalid OTP.","attemptsLeft":2,"requestId":"req-otp"}""",
                )
                else -> consentRaw(200, "{}")
            }
        }
        val vm = NetworkConsentViewModel(host, clock = { now })
        vm.load()
        assertFalse(vm.state.value.consent?.reversal?.accepted ?: true)

        vm.sendReversalOtp()
        assertTrue(vm.state.value.otpOpen)
        assertEquals(0L, vm.state.value.challenge?.sendsLeft)

        vm.updateOtpCode("111111")
        vm.verifyReversalConsent()
        assertEquals("OTP_INVALID", vm.state.value.inlineOtpErrorCode)
        assertEquals(2L, vm.state.value.attemptsLeft)
        assertEquals("", vm.state.value.otpCode)

        // Advance past expiry so resend is attempted and hits OTP_LIMIT_REACHED
        now += 301_000L
        vm.sendReversalOtp()
        assertEquals("OTP_LIMIT_REACHED", vm.state.value.inlineOtpErrorCode)
        assertEquals("Maximum OTP sends reached.", vm.state.value.inlineOtpErrorMessage)
    }

    @Test
    fun withdrawReversalConsentIsOneTap() = runTest {
        val host = FakeConsentHost { method, path, _ ->
            when {
                method == "GET" && path == "/app/network/v1/consent" ->
                    consentRaw(200, consentJson(reversalAccepted = true))
                method == "POST" && path == "/app/network/v1/consent" ->
                    consentRaw(200, consentJson(reversalAccepted = false))
                else -> consentRaw(200, "{}")
            }
        }
        val vm = NetworkConsentViewModel(host)
        vm.load()
        assertTrue(vm.state.value.consent?.reversal?.accepted == true)

        vm.withdrawReversalConsent()
        assertFalse(vm.state.value.consent?.reversal?.accepted ?: true)
        assertEquals("withdrawn", vm.state.value.reversalStatusMessage)
        assertNull(vm.state.value.dialogError)
    }

    @Test
    fun allClickableNodesHaveTestTags() {
        val now = System.currentTimeMillis()
        rule.setContent {
            KitTheme {
                ProfileNetworkConsentScreen(
                    state = NetworkConsentUiState(
                        consent = AppGetNetworkConsentResponse(
                            accepted = true,
                            termsVersion = "v1",
                            terms = "Credit terms",
                            updatedAt = "2026-12-12T10:00:00Z",
                            managerId = managerId,
                            reversal = AppGetNetworkConsentResponseReversal(
                                accepted = false,
                                termsVersion = "reversal-1",
                                terms = "Reversal terms",
                                updatedAt = null,
                            ),
                        ),
                        otpOpen = true,
                        challenge = ReversalOtpChallenge(
                            challengeId = challengeId,
                            expiresAtMs = now + 300_000L,
                            resendAtMs = now,
                            sendsLeft = 2L,
                        ),
                        otpCode = "123456",
                        attemptsLeft = 2L,
                    ),
                    agentCode = "10000001",
                    onBack = {},
                    onRetry = {},
                    onToggleCreditConsent = {},
                    onOtpCodeChange = {},
                    onSendReversalOtp = {},
                    onVerifyReversalOtp = {},
                    onWithdrawReversal = {},
                    onCancelOtp = {},
                    onPollDelivery = {},
                    onDismissDialogError = {},
                )
            }
        }
        val untagged = rule.onAllNodes(hasClickAction()).fetchSemanticsNodes().filter { node ->
            val isEditableChild = (SemanticsActions.SetText in node.config || SemanticsProperties.EditableText in node.config) && hasTaggedAncestor(node)
            val isDigitCellChild = node.config.getOrNull(SemanticsProperties.Text)?.singleOrNull()?.text?.let { it.isEmpty() || it.all(Char::isDigit) } == true && hasTaggedAncestor(node)
            SemanticsProperties.TestTag !in node.config && !isEditableChild && !isDigitCellChild
        }
        assertTrue(
            "Untagged clickable nodes in NetworkConsentScreen: ${untagged.map { it.config.getOrNull(SemanticsProperties.Text) ?: it.config.getOrNull(SemanticsProperties.ContentDescription) }}",
            untagged.isEmpty(),
        )
    }

    private fun hasTaggedAncestor(node: SemanticsNode): Boolean {
        var cur = node.parent
        while (cur != null) {
            if (SemanticsProperties.TestTag in cur.config) return true
            cur = cur.parent
        }
        return false
    }
}
