package dev.rd.onboarding.bff

import dev.rd.onboarding.BuildConfig
import dev.rd.onboarding.OnboardingLogEvent
import dev.rd.onboarding.OnboardingLogger
import dev.rd.onboarding.flow.Address
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Before
import org.junit.Test

class BffClientTest {
    private val server = MockWebServer()
    private var clock = 0L
    private lateinit var client: BffClient

    @Before fun setUp() {
        server.start()
        client = BffClient(server.url("/").toString(), { clock }, allowInsecureForTests = true)
        client.setToken(TOKEN, 900)
    }

    @After fun tearDown() = server.shutdown()

    private fun failure(block: suspend () -> Unit): BffException {
        try {
            blocking(block)
        } catch (error: BffException) {
            return error
        }
        fail("Expected a BffException")
        error("unreachable")
    }

    private suspend fun write(version: Long = 1) = client.post(
        "sdk/onboarding/v1/application/pan-check", PanCheckBody.serializer(), PanCheckBody(version, "Sample"),
        ApplicationDto.serializer(), idempotent = true,
    )

    @Test fun authorizedCallsCarryBearerTokenRequestIdAndClientHeader() {
        server.enqueueApp(sampleApp())
        blocking { client.get("sdk/onboarding/v1/application", ApplicationDto.serializer()) }
        val request = server.next()
        assertEquals("Bearer $TOKEN", request.getHeader("Authorization"))
        assertTrue(
            "X-Request-ID must be a UUID",
            request.getHeader("X-Request-ID")!!.matches(
                Regex("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"),
            ),
        )
        val clientHeader = request.getHeader("X-Client")!!
        assertEquals("onboarding-sdk-android@${BuildConfig.ONBOARDING_SDK_VERSION}", clientHeader)
        assertTrue(
            "X-Client must match contract pattern",
            clientHeader.matches(Regex("^[a-z0-9-]{1,32}@[A-Za-z0-9._+-]{1,40}$")),
        )
        assertEquals("/sdk/onboarding/v1/application", request.path)
    }

    @Test fun eachCallGetsItsOwnRequestId() {
        repeat(2) { server.enqueueApp(sampleApp()) }
        blocking {
            client.get("sdk/onboarding/v1/application", ApplicationDto.serializer())
            client.get("sdk/onboarding/v1/application", ApplicationDto.serializer())
        }
        assertNotEquals(server.next().getHeader("X-Request-ID"), server.next().getHeader("X-Request-ID"))
    }

    @Test fun unauthorizedCallsSendNoToken() {
        server.enqueueChallenge()
        blocking {
            client.post(
                "sdk/onboarding/v1/rekyc-sessions", RekycBody.serializer(), RekycBody("review-0001", "9876543210"),
                MobileChallengeDto.serializer(), authorized = false,
            )
        }
        assertNull(server.next().getHeader("Authorization"))
    }

    @Test fun writesCarryAnIdempotencyKeyAndReadsDoNot() {
        server.enqueueApp(sampleApp())
        server.enqueueApp(sampleApp())
        blocking {
            write()
            client.get("sdk/onboarding/v1/application", ApplicationDto.serializer())
        }
        assertTrue(server.next().getHeader("Idempotency-Key")!!.matches(Regex("[0-9a-f-]{36}")))
        assertNull(server.next().getHeader("Idempotency-Key"))
    }

    @Test fun theSameWriteReusesItsKeyAfterAServerErrorThenGetsANewOne() {
        server.enqueueProblem(503, "SERVICE_UNAVAILABLE")
        server.enqueueApp(sampleApp(2))
        server.enqueueApp(sampleApp(3))
        assertEquals(BffFailure.UNAVAILABLE, failure { write() }.failure)
        blocking { write() }
        blocking { write() }
        val first = server.next().getHeader("Idempotency-Key")
        val retry = server.next().getHeader("Idempotency-Key")
        val later = server.next().getHeader("Idempotency-Key")
        assertEquals(first, retry)
        assertNotEquals("a finished write must not replay", retry, later)
    }

    @Test fun networkFailureKeepsTheKeyForTheRetry() {
        server.enqueue(MockResponse().setBody("x".repeat(200)).setSocketPolicy(okhttp3.mockwebserver.SocketPolicy.DISCONNECT_DURING_RESPONSE_BODY))
        server.enqueueApp(sampleApp())
        assertEquals(BffFailure.NETWORK, failure { write() }.failure)
        blocking { write() }
        assertEquals(server.next().getHeader("Idempotency-Key"), server.next().getHeader("Idempotency-Key"))
    }

