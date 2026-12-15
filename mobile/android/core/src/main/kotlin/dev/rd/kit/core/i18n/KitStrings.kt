package dev.rd.kit.core.i18n

import androidx.compose.ui.unit.LayoutDirection
import dev.rd.kit.core.config.BrandLocales
import dev.rd.kit.core.config.SdkConfigJson
import dev.rd.kit.core.config.TextRef
import dev.rd.kit.core.http.ApiPaths
import dev.rd.kit.core.http.ConditionalResponse
import dev.rd.kit.core.http.KitHttpClient
import dev.rd.kit.core.repo.BundledBrand
import java.io.File
import java.util.concurrent.ConcurrentHashMap
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer

@Serializable
data class LocaleDescriptor(
    val tag: String,
    val englishName: String,
    val nativeName: String,
    val script: String = "Latn",
    val direction: String = "ltr",
    val fallbackChain: List<String> = emptyList(),
    val status: String = "enabled",
)

@Serializable
data class MessagePack(
    val namespace: String,
    val locale: String,
    val version: Int = 1,
    val messages: Map<String, String>,
)

object BundledChromeStrings {
    val en: Map<String, String> = mapOf(
        "sdk.chrome.continue" to "Continue",
        "sdk.chrome.back" to "Back",
        "sdk.chrome.cancel" to "Cancel",
        "sdk.chrome.close" to "Close",
        "sdk.chrome.retry" to "Try again",
        "sdk.chrome.copy" to "Copy",
        "sdk.chrome.copied" to "Copied",
        "sdk.chrome.loading" to "Loading...",
        "sdk.chrome.typeInEnglish" to "Type in English",
        "sdk.chrome.permission.allow" to "Continue",
        "sdk.chrome.permission.openSettings" to "Open settings",
        "sdk.chrome.permission.deniedTitle" to "Permission required",
        "sdk.chrome.permission.deniedBody" to "Please allow the requested permission to continue.",
        "sdk.chrome.permission.permanentlyDeniedBody" to "Permission was permanently denied. Enable it in app settings and return here.",
        "sdk.chrome.outcome.successTitle" to "Completed",
        "sdk.chrome.outcome.pendingTitle" to "Pending",
        "sdk.chrome.outcome.failedTitle" to "Request failed",
        "sdk.chrome.outcome.reversedTitle" to "Reversed",
    )

    val defaultLocales: List<LocaleDescriptor> = listOf(
        LocaleDescriptor(tag = "en", englishName = "English", nativeName = "English", script = "Latn", direction = "ltr"),
        LocaleDescriptor(tag = "hi", englishName = "Hindi", nativeName = "हिन्दी", script = "Deva", direction = "ltr", fallbackChain = listOf("en")),
    )
}

/**
 * Runtime language pack manager:
 * - Fetches enabled locales and namespace packs with ETag + disk cache
 * - Enforces tenant brand's `locales.enabled` and `locales.default`
 * - Resolves keys via requested locale -> fallbackChain -> English pack -> TextRef.en
 * - Formats ICU MessageFormat / PluralRules (API 24+)
 * - Switches language and layout direction at runtime without restarting the activity
 */
