package com.application.rdagent.common.money

import com.application.rdagent.common.AgentSession
import com.application.rdagent.common.SessionState
import com.application.rdagent.common.api.generated.AppHttpMethod
import com.application.rdagent.common.api.generated.AppRoute
import com.application.rdagent.common.net.AgentCallException
import com.application.rdagent.common.net.AppJson
import com.application.rdagent.common.net.FakeAppTransport
import com.application.rdagent.common.net.response
import com.application.rdagent.common.net.testStore
import com.application.rdagent.common.ui.AgentStrings
import dev.rd.kit.core.KitError
import dev.rd.kit.core.http.RawHttpResponse
import java.util.Locale
import java.util.UUID
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

@OptIn(ExperimentalCoroutinesApi::class)
class MoneySubmitterTest {
    @get:Rule val folder = TemporaryFolder()

    @Test
    fun allocatesOneUuidPerSubmitAndCleansUpSuccessfulRecords() = runTest {
        val transport = FakeAppTransport {
            assertEquals(headers, it.headers)
            assertTrue(it.requiresAuth)
            transaction("SUCCESS")
        }
        val store = memory()
        val submitter = MoneySubmitter(transport, session, Prompt("111111", "222222"), store, clock = { currentTime })
        assertTrue(submitter.submit(action()) is MoneyOutcome.Success)
        assertTrue(submitter.submit(action()) is MoneyOutcome.Success)
        val keys = transport.calls.map { UUID.fromString(it.key) }
        assertEquals(2, keys.toSet().size)
        assertTrue(store.records().isEmpty())
    }

    @Test
    fun cancelledPromptDoesNotSendOrSaveAnything() = runTest {
        val transport = FakeAppTransport { error("Unexpected money send") }
        val store = memory()
        val outcome = submitter(transport, Prompt(null), store).submit(action())
        assertEquals(MoneyOutcome.Cancelled, outcome)
        assertTrue(transport.calls.isEmpty())
        assertTrue(store.records().isEmpty())
    }

    @Test
    fun invalidTpinPromptsWithAttemptsAndReusesKey() = runTest {
        val prompt = Prompt("111111", "222222")
        val store = memory()
        val transport = FakeAppTransport {
            if (transportBody(it).tpin == "111111") problem("TPIN_INVALID", 422, attempts = 2)
            else {
                assertTrue(transportBody(it).tpin == "222222")
                transaction("SUCCESS")
            }
        }
        assertTrue(submitter(transport, prompt, store).submit(action()) is MoneyOutcome.Success)
        assertEquals(listOf(TpinRequest("Top up", 500), TpinRequest("Top up", 500, "TPIN_INVALID", 2)), prompt.calls)
        assertEquals(listOf(KEY, KEY), transport.calls.map { it.key })
        assertTrue(store.records().isEmpty())
    }

    @Test
    fun deleteJsonSendsTpinAndIdempotencyKeyAndRepromptsAfterInvalidTpin() = runTest {
        val prompt = Prompt("111111", "222222")
        val transport = FakeAppTransport {
            assertEquals("DELETE", it.method)
            assertEquals("/app/settlement/v1/accounts/acc-1", it.path)
            assertEquals(KEY, it.key)
            if (transportBody(it).tpin == "111111") problem("TPIN_INVALID", 422, attempts = 2)
            else response("", status = 204)
        }
        val action = MoneyAction(
            serviceId = "settlement",
            route = AppRoute(AppHttpMethod.DELETE, "/app/settlement/v1/accounts/acc-1", true),
            title = "Delete account",
            amountPaise = null,
            buildBody = { pin -> Body(pin, emptyList()) },
            serializer = Body.serializer(),
            responseSerializer = JsonElement.serializer(),
            stateOf = { TxnState.SUCCESS },
            referenceOf = { null },
            messageOf = { null },
        )

        assertTrue(submitter(transport, prompt, memory()).submit(action) is MoneyOutcome.Success)
        assertEquals(2, transport.calls.size)
        assertEquals(listOf("111111", "222222"), transport.calls.map { transportBody(it).tpin })
        assertEquals(listOf(KEY, KEY), transport.calls.map { it.key })
        assertEquals(listOf(TpinRequest("Delete account", null), TpinRequest("Delete account", null, "TPIN_INVALID", 2)), prompt.calls)
    }

