package dev.rd.kit.core.brand

import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle as ComposeFontStyle
import androidx.compose.ui.text.font.FontWeight
import dev.rd.kit.core.config.CustomFont
import dev.rd.kit.core.config.CustomFontFile
import dev.rd.kit.core.config.FontConfig
import dev.rd.kit.core.config.FontPreset
import dev.rd.kit.core.config.FontStyle
import dev.rd.kit.core.http.KitHttpClient
import dev.rd.kit.core.http.KitLogEvent
import dev.rd.kit.core.http.KitLogger
import dev.rd.kit.core.http.redactUrlForLog
import dev.rd.kit.ui.theme.KitInterFontFamily
import java.io.File
import java.security.MessageDigest
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

fun interface FontDownloader {
    suspend fun download(url: String): ByteArray
}

/**
 * Loads preset and custom tenant fonts over HTTPS with SHA-256 verification and disk caching.
 * Any failure (non-HTTPS, network error, SHA-256 mismatch, invalid font) falls back to System
 * (`FontFamily.Default`) and logs a redacted reason without URL query strings.
 */
class FontLoader internal constructor(
    private val cacheDir: File?,
    private val downloader: FontDownloader,
    private val logger: KitLogger = KitLogger.None,
    private val allowInsecureForTests: Boolean = false,
) {
    constructor(
        cacheDir: File?,
        httpClient: KitHttpClient,
        logger: KitLogger = KitLogger.None,
    ) : this(
        cacheDir = cacheDir,
        downloader = FontDownloader { url -> httpClient.downloadBytes(url, enforceOriginAllowlist = false) },
        logger = logger,
        allowInsecureForTests = false,
    )

    suspend fun load(config: FontConfig): FontFamily = when (config) {
        is FontConfig.Preset -> when (config.preset) {
            FontPreset.INTER -> KitInterFontFamily
            FontPreset.SYSTEM -> FontFamily.Default
            FontPreset.IBM_PLEX_SANS, FontPreset.NOTO_SANS -> {
                // Only Inter is bundled in :ui; other presets fall back to System unless delivered as CustomFont.
                FontFamily.Default
            }
        }
        is FontConfig.Custom -> loadCustom(config.custom)
    }

    private suspend fun loadCustom(custom: CustomFont): FontFamily {
        if (custom.files.isEmpty()) {
            logFallback("FONT_EMPTY_FILES", "none")
            return FontFamily.Default
        }
        val fonts = mutableListOf<Font>()
        for (fileSpec in custom.files) {
            val loaded = loadSingleFile(fileSpec) ?: return FontFamily.Default
            fonts.add(loaded)
        }
        return runCatching { FontFamily(fonts) }.getOrElse { error ->
            logFallback("FONT_BUILD_FAILED", error.javaClass.simpleName)
            FontFamily.Default
        }
    }

    private suspend fun loadSingleFile(spec: CustomFontFile): Font? {
        val safeUrl = redactUrlForLog(spec.url)
        val isHttps = spec.url.startsWith("https://", ignoreCase = true)
        if (!isHttps && !allowInsecureForTests) {
            logFallback("FONT_INSECURE_URL", safeUrl)
            return null
        }

        val expectedHash = spec.sha256.trim().lowercase()
        if (!SHA256_HEX.matches(expectedHash)) {
            logFallback("FONT_INVALID_SHA256", safeUrl)
            return null
        }

        val cachedFile = cacheDir?.let { File(it, "$expectedHash.ttf") }
        if (cachedFile != null && cachedFile.isFile) {
            val cachedBytes = withContext(Dispatchers.IO) { runCatching { cachedFile.readBytes() }.getOrNull() }
            if (cachedBytes != null && sha256Hex(cachedBytes) == expectedHash) {
                return buildFont(cachedFile, spec)
            }
            cachedFile.delete()
        }

        val bytes = try {
            downloader.download(spec.url)
        } catch (_: Exception) {
            logFallback("FONT_DOWNLOAD_FAILED", safeUrl)
            return null
        }

        val actualHash = sha256Hex(bytes)
        if (actualHash != expectedHash) {
            logFallback("FONT_SHA256_MISMATCH", safeUrl)
            return null
        }

        val targetFile = withContext(Dispatchers.IO) {
            runCatching {
                val dir = cacheDir ?: return@runCatching null
                dir.mkdirs()
                val out = File(dir, "$expectedHash.ttf")
                out.writeBytes(bytes)
                out
            }.getOrNull()
        }
        if (targetFile == null) {
            logFallback("FONT_CACHE_WRITE_FAILED", safeUrl)
            return null
        }

        return buildFont(targetFile, spec)
    }

    private fun buildFont(file: File, spec: CustomFontFile): Font {
        val weight = FontWeight(spec.weight.coerceIn(100, 1000))
        val style = when (spec.style) {
            FontStyle.NORMAL -> ComposeFontStyle.Normal
            FontStyle.ITALIC -> ComposeFontStyle.Italic
        }
        return Font(file = file, weight = weight, style = style)
    }

    private fun logFallback(code: String, redactedUrl: String) {
        logger.log(
            KitLogEvent(
                method = "FONT",
                routeTemplate = redactedUrl,
                status = 0,
                durationMs = 0,
                requestId = "",
                failureCode = code,
            ),
        )
    }

    companion object {
        private val SHA256_HEX = Regex("^[0-9a-f]{64}$")

        fun sha256Hex(bytes: ByteArray): String {
            val digest = MessageDigest.getInstance("SHA-256").digest(bytes)
            return digest.joinToString("") { "%02x".format(it) }
        }
    }
}
