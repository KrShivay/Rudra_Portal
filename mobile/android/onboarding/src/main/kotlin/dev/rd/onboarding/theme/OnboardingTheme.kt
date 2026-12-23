package dev.rd.onboarding.theme

import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import dev.rd.kit.core.FieldKit
import dev.rd.kit.core.brand.KitRoot
import dev.rd.kit.ui.theme.KitBrand
import dev.rd.kit.ui.theme.KitTheme

internal object OnboardingBrandColors {
    val bandLight = Color(0xFF0E1430)
    val bandDark = Color(0xFF121831)
    val bandBorderDark = Color(0xFF242B47)
}

@Composable
internal fun OnboardingTheme(content: @Composable () -> Unit) {
    if (FieldKit.isInitialized) {
        KitRoot(content = content)
    } else {
        KitTheme(brand = KitBrand.Default, content = content)
    }
}
