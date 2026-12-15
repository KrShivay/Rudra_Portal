package dev.rd.onboarding.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.rd.onboarding.R

internal object OnboardingBrandColors {
    val bandLight = Color(0xFF0E1430)
    val bandDark = Color(0xFF121831)
    val bandBorderDark = Color(0xFF242B47)
}

private val lightColors = lightColorScheme(
    primary = Color(0xFF2742D6),
    onPrimary = Color(0xFFFFFFFF),
    primaryContainer = Color(0xFFEEF1FD),
    onPrimaryContainer = Color(0xFF1E34B0),
    secondary = Color(0xFFBA5100),
    onSecondary = Color(0xFFFFFFFF),
    secondaryContainer = Color(0xFFFCF0E7),
    onSecondaryContainer = Color(0xFF865834),
    background = Color(0xFFF5F6F8),
    onBackground = Color(0xFF0F172A),
    surface = Color(0xFFFFFFFF),
    onSurface = Color(0xFF0F172A),
    surfaceVariant = Color(0xFFF8F9FB),
    onSurfaceVariant = Color(0xFF475467),
    outline = Color(0xFFD3D7DE),
    outlineVariant = Color(0xFFE6E8EC),
    error = Color(0xFFB42318),
    onError = Color(0xFFFFFFFF),
    errorContainer = Color(0xFFFEF3F2),
    onErrorContainer = Color(0xFF7A1710),
)

private val darkColors = darkColorScheme(
    primary = Color(0xFF4C63F0),
    onPrimary = Color(0xFFFFFFFF),
    primaryContainer = Color(0xFF1D2442),
    onPrimaryContainer = Color(0xFFF1F3F6),
    secondary = Color(0xFFEAB68F),
    onSecondary = Color(0xFF0A0C10),
    secondaryContainer = Color(0xFF34445D),
    onSecondaryContainer = Color(0xFFF1F3F6),
    background = Color(0xFF0A0C10),
    onBackground = Color(0xFFF1F3F6),
    surface = Color(0xFF111419),
    onSurface = Color(0xFFF1F3F6),
    surfaceVariant = Color(0xFF161A21),
    onSurfaceVariant = Color(0xFFB3BBC7),
    outline = Color(0xFF2F3644),
    outlineVariant = Color(0xFF222833),
    error = Color(0xFFF97066),
    onError = Color(0xFF0A0C10),
    errorContainer = Color(0xFF2C1618),
    onErrorContainer = Color(0xFFF97066),
)

private val bodyFamily = FontFamily(
    Font(R.font.rd_nunito_regular, FontWeight.Normal),
    Font(R.font.rd_nunito_semibold, FontWeight.SemiBold),
    Font(R.font.rd_nunito_bold, FontWeight.Bold),
)

private val portalTypography = Typography(
    headlineMedium = TextStyle(fontFamily = FontFamily.SansSerif, fontWeight = FontWeight.Bold, fontSize = 30.sp, lineHeight = 37.5.sp),
    titleLarge = TextStyle(fontFamily = FontFamily.SansSerif, fontWeight = FontWeight.SemiBold, fontSize = 20.sp, lineHeight = 25.sp),
    bodyLarge = TextStyle(fontFamily = bodyFamily, fontSize = 16.sp, lineHeight = 24.sp),
    bodyMedium = TextStyle(fontFamily = bodyFamily, fontSize = 14.sp, lineHeight = 21.sp),
    bodySmall = TextStyle(fontFamily = bodyFamily, fontSize = 12.sp, lineHeight = 18.sp),
    labelLarge = TextStyle(fontFamily = bodyFamily, fontWeight = FontWeight.Bold, fontSize = 14.sp, lineHeight = 21.sp),
    labelMedium = TextStyle(fontFamily = bodyFamily, fontWeight = FontWeight.SemiBold, fontSize = 12.sp, lineHeight = 18.sp),
    labelSmall = TextStyle(fontFamily = bodyFamily, fontWeight = FontWeight.SemiBold, fontSize = 10.sp, lineHeight = 15.sp),
)

private val portalShapes = Shapes(
    extraSmall = RoundedCornerShape(4.dp),
    small = RoundedCornerShape(6.dp),
    medium = RoundedCornerShape(8.dp),
    large = RoundedCornerShape(12.dp),
    extraLarge = RoundedCornerShape(16.dp),
)

@Composable
internal fun OnboardingTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = if (isSystemInDarkTheme()) darkColors else lightColors,
        typography = portalTypography,
        shapes = portalShapes,
        content = content,
    )
}
