package dev.rd.kit.core.brand

import dev.rd.kit.core.KIT_SDK_VERSION

import androidx.compose.ui.text.font.FontFamily
import dev.rd.kit.core.config.BrandConfig
import dev.rd.kit.core.config.BrandResolver
import dev.rd.kit.core.config.ChromeNavigation
import dev.rd.kit.core.config.ChromeSurfaces
import dev.rd.kit.core.config.SdkConfigJson
import dev.rd.kit.core.http.ApiPaths
import dev.rd.kit.core.http.KitHttpClient
import dev.rd.kit.core.http.KitLogger
import dev.rd.kit.core.repo.BundledBrand
import dev.rd.kit.core.repo.ConfigRepository
import dev.rd.kit.ui.theme.KitBrand
import dev.rd.kit.ui.theme.KitChrome
import dev.rd.kit.ui.theme.KitInterFontFamily
import dev.rd.kit.ui.theme.KitNavigationChrome
import dev.rd.kit.ui.theme.KitPalette
import dev.rd.kit.ui.theme.KitSurfaceChrome
import dev.rd.kit.ui.theme.KitTypeScale
import java.io.File
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * Resolves the tenant brand with precedence:
 * 1. Host override ([brandOverride])
 * 2. Published brand from `/sdk/config/v1/brand` (disk-cached with ETag)
 * 3. Bundled default (Graphite & Emerald + Inter)
 */
class BrandProvider(
    cacheDir: File?,
    private val brandOverride: BrandConfig? = null,
    private val fontLoader: FontLoader,
    currentSdkVersion: String = KIT_SDK_VERSION,
    logger: KitLogger = KitLogger.None,
) {
    private val repo = ConfigRepository(
        cacheDir = cacheDir,
        cacheKey = "brand",
        path = ApiPaths.CONFIG_BRAND,
        bundledDefault = { BundledBrand.default },
        decode = { json -> SdkConfigJson.decodeFromString(BrandConfig.serializer(), json) },
        currentSdkVersion = currentSdkVersion,
        logger = logger,
    )

    private val mutableBrandConfig = MutableStateFlow(effectiveConfig())
    val brandConfig: StateFlow<BrandConfig> = mutableBrandConfig.asStateFlow()

    private val mutableKitBrand = MutableStateFlow(toKitBrand(effectiveConfig(), KitInterFontFamily))
    val kitBrand: StateFlow<KitBrand> = mutableKitBrand.asStateFlow()

    private fun effectiveConfig(): BrandConfig = brandOverride ?: repo.current

    suspend fun refresh(client: KitHttpClient): BrandConfig {
        if (brandOverride == null) {
            repo.refresh(client, requiresAuth = false)
        }
        val config = effectiveConfig()
        mutableBrandConfig.value = config
        val font = fontLoader.load(config.typography.font)
        mutableKitBrand.value = toKitBrand(config, font)
        return config
    }

    suspend fun resolveFonts() {
        val config = effectiveConfig()
        mutableBrandConfig.value = config
        val font = fontLoader.load(config.typography.font)
        mutableKitBrand.value = toKitBrand(config, font)
    }

    companion object {
        fun toKitBrand(config: BrandConfig, fontFamily: FontFamily): KitBrand {
            val light = BrandResolver.resolveBrandColors(config, dark = false)
            val dark = BrandResolver.resolveBrandColors(config, dark = true)
            val palette = when (config.palette) {
                "emerald-green" -> KitPalette.EmeraldGreen
                "petrol-teal" -> KitPalette.PetrolTeal
                else -> KitPalette.GraphiteEmerald
            }
            val chrome = KitChrome(
                surfaces = when (config.chrome.surfaces) {
                    ChromeSurfaces.NEUTRAL -> KitSurfaceChrome.Neutral
                    ChromeSurfaces.TINTED -> KitSurfaceChrome.Tinted
                },
                navigation = when (config.chrome.navigation) {
                    ChromeNavigation.NEUTRAL -> KitNavigationChrome.Neutral
                    ChromeNavigation.BRAND -> KitNavigationChrome.Brand
                },
            )
            return KitBrand(
                light = light,
                dark = dark,
                fontFamily = fontFamily,
                typeScale = KitTypeScale.fromFontFamily(fontFamily),
                appName = config.appName.en,
                palette = palette,
                chrome = chrome,
            )
        }
    }
}
