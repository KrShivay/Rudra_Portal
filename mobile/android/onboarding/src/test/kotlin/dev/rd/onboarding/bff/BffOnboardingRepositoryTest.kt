package dev.rd.onboarding.bff

import dev.rd.onboarding.OnboardingMode
import dev.rd.onboarding.OnboardingRequest
import dev.rd.onboarding.OnboardingResult
import dev.rd.onboarding.flow.Address
import dev.rd.onboarding.flow.AgentType
import dev.rd.onboarding.flow.BankAccount
import dev.rd.onboarding.flow.BankCheck
import dev.rd.onboarding.flow.CheckStatus
import dev.rd.onboarding.flow.Correction
import dev.rd.onboarding.flow.CorrectionSection
import dev.rd.onboarding.flow.DocumentKind
import dev.rd.onboarding.flow.LookupKind
import dev.rd.onboarding.flow.NameMatch
import dev.rd.onboarding.flow.OnboardingStep
import dev.rd.onboarding.flow.OnboardingStep.*
import dev.rd.onboarding.flow.OtpChallenge
import dev.rd.onboarding.flow.SmsDelivery
import dev.rd.onboarding.flow.SmsDeliveryReason
import dev.rd.onboarding.flow.SmsDeliveryStatus
import dev.rd.onboarding.flow.StepError
import dev.rd.onboarding.flow.StepInput
import dev.rd.onboarding.flow.StepUpdate
import dev.rd.onboarding.flow.isAllowedHostedUrl
import dev.rd.onboarding.ui.pollDelayMillis
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

class BffOnboardingRepositoryTest {
    private val server = MockWebServer()
    private var clock = 0L
    private val wallClock = 1_700_000_000_000L
    private val aadhaarMasked = "XXXXXXXX9012"
    private val address = Address("1 Sample Road", null, "110001", "Delhi", "New Delhi", "Chanakyapuri")
    private val jpeg = byteArrayOf(0xff.toByte(), 0xd8.toByte(), 0xff.toByte(), 0xe0.toByte(), 1, 2, 3, 4)

    @Before fun setUp() = server.start()

    @After fun tearDown() = server.shutdown()

    private fun repository() = BffOnboardingRepository({ clock }, { wallClock }) {
        BffClient(server.url("/").toString(), { clock }, allowInsecureForTests = true)
    }

    private fun json(request: okhttp3.mockwebserver.RecordedRequest): JsonObject =
        Json.parseToJsonElement(request.body.readUtf8()).jsonObject

    /** Walks Language and Mobile + PAN; stops at the mobile OTP screen. */
    private suspend fun toOtp(): BffOnboardingRepository {
        val repo = repository()
        repo.start(newAgentRequest()).step()
        repo.saveStep(GET_STARTED, StepInput.Language(dev.rd.onboarding.OnboardingLocale.HI), MOBILE_PAN)
        server.enqueueChallenge()
        assertEquals(MOBILE_OTP, repo.saveStep(MOBILE_PAN, StepInput.Identity("9876543210", "ABCDE1234F"), MOBILE_OTP).step())
        return repo
    }

    /** Signs in; the server application decides the first screen. Drains the two sign-in requests. */
    private suspend fun signIn(app: ApplicationDto): BffOnboardingRepository {
        val repo = toOtp()
        server.enqueueToken(app)
        repo.saveStep(MOBILE_OTP, StepInput.Otp("123456"), AGENT_TYPE).active()
        repeat(2) { server.next() }
        return repo
    }

    private fun addressApp(version: Long = 5) =
        sampleApp(version, ServerStep.ADDRESS) { copy(emailVerified = true) }

    // ---- Session and resume

    @Test fun sessionOpensBeforeAccountTypeWithIdentityAndNoToken() = blocking {
        val repo = toOtp()
        val request = server.next()
        assertEquals("POST", request.method)
        assertEquals("/sdk/onboarding/v1/sessions", request.path)
        assertNull(request.getHeader("Authorization"))
        val body = json(request)
        assertEquals(setOf("mobile", "pan", "locale"), body.keys)
        assertEquals("hi", body["locale"]!!.jsonPrimitive.content)
        assertNull("nothing is persisted", repo.checkpoint())
    }

    @Test fun deliveryUsesTheCurrentMobileSessionWithoutABearer() = blocking {
        val repo = toOtp()
        server.next()
        val challenge = OtpChallenge(30_000, 300_000, SESSION_ID, 3, CHALLENGE_ID, 20_000)
        val failed = SmsDelivery(SmsDeliveryStatus.FAILED, SmsDeliveryReason.TEST_MODE_NUMBER, "Local test mode")
        server.enqueueJson(SmsDelivery.serializer(), failed)
        assertEquals(failed, repo.otpDelivery(challenge))
        val request = server.next()
        assertEquals("GET", request.method)
        assertEquals("/sdk/onboarding/v1/sessions/$SESSION_ID/otp/delivery", request.path)
        assertNull(request.getHeader("Authorization"))
        repo.goBack(MOBILE_OTP)
        assertNull(repo.otpDelivery(challenge))
        assertEquals(2, server.requestCount)
    }

    @Test fun synchronousSmsFailureIsAvailableOnTheIdentityForm() = blocking {
        val repo = repository()
        repo.start(newAgentRequest())
        repo.saveStep(GET_STARTED, StepInput.Language(dev.rd.onboarding.OnboardingLocale.EN), MOBILE_PAN)
        server.enqueueProblem(503, "TEST_MODE_NUMBER")
        val failed = repo.saveStep(MOBILE_PAN, StepInput.Identity("9876543210", "ABCDE1234F"), MOBILE_OTP)
            as StepUpdate.Invalid
        assertEquals(SmsDelivery(SmsDeliveryStatus.FAILED, SmsDeliveryReason.TEST_MODE_NUMBER, "detail"), failed.smsDelivery)
    }

    @Test fun verifiedCodeResumesAtTheFirstIncompleteServerStep() = blocking {
        val repo = toOtp()
        server.next()
        server.enqueueToken(sampleApp(3, ServerStep.PERSONAL) { copy(emailVerified = true) })
        val resumed = repo.saveStep(MOBILE_OTP, StepInput.Otp("123456"), AGENT_TYPE).active()
        assertEquals(PERSONAL_DETAILS, resumed.state.currentStep)
        val verify = server.next()
        assertEquals("/sdk/onboarding/v1/sessions/$SESSION_ID/otp/verify", verify.path)
        assertEquals("123456", json(verify)["otp"]!!.jsonPrimitive.content)
        assertNull(verify.getHeader("Authorization"))
        assertFalse(resumed.state.canGoBack)
    }

