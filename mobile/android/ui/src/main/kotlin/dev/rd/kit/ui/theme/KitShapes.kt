package dev.rd.kit.ui.theme

import androidx.compose.foundation.shape.CornerBasedShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Shapes
import androidx.compose.runtime.Immutable
import androidx.compose.ui.unit.Dp
import dev.rd.kit.ui.tokens.KitTokens

@Immutable
data class KitShapes(
    val extraSmall: CornerBasedShape = RoundedCornerShape(KitTokens.Radius.xs),
    val small: CornerBasedShape = RoundedCornerShape(KitTokens.Radius.sm),
    val medium: CornerBasedShape = RoundedCornerShape(KitTokens.Radius.control),
    val large: CornerBasedShape = RoundedCornerShape(KitTokens.Radius.card),
    val extraLarge: CornerBasedShape = RoundedCornerShape(KitTokens.Radius.xl),
    val card: CornerBasedShape = RoundedCornerShape(KitTokens.Radius.card),
    val control: CornerBasedShape = RoundedCornerShape(KitTokens.Radius.control),
    val input: CornerBasedShape = RoundedCornerShape(KitTokens.Radius.input),
    val tile: CornerBasedShape = RoundedCornerShape(KitTokens.Radius.tile),
    val pill: CornerBasedShape = RoundedCornerShape(KitTokens.Radius.pill),
) {
    fun toMaterialShapes(): Shapes = Shapes(
        extraSmall = extraSmall,
        small = small,
        medium = medium,
        large = large,
        extraLarge = extraLarge,
    )

    companion object {
        val Default: KitShapes = KitShapes()
    }
}

@Immutable
data class KitSpacing(
    val xxs: Dp = KitTokens.Space.s0_5,
    val xs: Dp = KitTokens.Space.s1,
    val sm: Dp = KitTokens.Space.s2,
    val md: Dp = KitTokens.Space.s3,
    val lg: Dp = KitTokens.Space.s4,
    val xl: Dp = KitTokens.Space.s6,
    val xxl: Dp = KitTokens.Space.s8,
    val xxxl: Dp = KitTokens.Space.s12,
    val section: Dp = KitTokens.Space.s5,
) {
    companion object {
        val Default: KitSpacing = KitSpacing()
    }
}