class KitStrings(
    private val cacheDir: File?,
    initialBrandLocales: BrandLocales = BundledBrand.default.locales,
) {
    private val mutex = Mutex()
    private val packs = ConcurrentHashMap<String, ConcurrentHashMap<String, Map<String, String>>>()
    private val etags = ConcurrentHashMap<String, String>()

    @Volatile
    private var brandLocales: BrandLocales = initialBrandLocales

    private val allKnownLocales = MutableStateFlow(loadCachedLocales() ?: BundledChromeStrings.defaultLocales)
    private val mutableEnabledLocales = MutableStateFlow(filterEnabled(allKnownLocales.value, initialBrandLocales))
    val enabledLocales: StateFlow<List<LocaleDescriptor>> = mutableEnabledLocales.asStateFlow()

    private val mutableCurrentLocale = MutableStateFlow(resolveDefaultLocale(initialBrandLocales))
    val currentLocale: StateFlow<String> = mutableCurrentLocale.asStateFlow()

    private val mutableLayoutDirection = MutableStateFlow(directionFor(mutableCurrentLocale.value))
    val layoutDirection: StateFlow<LayoutDirection> = mutableLayoutDirection.asStateFlow()

    init {
        packs.getOrPut(NAMESPACE_CHROME) { ConcurrentHashMap() }["en"] = BundledChromeStrings.en
        loadCachedPacksFromDisk()
    }

    fun updateBrandLocales(locales: BrandLocales) {
        brandLocales = locales
        val filtered = filterEnabled(allKnownLocales.value, locales)
        mutableEnabledLocales.value = filtered
        val current = mutableCurrentLocale.value
        val allowedTags = locales.enabled.ifEmpty { listOf(locales.default) }
        if (current !in allowedTags) {
            val next = resolveDefaultLocale(locales)
            mutableCurrentLocale.value = next
            mutableLayoutDirection.value = directionFor(next)
        }
    }

    fun setLocale(localeTag: String): Boolean {
        val allowed = brandLocales.enabled.ifEmpty { listOf(brandLocales.default) }
        if (localeTag !in allowed) return false
        mutableCurrentLocale.value = localeTag
        mutableLayoutDirection.value = directionFor(localeTag)
        return true
    }

    suspend fun switchLocale(
        localeTag: String,
        client: KitHttpClient?,
        namespaces: List<String> = listOf(NAMESPACE_CHROME),
    ): Boolean {
        if (!setLocale(localeTag)) return false
        if (client != null) {
            val chain = listOf(localeTag) + (descriptorFor(localeTag)?.fallbackChain ?: emptyList())
            for (ns in namespaces) {
                for (tag in chain.distinct()) {
                    loadPack(client, ns, tag)
                }
            }
        }
        return true
    }

    fun registerPack(pack: MessagePack) {
        val nsMap = packs.getOrPut(pack.namespace) { ConcurrentHashMap() }
        nsMap[pack.locale] = pack.messages
    }

    fun registerLocales(locales: List<LocaleDescriptor>) {
        allKnownLocales.value = locales
        mutableEnabledLocales.value = filterEnabled(locales, brandLocales)
        mutableLayoutDirection.value = directionFor(mutableCurrentLocale.value)
    }

    suspend fun refreshLocales(client: KitHttpClient, brandLocales: BrandLocales = this.brandLocales) {
        mutex.withLock {
            this.brandLocales = brandLocales
            val cacheKey = "locales"
            val response = runCatching {
                client.getConditional(ApiPaths.I18N_LOCALES, ifNoneMatch = etags[cacheKey], requiresAuth = false)
            }.getOrNull() ?: return

            if (response is ConditionalResponse.Ok) {
                val decoded = runCatching {
                    SdkConfigJson.decodeFromString(ListSerializer(LocaleDescriptor.serializer()), response.body)
                }.getOrNull() ?: return
                response.etag?.let { etags[cacheKey] = it }
                writeDiskFile(cacheKey, response.body, response.etag)
                allKnownLocales.value = decoded
                mutableEnabledLocales.value = filterEnabled(decoded, brandLocales)
                mutableLayoutDirection.value = directionFor(mutableCurrentLocale.value)
            }
        }
    }

    suspend fun loadPack(client: KitHttpClient, namespace: String, locale: String) {
        mutex.withLock {
            val cacheKey = "pack_${namespace}_$locale"
            val path = ApiPaths.i18nPack(locale, namespace)
            val response = runCatching {
                client.getConditional(path, ifNoneMatch = etags[cacheKey], requiresAuth = false)
            }.getOrNull() ?: return

            if (response is ConditionalResponse.Ok) {
                val decoded = runCatching {
                    SdkConfigJson.decodeFromString(MessagePack.serializer(), response.body)
                }.getOrNull() ?: return
                response.etag?.let { etags[cacheKey] = it }
                writeDiskFile(cacheKey, response.body, response.etag)
                registerPack(decoded)
            }
        }
    }

    fun resolve(ref: TextRef, args: Map<String, Any> = emptyMap(), namespace: String = NAMESPACE_JOURNEYS): String =
        resolve(key = ref.key, defaultEn = ref.en, args = args, namespace = namespace)

    fun resolve(
        key: String,
        defaultEn: String = key,
        args: Map<String, Any> = emptyMap(),
        namespace: String = NAMESPACE_CHROME,
    ): String {
        val locale = mutableCurrentLocale.value
        val descriptor = descriptorFor(locale)
        val nsMap = packs[namespace]
        val candidates = buildList {
            add(locale)
            descriptor?.fallbackChain?.forEach { add(it) }
            add("en")
        }.distinct()

        val rawPattern: String = candidates.firstNotNullOfOrNull { tag -> nsMap?.get(tag)?.get(key) }
            ?: (if (namespace == NAMESPACE_CHROME) BundledChromeStrings.en[key] else null)
            ?: defaultEn

        return KitMessageFormat.format(rawPattern, args, locale)
    }

    private fun descriptorFor(tag: String): LocaleDescriptor? =
        allKnownLocales.value.firstOrNull { it.tag == tag }

    private fun directionFor(tag: String): LayoutDirection {
        val desc = descriptorFor(tag)
        if (desc != null) {
            return if (desc.direction.equals("rtl", ignoreCase = true)) LayoutDirection.Rtl else LayoutDirection.Ltr
        }
        return if (tag.startsWith("ur", ignoreCase = true) || tag.startsWith("ar", ignoreCase = true)) {
            LayoutDirection.Rtl
        } else {
            LayoutDirection.Ltr
        }
    }

    private fun filterEnabled(all: List<LocaleDescriptor>, brand: BrandLocales): List<LocaleDescriptor> {
        val allowed = brand.enabled.toSet()
        val matched = all.filter { it.tag in allowed && it.status == "enabled" }
        return if (matched.isNotEmpty()) {
            matched
        } else {
            allowed.map { tag ->
                all.firstOrNull { it.tag == tag }
                    ?: LocaleDescriptor(tag = tag, englishName = tag.uppercase(), nativeName = tag)
            }
        }
    }

    private fun resolveDefaultLocale(brand: BrandLocales): String {
        val enabled = brand.enabled
        return when {
            brand.default.isNotBlank() && (enabled.isEmpty() || brand.default in enabled) -> brand.default
            enabled.isNotEmpty() -> enabled.first()
            else -> "en"
        }
    }

    private fun loadCachedLocales(): List<LocaleDescriptor>? {
        val dir = cacheDir ?: return null
        val file = File(dir, "locales.json")
        if (!file.isFile) return null
        return runCatching {
            val etagFile = File(dir, "locales.etag")
            if (etagFile.isFile) {
                etagFile.readText(Charsets.UTF_8).trim().takeIf { it.isNotEmpty() }?.let { etags["locales"] = it }
            }
            SdkConfigJson.decodeFromString(ListSerializer(LocaleDescriptor.serializer()), file.readText(Charsets.UTF_8))
        }.getOrNull()
    }

    private fun loadCachedPacksFromDisk() {
        val dir = cacheDir ?: return
        if (!dir.isDirectory) return
        dir.listFiles()?.filter { it.isFile && it.name.startsWith("pack_") && it.name.endsWith(".json") }?.forEach { file ->
            runCatching {
                val pack = SdkConfigJson.decodeFromString(MessagePack.serializer(), file.readText(Charsets.UTF_8))
                registerPack(pack)
                val key = file.name.removeSuffix(".json")
                val etagFile = File(dir, "$key.etag")
                if (etagFile.isFile) {
                    etagFile.readText(Charsets.UTF_8).trim().takeIf { it.isNotEmpty() }?.let { etags[key] = it }
                }
            }
        }
    }

    private suspend fun writeDiskFile(key: String, body: String, etag: String?) {
        val dir = cacheDir ?: return
        withContext(Dispatchers.IO) {
            runCatching {
                dir.mkdirs()
                File(dir, "$key.json").writeText(body, Charsets.UTF_8)
                val etagFile = File(dir, "$key.etag")
                if (!etag.isNullOrBlank()) {
                    etagFile.writeText(etag, Charsets.UTF_8)
                }
            }
        }
    }

    companion object {
        const val NAMESPACE_CHROME = "sdk.chrome"
        const val NAMESPACE_JOURNEYS = "sdk.journeys"
        const val NAMESPACE_MESSAGES = "sdk.messages"
    }
}
