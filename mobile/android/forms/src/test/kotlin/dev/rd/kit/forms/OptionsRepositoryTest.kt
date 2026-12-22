package dev.rd.kit.forms

import dev.rd.kit.core.config.DynamicOptions
import dev.rd.kit.core.config.FieldOptions
import dev.rd.kit.core.config.StaticOption
import dev.rd.kit.core.config.TextRef
import dev.rd.kit.core.http.KitHttpClient
import java.nio.file.Files
import kotlinx.coroutines.test.runTest
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

class OptionsRepositoryTest {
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
    fun staticOptionsFilterByQuery() = runTest {
        val repo = OptionsRepository()
        val res = repo.load(
            FieldOptions.Static(
                listOf(
                    StaticOption("k", TextRef("o1", "Kirana Store")),
                    StaticOption("p", TextRef("o2", "Pharmacy")),
                ),
            ),
            query = "kir",
        )
        assertTrue(res is OptionsState.Ready)
        val items = (res as OptionsState.Ready).items
        assertEquals(1, items.size)
        assertEquals("k", items.first().value)
    }

    @Test
    fun dynamicOptionsCacheToDiskAndFallbackOffline() = runTest {
        val dir = Files.createTempDirectory("forms-opt-cache").toFile()
        try {
            server.enqueue(
                MockResponse().setResponseCode(200).setBody(
                    """{"items":[{"value":"kirana","label":{"key":"opt.k","en":"Kirana"}}]}""",
                ),
            )
            val client = KitHttpClient.forLocalhostTest(
                baseUrl = server.url("/").toString(),
                authProvider = { mapOf("Authorization" to "Bearer t") },
            )
            val repo = OptionsRepository(cacheDir = dir, httpClient = client)
            val dyn = FieldOptions.Dynamic(DynamicOptions(source = "business_type"))

            val onlineRes = repo.load(dyn) as OptionsState.Ready
            assertEquals(1, onlineRes.items.size)
            assertEquals("kirana", onlineRes.items.first().value)

            // New repo instance pointing to same cacheDir, offline (500/shutdown)
            server.shutdown()
            val offlineRepo = OptionsRepository(cacheDir = dir, httpClient = client)
            val cachedRes = offlineRepo.load(dyn) as OptionsState.Ready
            assertTrue(cachedRes.fromCache)
            assertEquals("kirana", cachedRes.items.first().value)
        } finally {
            dir.deleteRecursively()
        }
    }
}