    @Test fun errorsMapToTypedFailures() {
        val cases = listOf(
            Triple(401, "APPLICANT_REQUIRED", BffFailure.SESSION_EXPIRED),
            Triple(422, "OTP_INVALID", BffFailure.OTP_INVALID),
            Triple(422, "OTP_EXPIRED", BffFailure.OTP_EXPIRED),
            Triple(429, "OTP_LIMIT_REACHED", BffFailure.OTP_LOCKED),
            Triple(429, "OTP_RESEND_COOLDOWN", BffFailure.OTP_COOLDOWN),
            Triple(429, "RATE_LIMITED", BffFailure.RATE_LIMITED),
            Triple(409, "ONBOARDING_VERSION_MISMATCH", BffFailure.VERSION_CONFLICT),
            Triple(409, "ONBOARDING_STATE_CONFLICT", BffFailure.STEP_UNAVAILABLE),
            Triple(409, "ONBOARDING_STEP_UNAVAILABLE", BffFailure.STEP_UNAVAILABLE),
            Triple(422, "ONBOARDING_INCOMPLETE", BffFailure.INCOMPLETE),
            Triple(422, "VALIDATION_ERROR", BffFailure.VALIDATION),
            Triple(422, "EMAIL_NOT_VERIFIED", BffFailure.EMAIL_NOT_VERIFIED),
            Triple(413, "FILE_TOO_LARGE", BffFailure.FILE_REJECTED),
            Triple(415, "UNSUPPORTED_FILE", BffFailure.FILE_REJECTED),
            Triple(404, "NOT_FOUND", BffFailure.NOT_FOUND),
            Triple(503, "SERVICE_UNAVAILABLE", BffFailure.UNAVAILABLE),
        )
        cases.forEach { (status, code, expected) ->
            client.setToken(TOKEN, 900)
            server.enqueueProblem(status, code)
            val error = failure { client.get("sdk/onboarding/v1/application", ApplicationDto.serializer()) }
            assertEquals("$status $code", expected, error.failure)
            assertEquals(status, error.status)
            assertEquals("req-1", error.requestId)
            server.next()
        }
    }

    @Test fun retryAfterAndAttemptsLeftAreKept() {
        server.enqueueProblem(429, "OTP_RESEND_COOLDOWN", mapOf("Retry-After" to "17"))
        val cooldown = failure { client.get("sdk/onboarding/v1/application", ApplicationDto.serializer()) }
        assertEquals(17, cooldown.retryAfterSeconds)
        server.enqueueProblem(422, "OTP_INVALID", attemptsLeft = 2)
        assertEquals(2, failure { client.get("sdk/onboarding/v1/application", ApplicationDto.serializer()) }.attemptsLeft)
    }

    @Test fun serverRejectionOfTheTokenDropsItAndFurtherCallsDoNotReachTheServer() {
        server.enqueueProblem(401, "APPLICANT_REQUIRED")
        assertEquals(BffFailure.SESSION_EXPIRED, failure { client.get("sdk/onboarding/v1/application", ApplicationDto.serializer()) }.failure)
        assertFalse(client.hasToken)
        server.next()
        assertEquals(BffFailure.SESSION_EXPIRED, failure { client.get("sdk/onboarding/v1/application", ApplicationDto.serializer()) }.failure)
        assertEquals(1, server.requestCount)
    }

    @Test fun idleWindowSlidesWithUseAndExpiresWithoutARequest() {
        server.enqueueApp(sampleApp())
        server.enqueueApp(sampleApp())
        clock = 10 * 60_000
        blocking { client.get("sdk/onboarding/v1/application", ApplicationDto.serializer()) }
        clock = 20 * 60_000 // 10 minutes after the last use: still inside the 15 minute idle window
        blocking { client.get("sdk/onboarding/v1/application", ApplicationDto.serializer()) }
        clock = 36 * 60_000 // 16 minutes idle
        assertEquals(BffFailure.SESSION_EXPIRED, failure { client.get("sdk/onboarding/v1/application", ApplicationDto.serializer()) }.failure)
        assertEquals(2, server.requestCount)
    }

    @Test fun absoluteLimitEndsASessionThatIsKeptBusy() {
        server.enqueueApp(sampleApp())
        // Keep the session active at 14 minute steps; stop once two hours have passed.
        var failed: BffException? = null
        while (failed == null && clock < 3 * 60 * 60_000L) {
            clock += 14 * 60_000
            if (clock < 2 * 60 * 60_000L) server.enqueueApp(sampleApp())
            failed = runCatching { blocking { client.get("sdk/onboarding/v1/application", ApplicationDto.serializer()) } }
                .exceptionOrNull() as? BffException
        }
        assertEquals(BffFailure.SESSION_EXPIRED, failed!!.failure)
        assertTrue(clock >= 2 * 60 * 60_000L)
    }

    @Test fun malformedBodyIsATypedFailure() {
        server.enqueue(MockResponse().setBody("{\"unexpected\": true}"))
        assertEquals(BffFailure.MALFORMED, failure { client.get("sdk/onboarding/v1/application", ApplicationDto.serializer()) }.failure)
    }