    @Test
    fun cancellingAfterDefiniteTpinRejectionRemovesPendingRecord() = runTest {
        val store = memory()
        val transport = FakeAppTransport { problem("TPIN_INVALID", 422, attempts = 2) }
        val outcome = submitter(transport, Prompt("111111", null), store).submit(action())
        assertEquals(MoneyOutcome.Cancelled, outcome)
        assertEquals(1, transport.calls.size)
        assertTrue(store.records().isEmpty())
    }

    @Test
    fun lockedAndSetupRequiredAreTerminalWithoutReprompt() = runTest {
        for ((code, status) in listOf("TPIN_LOCKED" to 423, "TPIN_SETUP_REQUIRED" to 403)) {
            val transport = FakeAppTransport { problem(code, status) }
            val prompt = Prompt("111111")
            val store = memory()
            assertEquals(MoneyOutcome.Failed(code, "Server text", "problem-ref"), submitter(transport, prompt, store).submit(action()))
            assertEquals(1, prompt.calls.size)
            assertEquals(1, transport.calls.size)
            assertTrue(store.records().isEmpty())
        }
    }

    @Test
    fun passwordResetCoolOffReturnsFailedWithServerDetail() = runTest {
        val detail = "Money transfers are paused until 22 Dec, 10:30 PM IST after a password reset."
        val transport = FakeAppTransport {
            RawHttpResponse(
                status = 403,
                body = """{"status":403,"code":"PASSWORD_RESET_COOL_OFF","detail":"$detail","moneyBlockedUntil":"2026-12-22T17:00:00.000Z","requestId":"cool-off-ref"}""".toByteArray(),
                etag = null,
                requestId = "cool-off-ref",
                durationMs = 0,
            )
        }
        val prompt = Prompt("111111")
        val store = memory()
        val outcome = submitter(transport, prompt, store).submit(action())
        assertEquals(MoneyOutcome.Failed("PASSWORD_RESET_COOL_OFF", detail, "cool-off-ref"), outcome)
        assertEquals(1, prompt.calls.size)
        assertEquals(1, transport.calls.size)
        assertTrue(store.records().isEmpty())
    }

    @Test
    fun networkAndTimeoutRetriesReuseBothKeyAndInMemoryTpin() = runTest {
        var sends = 0
        val transport = FakeAppTransport {
            assertTrue(transportBody(it).tpin == "111111")
            when (sends++) {
                0 -> throw KitError.Network()
                1 -> throw KitError.Timeout()
                else -> transaction("SUCCESS")
            }
        }
        val prompt = Prompt("111111")
        val store = memory()
        assertTrue(submitter(transport, prompt, store).submit(action()) is MoneyOutcome.Success)
        assertEquals(List(3) { KEY }, transport.calls.map { it.key })
        assertEquals(1, prompt.calls.size)
        assertTrue(store.records().isEmpty())
    }

    @Test
    fun incomingMoneySkipsTpinPromptButKeepsIdempotencyKey() = runTest {
        val transport = FakeAppTransport { transaction("SUCCESS") }
        val prompt = Prompt()
        val outcome = submitter(transport, prompt, memory()).submit(action().copyWithoutTpin())
        assertTrue(outcome is MoneyOutcome.Success)
        assertTrue(prompt.calls.isEmpty())
        assertEquals(listOf(KEY), transport.calls.map { it.key })
    }

    @Test
    fun pendingRecordsListsOnlyThisServiceWithinMaxAge() = runTest {
        val transport = FakeAppTransport { throw KitError.Timeout(requestId = "timeout-ref") }
        val store = memory()
        val submitter = submitter(transport, Prompt("111111"), store)
        submitter.submit(action())
        val serviceId = store.records().single().serviceId
        assertEquals(listOf(KEY), submitter.pendingRecords(serviceId).map { it.idempotencyKey })
        assertTrue(submitter.pendingRecords("other-service").isEmpty())
        advanceTimeBy(PendingMoneyStore.MAX_AGE_MS + 1)
        assertTrue(submitter.pendingRecords(serviceId).isEmpty())
    }

    @Test
    fun exhaustedNetworkRetriesLeaveOnePendingRecord() = runTest {
        val transport = FakeAppTransport { throw KitError.Timeout(requestId = "timeout-ref") }
        val store = memory()
        val prompt = Prompt("111111")
        val outcome = submitter(transport, prompt, store).submit(action())
        assertEquals(MoneyOutcome.Pending(null, AgentStrings.en.moneyOutcomeUnknown, "timeout-ref"), outcome)
        assertEquals(List(3) { KEY }, transport.calls.map { it.key })
        assertEquals(1, prompt.calls.size)
        assertEquals(KEY, store.records().single().idempotencyKey)
    }

