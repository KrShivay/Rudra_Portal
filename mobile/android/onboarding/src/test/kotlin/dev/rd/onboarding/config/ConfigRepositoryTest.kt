package dev.rd.onboarding.config

import android.content.Intent
import dev.rd.onboarding.LegacyLaunchAdapter
import dev.rd.onboarding.OnboardingLogEvent
import dev.rd.onboarding.OnboardingLogger
import dev.rd.onboarding.bff.BffClient
import dev.rd.onboarding.bff.BffFailure
import dev.rd.onboarding.flow.AgentType
import dev.rd.onboarding.flow.OnboardingStep
import dev.rd.onboarding.flow.StepState
import dev.rd.onboarding.flow.Validators
import dev.rd.onboarding.ui.stepProgress
import java.io.File
import java.nio.file.Files
import kotlinx.coroutines.runBlocking
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class ConfigRepositoryTest {
    private fun loadSeedJson(): String {
        val file = listOf(
            "src/main/assets/${ConfigRepository.SEED_ASSET_NAME}",
            "onboarding/src/main/assets/${ConfigRepository.SEED_ASSET_NAME}",
        ).map(::File).first { it.isFile }
        return file.readText(Charsets.UTF_8)
    }

    private fun newClient(server: MockWebServer, logger: OnboardingLogger = OnboardingLogger.None): BffClient {
        var now = 1_000L
        return BffClient(
            baseUrl = server.url("/").toString(),
            nowMillis = { now++ },
            allowInsecureForTests = true,
            logger = logger,
        )
    }

    @Test
    fun bundledSeedAssetParsesWithAllStepsAndFields() {
        val parsed = parseOnboardingConfigResponse(loadSeedJson())
        assertEquals(1, parsed.version)
        assertEquals(ConfigStepId.entries.size, parsed.config.steps.size)
        assertTrue(parsed.config.fields.keys.containsAll(OnboardingFieldKeys.ALL))
        assertEquals(5, parsed.config.field("bank.accountNumber")?.revealSeconds)
        assertEquals(18, parsed.config.field("personal.dob")?.minAgeYears)
    }

    @Test
    fun etag304KeepsCachedConfigAndSendsIfNoneMatch() = runBlocking {
        val server = MockWebServer()
        val seedJson = loadSeedJson()
        val v2Json = seedJson.replace("\"version\": 1", "\"version\": 2")
        server.enqueue(MockResponse().setResponseCode(200).setHeader("ETag", "\"etag-v2\"").setBody(v2Json))
        server.enqueue(MockResponse().setResponseCode(304).setHeader("ETag", "\"etag-v2\""))
        server.start()
        try {
            val cacheDir = Files.createTempDirectory("cfg-etag").toFile()
            val repo = ConfigRepository(cacheDir, ::loadSeedJson)
            val client = newClient(server)

            repo.refreshPublished(client)
            assertEquals(2, repo.state.value.version)
            val firstReq = server.takeRequest()
            assertNull(firstReq.getHeader("If-None-Match"))

            repo.refreshPublished(client)
            assertEquals(2, repo.state.value.version)
            val secondReq = server.takeRequest()
            assertEquals("\"etag-v2\"", secondReq.getHeader("If-None-Match"))
        } finally {
            server.shutdown()
        }
    }

    @Test
    fun diskCacheFallbackPersistsAcrossInstancesAndSurvivesNetworkFailure() = runBlocking {
        val server = MockWebServer()
        val v2Json = loadSeedJson().replace("\"version\": 1", "\"version\": 2")
        server.enqueue(MockResponse().setResponseCode(200).setHeader("ETag", "\"etag-v2\"").setBody(v2Json))
        server.start()
        val cacheDir = Files.createTempDirectory("cfg-disk").toFile()
        try {
            val repo1 = ConfigRepository(cacheDir, ::loadSeedJson)
            repo1.refreshPublished(newClient(server))
            assertEquals(2, repo1.state.value.version)
        } finally {
            server.shutdown()
        }

        // Second instance with unreachable server keeps v2 from disk cache.
        val deadServer = MockWebServer()
        deadServer.start()
        val deadUrl = deadServer.url("/").toString()
        deadServer.shutdown()

        val repo2 = ConfigRepository(cacheDir, ::loadSeedJson)
        assertEquals(2, repo2.state.value.version)
        val offlineClient = BffClient(deadUrl, { 1_000L }, allowInsecureForTests = true)
        repo2.refreshPublished(offlineClient)
        assertEquals(2, repo2.state.value.version)
    }

    @Test
    fun bundledFallbackUsedWhenNoDiskCacheAndNetworkFails() = runBlocking {
        val deadServer = MockWebServer()
        deadServer.start()
        val deadUrl = deadServer.url("/").toString()
        deadServer.shutdown()

        val emptyCacheDir = Files.createTempDirectory("cfg-empty").toFile()
        val repo = ConfigRepository(emptyCacheDir, ::loadSeedJson)
        assertEquals(1, repo.state.value.version)

        repo.refreshPublished(BffClient(deadUrl, { 1_000L }, allowInsecureForTests = true))
        assertEquals(1, repo.state.value.version)
    }

    @Test
    fun malformedBodyIsIgnoredAndLoggedWithoutPii() = runBlocking {
        val server = MockWebServer()
        server.enqueue(MockResponse().setResponseCode(200).setBody("{\"version\": 99, \"config\": {\"steps\": []}}"))
        server.start()
        try {
            val events = mutableListOf<OnboardingLogEvent>()
            val logger = OnboardingLogger { events.add(it) }
            val repo = ConfigRepository(Files.createTempDirectory("cfg-bad").toFile(), ::loadSeedJson, logger)
            repo.refreshPublished(newClient(server, logger))

            assertEquals(1, repo.state.value.version)
            assertTrue(events.any { it.failure == BffFailure.MALFORMED.name && it.routeTemplate == "/sdk/onboarding/v1/config" })
        } finally {
            server.shutdown()
        }
    }

    @Test
    fun pinnedVersionKeptEvenAfterNewerVersionIsPublished() = runBlocking {
        val server = MockWebServer()
        val v1Json = loadSeedJson()
        val v2Json = v1Json.replace("\"version\": 1", "\"version\": 2")
        // 1. Pinned fetch with bearer token returns v1
        server.enqueue(MockResponse().setResponseCode(200).setHeader("ETag", "\"etag-v1\"").setBody(v1Json))
        // 2. If refreshPublished ever hit network, it would return v2 (should be skipped because pinned)
        server.enqueue(MockResponse().setResponseCode(200).setHeader("ETag", "\"etag-v2\"").setBody(v2Json))
        server.start()
        try {
            val repo = ConfigRepository(Files.createTempDirectory("cfg-pin").toFile(), ::loadSeedJson)
            val client = newClient(server).apply { setToken("app-token", 900) }

            repo.fetchAndPinForApplication(client)
            assertTrue(repo.state.value.isPinned)
            assertEquals(1, repo.state.value.version)
            val pinReq = server.takeRequest()
            assertEquals("Bearer app-token", pinReq.getHeader("Authorization"))

            repo.refreshPublished(client)
            assertEquals(1, repo.state.value.version)
            assertEquals(1, server.requestCount)
        } finally {
            server.shutdown()
        }
    }

    @Test
    fun minSdkVersionGateTriggersUpdateRequired() {
        assertTrue(isSdkUpdateRequired("0.2.0", "0.1.0"))
        assertTrue(isSdkUpdateRequired("1.0.0", "0.9.9"))
        assertFalse(isSdkUpdateRequired("0.1.0", "0.1.0"))
        assertFalse(isSdkUpdateRequired("0.1.0-alpha", "0.1.0"))
        assertFalse(isSdkUpdateRequired(null, "0.1.0"))
    }

    @Test
    fun stepMappingHandlesDisabledEmailAndWhenAgentType() {
        val seed = parseOnboardingConfigResponse(loadSeedJson()).config
        val modifiedSteps = seed.steps.map { step ->
            when (step.id) {
                ConfigStepId.EMAIL -> step.copy(enabled = false)
                ConfigStepId.BUSINESS -> step.copy(`when` = StepWhenDto(listOf(AgentType.DISTRIBUTOR)))
                else -> step
            }
        }
        val customConfig = seed.copy(steps = modifiedSteps)

        // Agent: email disabled + business skipped by when.agentType
        assertEquals(
            OnboardingStep.PAN_CHECK,
            customConfig.nextMainStepAfter(ConfigStepId.AGENT_TYPE, AgentType.AGENT),
        )
        assertEquals(
            OnboardingStep.DOCUMENTS,
            customConfig.nextMainStepAfter(ConfigStepId.DECLARATIONS, AgentType.AGENT),
        )
        val agentState = StepState(
            currentStep = OnboardingStep.PAN_CHECK,
            allowedNextSteps = setOf(OnboardingStep.PERSONAL_DETAILS),
            canGoBack = false,
            agentType = AgentType.AGENT,
            config = customConfig,
        )
        // Progress uses the 9 user-facing stages; the email stage drops out, business shares stage 7.
        val (agentIdx, agentTotal) = stepProgress(agentState)
        assertEquals(3, agentIdx)
        assertEquals(8, agentTotal)
        assertEquals(
            5 to 9,
            stepProgress(agentState.copy(currentStep = OnboardingStep.PERSONAL_DETAILS, config = seed)),
        )

        // Distributor: email disabled, business included
        assertEquals(
            OnboardingStep.BUSINESS_DETAILS,
            customConfig.nextMainStepAfter(ConfigStepId.DECLARATIONS, AgentType.DISTRIBUTOR),
        )
        val distState = agentState.copy(agentType = AgentType.DISTRIBUTOR)
        val (distIdx, distTotal) = stepProgress(distState)
        assertEquals(3, distIdx)
        assertEquals(8, distTotal)
    }

    @Test
    fun fieldValidationMatchesConfigRules() {
        val seed = parseOnboardingConfigResponse(loadSeedJson()).config
        val hiddenField = seed.field("personal.religion")!!.copy(visible = false, required = false)
        val minAge21 = seed.field("personal.dob")!!.copy(minAgeYears = 21, maxAgeYears = 60)
        val customEdu = seed.field("personal.education")!!.copy(allowOther = false)
        val patternField = seed.field("personal.referralCode")!!

        // Hidden field is not validated even if non-empty
        assertNull(Validators.validateField("personal.religion", "any", hiddenField))

        // Required field fails when blank
        assertEquals(
            Validators.FieldError.Required,
            Validators.validateField("personal.name", "  ", seed.field("personal.name")),
        )

        // MinLength & Pattern check (matches BFF config-validation.ts order)
        assertEquals(
            Validators.FieldError.MinLength(5),
            Validators.validateField("personal.referralCode", "ab", patternField),
        )
        assertEquals(
            Validators.FieldError.Pattern,
            Validators.validateField("personal.referralCode", "ab$12", patternField),
        )

        // Age bounds (fixed clock: 2026-12-03)
        val nowMillis = 1796256000_000L // 2026-12-03T00:00:00Z
        assertEquals(
            Validators.FieldError.MinAge(21),
            Validators.validateField("personal.dob", "2006-01-01", minAge21, nowMillis),
        )
        assertNull(Validators.validateField("personal.dob", "2000-01-01", minAge21, nowMillis))
        assertEquals(
            Validators.FieldError.MaxAge(60),
            Validators.validateField("personal.dob", "1960-01-01", minAge21, nowMillis),
        )

        // Options with allowOther = false vs true
        assertEquals(
            Validators.FieldError.InvalidOption,
            Validators.validateField("personal.education", "SelfTaught", customEdu),
        )
        assertNull(
            Validators.validateField("personal.education", "SelfTaught", seed.field("personal.education")),
        )
    }

    @Test
    fun deepLinkResolvesKnownAndIgnoresUnknown() {
        val seed = parseOnboardingConfigResponse(loadSeedJson()).config
        assertEquals(OnboardingStep.BANK_ACCOUNT, seed.resolveDeepLink("bank"))
        assertEquals(OnboardingStep.PERSONAL_DETAILS, seed.resolveDeepLink("personal"))
        assertNull(seed.resolveDeepLink("unknown_slug"))
        assertNull(seed.resolveDeepLink(null))

        val intent = Intent().putExtra(LegacyLaunchAdapter.DEEPLINK_STRING, "bank")
        val req = LegacyLaunchAdapter.toRequest(intent, "https://api.example.test")
        assertEquals("bank", req.deepLink)
    }
}