    @Test fun laterCallsUseTheBearerTokenFromTheVerifiedSession() = blocking {
        val repo = signIn(addressApp())
        server.enqueueJson(PincodeDto.serializer(), PincodeDto("110001", "Delhi", "New Delhi", listOf("Chanakyapuri")))
        val update = repo.lookup(ADDRESS, LookupKind.POSTAL, "110001").active()
        assertEquals("Chanakyapuri", update.state.postal!!.tehsils.single())
        val request = server.next()
        assertEquals("/sdk/onboarding/v1/lookups/pincodes/110001", request.path)
        assertEquals("Bearer $TOKEN", request.getHeader("Authorization"))
        assertNotNull(request.getHeader("X-Request-ID"))
    }

    @Test fun resumedFormsNeverShowTheMaskedEmail() = blocking {
        val masked = dev.rd.onboarding.flow.PersonalDetails("A", "1990-01-01", "a***@x.com")
        val repo = signIn(sampleApp(2, ServerStep.PERSONAL) { copy(emailVerified = true, sections = SectionsDto(personal = masked)) })
        val state = repo.lookup(PERSONAL_DETAILS, LookupKind.POSTAL, "110001")
        assertTrue("lookup is not offered here", state is StepUpdate.Invalid)
        server.enqueueProblem(422, "EMAIL_NOT_VERIFIED")
        val personal = dev.rd.onboarding.flow.PersonalDetails("A", "1990-01-01", "b@x.com", education = "Graduate")
        val update = repo.saveStep(PERSONAL_DETAILS, personal, AADHAAR_METHOD).active()
        assertEquals(EMAIL, update.state.currentStep)
        assertEquals("", update.state.details.personal.email)
    }

    // ---- Writes

    @Test fun sectionWriteIsAPutWithVersionDataAndIdempotencyKey() = blocking {
        val repo = signIn(addressApp())
        server.enqueueApp(sampleApp(6, ServerStep.DECLARATIONS) { copy(sections = SectionsDto(address = address)) })
        val update = repo.saveStep(ADDRESS, address, DECLARATIONS).active()
        assertEquals(DECLARATIONS, update.state.currentStep)
        assertEquals(address, update.state.details.address)
        val request = server.next()
        assertEquals("PUT", request.method)
        assertEquals("/sdk/onboarding/v1/application/sections/address", request.path)
        assertTrue(request.getHeader("Idempotency-Key")!!.isNotBlank())
        val body = json(request)
        assertEquals(5, body["expectedVersion"]!!.jsonPrimitive.int)
        assertEquals("110001", body["data"]!!.jsonObject["pincode"]!!.jsonPrimitive.content)
    }

    @Test fun personalSectionSendsTheVerifiedEmailInLowerCase() = blocking {
        val repo = signIn(sampleApp(2, ServerStep.EMAIL))
        server.enqueueJson(ChallengeDto.serializer(), ChallengeDto(CHALLENGE_ID, 300, 30, 3))
        val otp = repo.saveStep(EMAIL, StepInput.Email("Agent@Example.com"), EMAIL_OTP).active()
        assertEquals(EMAIL_OTP, otp.state.currentStep)
        assertEquals(3, otp.state.otp!!.sendsLeft)
        assertEquals("/sdk/onboarding/v1/application/email-otp", server.next().path)
        server.enqueueApp(sampleApp(3, ServerStep.PAN) { copy(emailVerified = true) })
        assertEquals(PAN_CHECK, repo.saveStep(EMAIL_OTP, StepInput.Otp("123456"), PAN_CHECK).step())
        val verify = server.next()
        assertEquals("/sdk/onboarding/v1/application/email-otp/verify", verify.path)
        assertEquals(CHALLENGE_ID, json(verify)["challengeId"]!!.jsonPrimitive.content)
    }

    @Test fun panCheckSendsOnlyTheVersionAndName() = blocking {
        val repo = signIn(sampleApp(2, ServerStep.PAN) { copy(emailVerified = true) })
        server.enqueueApp(
            sampleApp(3, ServerStep.PERSONAL) {
                copy(panCheck = dev.rd.onboarding.flow.PanCheck("Sample", "Sample", dev.rd.onboarding.flow.PanStatus.ACTIVE, NameMatch.MATCH))
            },
        )
        val update = repo.saveStep(PAN_CHECK, StepInput.PanRequest("Sample", "ABCDE1234F"), null).active()
        assertEquals(setOf(PERSONAL_DETAILS), update.state.allowedNextSteps)
        val request = server.next()
        assertEquals("/sdk/onboarding/v1/application/pan-check", request.path)
        assertEquals(setOf("expectedVersion", "name"), json(request).keys)
    }

    @Test fun aadhaarOtpStartSendsTheNumberOnceAndVerifyUsesTheSessionRef() = blocking {
        val repo = signIn(sampleApp(4, ServerStep.AADHAAR) { copy(emailVerified = true) })
        assertEquals(AADHAAR_OTP, repo.saveStep(AADHAAR_METHOD, StepInput.None, AADHAAR_OTP).step())
        val session = AadhaarOtpDto("sess-ref-0001", aadhaarMasked, "2023-11-14T22:18:20.000Z", "2023-11-14T22:13:50.000Z", 2)
        server.enqueueApp(sampleApp(5, ServerStep.AADHAAR) { copy(aadhaarOtp = session) })
        val started = repo.saveStep(AADHAAR_OTP, StepInput.AadhaarStart("234567890124", true), null).active()
        assertEquals(2, started.state.otp!!.sendsLeft)
        assertEquals(wallClockToElapsed(30_000), started.state.otp!!.resendAtMillis)
        assertEquals(wallClockToElapsed(300_000), started.state.otp!!.expiresAtMillis)
        assertEquals("234567890124", json(server.next())["aadhaar"]!!.jsonPrimitive.content)
        server.enqueueApp(
            sampleApp(6, ServerStep.ADDRESS) {
                copy(aadhaar = AadhaarResultDto(aadhaarMasked, "A", "1990-01-01", address, true))
            },
        )
        val verified = repo.saveStep(AADHAAR_OTP, StepInput.Otp("123456"), ADDRESS).active()
        assertEquals(address, verified.state.details.address)
        val verify = json(server.next())
        assertEquals("sess-ref-0001", verify["sessionRef"]!!.jsonPrimitive.content)
    }