    @Test
    fun backendOutcomeUnknownPreservesMessageAndRecord() = runTest {
        val transport = FakeAppTransport { problem("OUTCOME_UNKNOWN", 500) }
        val store = memory()
        val outcome = submitter(transport, Prompt("111111"), store).submit(action())
        assertEquals(MoneyOutcome.Pending(null, "Server text", "problem-ref"), outcome)
        assertEquals(1, transport.calls.size)
        assertEquals(KEY, store.records().single().idempotencyKey)
    }

    @Test
    fun idempotencyConflictRetriesThreeTimesAtTwoSecondIntervals() = runTest {
        val times = mutableListOf<Long>()
        val transport = FakeAppTransport {
            times += currentTime
            problem("IDEMPOTENCY_CONFLICT", 409)
        }
        val store = memory()
        val outcome = submitter(transport, Prompt("111111"), store).submit(action())
        assertEquals(MoneyOutcome.Pending(null, AgentStrings.en.moneyOutcomeUnknown, "problem-ref"), outcome)
        assertEquals(listOf(0L, 2_000L, 4_000L, 6_000L), times)
        assertEquals(List(4) { KEY }, transport.calls.map { it.key })
        assertEquals(KEY, store.records().single().idempotencyKey)
    }

    @Test
    fun requestInProgressCanResolveOnReplay() = runTest {
        var sends = 0
        val transport = FakeAppTransport {
            if (sends++ == 0) problem("REQUEST_IN_PROGRESS", 409) else transaction("SUCCESS")
        }
        val store = memory()
        assertTrue(submitter(transport, Prompt("111111"), store).submit(action()) is MoneyOutcome.Success)
        assertEquals(2_000L, currentTime)
        assertEquals(listOf(KEY, KEY), transport.calls.map { it.key })
        assertTrue(store.records().isEmpty())
    }

    @Test
    fun failedTransactionUsesBackendMessageAndRemovesRecord() = runTest {
        val store = memory()
        val transport = FakeAppTransport { transaction("FAILED") }
        val outcome = submitter(transport, Prompt("111111"), store).submit(action())
        assertEquals(MoneyOutcome.Failed("TXN_FAILED", "Backend detail", "http-ref"), outcome)
        assertTrue(store.records().isEmpty())
    }

    @Test
    fun pollsPendingAtFiveSecondIntervalsAndStopsOnSuccess() = runTest {
        val times = mutableListOf<Long>()
        val store = memory()
        val transport = FakeAppTransport { transaction("PENDING") }
        val outcome = submitter(transport, Prompt("111111"), store).submit(action { previous ->
            assertEquals(TxnState.PENDING, previous.state)
            times += currentTime
            if (times.size == 2) Result(TxnState.SUCCESS, "Late success") else previous
        })
        assertEquals(MoneyOutcome.Success(Result(TxnState.SUCCESS, "Late success"), "Late success", "http-ref"), outcome)
        assertEquals(listOf(5_000L, 10_000L), times)
        assertTrue(store.records().isEmpty())
    }

    @Test
    fun stillPendingAfterSixPollsOrWithNoPoller() = runTest {
        val transport = FakeAppTransport { transaction("PENDING") }
        val store = memory()
        val noPoll = submitter(transport, Prompt("111111"), store).submit(action())
        val expected = MoneyOutcome.Pending(Result(TxnState.PENDING, "Backend detail"), "Backend detail", "http-ref")
        assertEquals(expected, noPoll)
        assertEquals(0L, currentTime)

        val times = mutableListOf<Long>()
        val cappedPoll = submitter(transport, Prompt("111111"), store).submit(action {
            times += currentTime
            it
        })
        assertEquals(expected, cappedPoll)
        assertEquals(List(6) { (it + 1) * 5_000L }, times)
        assertEquals(KEY, store.records().single().idempotencyKey)
    }

    @Test
    fun unauthorizedSendLeavesRecordAndReturnsSessionExpired() = runTest {
        val store = memory()
        val transport = FakeAppTransport { throw KitError.SessionExpired(requestId = "expired") }
        assertEquals(MoneyOutcome.SessionExpired, submitter(transport, Prompt("111111"), store).submit(action()))
        assertEquals(KEY, store.records().single().idempotencyKey)
    }

