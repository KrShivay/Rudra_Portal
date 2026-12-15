package dev.rd.kit.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.github.takahirom.roborazzi.captureRoboImage
import dev.rd.kit.ui.gallery.KitGalleryPage
import dev.rd.kit.ui.gallery.KitGalleryPageContent
import dev.rd.kit.ui.theme.KitAppearance
import dev.rd.kit.ui.theme.KitBrand
import dev.rd.kit.ui.theme.KitChrome
import dev.rd.kit.ui.theme.KitNavigationChrome
import dev.rd.kit.ui.theme.KitPalette
import dev.rd.kit.ui.theme.KitSurfaceChrome
import dev.rd.kit.ui.theme.KitTheme
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w411dp-h915dp-xxhdpi")
class KitGalleryScreenshotTest {

    @get:Rule
    val rule = createComposeRule()

    private data class MatrixCase(
        val page: KitGalleryPage,
        val palette: KitPalette,
        val dark: Boolean,
        val rtl: Boolean,
        val fontScale: Float,
        val chrome: KitChrome = KitChrome(),
        val suffix: String = "",
    ) {
        val fileName: String
            get() = buildString {
                append(page.name.lowercase())
                append("_")
                append(palette.name.lowercase())
                append("_")
                append(if (dark) "dark" else "light")
                append("_")
                append(if (rtl) "rtl" else "ltr")
                append("_f")
                append(if (fontScale >= 2.0f) "2" else "1")
                if (suffix.isNotEmpty()) {
                    append("_")
                    append(suffix)
                }
            }
    }

    private fun runMatrix(cases: List<MatrixCase>) {
        var current by mutableStateOf(cases.first())
        rule.setContent {
            val appearance = if (current.dark) KitAppearance.Dark else KitAppearance.Light
            val dir = if (current.rtl) LayoutDirection.Rtl else LayoutDirection.Ltr
            val baseDensity = LocalDensity.current
            CompositionLocalProvider(
                LocalLayoutDirection provides dir,
                LocalDensity provides Density(baseDensity.density, current.fontScale),
            ) {
                KitTheme(
                    brand = KitBrand.from(current.palette, chrome = current.chrome),
                    appearance = appearance,
                ) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(KitTheme.colors.background)
                            .padding(4.dp),
                    ) {
                        KitGalleryPageContent(
                            page = current.page,
                            selectedAppearance = appearance,
                            onSelectAppearance = {},
                            onShowToast = {},
                        )
                    }
                }
            }
        }

        for (case in cases) {
            rule.runOnUiThread { current = case }
            rule.waitForIdle()
            rule.onRoot().captureRoboImage("src/test/screenshots/${case.fileName}.png")
        }
    }

    @Test
    fun galleryMatrixFullPages() {
        val fullMatrixPages = listOf(
            KitGalleryPage.Buttons,
            KitGalleryPage.Inputs,
        )
        val cases = buildList {
            for (page in fullMatrixPages) {
                for (palette in KitPalette.entries) {
                    for (dark in listOf(false, true)) {
                        for (rtl in listOf(false, true)) {
                            for (fontScale in listOf(1.0f, 2.0f)) {
                                add(MatrixCase(page, palette, dark, rtl, fontScale))
                            }
                        }
                    }
                }
            }
        }
        runMatrix(cases)
    }

    @Test
    @Config(sdk = [35], qualifiers = "w411dp-h2000dp-xxhdpi")
    fun galleryMatrixBrandPage() {
        val cases = buildList {
            for (palette in KitPalette.entries) {
                for (dark in listOf(false, true)) {
                    for (rtl in listOf(false, true)) {
                        for (fontScale in listOf(1.0f, 2.0f)) {
                            add(MatrixCase(KitGalleryPage.Brand, palette, dark, rtl, fontScale))
                        }
                    }
                }
            }
        }
        runMatrix(cases)
    }

    @Test
    fun galleryLightDarkRemainingPages() {
        val remainingPages = listOf(
            KitGalleryPage.Selection,
            KitGalleryPage.Feedback,
            KitGalleryPage.Structure,
            KitGalleryPage.Theme,
        )
        val cases = buildList {
            for (page in remainingPages) {
                for (palette in KitPalette.entries) {
                    for (dark in listOf(false, true)) {
                        add(MatrixCase(page, palette, dark, rtl = false, fontScale = 1.0f))
                    }
                }
            }
        }
        runMatrix(cases)
    }

    @Test
    fun galleryChromeTintedBrandSamplePages() {
        val samplePages = listOf(
            KitGalleryPage.Structure,
            KitGalleryPage.Selection,
        )
        val tintedBrand = KitChrome(
            surfaces = KitSurfaceChrome.Tinted,
            navigation = KitNavigationChrome.Brand,
        )
        val cases = buildList {
            for (page in samplePages) {
                for (palette in listOf(KitPalette.EmeraldGreen, KitPalette.PetrolTeal)) {
                    for (dark in listOf(false, true)) {
                        add(
                            MatrixCase(
                                page = page,
                                palette = palette,
                                dark = dark,
                                rtl = false,
                                fontScale = 1.0f,
                                chrome = tintedBrand,
                                suffix = "tinted_brand",
                            ),
                        )
                    }
                }
            }
        }
        runMatrix(cases)
    }

    @Test
    @Config(sdk = [35], qualifiers = "w411dp-h2000dp-xxhdpi")
    fun galleryChromeTintedBrandBrandPage() {
        val tintedBrand = KitChrome(
            surfaces = KitSurfaceChrome.Tinted,
            navigation = KitNavigationChrome.Brand,
        )
        val cases = buildList {
            for (palette in listOf(KitPalette.EmeraldGreen, KitPalette.PetrolTeal)) {
                for (dark in listOf(false, true)) {
                    add(
                        MatrixCase(
                            page = KitGalleryPage.Brand,
                            palette = palette,
                            dark = dark,
                            rtl = false,
                            fontScale = 1.0f,
                            chrome = tintedBrand,
                            suffix = "tinted_brand",
                        ),
                    )
                }
            }
        }
        runMatrix(cases)
    }
}
