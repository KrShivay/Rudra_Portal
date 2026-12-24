package dev.rd.kit.core.repo

import dev.rd.kit.core.KIT_SDK_VERSION

import dev.rd.kit.core.KitError
import dev.rd.kit.core.config.BrandConfig
import dev.rd.kit.core.config.BrandLocales
import dev.rd.kit.core.config.BrandRadii
import dev.rd.kit.core.config.BrandTypography
import dev.rd.kit.core.config.FontConfig
import dev.rd.kit.core.config.FontPreset
import dev.rd.kit.core.config.TextRef
import dev.rd.kit.core.http.ConditionalResponse
import dev.rd.kit.core.http.KitHttpClient
import dev.rd.kit.core.http.KitLogEvent
import dev.rd.kit.core.http.KitLogger
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

data class ConfigState<T>(
    val value: T,
    val fromCache: Boolean,
    val isPinned: Boolean,
    val updateRequired: Boolean,
    val minSdkVersion: String? = null,
) {
    fun requireSupportedSdk() {
        if (updateRequired && minSdkVersion != null) {
            throw KitError.SdkUpdateRequired(minSdkVersion)
        }
    }
}

/**
 * Generalised config repository: bundled default -> disk cache with ETag -> network refresh.
 * Supports pinning for the lifetime of a journey run and `minSdkVersion` gating.
 */