    @Test
    fun persistedRecordSurvivesInterruptedSendWithoutTpinAndResumesWithStoredKey() = runTest {
        val directory = folder.newFolder()
        val secureStore = testStore(directory)
        val original = PendingMoneyStore(secureStore, clock = { currentTime })
        val transport = FakeAppTransport {
            assertEquals(KEY, original.records().single().idempotencyKey)
            throw CancellationException("Interrupted before response")
        }
        try {
            submitter(transport, Prompt("111111"), original).submit(action())
            error("Expected interrupted send")
        } catch (_: CancellationException) {
            // A new submitter and SecureStore instance read the same record after restart.
        }
        val recovered = PendingMoneyStore(testStore(directory), clock = { currentTime })
        val record = recovered.records().single()
        val persisted = requireNotNull(secureStore.getString("agent.pending-money"))
        assertFalse(persisted.contains("111111"))
        assertFalse(Regex("\\btpin\\b", RegexOption.IGNORE_CASE).containsMatchIn(persisted))
        assertEquals("""{"items":[{"amount":500}]}""", record.bodyWithoutTpinJson)

        val replay = FakeAppTransport {
            assertTrue(transportBody(it).tpin == "222222")
            transaction("SUCCESS")
        }
        val resumed = MoneySubmitter(replay, session, Prompt("222222"), recovered, clock = { currentTime })
        assertTrue(resumed.resume(record, action()) is MoneyOutcome.Success)
        assertEquals(KEY, replay.calls.single().key)
        assertTrue(recovered.records().isEmpty())
    }

    @Test
    fun expiredRecordsAreDroppedOnReadAndCannotBeResent() = runTest {
        val secureStore = testStore(folder.newFolder())
        var now = 0L
        val store = PendingMoneyStore(secureStore, clock = { now })
        store.save(PendingMoneyRecord("recharge", KEY, ROUTE.path, "{}", now))
        val record = store.records().single()
        now = PendingMoneyStore.MAX_AGE_MS
        assertEquals(listOf(record), store.records())
        now++
        assertTrue(store.records().isEmpty())
        assertNull(secureStore.getString("agent.pending-money"))
        val transport = FakeAppTransport { error("Expired record must not be sent") }
        val prompt = Prompt()
        val submitter = MoneySubmitter(transport, session, prompt, store, clock = { now })
        assertEquals(MoneyOutcome.Failed("PENDING_MONEY_EXPIRED", null, null), submitter.resume(record, action()))
        assertTrue(prompt.calls.isEmpty())
    }

    @Test
    fun resumeRejectsAChangedRequestAndRetainsTheOriginal() = runTest {
        val store = memory()
        val transport = FakeAppTransport { problem("OUTCOME_UNKNOWN", 500) }
        val submitter = submitter(transport, Prompt("111111", "222222"), store)
        submitter.submit(action())
        val record = store.records().single()
        assertEquals(MoneyOutcome.Failed("PENDING_MONEY_MISMATCH", null, null), submitter.resume(record, action(amount = 600)))
        assertEquals(1, transport.calls.size)
        assertEquals(listOf(record), store.records())
    }

    @Test
    fun unknownOutcomeUsesHindiCatalogueTextForHindiLocale() = runTest {
        val transport = FakeAppTransport { throw KitError.Network(requestId = "net-hi-ref") }
        val store = memory()
        val hiSubmitter = MoneySubmitter(
            transport = transport,
            session = session,
            tpin = Prompt("111111"),
            pending = store,
            clock = { currentTime },
            newKey = { KEY },
            localeProvider = { Locale.forLanguageTag("hi") },
        )
        val outcome = hiSubmitter.submit(action())
        assertEquals(MoneyOutcome.Pending(null, AgentStrings.hi.moneyOutcomeUnknown, "net-hi-ref"), outcome)
    }