    private fun wallClockToElapsed(offset: Long) = clock + offset

    // ---- Errors

    @Test fun invalidOtpAndLockoutAreTyped() = blocking {
        val repo = toOtp()
        server.next()
        server.enqueueProblem(422, "OTP_INVALID", attemptsLeft = 2)
        assertEquals(StepError.INVALID_OTP, (repo.saveStep(MOBILE_OTP, StepInput.Otp("000000"), AGENT_TYPE) as StepUpdate.Invalid).error)
        server.enqueueProblem(429, "OTP_LIMIT_REACHED")
        assertEquals(StepError.OTP_LOCKED, (repo.saveStep(MOBILE_OTP, StepInput.Otp("000000"), AGENT_TYPE) as StepUpdate.Invalid).error)
        server.enqueueProblem(422, "OTP_EXPIRED")
        assertEquals(StepError.OTP_EXPIRED, (repo.saveStep(MOBILE_OTP, StepInput.Otp("123456"), AGENT_TYPE) as StepUpdate.Invalid).error)
    }

    @Test fun rateLimitIsTyped() = blocking {
        val repo = signIn(addressApp())
        server.enqueueProblem(429, "RATE_LIMITED", mapOf("Retry-After" to "600"))
        assertEquals(StepError.RATE_LIMITED, (repo.saveStep(ADDRESS, address, DECLARATIONS) as StepUpdate.Invalid).error)
    }

    @Test fun resendHonoursLocalCooldownThenServerRetryAfter() = blocking {
        val repo = toOtp()
        server.next()
        assertEquals(StepError.WAIT_TO_RESEND, (repo.resendOtp(MOBILE_OTP) as StepUpdate.Invalid).error)
        assertEquals(0, server.requestCount - 1)
        clock = 31_000
        server.enqueueChallenge()
        assertEquals(MOBILE_OTP, repo.resendOtp(MOBILE_OTP).step())
        val resend = server.next()
        assertEquals("/sdk/onboarding/v1/sessions/$SESSION_ID/otp/resend", resend.path)
        assertNull(resend.getHeader("Authorization"))
        clock = 100_000
        server.enqueueProblem(429, "OTP_RESEND_COOLDOWN", mapOf("Retry-After" to "20"))
        assertEquals(StepError.WAIT_TO_RESEND, (repo.resendOtp(MOBILE_OTP) as StepUpdate.Invalid).error)
        val before = server.requestCount
        clock = 110_000
        assertEquals(StepError.WAIT_TO_RESEND, (repo.resendOtp(MOBILE_OTP) as StepUpdate.Invalid).error)
        assertEquals(before, server.requestCount)
    }

    @Test fun versionConflictReloadsTheApplicationAndKeepsTheStep() = blocking {
        val repo = signIn(addressApp(5))
        server.enqueueProblem(409, "ONBOARDING_VERSION_MISMATCH")
        server.enqueueApp(addressApp(9))
        val update = repo.saveStep(ADDRESS, address, DECLARATIONS).active()
        assertEquals(ADDRESS, update.state.currentStep)
        assertEquals(StepError.STEP_CHANGED, update.notice)
        assertEquals("PUT", server.next().method)
        assertEquals("/sdk/onboarding/v1/application", server.next().path)
        server.enqueueApp(sampleApp(10, ServerStep.DECLARATIONS))
        repo.saveStep(ADDRESS, address, DECLARATIONS).active()
        assertEquals(9, json(server.next())["expectedVersion"]!!.jsonPrimitive.int)
    }

    @Test fun unavailableStepReloadsAndMovesToTheServerStep() = blocking {
        val repo = signIn(addressApp(5))
        server.enqueueProblem(409, "ONBOARDING_STEP_UNAVAILABLE")
        server.enqueueApp(sampleApp(6, ServerStep.PERSONAL) { copy(emailVerified = true) })
        val update = repo.saveStep(ADDRESS, address, DECLARATIONS).active()
        assertEquals(PERSONAL_DETAILS, update.state.currentStep)
        assertEquals(StepError.STEP_CHANGED, update.notice)
    }

    @Test fun serverSideTokenRejectionReturnsToOtpAndResumesAfterIt() = blocking {
        val repo = signIn(addressApp())
        server.enqueueProblem(401, "APPLICANT_REQUIRED")
        server.enqueueChallenge()
        val back = repo.saveStep(ADDRESS, address, DECLARATIONS).active()
        assertEquals(MOBILE_OTP, back.state.currentStep)
        assertEquals(StepError.SESSION_EXPIRED, back.notice)
        assertEquals("PUT", server.next().method)
        val session = server.next()
        assertEquals("/sdk/onboarding/v1/sessions", session.path)
        assertNull(session.getHeader("Authorization"))
        server.enqueueToken(addressApp(7))
        assertEquals(ADDRESS, repo.saveStep(MOBILE_OTP, StepInput.Otp("123456"), AGENT_TYPE).step())
    }

    @Test fun anIdleTokenIsNotSentAndTheSessionRestartsWithOtp() = blocking {
        val repo = signIn(addressApp())
        clock += 16 * 60_000
        server.enqueueChallenge()
        val back = repo.saveStep(ADDRESS, address, DECLARATIONS).active()
        assertEquals(MOBILE_OTP, back.state.currentStep)
        assertEquals("/sdk/onboarding/v1/sessions", server.next().path)
        assertEquals(3, server.requestCount)
    }

    @Test fun anEndedSessionWithoutIdentityFinishesAsSessionExpired() = blocking {
        val repo = repository()
        assertEquals(
            StepUpdate.Finished(OnboardingResult.Failed("SESSION_EXPIRED")),
            repo.restore("checkpoint"),
        )
        assertNull(repo.checkpoint())
    }

    @Test fun serverErrorsAreRetryableRequestFailures() = blocking {
        val repo = signIn(addressApp())
        server.enqueueProblem(503, "SERVICE_UNAVAILABLE", mapOf("Retry-After" to "1"))
        assertEquals(StepError.REQUEST_FAILED, (repo.saveStep(ADDRESS, address, DECLARATIONS) as StepUpdate.Invalid).error)
        server.next()
        // The same action retried carries the same key.
        server.enqueueApp(sampleApp(6, ServerStep.DECLARATIONS))
        repo.saveStep(ADDRESS, address, DECLARATIONS).active()
        server.next()
    }

