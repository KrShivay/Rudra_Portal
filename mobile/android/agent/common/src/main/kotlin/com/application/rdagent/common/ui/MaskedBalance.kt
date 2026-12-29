package com.application.rdagent.common.ui

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.path
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.SessionState
import com.application.rdagent.common.WalletBalance
import com.application.rdagent.common.api.generated.AppGetWalletResponse
import com.application.rdagent.common.api.generated.AppRoutes
import com.application.rdagent.common.net.call
import dev.rd.kit.ui.theme.KitTheme
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch

/**
 * Holds reveal state for masked balances: masked by default, automatically re-masks
 * after [autoRemaskMillis], on screen dispose, or when [sessionLocked] becomes true.
 */
@Composable
fun rememberBalanceRevealState(
    sessionLocked: Boolean = false,
    autoRemaskMillis: Long = 30_000L,
): MutableState<Boolean> {
    val revealed = remember { mutableStateOf(false) }

    LaunchedEffect(sessionLocked) {
        if (sessionLocked) {
            revealed.value = false
        }
    }

    LaunchedEffect(revealed.value, autoRemaskMillis) {
        if (revealed.value && autoRemaskMillis > 0L) {
            delay(autoRemaskMillis)
            revealed.value = false
        }
    }

    DisposableEffect(Unit) {
        onDispose {
            revealed.value = false
        }
    }

    return revealed
}

/**
 * Displays wallet balance masked by default (`₹ ••••`) with show/hide eye toggle
 * and refresh button. Automatically re-masks after [autoRemaskMillis], on screen
 * dispose, or when [sessionLocked] becomes true. Never puts the balance amount in
 * logs or accessibility labels while masked.
 */
@Composable
fun MaskedBalance(
    amountPaise: Long?,
    onRefresh: (() -> Unit)?,
    refreshing: Boolean = false,
    loading: Boolean = false,
    sessionLocked: Boolean = false,
    label: String? = null,
    heldPaise: Long? = null,
    textStyle: TextStyle = KitTheme.type.bodyMedium,
    autoRemaskMillis: Long = 30_000L,
    modifier: Modifier = Modifier,
    revealState: MutableState<Boolean> = rememberBalanceRevealState(
        sessionLocked = sessionLocked,
        autoRemaskMillis = autoRemaskMillis,
    ),
) {
    val colors = KitTheme.colors
    val strings = rememberAgentStrings()
    var revealed by revealState

    val displayText = if (!revealed) {
        AgentStrings.balanceMask
    } else if (loading && amountPaise == null) {
        strings.balanceLoading
    } else {
        amountPaise?.let(::formatRupees) ?: AgentStrings.balanceUnavailable
    }

    val spinAngle = if (refreshing) {
        val transition = rememberInfiniteTransition(label = "balance-refresh-spin")
        val angle by transition.animateFloat(
            initialValue = 0f,
            targetValue = 360f,
            animationSpec = infiniteRepeatable(
                animation = tween(durationMillis = 800, easing = LinearEasing),
                repeatMode = RepeatMode.Restart,
            ),
            label = "balance-refresh-angle",
        )
        angle
    } else {
        0f
    }

    Column(
        modifier = modifier,
        verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xxs),
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs),
        ) {
            if (!label.isNullOrBlank()) {
                Text(
                    text = "$label ",
                    style = KitTheme.type.small,
                    color = colors.textSecondary,
                )
            }
            Text(
                text = displayText,
                style = textStyle,
                color = colors.textPrimary,
                modifier = Modifier
                    .weight(1f, fill = false)
                    .testTag("masked-balance-value"),
            )
            IconButton(
                onClick = { revealed = !revealed },
                modifier = Modifier
                    .size(48.dp)
                    .testTag("masked-balance-toggle"),
            ) {
                Icon(
                    imageVector = if (revealed) EyeOffIcon else EyeOpenIcon,
                    contentDescription = if (revealed) strings.hideBalance else strings.showBalance,
                    tint = colors.textSecondary,
                    modifier = Modifier.size(18.dp),
                )
            }
            if (onRefresh != null) {
                IconButton(
                    onClick = onRefresh,
                    enabled = !refreshing,
                    modifier = Modifier
                        .size(48.dp)
                        .testTag("masked-balance-refresh"),
                ) {
                    Icon(
                        imageVector = Icons.Filled.Refresh,
                        contentDescription = strings.refreshBalance,
                        tint = colors.textSecondary,
                        modifier = Modifier
                            .size(18.dp)
                            .rotate(spinAngle),
                    )
                }
            }
        }
        if (revealed && heldPaise != null && heldPaise > 0L) {
            Text(
                text = "${strings.heldBalancePrefix} ${formatRupees(heldPaise)}",
                style = KitTheme.type.caption,
                color = colors.textSecondary,
                modifier = Modifier.testTag("masked-balance-held"),
            )
        }
    }
}

/**
 * The agent's own wallet balance as one line of a quote or receipt: hidden like [MaskedBalance],
 * without refresh, and stacked like the other key/value rows for large text.
 */
@Composable
fun WalletBalanceRow(
    label: String,
    amountPaise: Long?,
    sessionLocked: Boolean = false,
    modifier: Modifier = Modifier,
) {
    val stacked = LocalDensity.current.fontScale >= 1.5f
    val labelText: @Composable (Modifier) -> Unit = { textModifier ->
        Text(
            text = label,
            style = KitTheme.type.body.copy(fontWeight = FontWeight.SemiBold),
            color = KitTheme.colors.textSecondary,
            modifier = textModifier,
        )
    }
    val value: @Composable (Modifier) -> Unit = { valueModifier ->
        MaskedBalance(
            amountPaise = amountPaise,
            onRefresh = null,
            sessionLocked = sessionLocked,
            textStyle = KitTheme.type.body,
            modifier = valueModifier,
        )
    }
    if (stacked) {
        Column(modifier = modifier.fillMaxWidth()) {
            labelText(Modifier)
            value(Modifier)
        }
    } else {
        Row(modifier = modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            labelText(Modifier.weight(0.45f))
            value(Modifier.weight(0.55f))
        }
    }
}