    @Test
    fun mapsIntegrityAndLocationErrorsToLocalizedEnAndHiMessages() = runTest {
        val codes = listOf(
            "INTEGRITY_FAILED" to (403 to AgentStrings.en.integrityFailedError to AgentStrings.hi.integrityFailedError),
            "INTEGRITY_REQUIRED" to (428 to AgentStrings.en.integrityRequiredError to AgentStrings.hi.integrityRequiredError),
            "LOCATION_UNTRUSTED" to (403 to AgentStrings.en.locationUntrustedError to AgentStrings.hi.locationUntrustedError),
        )
        for ((code, spec) in codes) {
            val (statusAndEn, expectedHi) = spec
            val (status, expectedEn) = statusAndEn
            val transport = FakeAppTransport { problem(code, status) }
            val enOutcome = MoneySubmitter(
                transport = transport,
                session = session,
                tpin = Prompt("111111"),
                pending = memory(),
                clock = { currentTime },
                newKey = { KEY },
                localeProvider = { Locale.ENGLISH },
            ).submit(action())
            assertEquals(MoneyOutcome.Failed(code, expectedEn, "problem-ref"), enOutcome)

            val hiOutcome = MoneySubmitter(
                transport = transport,
                session = session,
                tpin = Prompt("111111"),
                pending = memory(),
                clock = { currentTime },
                newKey = { KEY },
                localeProvider = { Locale.forLanguageTag("hi") },
            ).submit(action())
            assertEquals(MoneyOutcome.Failed(code, expectedHi, "problem-ref"), hiOutcome)
        }
    }

    @Test
    fun refreshesLocationBeforeIntegrityMoneyWrite() = runTest {
        var refreshed = 0
        val transport = FakeAppTransport { transaction("SUCCESS") }
        val integrityAction = MoneyAction(
            serviceId = "upi",
            route = AppRoute(AppHttpMethod.POST, "/app/upi/v1/collections", requiresAuth = true, requiresIntegrity = true),
            title = "Collect",
            amountPaise = 500,
            buildBody = { pin -> Body(pin, listOf(Item(500, pin))) },
            serializer = Body.serializer(),
            responseSerializer = Result.serializer(),
            stateOf = { it.state },
            referenceOf = { null },
            messageOf = { it.message },
        )
        val submitter = MoneySubmitter(
            transport = transport,
            session = session,
            tpin = Prompt("111111"),
            pending = memory(),
            clock = { currentTime },
            newKey = { KEY },
            refreshLocation = { refreshed++ },
        )
        assertTrue(submitter.submit(integrityAction) is MoneyOutcome.Success)
        assertEquals(1, refreshed)
    }

    private fun <Req, Res> MoneyAction<Req, Res>.copyWithoutTpin() = MoneyAction(
        serviceId, route, title, amountPaise, buildBody, serializer, responseSerializer,
        stateOf, referenceOf, messageOf, poll, tpinRequired = false,
    )

    private fun TestScope.memory() = PendingMoneyStore.inMemory { currentTime }

    private fun TestScope.submitter(transport: FakeAppTransport, prompt: Prompt, store: PendingMoneyStore) =
        MoneySubmitter(transport, session, prompt, store, clock = { currentTime }, newKey = { KEY })

    @Test
    fun serverAndGatewayFailuresStayPendingAndKeepTheRecord() = runTest {
        val replies = listOf(
            problem("INTERNAL_ERROR", 500),
            response("<html>bad gateway</html>", status = 502),
            response("", status = 503),
            response("", status = 504),
        )
        for (reply in replies) {
            val store = memory()
            val outcome = submitter(FakeAppTransport { reply }, Prompt("111111"), store).submit(action())
            assertTrue(outcome is MoneyOutcome.Pending)
            assertEquals(KEY, store.records().single().idempotencyKey)
        }
    }

    @Test
    fun namedServiceUnavailableOnFirstSendIsADefiniteFailure() = runTest {
        val store = memory()
        val outcome = submitter(FakeAppTransport { problem("SERVICE_UNAVAILABLE", 503) }, Prompt("111111"), store).submit(action())
        assertTrue(outcome is MoneyOutcome.Failed)
        assertTrue(store.records().isEmpty())
    }

    @Test
    fun earlyRefusalAfterALostReplyOrOnResumeKeepsTheRecord() = runTest {
        for ((code, status) in listOf("RATE_LIMITED" to 429, "MONEY_COOLDOWN" to 403, "TPIN_LOCKED" to 423, "SERVICE_UNAVAILABLE" to 503)) {
            val store = memory()
            var sends = 0
            val transport = FakeAppTransport { if (sends++ == 0) throw KitError.Timeout() else problem(code, status) }
            val submitter = submitter(transport, Prompt("111111", "111111"), store)
            assertTrue(submitter.submit(action()) is MoneyOutcome.Pending)
            assertTrue(submitter.resume(store.records().single(), action()) is MoneyOutcome.Pending)
            assertEquals(listOf(KEY, KEY, KEY), transport.calls.map { it.key })
            assertEquals(KEY, store.records().single().idempotencyKey)
        }
    }