    @Test fun lookupNotFoundMapsToTheFieldError() = blocking {
        val repo = signIn(addressApp())
        server.enqueueProblem(404, "NOT_FOUND")
        assertEquals(StepError.INVALID_POSTAL, (repo.lookup(ADDRESS, LookupKind.POSTAL, "110001") as StepUpdate.Invalid).error)
    }

    // ---- Upload

    private fun documentsApp(version: Long = 3, docs: List<DocumentDto> = emptyList()) =
        sampleApp(version, ServerStep.DOCUMENTS) {
            copy(
                emailVerified = true, documents = docs,
                requiredDocumentTypes = listOf(DocumentKind.PAN_CARD, DocumentKind.SHOP_PHOTO, DocumentKind.BANK_PROOF),
                allowedDocumentTypes = listOf(DocumentKind.PAN_CARD, DocumentKind.SHOP_PHOTO, DocumentKind.BANK_PROOF),
            )
        }

    private fun document(type: DocumentKind) =
        DocumentDto(DOC_ID, null, "image/jpeg", 8, "2023-11-14T22:13:20.000Z", type, "0".repeat(64))

    @Test fun uploadSendsRawBytesWithTypeVersionAndKey() = blocking {
        val repo = signIn(documentsApp(3))
        server.enqueueApp(documentsApp(4, listOf(document(DocumentKind.SHOP_PHOTO))))
        val update = repo.upload(DOCUMENTS, DocumentKind.SHOP_PHOTO, jpeg).active()
        assertEquals(DOC_ID, update.state.details.documents[DocumentKind.SHOP_PHOTO])
        val request = server.next()
        assertEquals("/sdk/onboarding/v1/application/documents?type=shop_photo&expectedVersion=3", request.path)
        assertEquals("image/jpeg", request.getHeader("Content-Type"))
        assertTrue(request.body.readByteArray().contentEquals(jpeg))
        assertNotNull(request.getHeader("Idempotency-Key"))
        assertEquals("Bearer $TOKEN", request.getHeader("Authorization"))
    }

    @Test fun uploadAcceptsPngAndPdfBytesWithTheirContentTypes() = blocking {
        val repo = signIn(documentsApp(3))
        val png = byteArrayOf(0x89.toByte(), 0x50, 0x4e, 0x47, 1)
        server.enqueueApp(documentsApp(4, listOf(document(DocumentKind.PAN_CARD))))
        repo.upload(DOCUMENTS, DocumentKind.PAN_CARD, png).active()
        assertEquals("image/png", server.next().getHeader("Content-Type"))
        server.enqueueApp(documentsApp(5, listOf(document(DocumentKind.PAN_CARD))))
        repo.upload(DOCUMENTS, DocumentKind.PAN_CARD, "%PDF-1.7".toByteArray()).active()
        assertEquals("application/pdf", server.next().getHeader("Content-Type"))
    }

    @Test fun uploadRejectsUnsupportedOversizedAndUnexpectedFilesWithoutARequest() = blocking {
        val repo = signIn(documentsApp(3))
        val before = server.requestCount
        val big = ByteArray(5 * 1024 * 1024 + 1).also { jpeg.copyInto(it) }
        listOf(
            Triple(DocumentKind.SHOP_PHOTO, byteArrayOf(1, 2, 3, 4), "not an image"),
            Triple(DocumentKind.SHOP_PHOTO, big, "over 5 MiB"),
            Triple(DocumentKind.SHOP_PHOTO, ByteArray(0), "empty"),
            Triple(DocumentKind.SIGNED_AGREEMENT, jpeg, "signed agreement is server made"),
            Triple(DocumentKind.BANK_PROOF, jpeg, "bank proof belongs to the bank step"),
        ).forEach { (type, bytes, label) ->
            assertEquals(label, StepError.UPLOAD_FAILED, (repo.upload(DOCUMENTS, type, bytes) as StepUpdate.Invalid).error)
        }
        assertEquals(before, server.requestCount)
    }

    @Test fun serverFileRejectionsMapToUploadFailed() = blocking {
        val repo = signIn(documentsApp(3))
        server.enqueueProblem(413, "FILE_TOO_LARGE")
        assertEquals(StepError.UPLOAD_FAILED, (repo.upload(DOCUMENTS, DocumentKind.SHOP_PHOTO, jpeg) as StepUpdate.Invalid).error)
        server.enqueueProblem(422, "UNSUPPORTED_FILE")
        assertEquals(StepError.UPLOAD_FAILED, (repo.upload(DOCUMENTS, DocumentKind.SHOP_PHOTO, jpeg) as StepUpdate.Invalid).error)
    }

    @Test fun bankProofUploadReadsTheChequeWithOcr() = blocking {
        val repo = signIn(sampleApp(8, ServerStep.BANK) {
            copy(emailVerified = true, allowedDocumentTypes = listOf(DocumentKind.BANK_PROOF), requiredDocumentTypes = listOf(DocumentKind.BANK_PROOF))
        })
        assertEquals(BANK_PROOF, repo.saveStep(BANK_ACCOUNT, StepInput.None, BANK_PROOF).step())
        val withDocument = sampleApp(9, ServerStep.BANK) {
            copy(documents = listOf(document(DocumentKind.BANK_PROOF)), allowedDocumentTypes = listOf(DocumentKind.BANK_PROOF))
        }
        server.enqueueApp(withDocument)
        server.enqueueApp(withDocument.copy(version = 10, bankOcr = BankOcrDto(DOC_ID, CheckStatus.SUCCESS, BankFieldsDto("1234567891", "SBIN0000001", "Sample Agent"))))
        server.enqueueJson(IfscDto.serializer(), IfscDto("SBIN0000001", "Sample Bank", "New Delhi"))
        val update = repo.upload(BANK_PROOF, DocumentKind.BANK_PROOF, jpeg).active()
        assertEquals("1234567891", update.state.details.bankOcr!!.fields!!.accountNumber)
        assertEquals("Sample Bank", update.state.branch!!.bankName)
        assertTrue(server.next().path!!.startsWith("/sdk/onboarding/v1/application/documents?type=bank_proof"))
        val ocr = server.next()
        assertEquals("/sdk/onboarding/v1/application/bank-ocr", ocr.path)
        val ocrBody = json(ocr)
        assertEquals(9, ocrBody["expectedVersion"]!!.jsonPrimitive.int)
        assertEquals(DOC_ID, ocrBody["documentId"]!!.jsonPrimitive.content)
    }

    // ---- Hosted attempts, bank check and status

