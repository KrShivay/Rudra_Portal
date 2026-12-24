package dev.rd.onboarding.config

import android.content.Context
import dev.rd.onboarding.BuildConfig
import dev.rd.onboarding.OnboardingLogEvent
import dev.rd.onboarding.OnboardingLogger
import dev.rd.onboarding.bff.BffClient
import dev.rd.onboarding.bff.BffException
import dev.rd.onboarding.bff.BffFailure
import dev.rd.onboarding.bff.ConditionalResponse
import dev.rd.onboarding.bff.bffJson
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerializationException

internal data class OnboardingConfigState(
    val version: Int,
    val config: OnboardingConfigDto,
    val updateRequired: Boolean,
    val isPinned: Boolean,
)

internal class ConfigRepository(
    private val cacheDir: File?,
    private val loadSeedJson: () -> String,
    private val logger: OnboardingLogger = OnboardingLogger.None,
    private val currentSdkVersion: String = BuildConfig.ONBOARDING_SDK_VERSION,
) {
    private val mutex = Mutex()
    private var cachedEtag: String? = null
    private var pinnedVersion: Boolean = false

    private val mutableState: MutableStateFlow<OnboardingConfigState>
    val state: StateFlow<OnboardingConfigState>

    init {
        val initial = loadInitial()
        mutableState = MutableStateFlow(initial)
        state = mutableState.asStateFlow()
    }

    val currentConfig: OnboardingConfigDto
        get() = state.value.config

    private fun loadInitial(): OnboardingConfigState {
        val disk = readDiskCache()
        if (disk != null) {
            cachedEtag = disk.second
            return toState(disk.first, isPinned = false)
        }
        val seed = parseOnboardingConfigResponse(loadSeedJson())
        return toState(seed, isPinned = false)
    }

    suspend fun refreshPublished(client: BffClient) {
        mutex.withLock {
            if (pinnedVersion) return
            val response = try {
                client.getConditional(CONFIG_PATH, ifNoneMatch = cachedEtag, authorized = false)
            } catch (_: BffException) {
                return
            }
            when (response) {
                ConditionalResponse.NotModified -> Unit
                is ConditionalResponse.Ok -> {
                    val parsed = try {
                        parseOnboardingConfigResponse(response.body)
                    } catch (_: Exception) {
                        logger.log(
                            OnboardingLogEvent(
                                method = "GET",
                                routeTemplate = "/$CONFIG_PATH",
                                status = 200,
                                ms = response.durationMs,
                                requestId = response.requestId,
                                failure = BffFailure.MALFORMED.name,
                            ),
                        )
                        return
                    }
                    if (!pinnedVersion) {
                        cachedEtag = response.etag
                        writeDiskCache(response.body, response.etag)
                        mutableState.value = toState(parsed, isPinned = false)
                    }
                }
            }
        }
    }

    suspend fun fetchAndPinForApplication(client: BffClient) {
        mutex.withLock {
            pinnedVersion = true
            val response = try {
                client.getConditional(CONFIG_PATH, ifNoneMatch = null, authorized = true)
            } catch (_: BffException) {
                mutableState.value = mutableState.value.copy(isPinned = true)
                return
            }
            if (response is ConditionalResponse.Ok) {
                val parsed = try {
                    parseOnboardingConfigResponse(response.body)
                } catch (_: Exception) {
                    logger.log(
                        OnboardingLogEvent(
                            method = "GET",
                            routeTemplate = "/$CONFIG_PATH",
                            status = 200,
                            ms = response.durationMs,
                            requestId = response.requestId,
                            failure = BffFailure.MALFORMED.name,
                        ),
                    )
                    mutableState.value = mutableState.value.copy(isPinned = true)
                    return
                }
                mutableState.value = toState(parsed, isPinned = true)
            } else {
                mutableState.value = mutableState.value.copy(isPinned = true)
            }
        }
    }

    fun clearSessionPin() {
        pinnedVersion = false
        val disk = readDiskCache()
        if (disk != null) {
            cachedEtag = disk.second
            mutableState.value = toState(disk.first, isPinned = false)
        } else {
            cachedEtag = null
            val seed = parseOnboardingConfigResponse(loadSeedJson())
            mutableState.value = toState(seed, isPinned = false)
        }
    }

    private fun toState(response: OnboardingConfigResponseDto, isPinned: Boolean): OnboardingConfigState =
        OnboardingConfigState(
            version = response.version,
            config = response.config,
            updateRequired = isSdkUpdateRequired(response.config.meta.minSdkVersion, currentSdkVersion),
            isPinned = isPinned,
        )

    private fun readDiskCache(): Pair<OnboardingConfigResponseDto, String?>? {
        val dir = cacheDir ?: return null
        val bodyFile = File(dir, CACHE_BODY_FILE)
        val etagFile = File(dir, CACHE_ETAG_FILE)
        if (!bodyFile.isFile) return null
        return runCatching {
            val body = bodyFile.readText(Charsets.UTF_8)
            val parsed = parseOnboardingConfigResponse(body)
            val etag = etagFile.takeIf { it.isFile }?.readText(Charsets.UTF_8)?.trim()?.takeIf(String::isNotEmpty)
            parsed to etag
        }.getOrNull()
    }

    private suspend fun writeDiskCache(body: String, etag: String?) {
        val dir = cacheDir ?: return
        withContext(Dispatchers.IO) {
            runCatching {
                if (!dir.isDirectory) dir.mkdirs()
                val tmpBody = File(dir, "$CACHE_BODY_FILE.tmp")
                tmpBody.writeText(body, Charsets.UTF_8)
                tmpBody.renameTo(File(dir, CACHE_BODY_FILE))
                val etagTarget = File(dir, CACHE_ETAG_FILE)
                if (etag.isNullOrBlank()) {
                    etagTarget.delete()
                } else {
                    val tmpEtag = File(dir, "$CACHE_ETAG_FILE.tmp")
                    tmpEtag.writeText(etag, Charsets.UTF_8)
                    tmpEtag.renameTo(etagTarget)
                }
            }
        }
    }

    companion object {
        const val CONFIG_PATH = "sdk/onboarding/v1/config"
        const val SEED_ASSET_NAME = "onboarding_config_seed.json"
        private const val CACHE_DIR_NAME = "rd-onboarding-config"
        private const val CACHE_BODY_FILE = "config.json"
        private const val CACHE_ETAG_FILE = "config.etag"

        fun create(
            context: Context,
            logger: OnboardingLogger = OnboardingLogger.None,
            currentSdkVersion: String = BuildConfig.ONBOARDING_SDK_VERSION,
        ): ConfigRepository {
            val dir = File(context.noBackupFilesDir, CACHE_DIR_NAME)
            val appContext = context.applicationContext
            return ConfigRepository(
                cacheDir = dir,
                loadSeedJson = {
                    appContext.assets.open(SEED_ASSET_NAME).bufferedReader(Charsets.UTF_8).use { it.readText() }
                },
                logger = logger,
                currentSdkVersion = currentSdkVersion,
            )
        }

        fun bundledOnly(
            loadSeedJson: () -> String,
            currentSdkVersion: String = BuildConfig.ONBOARDING_SDK_VERSION,
        ): ConfigRepository = ConfigRepository(
            cacheDir = null,
            loadSeedJson = loadSeedJson,
            logger = OnboardingLogger.None,
            currentSdkVersion = currentSdkVersion,
        )
    }
}