    @Test
    fun businessRefusalOnResumeIsFinal() = runTest {
        val store = memory()
        var reply = problem("OUTCOME_UNKNOWN", 500)
        val submitter = submitter(FakeAppTransport { reply }, Prompt("111111", "111111"), store)
        submitter.submit(action())
        reply = problem("INSUFFICIENT_BALANCE", 422)
        assertTrue(submitter.resume(store.records().single(), action()) is MoneyOutcome.Failed)
        assertTrue(store.records().isEmpty())
    }

    @Test
    fun cancellingTpinAfterALostReplyIsPendingNotCancelled() = runTest {
        val store = memory()
        var sends = 0
        val transport = FakeAppTransport { if (sends++ == 0) throw KitError.Timeout() else problem("TPIN_INVALID", 422, attempts = 2) }
        val outcome = submitter(transport, Prompt("111111", null), store).submit(action())
        assertTrue(outcome is MoneyOutcome.Pending)
        assertEquals(KEY, store.records().single().idempotencyKey)
    }

    @Test
    fun aFailedModuleStatusPollDoesNotEscapeSubmit() = runTest {
        val store = memory()
        var polls = 0
        val outcome = submitter(FakeAppTransport { transaction("PENDING") }, Prompt("111111"), store).submit(
            action(poll = {
                if (polls++ == 0) throw AgentCallException("SERVICE_UNAVAILABLE", "Down", null, 503)
                it.copy(state = TxnState.SUCCESS)
            }),
        )
        assertTrue(outcome is MoneyOutcome.Success)
        assertEquals(2, polls)
        assertTrue(store.records().isEmpty())
    }

    @Test
    fun returnsFailedOutcomeWhenAuthRefreshThrowsAppAuthExceptionOnNetworkOrServerError() = runTest {
        for (err in listOf(
            com.application.rdagent.common.session.AppAuthException("NETWORK_ERROR", "No internet"),
            com.application.rdagent.common.session.AppAuthException("SERVER_ERROR", "Down", status = 500, requestId = "r-500"),
        )) {
            val failingSession = object : AgentSession {
                override val state = MutableStateFlow<SessionState>(SessionState.Active("agent"))
                override suspend fun authHeaders(): Map<String, String> = throw err
            }
            val store = memory()
            val outcome = MoneySubmitter(
                FakeAppTransport { error("Unexpected money send") },
                failingSession,
                Prompt("111111"),
                store,
                clock = { currentTime },
            ).submit(action())
            assertTrue("Expected Pending outcome for ${err.code}", outcome is MoneyOutcome.Pending<*>)
        }
    }

    private fun action(amount: Long = 500, poll: (suspend (Result) -> Result)? = null) = MoneyAction(
        serviceId = "recharge",
        route = ROUTE,
        title = "Top up",
        amountPaise = amount,
        buildBody = { pin -> Body(pin, listOf(Item(amount, pin))) },
        serializer = Body.serializer(),
        responseSerializer = Result.serializer(),
        stateOf = { it.state },
        referenceOf = { null },
        messageOf = { it.message },
        poll = poll,
    )

    private fun transportBody(request: FakeAppTransport.Request): Body =
        AppJson.decodeFromString(Body.serializer(), requireNotNull(request.body))

    private fun transaction(state: String) =
        response("""{"state":"$state","message":"Backend detail"}""")

    private fun problem(code: String, status: Int, attempts: Int? = null) = response(
        """{"code":"$code","detail":"Server text","requestId":"problem-ref","attemptsLeft":$attempts}""",
        status,
    )

    private class Prompt(vararg answers: String?) : TpinPrompter {
        private val answers = answers.iterator()
        val calls = mutableListOf<TpinRequest>()

        override suspend fun requestTpin(request: TpinRequest): String? {
            calls += request
            return answers.next()
        }
    }

    @Serializable private data class Body(val tpin: String, val items: List<Item>)
    @Serializable private data class Item(val amount: Long, val tpin: String)
    @Serializable private data class Result(val state: TxnState, val message: String)

    private companion object {
        const val KEY = "00000000-0000-4000-8000-000000000001"
        val ROUTE = AppRoute(AppHttpMethod.POST, "/app/recharge/v1/submit", true)
        val headers = mapOf("Authorization" to "Bearer fake")
        val session = object : AgentSession {
            override val state = MutableStateFlow<SessionState>(SessionState.Active("agent"))
            override suspend fun authHeaders(): Map<String, String> = headers
        }
    }
}

