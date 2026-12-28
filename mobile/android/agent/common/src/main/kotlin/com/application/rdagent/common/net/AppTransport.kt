package com.application.rdagent.common.net

import com.application.rdagent.common.api.generated.AppProblem
import dev.rd.kit.core.KitError
import dev.rd.kit.core.http.KitHttpClient
import dev.rd.kit.core.http.RawHttpResponse
import dev.rd.session.KitSessionTransport
import dev.rd.session.SessionJson
import dev.rd.session.SessionProblem
import dev.rd.session.SessionTransport
import dev.rd.session.decodeSessionProblem
import dev.rd.session.isLocationProblem as sessionIsLocationProblem
import dev.rd.session.sessionProblem
import kotlinx.serialization.SerializationException

typealias AppTransport = SessionTransport

/** Sent on every agent app request; the server refuses sign-in and unlock for builds below its minimum. */
fun appVersionHeaders(versionCode: Int): Map<String, String> =
    dev.rd.session.appVersionHeaders(versionCode)

/** The session supplies bearer headers explicitly. Use a client without a session auth provider. */
fun KitAppTransport(
    client: KitHttpClient,
    onLocationProblem: (AppProblem) -> Unit = {},
): AppTransport = KitSessionTransport(client) { problem ->
    onLocationProblem(problem.toAppProblem())
}

val AppJson = SessionJson

fun decodeAppProblem(body: String): AppProblem? = try {
    AppJson.decodeFromString(AppProblem.serializer(), body)
} catch (_: SerializationException) {
    null
}

internal fun RawHttpResponse.appProblem(): AppProblem? = sessionProblem()?.toAppProblem()

internal fun KitError.appProblem(): AppProblem = sessionProblem().toAppProblem()

internal fun AppProblem.isLocationProblem(): Boolean =
    code == "LOCATION_REQUIRED" || code == "LOCATION_STALE" || (status == 428L && code != "INTEGRITY_REQUIRED")

private fun SessionProblem.toAppProblem(): AppProblem = AppProblem(
    type = type,
    title = title,
    status = status,
    code = code,
    reason = reason,
    detail = detail,
    requestId = requestId,
    moneyBlockedUntil = moneyBlockedUntil,
    attemptsLeft = attemptsLeft,
    required = required,
    fieldErrors = fieldErrors,
)
