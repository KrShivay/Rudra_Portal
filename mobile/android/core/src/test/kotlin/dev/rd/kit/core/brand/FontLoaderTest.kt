package dev.rd.kit.core.brand

import androidx.compose.ui.text.font.FontFamily
import dev.rd.kit.core.config.CustomFont
import dev.rd.kit.core.config.CustomFontFile
import dev.rd.kit.core.config.FontConfig
import dev.rd.kit.core.config.FontPreset
import dev.rd.kit.core.config.FontStyle
import dev.rd.kit.core.http.KitLogEvent
import dev.rd.kit.ui.theme.KitInterFontFamily
import java.nio.file.Files
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class FontLoaderTest {

    @Test
    fun presetInterUsesBundledAndSystemUsesDefault() = runTest {
        val loader = FontLoader(cacheDir = null, downloader = { ByteArray(0) })
        assertEquals(KitInterFontFamily, loader.load(FontConfig.Preset(FontPreset.INTER)))
        assertEquals(FontFamily.Default, loader.load(FontConfig.Preset(FontPreset.SYSTEM)))
    }

    @Test
    fun sha256MismatchFallsBackToSystemWithoutLoggingQueryStrings() = runTest {
        val cacheDir = Files.createTempDirectory("kit-font-test").toFile()
        try {
            val logs = mutableListOf<KitLogEvent>()
            val loader = FontLoader(
                cacheDir = cacheDir,
                downloader = { "not-a-valid-font-hash".toByteArray() },
                logger = { logs.add(it) },
            )
            val expectedHash = "0".repeat(64)
            val result = loader.load(
                FontConfig.Custom(
                    CustomFont(
                        family = "CustomBrand",
                        files = listOf(
                            CustomFontFile(
                                weight = 400,
                                style = FontStyle.NORMAL,
                                url = "https://cdn.example/fonts/brand.ttf?token=SECRET_QUERY_TOKEN",
                                sha256 = expectedHash,
                            ),
                        ),
                    ),
                ),
            )
            assertEquals(FontFamily.Default, result)
            assertEquals(1, logs.size)
            assertEquals("FONT_SHA256_MISMATCH", logs.single().failureCode)
            assertFalse(logs.single().routeTemplate.contains("SECRET_QUERY_TOKEN"))
            assertTrue(logs.single().routeTemplate.contains("?<redacted>"))
        } finally {
            cacheDir.deleteRecursively()
        }
    }

    @Test
    fun nonHttpsFontUrlFallsBackToSystem() = runTest {
        val logs = mutableListOf<KitLogEvent>()
        val loader = FontLoader(
            cacheDir = null,
            downloader = { ByteArray(0) },
            logger = { logs.add(it) },
        )
        val result = loader.load(
            FontConfig.Custom(
                CustomFont(
                    family = "CustomBrand",
                    files = listOf(
                        CustomFontFile(
                            weight = 400,
                            style = FontStyle.NORMAL,
                            url = "http://cdn.example/fonts/brand.ttf",
                            sha256 = "a".repeat(64),
                        ),
                    ),
                ),
            ),
        )
        assertEquals(FontFamily.Default, result)
        assertEquals("FONT_INSECURE_URL", logs.single().failureCode)
    }
}
