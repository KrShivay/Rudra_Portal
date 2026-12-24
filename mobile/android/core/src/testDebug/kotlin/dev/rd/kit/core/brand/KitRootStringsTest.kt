package dev.rd.kit.core.brand

import android.os.Looper
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.unit.LayoutDirection
import dev.rd.kit.core.FieldKit
import dev.rd.kit.core.KitConfig
import dev.rd.kit.core.i18n.KitStrings
import dev.rd.kit.core.i18n.MessagePack
import dev.rd.kit.ui.components.KitUiStringSet
import dev.rd.kit.ui.components.LocalKitStrings
import dev.rd.kit.ui.theme.KitAppearance
import dev.rd.kit.ui.theme.KitBrand
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class KitRootStringsTest {

    @Before
    fun setUp() = FieldKit.resetForTests()

    @After
    fun tearDown() = FieldKit.resetForTests()

    @Test
    fun providesKitLabelsForTheCurrentLocaleAndFollowsSetLocale() {
        FieldKit.init(RuntimeEnvironment.getApplication(), KitConfig(baseUrl = "https://bff.example.invalid"))
        FieldKit.strings.registerPack(
            MessagePack(
                namespace = KitStrings.NAMESPACE_CHROME,
                locale = "hi",
                messages = mapOf("sdk.chrome.show" to "दिखाएँ", "sdk.chrome.closeSheet" to "शीट बंद करें"),
            ),
        )
        var seen: KitUiStringSet? = null
        val activity = Robolectric.buildActivity(ComponentActivity::class.java).setup().get()
        activity.setContent { KitRoot { seen = LocalKitStrings.current } }
        idle()
        assertEquals(KitUiStringSet(), seen)

        FieldKit.strings.setLocale("hi")
        idle()
        assertEquals("दिखाएँ", seen?.show)
        assertEquals("शीट बंद करें", seen?.closeSheet)
        // A key the pack lacks falls back to English.
        assertEquals("Hide", seen?.hide)

        FieldKit.strings.setLocale("en")
        idle()
        assertEquals("Show", seen?.show)
    }

    @Test
    fun keepsTheHostLabelsWhenFieldKitIsNotInitialized() {
        val host = KitUiStringSet(show = "Host show")
        var seen: KitUiStringSet? = null
        val activity = Robolectric.buildActivity(ComponentActivity::class.java).setup().get()
        activity.setContent {
            CompositionLocalProvider(LocalKitStrings provides host) {
                KitRoot(
                    brand = KitBrand.Default,
                    appearance = KitAppearance.entries.first(),
                    layoutDirection = LayoutDirection.Ltr,
                ) { seen = LocalKitStrings.current }
            }
        }
        idle()
        assertEquals(host, seen)
    }

    private fun idle() = shadowOf(Looper.getMainLooper()).idle()
}