    @Test fun uploadSendsRawBytesNotMultipart() {
        val bytes = byteArrayOf(0xff.toByte(), 0xd8.toByte(), 0xff.toByte(), 1, 2, 3)
        server.enqueueApp(sampleApp(4))
        blocking {
            client.upload(
                "sdk/onboarding/v1/application/documents",
                mapOf("type" to "shop_photo", "expectedVersion" to "3"), "image/jpeg", bytes, ApplicationDto.serializer(),
            )
        }
        val request = server.next()
        assertEquals("/sdk/onboarding/v1/application/documents?type=shop_photo&expectedVersion=3", request.path)
        assertEquals("image/jpeg", request.getHeader("Content-Type"))
        assertTrue(request.body.readByteArray().contentEquals(bytes))
        assertNotNull(request.getHeader("Idempotency-Key"))
        assertEquals("Bearer $TOKEN", request.getHeader("Authorization"))
    }

    @Test fun insecureBaseUrlIsRefusedUnlessTesting() {
        val error = runCatching { BffClient("http://example.invalid", { 0 }) }.exceptionOrNull()
        assertTrue(error is IllegalArgumentException)
    }

    @Test fun revokeCallsLogoutOnceAndClearsTheToken() {
        server.enqueueJson(LogoutDto.serializer(), LogoutDto("ok"))
        client.revokeInBackground()
        assertFalse(client.hasToken)
        val request = server.next()
        assertEquals("/sdk/onboarding/v1/logout", request.path)
        assertEquals("POST", request.method)
        assertEquals("Bearer $TOKEN", request.getHeader("Authorization"))
        client.revokeInBackground()
        assertEquals(1, server.requestCount)
    }

    @Test fun loggerRecordsRouteTemplatesAndMetadataWithoutLeakingSensitiveData() {
        val events = mutableListOf<OnboardingLogEvent>()
        val loggedClient = BffClient(
            server.url("/").toString(),
            { clock },
            allowInsecureForTests = true,
            logger = OnboardingLogger { events += it },
        )
        server.enqueueChallenge()
        server.enqueueToken(sampleApp())
        server.enqueueJson(PincodeDto.serializer(), PincodeDto("560001", "Karnataka", "Bengaluru", listOf("East")))
        server.enqueueJson(IfscDto.serializer(), IfscDto("SBIN0000001", "Sample Bank", "Main"))
        server.enqueueApp(sampleApp(2))
        server.enqueueApp(sampleApp(3))
        server.enqueueProblem(422, "OTP_INVALID")

        blocking {
            loggedClient.post(
                "sdk/onboarding/v1/sessions",
                StartBody.serializer(),
                StartBody("9876543210", "ABCDE1234F", ApiLocale.EN),
                MobileChallengeDto.serializer(),
                authorized = false,
            )
            loggedClient.post(
                "sdk/onboarding/v1/sessions/$SESSION_ID/otp/verify",
                OtpBody.serializer(),
                OtpBody("654321"),
                VerifiedApplicantDto.serializer(),
                authorized = false,
            )
            loggedClient.setToken(TOKEN, 900)
            clock += 42L
            loggedClient.get("sdk/onboarding/v1/lookups/pincodes/560001", PincodeDto.serializer())
            loggedClient.get("sdk/onboarding/v1/lookups/ifsc/SBIN0000001", IfscDto.serializer())
            loggedClient.put(
                "sdk/onboarding/v1/application/sections/address",
                SectionBody.serializer(Address.serializer()),
                SectionBody(1L, Address("1 Secret Road", null, "560001", "Karnataka", "Bengaluru", "East")),
                ApplicationDto.serializer(),
            )
            loggedClient.upload(
                "sdk/onboarding/v1/application/documents",
                mapOf("type" to "shop_photo", "expectedVersion" to "3"),
                "image/jpeg",
                byteArrayOf(0xff.toByte(), 0xd8.toByte(), 0xff.toByte(), 1),
                ApplicationDto.serializer(),
            )
            runCatching {
                loggedClient.post(
                    "sdk/onboarding/v1/application/aadhaar-otp",
                    AadhaarStartBody.serializer(),
                    AadhaarStartBody(3L, "234567890124", true),
                    ApplicationDto.serializer(),
                )
            }
        }

        val routes = events.map { it.routeTemplate }
        assertEquals(
            listOf(
                "/sdk/onboarding/v1/sessions",
                "/sdk/onboarding/v1/sessions/:id/otp/verify",
                "/sdk/onboarding/v1/lookups/pincodes/:pincode",
                "/sdk/onboarding/v1/lookups/ifsc/:ifsc",
                "/sdk/onboarding/v1/application/sections/:section",
                "/sdk/onboarding/v1/application/documents",
                "/sdk/onboarding/v1/application/aadhaar-otp",
            ),
            routes,
        )
        val failed = events.last()
        assertEquals(422, failed.status)
        assertEquals("OTP_INVALID", failed.failure)
        assertTrue(failed.requestId.isNotBlank())
        assertTrue(failed.client.startsWith("onboarding-sdk-android@"))

        val formatted = events.joinToString("\n") { it.format() }
        assertTrue(formatted.contains("client=${BffClient.CLIENT_HEADER}"))
        listOf(
            "9876543210", "ABCDE1234F", "654321", "234567890124", TOKEN,
            SESSION_ID, "560001", "SBIN0000001", "Secret Road", "expectedVersion",
        ).forEach { secret ->
            assertFalse("Log must never contain $secret", formatted.contains(secret))
        }
    }
}
