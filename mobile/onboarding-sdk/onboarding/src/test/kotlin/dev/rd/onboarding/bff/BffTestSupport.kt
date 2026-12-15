package dev.rd.onboarding.bff

import dev.rd.onboarding.OnboardingMode
import dev.rd.onboarding.OnboardingRequest
import dev.rd.onboarding.flow.AgentType
import dev.rd.onboarding.flow.OnboardingStep
import dev.rd.onboarding.flow.StepUpdate
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.KSerializer
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest

internal const val APP_ID = "0a1b2c3d-1111-4222-8333-444455556666"
internal const val SESSION_ID = "9f8e7d6c-1111-4222-8333-444455556666"
internal const val CHALLENGE_ID = "5a5a5a5a-1111-4222-8333-444455556666"
internal const val ATTEMPT_ID = "7b7b7b7b-1111-4222-8333-444455556666"
internal const val DOC_ID = "kyc_doc_000000000001"
internal val TOKEN = "oa_" + "A".repeat(43)

internal fun sampleApp(
    version: Long = 1,
    step: ServerStep = ServerStep.EMAIL,
    transform: ApplicationDto.() -> ApplicationDto = { this },
) = ApplicationDto(
    applicationId = APP_ID,
    panMasked = "XXXXXX123A",
    agentType = AgentType.AGENT,
    locale = ApiLocale.EN,
    version = version,
    status = ApplicationStatus.DRAFT,
    mobileMasked = "XXXXXX3210",
    emailVerified = false,
    currentStep = step,
    readyToSubmit = false,
).transform()

internal fun <T> MockWebServer.enqueueJson(serializer: KSerializer<T>, body: T, code: Int = 200) {
    enqueue(
        MockResponse().setResponseCode(code).addHeader("Content-Type", "application/json")
            .setBody(bffJson.encodeToString(serializer, body)),
    )
}

internal fun MockWebServer.enqueueApp(app: ApplicationDto, code: Int = 200) =
    enqueueJson(ApplicationDto.serializer(), app, code)

internal fun MockWebServer.enqueueProblem(
    status: Int,
    code: String,
    headers: Map<String, String> = emptyMap(),
    attemptsLeft: Int? = null,
) {
    val response = MockResponse().setResponseCode(status).addHeader("Content-Type", "application/problem+json")
        .setBody(
            bffJson.encodeToString(
                ProblemDto.serializer(),
                ProblemDto("about:blank", "Problem", status, code, "detail", "req-1", attemptsLeft),
            ),
        )
    headers.forEach { (k, v) -> response.addHeader(k, v) }
    enqueue(response)
}

internal fun MockWebServer.enqueueChallenge() =
    enqueueJson(MobileChallengeDto.serializer(), MobileChallengeDto(SESSION_ID, CHALLENGE_ID, 300, 30, 3))

internal fun MockWebServer.enqueueToken(app: ApplicationDto, expiresIn: Int = 900) =
    enqueueVerified(
        if (app.sourceReviewId == null) VerifiedApplicantDto.Draft(TOKEN, expiresIn, app)
        else VerifiedApplicantDto.Rejected(TOKEN, expiresIn, app),
    )

internal fun MockWebServer.enqueueVerified(applicant: VerifiedApplicantDto) =
    enqueueJson(VerifiedApplicantDto.serializer(), applicant)

internal fun MockWebServer.next(): RecordedRequest = takeRequest(5, java.util.concurrent.TimeUnit.SECONDS)
    ?: error("No request reached the server")

internal fun newAgentRequest() = OnboardingRequest(OnboardingMode.NewAgent, "https://example.invalid")

internal fun blocking(block: suspend () -> Unit) {
    runBlocking { block() }
}

internal fun StepUpdate.active(): StepUpdate.Active = this as? StepUpdate.Active ?: error("Expected Active but was $this")

internal fun StepUpdate.step(): OnboardingStep = active().state.currentStep
