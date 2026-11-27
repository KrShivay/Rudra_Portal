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

private val lightColors = lightColorScheme(
    primary = Color(0xFF335299),
    onPrimary = Color(0xFFFFFFFF),
    primaryContainer = Color(0xFFE0E7F7),
    onPrimaryContainer = Color(0xFF17398A),
    secondary = Color(0xFFBA5100),
    onSecondary = Color(0xFFFFFFFF),
    secondaryContainer = Color(0xFFFCF0E7),
    onSecondaryContainer = Color(0xFF865834),
    background = Color(0xFFF4F6FB),
    onBackground = Color(0xFF40444F),
    surface = Color(0xFFFFFFFF),
    onSurface = Color(0xFF40444F),
    surfaceVariant = Color(0xFFF5F5F5),
    onSurfaceVariant = Color(0xFF555555),
    outline = Color(0xFF7A8599),
    outlineVariant = Color(0xFFE0E0E0),
    error = Color(0xFFD32F2F),
    onError = Color(0xFFFFFFFF),
    errorContainer = Color(0xFFFFEAEA),
    onErrorContainer = Color(0xFF333333),
)

private val darkColors = darkColorScheme(
    primary = Color(0xFFACC5FF),
    onPrimary = Color(0xFF101827),
    primaryContainer = Color(0xFF273A61),
    onPrimaryContainer = Color(0xFFF2F5FC),
    secondary = Color(0xFFEAB68F),
    onSecondary = Color(0xFF101827),
    secondaryContainer = Color(0xFF34445D),
    onSecondaryContainer = Color(0xFFF2F5FC),
    background = Color(0xFF101827),
    onBackground = Color(0xFFF2F5FC),
    surface = Color(0xFF182335),
    onSurface = Color(0xFFF2F5FC),
    surfaceVariant = Color(0xFF273A61),
    onSurfaceVariant = Color(0xFFB7C3D8),
    outline = Color(0xFF8494B1),
    outlineVariant = Color(0xFF34445D),
    error = Color(0xFFFFB4B0),
    onError = Color(0xFF101827),
    errorContainer = Color(0xFF34445D),
    onErrorContainer = Color(0xFFFFB4B0),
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
