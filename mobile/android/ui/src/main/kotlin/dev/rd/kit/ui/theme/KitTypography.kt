package dev.rd.kit.ui.theme

import androidx.compose.material3.Typography
import androidx.compose.runtime.Immutable
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import dev.rd.kit.ui.R
import dev.rd.kit.ui.tokens.KitTokens

val KitInterFontFamily: FontFamily = FontFamily(
    Font(R.font.rd_inter_regular, FontWeight.Normal),
    Font(R.font.rd_inter_medium, FontWeight.Medium),
    Font(R.font.rd_inter_semibold, FontWeight.SemiBold),
    Font(R.font.rd_inter_bold, FontWeight.Bold),
)

@Immutable
data class KitTypeScale(
    val pageTitle: TextStyle,
    val sectionTitle: TextStyle,
    val body: TextStyle,
    val bodyMedium: TextStyle,
    val small: TextStyle,
    val caption: TextStyle,
    val numeric: TextStyle,
    val button: TextStyle,
) {
    fun toMaterialTypography(fontFamily: FontFamily): Typography = Typography(
        headlineMedium = pageTitle.copy(fontFamily = fontFamily),
        titleLarge = sectionTitle.copy(
            fontFamily = fontFamily,
            fontSize = KitTokens.Type.sizeXl,
            lineHeight = 26.sp,
        ),
        titleMedium = sectionTitle.copy(fontFamily = fontFamily),
        titleSmall = bodyMedium.copy(fontFamily = fontFamily, fontWeight = FontWeight.SemiBold),
        bodyLarge = body.copy(fontFamily = fontFamily, fontSize = KitTokens.Type.sizeMd, lineHeight = 24.sp),
        bodyMedium = body.copy(fontFamily = fontFamily),
        bodySmall = caption.copy(fontFamily = fontFamily),
        labelLarge = button.copy(fontFamily = fontFamily),
        labelMedium = small.copy(fontFamily = fontFamily, fontWeight = FontWeight.Medium),
        labelSmall = caption.copy(fontFamily = fontFamily, fontWeight = FontWeight.Medium),
    )

    companion object {
        fun fromFontFamily(fontFamily: FontFamily = KitInterFontFamily): KitTypeScale = KitTypeScale(
            pageTitle = TextStyle(
                fontFamily = fontFamily,
                fontWeight = FontWeight.SemiBold,
                fontSize = KitTokens.Type.pageTitle,
                lineHeight = 30.sp,
                letterSpacing = (-0.25).sp,
                fontFeatureSettings = "\"cv11\"",
            ),
            sectionTitle = TextStyle(
                fontFamily = fontFamily,
                fontWeight = FontWeight.SemiBold,
                fontSize = KitTokens.Type.sectionTitle,
                lineHeight = 22.sp,
                letterSpacing = (-0.15).sp,
                fontFeatureSettings = "\"cv11\"",
            ),
            body = TextStyle(
                fontFamily = fontFamily,
                fontWeight = FontWeight.Normal,
                fontSize = KitTokens.Type.body,
                lineHeight = 20.sp,
                fontFeatureSettings = "\"cv11\"",
            ),
            bodyMedium = TextStyle(
                fontFamily = fontFamily,
                fontWeight = FontWeight.Medium,
                fontSize = KitTokens.Type.body,
                lineHeight = 20.sp,
                fontFeatureSettings = "\"cv11\"",
            ),
            small = TextStyle(
                fontFamily = fontFamily,
                fontWeight = FontWeight.Normal,
                fontSize = KitTokens.Type.small,
                lineHeight = 18.sp,
                fontFeatureSettings = "\"cv11\"",
            ),
            caption = TextStyle(
                fontFamily = fontFamily,
                fontWeight = FontWeight.Normal,
                fontSize = KitTokens.Type.caption,
                lineHeight = 16.sp,
                fontFeatureSettings = "\"cv11\"",
            ),
            numeric = TextStyle(
                fontFamily = fontFamily,
                fontWeight = FontWeight.SemiBold,
                fontSize = KitTokens.Type.numeric,
                lineHeight = 36.sp,
                letterSpacing = (-0.6).sp,
                fontFeatureSettings = "\"tnum\", \"cv11\"",
            ),
            button = TextStyle(
                fontFamily = fontFamily,
                fontWeight = FontWeight.Medium,
                fontSize = KitTokens.Type.body,
                lineHeight = 20.sp,
                fontFeatureSettings = "\"cv11\"",
            ),
        )
    }
}
