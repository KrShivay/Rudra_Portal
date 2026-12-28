package com.application.rdagent.common.money

import com.application.rdagent.common.AgentSession
import com.application.rdagent.common.api.generated.AppHttpMethod
import com.application.rdagent.common.api.generated.AppProblem
import com.application.rdagent.common.api.generated.AppRoute
import com.application.rdagent.common.net.AgentCallException
import com.application.rdagent.common.net.AppJson
import com.application.rdagent.common.net.AppTransport
import com.application.rdagent.common.net.appProblem
import com.application.rdagent.common.net.decodeProblemIssues
import com.application.rdagent.common.net.extractFieldErrors
import com.application.rdagent.common.session.AppAuthException
import com.application.rdagent.common.ui.AgentStrings
import com.application.rdagent.common.ui.messageForProblemCode
import dev.rd.kit.core.KitError
import dev.rd.kit.core.http.RawHttpResponse
import java.util.Locale
import java.util.UUID
import kotlinx.coroutines.delay
import kotlinx.serialization.KSerializer
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.JsonElement

fun interface TpinPrompter {
    suspend fun requestTpin(request: TpinRequest): String?
}

data class TpinRequest(
    val title: String,
    val amountPaise: Long?,
    val errorCode: String? = null,
    val attemptsLeft: Int? = null,
)

enum class TxnState { SUCCESS, PENDING, FAILED }

class MoneyAction<Req, Res>(
    val serviceId: String,
    val route: AppRoute,
    val title: String,
    val amountPaise: Long?,
    val buildBody: (tpin: String) -> Req,
    val serializer: KSerializer<Req>,
    val responseSerializer: KSerializer<Res>,
    val stateOf: (Res) -> TxnState,
    val referenceOf: (Res) -> String?,
    val messageOf: (Res) -> String?,
    val poll: (suspend (Res) -> Res)? = null,
    /** False for incoming money (wallet top-up, UPI collection): no prompt, `buildBody` gets "". */
    val tpinRequired: Boolean = true,
)

sealed interface MoneyOutcome<out Res> {
    data class Success<Res>(val response: Res, val message: String?, val requestId: String?) : MoneyOutcome<Res>
    data class Pending<Res>(val response: Res?, val message: String?, val requestId: String?) : MoneyOutcome<Res>
    data class Failed(
        val code: String,
        val message: String?,
        val requestId: String?,
        val fieldErrors: Map<String, List<String>> = emptyMap(),
    ) : MoneyOutcome<Nothing>
    data object Cancelled : MoneyOutcome<Nothing>
    data object SessionExpired : MoneyOutcome<Nothing>
}

