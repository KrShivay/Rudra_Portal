package com.application.rdagent

import dev.rd.kit.core.http.IntegrityTokenResult
import java.util.Base64
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class SimulatedIntegrityTokenSourceTest {
    @Test
    fun signsTokenAcceptedByBffSimulatedVerifier() {
        val simKey = "test-sim-key"
        val source = SimulatedIntegrityTokenSource(
            simKey = simKey,
            packageName = "com.application.rdagent",
            versionCode = "42",
            clock = { 1_800_000_000_000L },
        )
        val result = source.token("Jicq97ZnqfQbj5qgUWiJBBskDU2DaNJ4DQN2Ec_hD7Y") as IntegrityTokenResult.Token
        val parts = result.value.split(".")
        assertEquals(2, parts.size)

        val mac = Mac.getInstance("HmacSHA256").apply {
            init(SecretKeySpec(simKey.toByteArray(Charsets.UTF_8), "HmacSHA256"))
        }
        val expectedSig = Base64.getUrlEncoder().withoutPadding()
            .encodeToString(mac.doFinal(parts[0].toByteArray(Charsets.UTF_8)))
        assertEquals(expectedSig, parts[1])

        val payload = Json.parseToJsonElement(
            String(Base64.getUrlDecoder().decode(parts[0]), Charsets.UTF_8),
        ).jsonObject
        assertEquals("Jicq97ZnqfQbj5qgUWiJBBskDU2DaNJ4DQN2Ec_hD7Y", payload["requestHash"]?.jsonPrimitive?.content)
        assertEquals("com.application.rdagent", payload["packageName"]?.jsonPrimitive?.content)
        assertEquals("PLAY_RECOGNIZED", payload["appRecognition"]?.jsonPrimitive?.content)
        assertEquals("dev-cert-digest", payload["certDigests"]?.jsonArray?.single()?.jsonPrimitive?.content)
        assertEquals("42", payload["versionCode"]?.jsonPrimitive?.content)
        assertTrue(payload["deviceLabels"]?.jsonArray?.any { it.jsonPrimitive.content == "MEETS_DEVICE_INTEGRITY" } == true)
        assertEquals("LICENSED", payload["licensing"]?.jsonPrimitive?.content)
    }
}
