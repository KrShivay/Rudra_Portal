package dev.rd.kit.core.repo

import dev.rd.kit.core.KitError
import dev.rd.kit.core.config.BrandConfig
import dev.rd.kit.core.config.SdkConfigJson
import dev.rd.kit.core.http.ApiPaths
import dev.rd.kit.core.http.KitHttpClient
import java.nio.file.Files
import kotlinx.coroutines.test.runTest
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Before
import org.junit.Test

class ConfigRepositoryTest {
    private lateinit var server: MockWebServer

    @Before
    fun setUp() {
        server = MockWebServer().apply { start() }
    }

    @After
    fun tearDown() {
        server.shutdown()
    }

    @Test
    fun etag304KeepsCacheAndPinningBlocksRefresh() = runTest {
        val cacheDir = Files.createTempDirectory("kit-repo-test").toFile()
        try {
            val client = KitHttpClient(
                baseUrl = server.url("/").toString(),
                allowInsecureForTests = true,
            )
            val repo = ConfigRepository(
                cacheDir = cacheDir,
                cacheKey = "brand",
                path = ApiPaths.CONFIG_BRAND,
                bundledDefault = { BundledBrand.default },
                decode = { SdkConfigJson.decodeFromString(BrandConfig.serializer(), it) },
            )

            assertEquals("rudrapay-default", repo.current.key)

            val updatedJson = SdkConfigJson.encodeToString(
                BrandConfig.serializer(),
                BundledBrand.default.copy(key = "tenant-updated"),
            )
            server.enqueue(
                MockResponse()
                    .setResponseCode(200)
                    .setHeader("ETag", "\"v2\"")
                    .setBody(updatedJson),
            )
            repo.refresh(client)
            assertEquals("tenant-updated", repo.current.key)

            // 304 Not Modified sends If-None-Match and keeps v2
            server.enqueue(MockResponse().setResponseCode(304))
            repo.refresh(client)
            val req2 = server.takeRequest() // first request
            val req304 = server.takeRequest()
            assertEquals("\"v2\"", req304.getHeader("If-None-Match"))
            assertEquals("tenant-updated", repo.current.key)
            assertNotNullOrEmpty(req2.path)

            // Pinning prevents refresh from overwriting
            val pinnedJson = SdkConfigJson.encodeToString(
                BrandConfig.serializer(),
                BundledBrand.default.copy(key = "pinned-v3"),
            )
            server.enqueue(MockResponse().setResponseCode(200).setBody(pinnedJson))
            val pinnedState = repo.fetchAndPin(client, requiresAuth = false)
            assertTrue(pinnedState.isPinned)
            assertEquals("pinned-v3", repo.current.key)

            server.enqueue(
                MockResponse().setResponseCode(200).setBody(
                    SdkConfigJson.encodeToString(
                        BrandConfig.serializer(),
                        BundledBrand.default.copy(key = "should-not-apply"),
                    ),
                ),
            )
            repo.refresh(client)
            assertEquals("pinned-v3", repo.current.key)

            repo.unpin()
            assertFalse(repo.state.value.isPinned)
        } finally {
            cacheDir.deleteRecursively()
        }
    }

    @Test
    fun minSdkGateTriggersSdkUpdateRequired() = runTest {
        val repo = ConfigRepository(
            cacheDir = null,
            cacheKey = "gate",
            path = ApiPaths.CONFIG_BRAND,
            bundledDefault = { "2.0.0" },
            decode = { it },
            minSdkVersionOf = { it },
            currentSdkVersion = "1.5.0",
        )
        assertTrue(repo.state.value.updateRequired)
        try {
            repo.state.value.requireSupportedSdk()
            fail("Expected SdkUpdateRequired")
        } catch (e: KitError.SdkUpdateRequired) {
            assertEquals("SDK_UPDATE_REQUIRED", e.code)
            assertEquals("2.0.0", e.minSdkVersion)
        }
    }

    private fun assertNotNullOrEmpty(value: String?) {
        assertTrue(!value.isNullOrEmpty())
    }
}