    private fun esignApp(version: Long = 10, esign: EsignDto? = null) = sampleApp(version, ServerStep.ESIGN) {
        copy(
            emailVerified = true,
            agreementConsent = AgreementConsentDto("draft.20", "2023-11-14T22:13:20.000Z"),
            agreement = AgreementDto(DOC_ID, 10, "0".repeat(64)),
            esign = esign,
        )
    }

    private fun esignAttempt(status: CheckStatus, failure: String? = null, signed: DocumentDto? = null) =
        EsignDto(ATTEMPT_ID, "https://sign.example/session/1", status, failure, signed)

    @Test fun eSignStartPollSubmitAndPendingResult() = blocking {
        val repo = signIn(esignApp())
        server.enqueueApp(esignApp(11, esignAttempt(CheckStatus.PENDING)))
        val started = repo.saveStep(ESIGN, StepInput.Consent(true), null).active()
        assertEquals(CheckStatus.PENDING, started.state.hosted!!.status)
        assertEquals("https://sign.example/session/1", started.state.hosted!!.redirectUrl)
        assertEquals("/sdk/onboarding/v1/application/esign", server.next().path)

        server.enqueueJson(EsignDto.serializer(), esignAttempt(CheckStatus.PENDING))
        assertEquals(CheckStatus.PENDING, repo.poll(ESIGN).active().state.hosted!!.status)
        assertEquals("/sdk/onboarding/v1/application/esign/$ATTEMPT_ID", server.next().path)

        val signed = document(DocumentKind.SIGNED_AGREEMENT)
        server.enqueueJson(EsignDto.serializer(), esignAttempt(CheckStatus.SUCCESS, signed = signed))
        server.enqueueApp(esignApp(12, esignAttempt(CheckStatus.SUCCESS, signed = signed)))
        val done = repo.poll(ESIGN).active()
        assertEquals(setOf(APPLICATION_RECEIVED), done.state.allowedNextSteps)
        server.next()
        assertEquals("/sdk/onboarding/v1/application", server.next().path)

        server.enqueueApp(
            esignApp(13, esignAttempt(CheckStatus.SUCCESS, signed = signed))
                .copy(status = ApplicationStatus.SUBMITTED, currentStep = ServerStep.SUBMITTED, reviewId = "kr_submit_123"),
        )
        val received = repo.saveStep(ESIGN, StepInput.None, APPLICATION_RECEIVED).active()
        assertTrue(received.state.pollsStatus)
        assertEquals("kr_submit_123", received.state.reviewId)
        val submit = server.next()
        assertEquals("/sdk/onboarding/v1/application/submit", submit.path)
        val body = json(submit)
        assertEquals(12, body["expectedVersion"]!!.jsonPrimitive.int)
        assertEquals("2023-11-14T22:13:20.000Z", body["consentTimestamp"]!!.jsonPrimitive.content)
        assertNotNull(submit.getHeader("Idempotency-Key"))

        server.enqueueJson(LogoutDto.serializer(), LogoutDto("ok"))
        val finished = repo.saveStep(APPLICATION_RECEIVED, StepInput.None, null) as StepUpdate.Finished
        assertEquals(OnboardingResult.Pending(APP_ID), finished.result)
        val logout = server.next()
        assertEquals("/sdk/onboarding/v1/logout", logout.path)
        assertEquals("Bearer $TOKEN", logout.getHeader("Authorization"))
    }

    @Test fun cancelledOrFailedESignReturnsToTheTermsStep() = blocking {
        val repo = signIn(esignApp())
        server.enqueueApp(esignApp(11, esignAttempt(CheckStatus.PENDING)))
        repo.saveStep(ESIGN, StepInput.Consent(true), null).active()
        server.next()
        server.enqueueJson(EsignDto.serializer(), esignAttempt(CheckStatus.CANCELLED, "CANCELLED"))
        val update = repo.poll(ESIGN).active()
        assertEquals(TERMS, update.state.currentStep)
        assertEquals(StepError.SIGNING_CANCELLED, update.notice)
        assertFalse(update.state.details.agreementConsent)
    }

    @Test fun walletAttemptIsPolledAndAFailureStaysOnTheStep() = blocking {
        val repo = signIn(sampleApp(4, ServerStep.AADHAAR) { copy(emailVerified = true) })
        assertEquals(AADHAAR_WALLET, repo.saveStep(AADHAAR_METHOD, StepInput.None, AADHAAR_WALLET).step())
        server.enqueueApp(
            sampleApp(5, ServerStep.AADHAAR) {
                copy(wallet = WalletDto(ATTEMPT_ID, "https://wallet.example/w/1", CheckStatus.PENDING))
            },
        )
        val started = repo.saveStep(AADHAAR_WALLET, StepInput.Consent(true), null).active()
        assertEquals("https://wallet.example/w/1", started.state.hosted!!.redirectUrl)
        assertEquals(true, json(server.next())["consent"]!!.jsonPrimitive.content.toBoolean())
        server.enqueueJson(WalletDto.serializer(), WalletDto(ATTEMPT_ID, "https://wallet.example/w/1", CheckStatus.FAILED, "WALLET_DECLINED"))
        val failed = repo.poll(AADHAAR_WALLET).active()
        assertEquals(StepError.WALLET_FAILED, failed.notice)
        assertEquals(CheckStatus.FAILED, failed.state.hosted!!.status)
        assertEquals(AADHAAR_WALLET, failed.state.currentStep)
    }

    @Test fun pennyDropPollsTheAttemptThenReloadsTheApplication() = blocking {
        val repo = signIn(sampleApp(8, ServerStep.BANK) { copy(emailVerified = true) })
        repo.saveStep(BANK_ACCOUNT, StepInput.None, BANK_MANUAL).active()
        val pending = BankCheck(ATTEMPT_ID, "XXXXXX7891", "SBIN0000001", "Sample Agent", CheckStatus.PENDING)
        server.enqueueApp(sampleApp(9, ServerStep.BANK) { copy(bankCheck = pending) })
        val started = repo.saveStep(BANK_MANUAL, BankAccount("1234567891", "SBIN0000001", "Sample Agent"), PENNY_DROP).active()
        assertEquals(PENNY_DROP, started.state.currentStep)
        assertEquals(setOf<OnboardingStep>(), started.state.allowedNextSteps)
        val request = server.next()
        assertEquals("/sdk/onboarding/v1/application/bank-checks", request.path)
        assertEquals("1234567891", json(request)["accountNumber"]!!.jsonPrimitive.content)

        server.enqueueJson(BankCheck.serializer(), pending)
        assertEquals(CheckStatus.PENDING, repo.poll(PENNY_DROP).active().state.details.bankCheck!!.status)
        server.next()

        val success = pending.copy(status = CheckStatus.SUCCESS, returnedName = "Sample Agent", nameMatch = NameMatch.MATCH, score = 100)
        server.enqueueJson(BankCheck.serializer(), success)
        server.enqueueApp(sampleApp(10, ServerStep.REVIEW) { copy(bankCheck = success) })
        val done = repo.poll(PENNY_DROP).active()
        assertEquals(setOf(REVIEW), done.state.allowedNextSteps)
    }

