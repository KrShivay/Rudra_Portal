package com.application.rdagent

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.application.rdagent.common.legal.LegalBrand
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonSize
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitSegmentedTabs
import dev.rd.kit.ui.theme.KitTheme
import java.time.Instant
import java.time.ZoneId

internal fun istTimeGreeting(
    nowEpochMs: Long = System.currentTimeMillis(),
    strings: AppMessageSet = AppStrings.en,
): String {
    val hour = Instant.ofEpochMilli(nowEpochMs).atZone(ZoneId.of("Asia/Kolkata")).hour
    return when {
        hour < 12 -> strings.unlockGreetingMorning
        hour < 17 -> strings.unlockGreetingAfternoon
        else -> strings.unlockGreetingEvening
    }
}

/**
 * Tenant brand logo slot (DR5, AU2).
 * Accepts [logoUrl] from brand config; falls back to the bundled concept-2 mark
 * (`R.drawable.ic_launcher_foreground`) since no remote image loader dependency is bundled.
 */
@Composable
fun BrandLogo(
    logoUrl: String? = null,
    size: Dp = 44.dp,
    contentDescription: String? = rememberAppStrings().appDescriptor,
    modifier: Modifier = Modifier,
) {
    val colors = KitTheme.colors
    Surface(
        modifier = modifier
            .size(size)
            .semantics {
                if (!contentDescription.isNullOrBlank()) {
                    this.contentDescription = contentDescription
                }
            }
            .testTag("brand-logo"),
        shape = KitTheme.shapes.tile,
        color = colors.surface,
    ) {
        Box(contentAlignment = Alignment.Center, modifier = Modifier.fillMaxSize()) {
            Image(
                painter = painterResource(R.drawable.ic_launcher_foreground),
                contentDescription = contentDescription,
                contentScale = ContentScale.Fit,
                modifier = Modifier.fillMaxSize(0.92f),
            )
        }
    }
}

@Composable
private fun BrandedHeroCanvas(modifier: Modifier = Modifier) {
    val colors = KitTheme.colors
    val ringColor = colors.navigationActiveText.copy(alpha = 0.08f)
    val accentRing = colors.primary.copy(alpha = 0.16f)
    Canvas(modifier = modifier) {
        drawCircle(
            color = accentRing,
            radius = size.minDimension * 0.65f,
            center = Offset(size.width * 0.92f, size.height * 0.15f),
        )
        drawCircle(
            color = ringColor,
            radius = size.minDimension * 0.45f,
            center = Offset(size.width * 0.12f, size.height * 0.85f),
        )
    }
}

@Composable
fun AgentSplashScreen(
    descriptor: String,
    logoUrl: String? = null,
    modifier: Modifier = Modifier,
) {
    val colors = KitTheme.colors
    val spacing = KitTheme.spacing
    val strings = rememberAppStrings()
    val heroGradient = Brush.verticalGradient(
        colors = listOf(
            colors.navigation,
            colors.navigation,
            colors.primary.copy(alpha = 0.85f),
        ),
    )
    Box(
        modifier = modifier
            .fillMaxSize()
            .background(heroGradient)
            .statusBarsPadding()
            .navigationBarsPadding()
            .padding(spacing.xl)
            .testTag("agent-splash"),
    ) {
        BrandedHeroCanvas(modifier = Modifier.fillMaxSize())
        Column(
            modifier = Modifier.align(Alignment.Center),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(spacing.md),
        ) {
            BrandLogo(logoUrl = logoUrl, size = 84.dp, contentDescription = descriptor)
            Text(
                text = descriptor,
                style = KitTheme.type.pageTitle,
                color = colors.navigationActiveText,
                textAlign = TextAlign.Center,
            )
            Text(
                text = strings.brandTagline,
                style = KitTheme.type.body,
                color = colors.navigationText,
                textAlign = TextAlign.Center,
            )
        }
        Text(
            text = strings.trustStrip,
            style = KitTheme.type.caption,
            color = colors.navigationText,
            textAlign = TextAlign.Center,
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .testTag("splash-trust-strip"),
        )
    }
}