class MoneySubmitter(
    private val transport: AppTransport,
    private val session: AgentSession,
    private val tpin: TpinPrompter,
    private val pending: PendingMoneyStore,
    private val clock: () -> Long = System::currentTimeMillis,
    private val newKey: () -> String = { UUID.randomUUID().toString() },
    private val localeProvider: () -> Locale = { Locale.getDefault() },
    private val refreshLocation: suspend () -> Unit = {},
) {
    /** Unfinished payments of one service that can still be resumed (TPIN already stripped). */
    fun pendingRecords(serviceId: String): List<PendingMoneyRecord> =
        pending.records().filter {
            it.serviceId == serviceId && it.createdAt >= clock() - PendingMoneyStore.MAX_AGE_MS
        }

    /**
     * Forgets a saved payment. Call only after a status check for [record]'s own transaction returned a
     * final result: never on navigation, cancel, timeout or an unknown state.
     */
    fun clearAfterFinalStatus(record: PendingMoneyRecord) = pending.remove(record.idempotencyKey)

    suspend fun <Req, Res> submit(action: MoneyAction<Req, Res>): MoneyOutcome<Res> =
        run(action, newKey(), previous = null)

    suspend fun <Req, Res> submit(
        action: MoneyAction<Req, Res>,
        idempotencyKey: String,
    ): MoneyOutcome<Res> = run(action, idempotencyKey, previous = null)

    suspend fun <Req, Res> resume(
        record: PendingMoneyRecord,
        action: MoneyAction<Req, Res>,
    ): MoneyOutcome<Res> {
        if (record.createdAt < clock() - PendingMoneyStore.MAX_AGE_MS ||
            record !in pending.records()
        ) return MoneyOutcome.Failed("PENDING_MONEY_EXPIRED", null, null)
        if (record.serviceId != action.serviceId || record.routePath != action.route.path) {
            return MoneyOutcome.Failed("PENDING_MONEY_MISMATCH", null, null)
        }
        return run(action, record.idempotencyKey, record)
    }

    private suspend fun <Req, Res> run(
        action: MoneyAction<Req, Res>,
        key: String,
        previous: PendingMoneyRecord?,
    ): MoneyOutcome<Res> {
        require(action.route.requiresAuth && action.route.method in setOf(AppHttpMethod.POST, AppHttpMethod.PUT, AppHttpMethod.PATCH, AppHttpMethod.DELETE))
        val prompt = TpinRequest(action.title, action.amountPaise)
        var pin = if (action.tpinRequired) tpin.requestTpin(prompt) ?: return MoneyOutcome.Cancelled else ""
        var recordedBody = previous?.let { AppJson.parseToJsonElement(it.bodyWithoutTpinJson) }
        var possiblySubmitted = previous != null
        var networkRetries = 0
        var conflictRetries = 0

        while (true) {
            val body = AppJson.encodeToJsonElement(action.serializer, action.buildBody(pin))
            val redacted = body.withoutTpin()
            if (recordedBody == null) {
                save(action, key, redacted)
                recordedBody = redacted
            } else if (recordedBody != redacted) {
                if (!possiblySubmitted) pending.remove(key)
                return MoneyOutcome.Failed("PENDING_MONEY_MISMATCH", null, null)
            }
            val headers = try {
                session.authHeaders() ?: return MoneyOutcome.SessionExpired
            } catch (error: AppAuthException) {
                if (error.isSessionExpired) return MoneyOutcome.SessionExpired
                return unknown(error.requestId)
            } catch (error: KitError) {
                if (error.appProblem().sessionExpired()) return MoneyOutcome.SessionExpired
                return unknown(error.requestId)
            }
            if (previous != null && previous.createdAt < clock() - PendingMoneyStore.MAX_AGE_MS) {
                pending.remove(key)
                return unknown(null)
            }
            var attemptFieldErrors: Map<String, List<String>> = emptyMap()
            if (action.route.requiresIntegrity) {
                refreshLocation()
            }
            val attempt = try {
                val response = send(action.route, body.toString(), key, headers)
                val problem = response.appProblem()
                if (problem == null) {
                    val result = try {
                        AppJson.decodeFromString(
                            action.responseSerializer,
                            if (response.status == 204 && response.bodyText.isBlank()) "null" else response.bodyText,
                        )
                    } catch (_: SerializationException) {
                        return unknown(response.requestId)
                    }
                    return finish(action, result, response.requestId, key)
                }
                attemptFieldErrors = decodeProblemIssues(response.bodyText).extractFieldErrors()
                problem
            } catch (error: KitError) {
                if (error is KitError.Network || error is KitError.Timeout) {
                    possiblySubmitted = true
                    if (networkRetries++ < NETWORK_RETRIES) continue
                    return unknown(error.requestId)
                }
                attemptFieldErrors = decodeProblemIssues(error.problemBody ?: "").extractFieldErrors(
                    (error as? KitError.Validation)?.fields.orEmpty(),
                )
                error.appProblem()
            }

            if (attempt.sessionExpired()) return MoneyOutcome.SessionExpired
            when (attempt.code) {
                "TPIN_INVALID" -> {
                    val next = tpin.requestTpin(
                        prompt.copy(errorCode = attempt.code, attemptsLeft = attempt.attemptsLeft?.toInt()),
                    )
                    if (next == null) {
                        // An earlier send may have reached the server: this is not a clean cancel.
                        if (previous == null && possiblySubmitted) return unknown(attempt.requestId)
                        if (previous == null) pending.remove(key)
                        return MoneyOutcome.Cancelled
                    }
                    pin = next
                }
                "OUTCOME_UNKNOWN" -> return MoneyOutcome.Pending(null, attempt.detail ?: unknownMessage(), attempt.requestId)
                "IDEMPOTENCY_CONFLICT", "REQUEST_IN_PROGRESS" -> {
                    possiblySubmitted = true
                    if (conflictRetries++ >= CONFLICT_RETRIES) return unknown(attempt.requestId)
                    delay(CONFLICT_DELAY_MS)
                }
                else -> {
                    if (attempt.leavesOutcomeOpen(possiblySubmitted)) return unknown(attempt.requestId)
                    pending.remove(key)
                    val code = attempt.code ?: "UNKNOWN_ERROR"
                    val message = AgentStrings.forLocale(localeProvider())
                        .messageForProblemCode(code, attempt.detail)
                    return MoneyOutcome.Failed(
                        code = code,
                        message = message,
                        requestId = attempt.requestId,
                        fieldErrors = attemptFieldErrors,
                    )
                }
            }
        }
    }

    private fun save(action: MoneyAction<*, *>, key: String, body: JsonElement) {
        pending.save(PendingMoneyRecord(action.serviceId, key, action.route.path, body.toString(), clock()))
    }

    private suspend fun send(
        route: AppRoute,
        body: String,
        key: String,
        headers: Map<String, String>,
    ): RawHttpResponse = when (route.method) {
        AppHttpMethod.POST -> transport.postJson(route.path, body, key, route.requiresAuth, headers, route.requiresIntegrity)
        AppHttpMethod.PUT -> transport.putJson(route.path, body, key, route.requiresAuth, headers, route.requiresIntegrity)
        AppHttpMethod.PATCH -> transport.patchJson(route.path, body, key, route.requiresAuth, headers, route.requiresIntegrity)
        AppHttpMethod.DELETE -> transport.deleteJson(route.path, body, key, route.requiresAuth, headers, route.requiresIntegrity)
        else -> error("Money actions require a JSON write route")
    }

    private suspend fun <Res> finish(
        action: MoneyAction<*, Res>,
        result: Res,
        requestId: String,
        key: String,
    ): MoneyOutcome<Res> {
        var response = result
        var state = action.stateOf(response)
        val poll = action.poll
        if (poll != null) {
            for (attempt in 0 until POLL_ATTEMPTS) {
                if (state != TxnState.PENDING) break
                delay(POLL_DELAY_MS)
                response = try {
                    poll(response)
                } catch (error: KitError) {
                    if (error.appProblem().sessionExpired()) return MoneyOutcome.SessionExpired
                    continue
                } catch (error: AppAuthException) {
                    if (error.isSessionExpired) return MoneyOutcome.SessionExpired
                    continue
                } catch (error: AgentCallException) {
                    if (error.isSessionExpired) return MoneyOutcome.SessionExpired
                    continue
                }
                state = action.stateOf(response)
            }
        }
        val message = action.messageOf(response)
        if (state != TxnState.PENDING) pending.remove(key)
        return when (state) {
            TxnState.SUCCESS -> MoneyOutcome.Success(response, message, requestId)
            TxnState.PENDING -> MoneyOutcome.Pending(response, message, requestId)
            TxnState.FAILED -> MoneyOutcome.Failed("TXN_FAILED", message, requestId)
        }
    }

    private fun AppProblem.sessionExpired(): Boolean =
        status == 401L || code == "SESSION_EXPIRED" || code == "SESSION_REPLACED" || code == "WAITING_FOR_SIGN_IN"

    /**
     * True when this refusal does not prove the payment was not taken: a server or gateway failure, or,
     * once an earlier send may have arrived, a check that runs before the server looks up the key.
     */
    private fun AppProblem.leavesOutcomeOpen(possiblySubmitted: Boolean): Boolean {
        val httpStatus = status ?: return possiblySubmitted
        if (httpStatus >= 500) return possiblySubmitted || httpStatus != 503L || code == "HTTP_503"
        return possiblySubmitted && httpStatus in PRE_LOOKUP_STATUSES
    }

    private fun unknownMessage(): String =
        AgentStrings.forLocale(localeProvider()).moneyOutcomeUnknown

    private fun unknown(requestId: String?): MoneyOutcome.Pending<Nothing> =
        MoneyOutcome.Pending(null, unknownMessage(), requestId)

    private companion object {
        /** Refusals the server can give before it looks up an idempotency key. */
        val PRE_LOOKUP_STATUSES = setOf(403L, 408L, 413L, 423L, 428L, 429L)
        const val NETWORK_RETRIES = 2
        const val CONFLICT_RETRIES = 3
        const val CONFLICT_DELAY_MS = 2_000L
        const val POLL_ATTEMPTS = 6
        const val POLL_DELAY_MS = 5_000L
    }
}