class ConfigRepository<T>(
    private val cacheDir: File?,
    private val cacheKey: String,
    private val path: String,
    private val bundledDefault: () -> T,
    private val decode: (String) -> T,
    private val minSdkVersionOf: (T) -> String? = { null },
    private val currentSdkVersion: String = KIT_SDK_VERSION,
    private val logger: KitLogger = KitLogger.None,
) {
    private val mutex = Mutex()
    private var cachedEtag: String? = null
    private var pinned: Boolean = false

    private val mutableState: MutableStateFlow<ConfigState<T>>
    val state: StateFlow<ConfigState<T>>

    init {
        val initial = loadInitial()
        mutableState = MutableStateFlow(initial)
        state = mutableState.asStateFlow()
    }

    val current: T get() = state.value.value

    private fun loadInitial(): ConfigState<T> {
        val disk = readDiskCache()
        if (disk != null) {
            val (decoded, etag) = disk
            cachedEtag = etag
            return toState(decoded, fromCache = true, isPinned = false)
        }
        return toState(bundledDefault(), fromCache = false, isPinned = false)
    }

    suspend fun refresh(
        client: KitHttpClient,
        requiresAuth: Boolean = false,
    ): ConfigState<T> = mutex.withLock {
        if (pinned) return@withLock mutableState.value
        val response = try {
            client.getConditional(path, ifNoneMatch = cachedEtag, requiresAuth = requiresAuth)
        } catch (_: KitError) {
            return@withLock mutableState.value
        }
        when (response) {
            ConditionalResponse.NotModified -> mutableState.value
            is ConditionalResponse.Ok -> {
                val parsed = try {
                    decode(response.body)
                } catch (_: Exception) {
                    logger.log(
                        KitLogEvent(
                            method = "GET",
                            routeTemplate = path,
                            status = 200,
                            durationMs = response.durationMs,
                            requestId = response.requestId,
                            failureCode = "MALFORMED_CONFIG",
                        ),
                    )
                    return@withLock mutableState.value
                }
                if (!pinned) {
                    cachedEtag = response.etag
                    writeDiskCache(response.body, response.etag)
                    mutableState.value = toState(parsed, fromCache = false, isPinned = false)
                }
                mutableState.value
            }
        }
    }

    suspend fun fetchAndPin(
        client: KitHttpClient,
        requiresAuth: Boolean = true,
    ): ConfigState<T> = mutex.withLock {
        pinned = true
        val response = try {
            client.getConditional(path, ifNoneMatch = null, requiresAuth = requiresAuth)
        } catch (_: KitError) {
            val updated = mutableState.value.copy(isPinned = true)
            mutableState.value = updated
            return@withLock updated
        }
        if (response is ConditionalResponse.Ok) {
            val parsed = try {
                decode(response.body)
            } catch (_: Exception) {
                logger.log(
                    KitLogEvent(
                        method = "GET",
                        routeTemplate = path,
                        status = 200,
                        durationMs = response.durationMs,
                        requestId = response.requestId,
                        failureCode = "MALFORMED_CONFIG",
                    ),
                )
                val updated = mutableState.value.copy(isPinned = true)
                mutableState.value = updated
                return@withLock updated
            }
            cachedEtag = response.etag
            writeDiskCache(response.body, response.etag)
            val updated = toState(parsed, fromCache = false, isPinned = true)
            mutableState.value = updated
            return@withLock updated
        }
        val updated = mutableState.value.copy(isPinned = true)
        mutableState.value = updated
        updated
    }

    suspend fun unpin() = mutex.withLock {
        pinned = false
        mutableState.value = mutableState.value.copy(isPinned = false)
    }

    private fun toState(value: T, fromCache: Boolean, isPinned: Boolean): ConfigState<T> {
        val minVer = minSdkVersionOf(value)
        return ConfigState(
            value = value,
            fromCache = fromCache,
            isPinned = isPinned,
            updateRequired = isSdkUpdateRequired(minVer, currentSdkVersion),
            minSdkVersion = minVer,
        )
    }

    private fun readDiskCache(): Pair<T, String?>? {
        val dir = cacheDir ?: return null
        val jsonFile = File(dir, "$cacheKey.json")
        if (!jsonFile.isFile) return null
        return runCatching {
            val body = jsonFile.readText(Charsets.UTF_8)
            val etagFile = File(dir, "$cacheKey.etag")
            val etag = if (etagFile.isFile) etagFile.readText(Charsets.UTF_8).trim().takeIf { it.isNotEmpty() } else null
            decode(body) to etag
        }.getOrNull()
    }

    private suspend fun writeDiskCache(body: String, etag: String?) {
        val dir = cacheDir ?: return
        withContext(Dispatchers.IO) {
            runCatching {
                dir.mkdirs()
                File(dir, "$cacheKey.json").writeText(body, Charsets.UTF_8)
                val etagFile = File(dir, "$cacheKey.etag")
                if (!etag.isNullOrBlank()) {
                    etagFile.writeText(etag, Charsets.UTF_8)
                } else if (etagFile.exists()) {
                    etagFile.delete()
                }
            }
        }
    }

    companion object {
        internal fun isSdkUpdateRequired(minSdkVersion: String?, currentSdkVersion: String): Boolean {
            if (minSdkVersion.isNullOrBlank()) return false
            val minParts = parseSemver(minSdkVersion) ?: return false
            val curParts = parseSemver(currentSdkVersion) ?: return false
            for (i in 0..2) {
                if (curParts[i] < minParts[i]) return true
                if (curParts[i] > minParts[i]) return false
            }
            return false
        }

        private fun parseSemver(version: String): IntArray? {
            val clean = version.trim().substringBefore('-').substringBefore('+')
            val parts = clean.split('.')
            if (parts.isEmpty() || parts.size > 3) return null
            val nums = IntArray(3)
            for (i in parts.indices) {
                nums[i] = parts[i].toIntOrNull() ?: return null
            }
            return nums
        }
    }
}

/**
 * Bundled default brand: Graphite & Emerald + Inter.
 */
object BundledBrand {
    val default: BrandConfig = BrandConfig(
        key = "rudrapay-default",
        palette = "graphite-emerald",
        appName = TextRef(key = "brand.rudrapay.appName", en = "RudraPay Field"),
        logoUrl = "",
        radii = BrandRadii(xs = 4.0, sm = 6.0, md = 8.0, lg = 12.0, xl = 16.0, pill = 999.0),
        typography = BrandTypography(
            font = FontConfig.Preset(FontPreset.INTER),
            pageTitle = 24.0,
            sectionTitle = 16.0,
            body = 14.0,
            small = 13.0,
            caption = 12.0,
        ),
        locales = BrandLocales(default = "en", enabled = listOf("en", "hi")),
    )
}