@Composable
fun AgentHostMaskedBalance(
    host: AgentHost,
    label: String? = null,
    textStyle: TextStyle = KitTheme.type.small,
    modifier: Modifier = Modifier,
) {
    val wallet by host.wallet.collectAsState()
    val sessionState by host.session.state.collectAsState()
    val scope = rememberCoroutineScope()
    var refreshing by remember { mutableStateOf(false) }
    var refreshedPaise by remember { mutableStateOf<Long?>(null) }

    val displayPaise = refreshedPaise ?: wallet?.availablePaise
    MaskedBalance(
        amountPaise = displayPaise,
        refreshing = refreshing,
        sessionLocked = sessionState !is SessionState.Active,
        label = label,
        textStyle = textStyle,
        modifier = modifier,
        onRefresh = {
            if (!refreshing) {
                refreshing = true
                scope.launch {
                    runCatching {
                        val res = host.call(AppRoutes.appGetWallet(), AppGetWalletResponse.serializer())
                        val nextPaise = res.available ?: res.balance
                        refreshedPaise = nextPaise
                        (host.wallet as? MutableStateFlow<WalletBalance?>)?.value = WalletBalance(
                            availablePaise = nextPaise,
                            asOfEpochMs = System.currentTimeMillis(),
                        )
                    }
                    refreshing = false
                }
            }
        },
    )
}

private val EyeOpenIcon: ImageVector by lazy {
    ImageVector.Builder(
        name = "EyeOpen",
        defaultWidth = 24.dp,
        defaultHeight = 24.dp,
        viewportWidth = 24f,
        viewportHeight = 24f,
    ).apply {
        path(fill = SolidColor(Color.Black)) {
            moveTo(12f, 4.5f)
            curveTo(7f, 4.5f, 2.73f, 7.61f, 1f, 12f)
            curveTo(2.73f, 16.39f, 7f, 19.5f, 12f, 19.5f)
            reflectiveCurveTo(21.27f, 16.39f, 23f, 12f)
            curveTo(21.27f, 7.61f, 17f, 4.5f, 12f, 4.5f)
            close()
            moveTo(12f, 17f)
            curveTo(9.24f, 17f, 7f, 14.76f, 7f, 12f)
            reflectiveCurveTo(9.24f, 7f, 12f, 7f)
            reflectiveCurveTo(17f, 9.24f, 17f, 12f)
            reflectiveCurveTo(14.76f, 17f, 12f, 17f)
            close()
            moveTo(12f, 9f)
            curveTo(10.34f, 9f, 9f, 10.34f, 9f, 12f)
            reflectiveCurveTo(10.34f, 15f, 12f, 15f)
            reflectiveCurveTo(15f, 13.66f, 15f, 12f)
            reflectiveCurveTo(13.66f, 9f, 12f, 9f)
            close()
        }
    }.build()
}

private val EyeOffIcon: ImageVector by lazy {
    ImageVector.Builder(
        name = "EyeOff",
        defaultWidth = 24.dp,
        defaultHeight = 24.dp,
        viewportWidth = 24f,
        viewportHeight = 24f,
    ).apply {
        path(fill = SolidColor(Color.Black)) {
            moveTo(12f, 7f)
            curveTo(14.76f, 7f, 17f, 9.24f, 17f, 12f)
            curveTo(17f, 12.65f, 16.87f, 13.26f, 16.64f, 13.83f)
            lineTo(19.56f, 16.75f)
            curveTo(21.07f, 15.49f, 22.26f, 13.86f, 23f, 12f)
            curveTo(21.27f, 7.61f, 17f, 4.5f, 12f, 4.5f)
            curveTo(10.6f, 4.5f, 9.26f, 4.75f, 8.02f, 5.2f)
            lineTo(10.18f, 7.36f)
            curveTo(10.74f, 7.13f, 11.35f, 7f, 12f, 7f)
            close()
            moveTo(2f, 4.27f)
            lineTo(4.28f, 6.55f)
            lineTo(4.74f, 7.01f)
            curveTo(3.08f, 8.3f, 1.78f, 10.02f, 1f, 12f)
            curveTo(2.73f, 16.39f, 7f, 19.5f, 12f, 19.5f)
            curveTo(13.55f, 19.5f, 15.03f, 19.2f, 16.38f, 18.66f)
            lineTo(16.8f, 19.08f)
            lineTo(19.73f, 22f)
            lineTo(21f, 20.73f)
            lineTo(3.27f, 3f)
            lineTo(2f, 4.27f)
            close()
            moveTo(7.53f, 9.8f)
            lineTo(9.08f, 11.35f)
            curveTo(9.03f, 11.56f, 9f, 11.78f, 9f, 12f)
            curveTo(9f, 13.66f, 10.34f, 15f, 12f, 15f)
            curveTo(12.22f, 15f, 12.44f, 14.97f, 12.65f, 14.92f)
            lineTo(14.2f, 16.47f)
            curveTo(13.53f, 16.8f, 12.79f, 17f, 12f, 17f)
            curveTo(9.24f, 17f, 7f, 14.76f, 7f, 12f)
            curveTo(7f, 11.21f, 7.2f, 10.47f, 7.53f, 9.8f)
            close()
        }
    }.build()
}