    @Test fun submittedApplicationReportsApprovalAndRejectionThroughTheStatusCall() = blocking {
        val submitted = sampleApp(20, ServerStep.SUBMITTED) { copy(status = ApplicationStatus.SUBMITTED) }
        listOf(
            StatusValue.SUBMITTED to null,
            StatusValue.APPROVED to OnboardingResult.Completed,
            StatusValue.REJECTED to OnboardingResult.Rejected,
        ).forEach { (status, result) ->
            server.shutdown()
            val fresh = MockWebServer().also { it.start() }
            val repo = BffOnboardingRepository({ clock }, { wallClock }) {
                BffClient(fresh.url("/").toString(), { clock }, allowInsecureForTests = true)
            }
            repo.start(newAgentRequest())
            repo.saveStep(GET_STARTED, StepInput.Language(dev.rd.onboarding.OnboardingLocale.EN), MOBILE_PAN)
            fresh.enqueueChallenge()
            repo.saveStep(MOBILE_PAN, StepInput.Identity("9876543210", "ABCDE1234F"), MOBILE_OTP)
            fresh.enqueueToken(submitted)
            assertEquals(APPLICATION_RECEIVED, repo.saveStep(MOBILE_OTP, StepInput.Otp("123456"), AGENT_TYPE).step())
            repeat(2) { fresh.takeRequest() }
            fresh.enqueueJson(StatusDto.serializer(), StatusDto(APP_ID, "review-0001", status))
            val update = repo.poll(APPLICATION_RECEIVED)
            if (result == null) update.active() else assertEquals(StepUpdate.Finished(result), update)
            assertEquals("/sdk/onboarding/v1/application/status", fresh.takeRequest().path)
            fresh.shutdown()
        }
    }

    // ---- Re-KYC

    @Test fun rekycWithMobileOpensItsSessionAtOnceAndListsTheCorrections() = blocking {
        val repo = repository()
        server.enqueueChallenge()
        val request = OnboardingRequest(OnboardingMode.ReKyc("review-ref-1"), "https://example.invalid", prefillMobile = "9876543210")
        assertEquals(MOBILE_OTP, repo.start(request).step())
        val session = server.next()
        assertEquals("/sdk/onboarding/v1/rekyc-sessions", session.path)
        assertEquals(setOf("sourceReviewId", "mobile"), json(session).keys)

        val corrections = listOf(
            Correction.Section(CorrectionSection.ADDRESS, "ADDRESS_PROOF_MISMATCH"),
            Correction.Document(DocumentKind.SHOP_PHOTO, "DOCUMENT_UNREADABLE"),
        )
        server.enqueueToken(
            sampleApp(2, ServerStep.CORRECTIONS) {
                copy(sourceReviewId = "review-ref-1", corrections = corrections, allowedDocumentTypes = listOf(DocumentKind.SHOP_PHOTO))
            },
        )
        val requirements = repo.saveStep(MOBILE_OTP, StepInput.Otp("123456"), AGENT_TYPE).active()
        assertEquals(REKYC_REQUIREMENTS, requirements.state.currentStep)
        assertEquals(corrections, requirements.state.corrections)
        val corrective = repo.saveStep(REKYC_REQUIREMENTS, StepInput.None, REKYC_CORRECTIONS).active()
        assertEquals(setOf(ADDRESS), corrective.state.editableSteps)
        assertEquals(setOf(DocumentKind.SHOP_PHOTO), corrective.state.requiredDocuments)
    }

    @Test fun rekycWithoutMobileAsksForIt() = blocking {
        val repo = repository()
        assertEquals(MOBILE_PAN, repo.start(OnboardingRequest(OnboardingMode.ReKyc("review-ref-1"), "https://example.invalid")).step())
        server.enqueueChallenge()
        assertEquals(MOBILE_OTP, repo.saveStep(MOBILE_PAN, StepInput.Identity("9876543210", "ABCDE1234F"), MOBILE_OTP).step())
        assertEquals("/sdk/onboarding/v1/rekyc-sessions", server.next().path)
    }

    @Test fun rekycWithoutReferenceOmitsSourceReviewId() = blocking {
        val repo = repository()
        server.enqueueChallenge()
        val request = OnboardingRequest(OnboardingMode.ReKyc(), "https://example.invalid", prefillMobile = "9876543210")
        assertEquals(MOBILE_OTP, repo.start(request).step())
        val session = server.next()
        assertEquals("/sdk/onboarding/v1/rekyc-sessions", session.path)
        assertEquals(setOf("mobile"), json(session).keys)
    }

    @Test fun newApplicantChoosesTypeAfterOtpAndCreatesWithTheEntryToken() = blocking {
        val repo = toOtp()
        server.next()
        server.enqueueVerified(VerifiedApplicantDto.New(TOKEN, 900))
        val accountType = repo.saveStep(MOBILE_OTP, StepInput.Otp("123456"), AGENT_TYPE).active()
        assertEquals(AGENT_TYPE, accountType.state.currentStep)
        assertNull(accountType.state.applicationRef)
        assertFalse(accountType.state.canGoBack)
        server.next()

        server.enqueueProblem(503, "NOT_READY")
        val input = StepInput.Type(AgentType.DISTRIBUTOR)
        assertTrue(repo.saveStep(AGENT_TYPE, input, EMAIL) is StepUpdate.Invalid)
        val failedRequest = server.next()
        assertEquals("/sdk/onboarding/v1/application", failedRequest.path)
        assertEquals("Bearer $TOKEN", failedRequest.getHeader("Authorization"))
        assertEquals("distributor", json(failedRequest)["agentType"]!!.jsonPrimitive.content)

        val application = sampleApp { copy(agentType = AgentType.DISTRIBUTOR) }
        server.enqueueJson(TokenDto.serializer(), TokenDto("oa_" + "B".repeat(43), "Bearer", 900, application))
        server.enqueueJson(LogoutDto.serializer(), LogoutDto("ok"))
        val created = repo.saveStep(AGENT_TYPE, input, EMAIL).active()
        assertEquals(EMAIL, created.state.currentStep)
        assertEquals(APP_ID, created.state.applicationRef)
        assertEquals(AgentType.DISTRIBUTOR, created.state.agentType)
    }