internal fun parseOnboardingConfigResponse(rawJson: String): OnboardingConfigResponseDto {
    val parsed = try {
        bffJson.decodeFromString(OnboardingConfigResponseDto.serializer(), rawJson)
    } catch (e: SerializationException) {
        throw IllegalArgumentException("Malformed onboarding config JSON", e)
    }
    require(parsed.version > 0) { "Config version must be positive" }
    val steps = parsed.config.steps
    require(steps.isNotEmpty()) { "Config steps must not be empty" }
    val seenSteps = HashSet<ConfigStepId>(steps.size)
    for (step in steps) {
        require(seenSteps.add(step.id)) { "Duplicate step id: ${step.id}" }
    }
    require(seenSteps.containsAll(ConfigStepId.entries)) { "Missing required step ids" }
    val fields = parsed.config.fields
    require(fields.keys.containsAll(OnboardingFieldKeys.ALL)) { "Missing required field keys" }
    for ((key, field) in fields) {
        if (!field.visible) require(!field.required) { "Hidden field $key cannot be required" }
        if (field.minLength != null && field.maxLength != null) {
            require(field.minLength <= field.maxLength) { "minLength > maxLength on $key" }
        }
        if (field.minAgeYears != null && field.maxAgeYears != null) {
            require(field.minAgeYears <= field.maxAgeYears) { "minAgeYears > maxAgeYears on $key" }
        }
        if (field.pattern != null) {
            runCatching { Regex(field.pattern) }.getOrElse {
                throw IllegalArgumentException("Invalid regex pattern on $key", it)
            }
        }
        if (field.options != null) {
            require(field.options.isNotEmpty()) { "Options must not be empty on $key" }
            val codes = HashSet<String>(field.options.size)
            for (opt in field.options) {
                require(codes.add(opt.code)) { "Duplicate option code ${opt.code} on $key" }
            }
        }
    }
    return parsed
}

internal fun isSdkUpdateRequired(minSdkVersion: String?, currentSdkVersion: String): Boolean {
    val min = parseSemver(minSdkVersion ?: return false) ?: return false
    val current = parseSemver(currentSdkVersion) ?: return false
    return compareSemver(min, current) > 0
}

private data class Semver(
    val major: Int,
    val minor: Int,
    val patch: Int,
    val preRelease: List<String>,
)

private fun parseSemver(raw: String): Semver? {
    val trimmed = raw.trim()
    val dashIdx = trimmed.indexOf('-')
    val core = if (dashIdx >= 0) trimmed.substring(0, dashIdx) else trimmed
    val pre = if (dashIdx >= 0) trimmed.substring(dashIdx + 1).split('.').filter { it.isNotEmpty() } else emptyList()
    val parts = core.split('.')
    if (parts.size !in 2..3) return null
    val major = parts[0].toIntOrNull() ?: return null
    val minor = parts[1].toIntOrNull() ?: return null
    val patch = if (parts.size == 3) (parts[2].toIntOrNull() ?: return null) else 0
    return Semver(major, minor, patch, pre)
}

private fun compareSemver(a: Semver, b: Semver): Int {
    if (a.major != b.major) return a.major.compareTo(b.major)
    if (a.minor != b.minor) return a.minor.compareTo(b.minor)
    if (a.patch != b.patch) return a.patch.compareTo(b.patch)
    if (a.preRelease.isEmpty() && b.preRelease.isEmpty()) return 0
    if (a.preRelease.isEmpty()) return 1
    if (b.preRelease.isEmpty()) return -1
    val count = minOf(a.preRelease.size, b.preRelease.size)
    for (i in 0 until count) {
        val ai = a.preRelease[i]
        val bi = b.preRelease[i]
        val an = ai.toIntOrNull()
        val bn = bi.toIntOrNull()
        val cmp = when {
            an != null && bn != null -> an.compareTo(bn)
            an != null -> -1
            bn != null -> 1
            else -> ai.compareTo(bi)
        }
        if (cmp != 0) return cmp
    }
    return a.preRelease.size.compareTo(b.preRelease.size)
}
