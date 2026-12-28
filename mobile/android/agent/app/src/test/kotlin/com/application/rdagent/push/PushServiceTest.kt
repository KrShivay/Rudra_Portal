package com.application.rdagent.push

import com.application.rdagent.dmt.DmtRoutes
import android.content.Context
import android.content.Intent
import com.application.rdagent.allAgentModules
import com.application.rdagent.common.ServiceConfig
import com.application.rdagent.common.net.AppTransport
import com.application.rdagent.common.session.AgentSessionManager
import com.application.rdagent.common.session.AppAuthApi
import com.application.rdagent.common.session.DeviceKeys
import com.application.rdagent.common.session.TokenStore
import com.application.rdagent.frame.AppTab
import com.application.rdagent.registration.RegistrationLink
import dev.rd.kit.core.http.RawHttpResponse
import dev.rd.kit.core.store.SecureStore
import dev.rd.kit.core.store.StoreCipherEngine
import java.io.File
import java.security.KeyPairGenerator
import java.security.Signature
import java.security.spec.ECGenParameterSpec
import java.util.Base64
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import com.application.rdagent.common.api.generated.AppSetupPinResponse

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class PushServiceTest {
    @Test
    fun deepLinkRouterOpensKnownRoutesAndIgnoresUnknownOrDisabled() {
        val services = ServiceConfig(setOf("credit", "dmt"))

        assertEquals(
            InAppTarget.Tab(AppTab.HOME),
            InAppDeepLinkRouter.resolve("rd://home", services, allAgentModules),
        )
        assertEquals(
            InAppTarget.Tab(AppTab.REPORTS),
            InAppDeepLinkRouter.resolve("rd://reports", services, allAgentModules),
        )
        assertEquals(
            InAppTarget.SubRoute("dashboard/profile/devices"),
            InAppDeepLinkRouter.resolve("rd://profile/devices", services, allAgentModules),
        )
        assertEquals(
            InAppTarget.Service("credit", "credit/deposit-banks"),
            InAppDeepLinkRouter.resolve("rd://credit/deposit-banks", services, allAgentModules),
        )
        assertEquals(
            InAppTarget.Service("dmt", "dmt/home"),
            InAppDeepLinkRouter.resolve("rd://dmt", services, allAgentModules),
        )

        // Disabled service is ignored (CORE-6f)
        assertNull(InAppDeepLinkRouter.resolve("rd://recharge/home", services, allAgentModules))
        // Unknown scheme, traversal, query, unknown route are ignored
        assertNull(InAppDeepLinkRouter.resolve("https://evil.example/credit/home", services, allAgentModules))
        assertNull(InAppDeepLinkRouter.resolve("rd://../etc/passwd", services, allAgentModules))
        assertNull(InAppDeepLinkRouter.resolve("rd://credit/home?foo=bar", services, allAgentModules))
        assertNull(InAppDeepLinkRouter.resolve("rd://unknown/route", services, allAgentModules))
    }

    @Test
    fun deepLinkToAServiceWaitingForRegistrationOpensItsStartOnly() {
        val services = ServiceConfig(setOf("bbps"), registerServices = setOf("dmt"))
        assertEquals(
            InAppTarget.Service("dmt", DmtRoutes.HOME),
            InAppDeepLinkRouter.resolve("rd://dmt", services, allAgentModules),
        )
        assertNull(InAppDeepLinkRouter.resolve("rd://dmt/beneficiaries", services, allAgentModules))
    }

    @Test
    fun deepLinkRouterOpensOnlyAllowlistedRegistrationLinks() {
        val none = ServiceConfig(emptySet())
        assertEquals(
            InAppTarget.Registration(RegistrationLink(null)),
            InAppDeepLinkRouter.resolve("rd://registration", none, allAgentModules),
        )
        assertEquals(
            InAppTarget.Registration(RegistrationLink("example_bank")),
            InAppDeepLinkRouter.resolve("rd://registration/example_bank", none, allAgentModules),
        )
        listOf(
            "rd://registration/", "rd://registration/Example", "rd://registration/example_bank?x=1",
            "rd://registration/example_bank#f", "rd://registration/a/b",
            "rd://registration/example%5Fbank", "rd://registrations", "https://registration/example_bank",
        ).forEach { link ->
            val enabled = ServiceConfig(setOf("registration"))
            assertNull(link, InAppDeepLinkRouter.resolve(link, enabled, allAgentModules))
        }
    }

    @Test
    fun pushTokenRegistrarRegistersAndUnregistersWithBffRoute() = runTest {
        val posted = mutableListOf<Pair<String, String>>()
        val deleted = mutableListOf<String>()
        val transport = object : AppTransport {
            override suspend fun get(pathOrUrl: String, requiresAuth: Boolean, headers: Map<String, String>) =
                RawHttpResponse(200, "{}".toByteArray(), null, "r1", 0)
            override suspend fun postJson(
                pathOrUrl: String,
                jsonBody: String,
                idempotencyKey: String?,
                requiresAuth: Boolean,
                headers: Map<String, String>,
            ): RawHttpResponse {
                posted += pathOrUrl to jsonBody
                return RawHttpResponse(200, """{"status":"ok"}""".toByteArray(), null, "r2", 0)
            }
            override suspend fun putJson(pathOrUrl: String, jsonBody: String, idempotencyKey: String?, requiresAuth: Boolean, headers: Map<String, String>) =
                RawHttpResponse(200, "{}".toByteArray(), null, "r3", 0)
            override suspend fun delete(pathOrUrl: String, idempotencyKey: String?, requiresAuth: Boolean, headers: Map<String, String>): RawHttpResponse {
                deleted += pathOrUrl
                return RawHttpResponse(200, """{"status":"ok"}""".toByteArray(), null, "r4", 0)
            }
        }
        val dir = File(System.getProperty("java.io.tmpdir"), "push-test-${System.nanoTime()}")
        val tokenStore = TokenStore(SecureStore(dir, NoOpCipher))
        tokenStore.deviceId = "11111111-1111-4111-8111-111111111111"
        val session = AgentSessionManager(AppAuthApi(transport), tokenStore, FakeKeys())
        session.completePinSetup(
            AppSetupPinResponse(
                accessToken = "app_" + "a".repeat(43),
                refreshToken = "apr_" + "b".repeat(43),
                expiresIn = 600,
                agentCode = "10000001",
                biometricOffer = false,
            ),
        )
        val registrar = PushTokenRegistrar(
            transport = transport,
            session = session,
            tokenProvider = object : PushTokenProvider {
                override suspend fun currentToken(context: Context) = "sim-fcm-token-1234567890"
            },
        )

        registrar.registerIfReady(RuntimeEnvironment.getApplication(), tokenStore.deviceId)
        assertEquals(1, posted.size)
        assertEquals("/app/push/v1/push-tokens", posted.first().first)
        assertTrue(posted.first().second.contains("sim-fcm-token-1234567890"))
        assertTrue(posted.first().second.contains("\"platform\":\"android\""))

        registrar.unregister(tokenStore.deviceId)
        assertEquals(listOf("/app/push/v1/push-tokens"), deleted)
        dir.deleteRecursively()
    }
}

private object NoOpCipher : StoreCipherEngine {
    override fun encrypt(aad: ByteArray, plaintext: ByteArray) = plaintext
    override fun decrypt(aad: ByteArray, payload: ByteArray) = payload
}

private class FakeKeys : DeviceKeys {
    private val kp = KeyPairGenerator.getInstance("EC").apply { initialize(ECGenParameterSpec("secp256r1")) }.generateKeyPair()
    override fun devicePublicKeySpki() = Base64.getEncoder().encodeToString(kp.public.encoded)
    override fun signWithDeviceKey(data: ByteArray): ByteArray = Signature.getInstance("SHA256withECDSA").run {
        initSign(kp.private); update(data); sign()
    }
    override fun biometricPublicKeySpki() = devicePublicKeySpki()
    override fun biometricSignature() = Signature.getInstance("SHA256withECDSA").apply { initSign(kp.private) }
    override fun deleteBiometricKey() = Unit
    override fun resetDeviceKey() = Unit
}