    @Test fun submittedApplicantSeesReadOnlyReviewStatus() = blocking {
        val repo = toOtp()
        val submittedAt = "2026-12-03T08:00:00.000Z"
        server.enqueueVerified(VerifiedApplicantDto.Submitted(APP_ID, submittedAt))
        val step = repo.saveStep(MOBILE_OTP, StepInput.Otp("123456"), AGENT_TYPE).active().state
        assertEquals(UNDER_REVIEW, step.currentStep)
        assertEquals(APP_ID, step.applicationRef)
        assertEquals(submittedAt, step.submittedAt)
        assertTrue(step.editableSteps.isEmpty())
        assertTrue(step.allowedNextSteps.isEmpty())
        assertFalse(step.canGoBack)
    }

    @Test fun registeredApplicantHasNoApplicationActions() = blocking {
        val repo = toOtp()
        server.enqueueVerified(VerifiedApplicantDto.Registered)
        val step = repo.saveStep(MOBILE_OTP, StepInput.Otp("123456"), AGENT_TYPE).active().state
        assertEquals(ALREADY_REGISTERED, step.currentStep)
        assertTrue(step.allowedNextSteps.isEmpty())
        assertNull(step.applicationRef)
    }

    @Test fun rejectedApplicantLandsInRekycCorrections() = blocking {
        val repo = toOtp()
        server.enqueueToken(rekycCorrection())
        val requirements = repo.saveStep(MOBILE_OTP, StepInput.Otp("123456"), AGENT_TYPE).active()
        assertEquals(REKYC_REQUIREMENTS, requirements.state.currentStep)
        assertEquals(
            listOf(Correction.Document(DocumentKind.BANK_PROOF, "DOCUMENT_UNREADABLE")),
            requirements.state.corrections,
        )
        val corrections = repo.saveStep(REKYC_REQUIREMENTS, StepInput.None, REKYC_CORRECTIONS).active()
        assertEquals(REKYC_CORRECTIONS, corrections.state.currentStep)
        assertEquals(setOf(DocumentKind.BANK_PROOF), corrections.state.requiredDocuments)
    }

    @Test fun serverReasonLabelAndRemarkReachTheCorrectionAndItsDocument() = blocking {
        val repo = toOtp()
        val rejected = DocumentDto(
            "doc-1", contentType = "image/jpeg", sizeBytes = 1, uploadedAt = "2026-12-28T00:00:00.000Z",
            type = DocumentKind.BANK_PROOF, sha256 = "0".repeat(64),
            reviewStatus = DocumentReviewStatus.REJECTED, reasonCode = "BLURRED",
        )
        server.enqueueToken(
            rekycCorrection().copy(
                corrections = listOf(
                    Correction.Document(DocumentKind.BANK_PROOF, "BLURRED", reasonLabel = "Blurred photo", remark = "Retake it"),
                ),
                documents = listOf(rejected),
            ),
        )
        val state = repo.saveStep(MOBILE_OTP, StepInput.Otp("123456"), AGENT_TYPE).active().state
        val info = state.details.documentStatuses.getValue(DocumentKind.BANK_PROOF)
        assertEquals("Blurred photo", info.reasonLabel)
        assertEquals("Retake it", info.remark)
    }

    @Test fun oldCorrectionWithoutLabelOrRemarkStillDecodes() {
        val old = bffJson.decodeFromString(
            Correction.serializer(),
            """{"kind":"document","key":"bank_proof","reasonCode":"DOCUMENT_UNREADABLE"}""",
        )
        assertNull(old.reasonLabel)
        assertNull(old.remark)
    }

    @Test fun reportsPanConflictAfterOtp() = blocking {
        val repo = toOtp()
        server.enqueueProblem(403, "ONBOARDING_PAN_IN_USE")
        assertEquals(
            StepUpdate.Invalid(StepError.PAN_IN_USE, "req-1", message = "detail"),
            repo.saveStep(MOBILE_OTP, StepInput.Otp("123456"), AGENT_TYPE),
        )
    }

    private suspend fun startRekyc(app: ApplicationDto): BffOnboardingRepository {
        val repo = repository()
        server.enqueueChallenge()
        val request = OnboardingRequest(OnboardingMode.ReKyc("review-ref-1"), "https://example.invalid", prefillMobile = "9876543210")
        assertEquals(MOBILE_OTP, repo.start(request).step())
        server.enqueueToken(app)
        assertEquals(REKYC_REQUIREMENTS, repo.saveStep(MOBILE_OTP, StepInput.Otp("123456"), AGENT_TYPE).step())
        repeat(2) { server.next() }
        return repo
    }

    private fun rekycCorrection() = sampleApp(2, ServerStep.CORRECTIONS) {
        copy(
            sourceReviewId = "review-ref-1",
            corrections = listOf(Correction.Document(DocumentKind.BANK_PROOF, "DOCUMENT_UNREADABLE")),
            allowedDocumentTypes = listOf(DocumentKind.BANK_PROOF),
        )
    }

    @Test fun rekycWithInheritedAgreementSubmitsWithoutConsentOrSigningCalls() = blocking {
        val draft = rekycCorrection()
        val repo = startRekyc(draft)
        val correction = repo.saveStep(REKYC_REQUIREMENTS, StepInput.None, REKYC_CORRECTIONS).active()
        assertTrue(correction.state.allowedNextSteps.isEmpty())

        val fixed = draft.copy(version = 3, currentStep = ServerStep.SUBMIT, readyToSubmit = true)
        server.enqueueApp(fixed)
        assertEquals(setOf(REKYC_REVIEW), repo.upload(REKYC_CORRECTIONS, DocumentKind.BANK_PROOF, jpeg).active().state.allowedNextSteps)
        server.next()
        val review = repo.saveStep(REKYC_CORRECTIONS, StepInput.None, REKYC_REVIEW).active()
        assertEquals(setOf(REKYC_SUBMIT), review.state.allowedNextSteps)
        repo.saveStep(REKYC_REVIEW, StepInput.None, REKYC_SUBMIT).active()

        server.enqueueApp(fixed.copy(version = 4, status = ApplicationStatus.SUBMITTED, currentStep = ServerStep.SUBMITTED))
        assertEquals(REKYC_RECEIVED, repo.saveStep(REKYC_SUBMIT, StepInput.None, REKYC_RECEIVED).step())
        assertEquals("/sdk/onboarding/v1/application/submit", server.next().path)
    }