@Composable
internal fun PreAuthHeroHeader(
    title: String,
    subtitle: String,
    logoUrl: String?,
    onBack: (() -> Unit)? = null,
    markWrapper: @Composable (@Composable () -> Unit) -> Unit = { content -> content() },
    trailingBadge: (@Composable () -> Unit)? = null,
    agentChip: (@Composable () -> Unit)? = null,
    extraContent: (@Composable ColumnScope.() -> Unit)? = null,
) {
    val colors = KitTheme.colors
    val spacing = KitTheme.spacing
    val strings = rememberAppStrings()
    val headerBrush = Brush.verticalGradient(
        colors = listOf(
            colors.navigation,
            colors.navigation.copy(alpha = 0.94f),
        ),
    )

    Box(
        modifier = Modifier
            .fillMaxWidth()
            .background(headerBrush),
    ) {
        BrandedHeroCanvas(modifier = Modifier.matchParentSize())
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .statusBarsPadding()
                .padding(horizontal = spacing.lg, vertical = spacing.md),
            verticalArrangement = Arrangement.spacedBy(spacing.xs),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(spacing.sm),
            ) {
                if (onBack != null) {
                    IconButton(
                        onClick = onBack,
                        modifier = Modifier.size(36.dp).testTag("auth-hero-back"),
                    ) {
                        Icon(
                            imageVector = Icons.AutoMirrored.Filled.ArrowBack,
                            contentDescription = strings.backLabel,
                            tint = colors.navigationActiveText,
                        )
                    }
                }
                markWrapper {
                    BrandLogo(logoUrl = logoUrl, size = 44.dp)
                }
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = strings.appDescriptor,
                        style = KitTheme.type.bodyMedium,
                        color = colors.navigationActiveText,
                    )
                    Text(
                        text = strings.brandTagline,
                        style = KitTheme.type.caption,
                        color = colors.navigationText,
                    )
                }
                if (trailingBadge != null) {
                    trailingBadge()
                }
            }
            if (agentChip != null) {
                agentChip()
            }
            Text(
                text = title,
                style = KitTheme.type.pageTitle,
                color = colors.navigationActiveText,
                modifier = Modifier.semantics { heading() },
            )
            Text(
                text = subtitle,
                style = KitTheme.type.body,
                color = colors.navigationText,
            )
            if (extraContent != null) {
                extraContent()
            }
        }
    }
}

@Composable
internal fun AgentGreetingBadge(
    greeting: String,
    agentCode: String?,
    maskedMobile: String,
    modifier: Modifier = Modifier,
) {
    val colors = KitTheme.colors
    val spacing = KitTheme.spacing
    val strings = rememberAppStrings()
    val identity = listOfNotNull(
        agentCode?.takeIf { it.isNotBlank() }?.let { "Agent $it" },
        maskedMobile.takeIf { it.isNotBlank() },
    ).joinToString(" · ")
    val initials = agentCode?.takeLast(2)?.takeIf { it.isNotBlank() } ?: "AG"

    Surface(
        shape = KitTheme.shapes.pill,
        color = colors.surface.copy(alpha = 0.14f),
        modifier = modifier.testTag("unlock-greeting-badge"),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = spacing.sm, vertical = spacing.xs),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(spacing.xs),
        ) {
            Surface(
                shape = CircleShape,
                color = colors.primary,
                modifier = Modifier.size(24.dp),
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Text(
                        text = initials,
                        style = KitTheme.type.caption,
                        color = colors.onPrimary,
                    )
                }
            }
            Text(
                text = if (identity.isNotBlank()) "$greeting · $identity" else greeting,
                style = KitTheme.type.caption,
                color = colors.navigationActiveText,
            )
        }
    }
}

/** Set by the signed-out screens; where it is set the footer offers the language switch and helpline. */
internal val LocalPreAuthLanguage = staticCompositionLocalOf<((String) -> Unit)?> { null }

@Composable
private fun PreAuthHelp(onSelectLanguage: (String) -> Unit) {
    val context = LocalContext.current
    val strings = rememberAppStrings()
    val selected = if (LocalConfiguration.current.locales[0]?.language == "hi") "hi" else "en"
    // The tenant's published support number, or the bundled one until it has loaded.
    val phone = LegalBrand.phone
    KitSegmentedTabs(
        tabs = listOf("en", "hi"),
        selected = selected,
        onSelect = onSelectLanguage,
        tabLabel = { if (it == "hi") strings.drawerLanguageHi else strings.drawerLanguageEn },
        modifier = Modifier.widthIn(max = 240.dp).testTag("auth-language-tabs"),
        tabTestTag = { "auth-language-$it" },
    )
    KitButton(
        label = strings.helpline.format(phone),
        onClick = {
            // Opens the dialler with the number filled in; needs no call permission.
            runCatching { context.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:$phone"))) }
        },
        variant = KitButtonVariant.Text,
        size = KitButtonSize.Sm,
        modifier = Modifier.testTag("auth-helpline"),
    )
}

@Composable
internal fun AuthTrustFooter(
    appVersionLabel: String,
    modifier: Modifier = Modifier,
) {
    val colors = KitTheme.colors
    val spacing = KitTheme.spacing
    val strings = rememberAppStrings()
    Column(
        modifier = modifier
            .fillMaxWidth()
            .padding(top = spacing.xs, bottom = spacing.sm)
            .testTag("auth-trust-footer"),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(spacing.xxs),
    ) {
        LocalPreAuthLanguage.current?.let { PreAuthHelp(it) }
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(spacing.xxs),
        ) {
            Icon(
                imageVector = Icons.Default.Lock,
                contentDescription = null,
                tint = colors.textSecondary,
                modifier = Modifier.size(14.dp),
            )
            Text(
                text = strings.trustStrip,
                style = KitTheme.type.caption,
                color = colors.textSecondary,
                textAlign = TextAlign.Center,
            )
        }
        val footerLine = listOfNotNull(
            appVersionLabel.takeIf { it.isNotBlank() },
            strings.supportContactFooter,
        ).joinToString(" · ")
        if (footerLine.isNotBlank()) {
            Text(
                text = footerLine,
                style = KitTheme.type.caption,
                color = colors.textSecondary,
                textAlign = TextAlign.Center,
            )
        }
    }
}
