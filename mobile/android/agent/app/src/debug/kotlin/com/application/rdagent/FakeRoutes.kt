package com.application.rdagent

import com.application.rdagent.common.api.generated.AppProblem
import com.application.rdagent.common.net.AppJson
import dev.rd.kit.core.http.RawHttpResponse
import java.util.concurrent.atomic.AtomicInteger

/** Extra fake backend routes, one file per module group, so parallel tasks do not edit one file. */
internal interface FakeRoutes {
    /** Returns a response for routes this group owns, else null. `method` is GET/POST/PUT/DELETE/BYTES. */
    fun handle(method: String, path: String, body: String?, idempotencyKey: String?): RawHttpResponse?

    /** Called by "Reset fake data". */
    fun reset() {}
}

internal object FakeHttp {
    private val counter = AtomicInteger(1)

    fun ok(body: String, status: Int = 200): RawHttpResponse = RawHttpResponse(
        status = status,
        body = body.toByteArray(Charsets.UTF_8),
        etag = null,
        requestId = "fake-r${counter.getAndIncrement()}",
        durationMs = 10,
    )

    fun problem(
        status: Int,
        code: String,
        detail: String,
        attemptsLeft: Long? = null,
        fieldErrors: Map<String, String> = emptyMap(),
    ): RawHttpResponse {
        val requestId = "fake-r${counter.getAndIncrement()}"
        val feJson = if (fieldErrors.isEmpty()) null else kotlinx.serialization.json.JsonObject(
            fieldErrors.mapValues { kotlinx.serialization.json.JsonPrimitive(it.value) },
        )
        return RawHttpResponse(
            status = status,
            body = AppJson.encodeToString(
                AppProblem.serializer(),
                AppProblem(
                    status = status.toLong(),
                    code = code,
                    detail = detail,
                    requestId = requestId,
                    attemptsLeft = attemptsLeft,
                    fieldErrors = feJson,
                ),
            ).toByteArray(Charsets.UTF_8),
            etag = null,
            requestId = requestId,
            durationMs = 10,
        )
    }
}

internal val fakeRouteGroups: List<FakeRoutes> =
    listOf(FakeIncomingMoneyRoutes, FakeSettlementNetworkRoutes, FakeDmtRoutes, FakeAepsRoutes, FakeCmsPgRoutes)
