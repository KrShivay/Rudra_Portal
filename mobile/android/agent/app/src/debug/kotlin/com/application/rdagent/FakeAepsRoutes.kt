package com.application.rdagent

import com.application.rdagent.common.net.AppJson
import dev.rd.kit.core.http.RawHttpResponse
import java.time.Instant
import java.util.UUID
import java.util.concurrent.atomic.AtomicInteger
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull

internal object FakeAepsRoutes : FakeRoutes {
    private val txnSeq = AtomicInteger(1)
    private var dailyAuthenticated = false
    private val intents = mutableMapOf<String, String>() // intentId -> iin
    private val idempotencyCache = mutableMapOf<String, RawHttpResponse>()

    override fun reset() {
        dailyAuthenticated = false
        intents.clear()
        idempotencyCache.clear()
    }

    override fun handle(method: String, path: String, body: String?, idempotencyKey: String?): RawHttpResponse? {
        val cleanPath = path.substringBefore('?')
        return when {
            cleanPath == "/app/aeps/v1/authentication" && method == "GET" -> {
                if (dailyAuthenticated) {
                    FakeHttp.ok("""{"authenticated":true,"validUntil":"${Instant.now().plusSeconds(43200)}"}""")
                } else {
                    FakeHttp.ok("""{"authenticated":false,"validUntil":null}""")
                }
            }
            cleanPath == "/app/aeps/v1/authenticate" && method == "POST" -> {
                dailyAuthenticated = true
                FakeHttp.ok("""{"validUntil":"${Instant.now().plusSeconds(43200)}"}""")
            }
            cleanPath == "/app/aeps/v1/banks" && method == "GET" -> FakeHttp.ok(
                """{"items":[{"iin":"900001","name":"State Bank of India"},{"iin":"900002","name":"HDFC Bank (OTP)"},{"iin":"900003","name":"ICICI Bank (2FA)"},{"iin":"900004","name":"Axis Bank (OTP+2FA+eKYC)"}],"recent":[{"iin":"900001","name":"State Bank of India"}]}""",
            )
            cleanPath == "/app/aeps/v1/limits" && method == "GET" -> FakeHttp.ok(
                """{"minAmount":10000,"maxAmount":1000000,"step":5000,"bankSteps":{"900002":10000}}""",
            )
            cleanPath == "/app/aeps/v1/intents" && method == "POST" -> {
                val json = runCatching { AppJson.parseToJsonElement(body ?: "{}") as JsonObject }.getOrNull()
                    ?: return FakeHttp.problem(400, "VALIDATION_ERROR", "Invalid JSON")
                val iin = json["iin"]?.jsonPrimitive?.content ?: "900001"
                val intentId = UUID.randomUUID().toString()
                intents[intentId] = iin
                val customerOtpRequired = iin == "900002" || iin == "900004"
                val perTxn2faRequired = iin == "900003" || iin == "900004"
                val ekycRequired = iin == "900004"
                FakeHttp.ok(
                    """{"intentId":"$intentId","customerOtpRequired":$customerOtpRequired,"perTxn2faRequired":$perTxn2faRequired,"ekycRequired":$ekycRequired,"expiresAt":"${Instant.now().plusSeconds(600)}"}""",
                )
            }
            cleanPath.startsWith("/app/aeps/v1/intents/") && cleanPath.endsWith("/proofs") && method == "POST" -> {
                val json = runCatching { AppJson.parseToJsonElement(body ?: "{}") as JsonObject }.getOrNull()
                    ?: return FakeHttp.problem(400, "VALIDATION_ERROR", "Invalid JSON")
                val action = json["action"]?.jsonPrimitive?.content
                if (action == "verify_otp" && json["otp"]?.jsonPrimitive?.content != "123456") {
                    return FakeHttp.problem(422, "OTP_INVALID", "Incorrect OTP. Use 123456.")
                }
                FakeHttp.ok("""{"accepted":true}""")
            }
            cleanPath == "/app/transactions/v1/transactions" && method == "POST" -> handleTransaction(body, idempotencyKey)
            else -> null
        }
    }

    private fun handleTransaction(body: String?, idempotencyKey: String?): RawHttpResponse? {
        val json = runCatching { AppJson.parseToJsonElement(body ?: "{}") as JsonObject }.getOrNull() ?: return null
        if (json["service"]?.jsonPrimitive?.content != "aeps") return null
        if (!idempotencyKey.isNullOrBlank()) {
            idempotencyCache[idempotencyKey]?.let { return it }
        }
        val tpin = json["tpin"]?.jsonPrimitive?.content
        if (tpin != "123456") {
            return FakeHttp.problem(401, "TPIN_INVALID", "Incorrect TPIN. Please try again.", attemptsLeft = 2L)
        }
        val amount = json["amount"]?.jsonPrimitive?.longOrNull ?: 0L
        val details = json["details"]?.jsonObject
        val kind = details?.get("kind")?.jsonPrimitive?.content ?: "withdrawal"
        val id = "aeps-txn-${txnSeq.getAndIncrement()}"
        val now = Instant.now().toString()
        val isDeclinedHandoff = kind == "withdrawal" && amount == 300_000L
        val respJson = if (isDeclinedHandoff) {
            """{"id":"$id","service":"aeps","amount":$amount,"state":"failed","reason":{"code":"PARTNER_DECLINED"},"partnerRef":"AEPS-$id","createdAt":"$now","updatedAt":"$now","completedAt":"$now","reversedAt":null,"message":"Bank declined cash withdrawal. Collect via UPI QR instead.","handoff":{"service":"upi_cash_withdrawal","amount":$amount}}"""
        } else {
            """{"id":"$id","service":"aeps","amount":$amount,"state":"success","reason":null,"partnerRef":"AEPS-$id","createdAt":"$now","updatedAt":"$now","completedAt":"$now","reversedAt":null,"message":"AePS transaction successful."}"""
        }
        val response = FakeHttp.ok(respJson, 201)
        if (!idempotencyKey.isNullOrBlank()) {
            idempotencyCache[idempotencyKey] = response
        }
        return response
    }
}
