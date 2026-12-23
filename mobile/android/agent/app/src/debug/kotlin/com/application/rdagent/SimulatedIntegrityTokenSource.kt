package com.application.rdagent

import dev.rd.kit.core.http.IntegrityTokenResult
import dev.rd.kit.core.http.IntegrityTokenSource
import java.util.Base64
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/**
 * Debug-only Play Integrity token source that signs verdicts matching
 * BFF `SimulatedIntegrityVerifier` (`bff/src/platform/integrity/simulated.ts`).
 * Excluded from release builds (verified by `ReleaseBackendAbsenceTest`).
 */
class SimulatedIntegrityTokenSource(
    private val simKey: String,
    private val packageName: String = "com.application.rdagent",
    private val versionCode: String = "1",
    private val clock: () -> Long = System::currentTimeMillis,
) : IntegrityTokenSource {
    override fun token(requestHash: String): IntegrityTokenResult {
        val payload = buildJsonObject {
            put("requestHash", requestHash)
            put("timestampMs", clock())
            put("packageName", packageName)
            put("appRecognition", "PLAY_RECOGNIZED")
            put("certDigests", buildJsonArray { add(kotlinx.serialization.json.JsonPrimitive("dev-cert-digest")) })
            put("versionCode", versionCode)
            put("deviceLabels", buildJsonArray { add(kotlinx.serialization.json.JsonPrimitive("MEETS_DEVICE_INTEGRITY")) })
            put("licensing", "LICENSED")
            put("testing", false)
        }.toString()
        val body = Base64.getUrlEncoder().withoutPadding().encodeToString(payload.toByteArray(Charsets.UTF_8))
        val mac = Mac.getInstance("HmacSHA256").apply {
            init(SecretKeySpec(simKey.toByteArray(Charsets.UTF_8), "HmacSHA256"))
        }
        val sig = Base64.getUrlEncoder().withoutPadding().encodeToString(mac.doFinal(body.toByteArray(Charsets.UTF_8)))
        return IntegrityTokenResult.Token("$body.$sig")
    }
}