    @Test fun rekycWithoutAgreementRunsTermsAndHostedSigningBeforeSubmit() = blocking {
        val draft = rekycCorrection()
        val repo = startRekyc(draft)
        repo.saveStep(REKYC_REQUIREMENTS, StepInput.None, REKYC_CORRECTIONS).active()
        val review = draft.copy(version = 3, currentStep = ServerStep.REVIEW)
        server.enqueueApp(review)
        repo.upload(REKYC_CORRECTIONS, DocumentKind.BANK_PROOF, jpeg).active()
        server.next()
        val corrected = repo.saveStep(REKYC_CORRECTIONS, StepInput.None, REKYC_REVIEW).active()
        assertEquals(setOf(TERMS), corrected.state.allowedNextSteps)
        assertEquals(TERMS, repo.saveStep(REKYC_REVIEW, StepInput.None, TERMS).step())

        val consented = review.copy(
            version = 4, currentStep = ServerStep.ESIGN,
            agreementConsent = AgreementConsentDto("draft.20", "2023-11-14T22:13:20.000Z"),
        )
        val agreement = consented.copy(version = 5, agreement = AgreementDto(DOC_ID, 10, "0".repeat(64)))
        server.enqueueApp(consented)
        server.enqueueApp(agreement)
        assertEquals(ESIGN, repo.saveStep(TERMS, StepInput.Terms("draft.20", true), ESIGN).step())
        assertEquals("/sdk/onboarding/v1/application/agreement-consent", server.next().path)
        assertEquals("/sdk/onboarding/v1/application/agreement", server.next().path)

        val signing = agreement.copy(version = 6, esign = esignAttempt(CheckStatus.PENDING))
        server.enqueueApp(signing)
        assertTrue(repo.saveStep(ESIGN, StepInput.Consent(true), null).active().state.allowedNextSteps.isEmpty())
        assertEquals("/sdk/onboarding/v1/application/esign", server.next().path)

        val signedDocument = document(DocumentKind.SIGNED_AGREEMENT)
        val signedAttempt = esignAttempt(CheckStatus.SUCCESS, signed = signedDocument)
        val signed = signing.copy(version = 7, esign = signedAttempt, currentStep = ServerStep.SUBMIT, readyToSubmit = true)
        server.enqueueJson(EsignDto.serializer(), signedAttempt)
        server.enqueueApp(signed)
        assertEquals(setOf(REKYC_RECEIVED), repo.poll(ESIGN).active().state.allowedNextSteps)
        assertEquals("/sdk/onboarding/v1/application/esign/$ATTEMPT_ID", server.next().path)
        assertEquals("/sdk/onboarding/v1/application", server.next().path)

        server.enqueueApp(signed.copy(version = 8, status = ApplicationStatus.SUBMITTED, currentStep = ServerStep.SUBMITTED))
        assertEquals(REKYC_RECEIVED, repo.saveStep(ESIGN, StepInput.None, REKYC_RECEIVED).step())
        assertEquals("/sdk/onboarding/v1/application/submit", server.next().path)
    }

    // ---- Hosted URL policy and polling

    @Test fun hostedUrlsMustBeHttpsAndMatchTheConfiguredOriginsWhenThereAreAny() {
        assertTrue(isAllowedHostedUrl("https://sign.example/s/1"))
        assertFalse(isAllowedHostedUrl("http://sign.example/s/1"))
        assertFalse(isAllowedHostedUrl("https://user:pw@sign.example/s/1"))
        assertFalse(isAllowedHostedUrl("javascript:alert(1)"))
        val origins = setOf("https://sign.example", "https://wallet.example:8443/")
        assertTrue(isAllowedHostedUrl("https://sign.example/s/1", origins))
        assertTrue(isAllowedHostedUrl("https://SIGN.example:443/s/1", origins))
        assertTrue(isAllowedHostedUrl("https://wallet.example:8443/w", origins))
        assertFalse(isAllowedHostedUrl("https://wallet.example/w", origins))
        assertFalse(isAllowedHostedUrl("https://evil.example/s/1", origins))
        assertFalse(isAllowedHostedUrl("https://sign.example.evil.example/s/1", origins))
    }

    @Test fun hostedUrlIsNoLongerTiedToTheFixtureOrigin() {
        assertTrue(isAllowedHostedUrl("https://onboarding.example/s/1"))
        assertTrue(isAllowedHostedUrl("https://other.test/s/1"))
    }

    @Test fun pollingBacksOffAndStaysBounded() {
        val delays = (0..14).map(::pollDelayMillis)
        assertEquals(2_000L, delays.first())
        assertEquals(20_000L, delays.last())
        assertTrue(delays.zipWithNext().all { (a, b) -> b >= a })
        assertTrue(delays.max() <= 20_000L)
    }

    @Test fun walletAndEsignAttemptsMapOpenInBrowserAllowedOriginsAndReturnUrl() = blocking {
        val repo = signIn(sampleApp(4, ServerStep.AADHAAR) { copy(emailVerified = true) })
        repo.saveStep(AADHAAR_METHOD, StepInput.None, AADHAAR_WALLET).active()
        server.enqueueApp(
            sampleApp(5, ServerStep.AADHAAR) {
                copy(
                    wallet = WalletDto(
                        attemptId = ATTEMPT_ID,
                        redirectUrl = "https://wallet.example/w/1",
                        status = CheckStatus.PENDING,
                        openInBrowser = true,
                        allowedOrigins = listOf("https://wallet.example", "https://auth.wallet.example"),
                        returnUrl = "https://portal.v2.localhost:8443/onboarding/return/wallet",
                    ),
                )
            },
        )
        val started = repo.saveStep(AADHAAR_WALLET, StepInput.Consent(true), null).active()
        val hosted = started.state.hosted!!
        assertEquals(true, hosted.openInBrowser)
        assertEquals(setOf("https://wallet.example", "https://auth.wallet.example"), hosted.allowedOrigins)
        assertEquals("https://portal.v2.localhost:8443/onboarding/return/wallet", hosted.returnUrl)
    }
}
