package dev.rd.onboarding.ui

import android.graphics.Bitmap
import androidx.annotation.DrawableRes
import androidx.annotation.StringRes
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedCard
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.intl.LocaleList
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import dev.rd.onboarding.R

internal val FieldShape = RoundedCornerShape(10.dp)
internal val CardShape = RoundedCornerShape(14.dp)
internal val EnglishKeyboardLocales = LocaleList("en-IN")

internal class PrimaryBarState {
    var visible by mutableStateOf(false)
    var labelRes by mutableIntStateOf(R.string.rd_continue)
    var enabled by mutableStateOf(true)
    var busy by mutableStateOf(false)
    var onClick: () -> Unit = {}
}

internal val LocalPrimaryBar = compositionLocalOf<PrimaryBarState?> { null }
internal val LocalShowSnackbar = compositionLocalOf<((String) -> Unit)?> { null }

internal enum class StatusPillKind { SUCCESS, PENDING, ERROR }

@Composable
internal fun StatusPill(
    text: String,
    kind: StatusPillKind,
    modifier: Modifier = Modifier,
    tag: String? = null,
) {
    val dark = isSystemInDarkTheme()
    val (fg, bg, border, icon) = when (kind) {
        StatusPillKind.SUCCESS -> if (dark) {
            StatusColors(Color(0xFF47CD89), Color(0x1A47CD89), Color(0x4D47CD89), R.drawable.rd_ic_check_circle)
        } else {
            StatusColors(Color(0xFF067647), Color(0xFFECFDF3), Color(0xFFABEFC6), R.drawable.rd_ic_check_circle)
        }
        StatusPillKind.PENDING -> if (dark) {
            StatusColors(Color(0xFFFDB022), Color(0x1AFDB022), Color(0x4DFDB022), R.drawable.rd_ic_clock)
        } else {
            StatusColors(Color(0xFFB54708), Color(0xFFFFFAEB), Color(0xFFFEDF89), R.drawable.rd_ic_clock)
        }
        StatusPillKind.ERROR -> if (dark) {
            StatusColors(Color(0xFFF97066), Color(0x1AF97066), Color(0x52F97066), R.drawable.rd_ic_error_circle)
        } else {
            StatusColors(Color(0xFFB42318), Color(0xFFFEF3F2), Color(0xFFFECDCA), R.drawable.rd_ic_error_circle)
        }
    }
    Surface(
        modifier = modifier
            .then(if (tag != null) Modifier.testTag(tag) else Modifier)
            .semantics(mergeDescendants = true) {},
        shape = RoundedCornerShape(999.dp),
        color = bg,
        border = BorderStroke(1.dp, border),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
            horizontalArrangement = Arrangement.spacedBy(5.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(
                painter = painterResource(icon),
                contentDescription = null,
                tint = fg,
                modifier = Modifier.size(14.dp),
            )
            Text(text = text, color = fg, style = MaterialTheme.typography.labelMedium)
        }
    }
}

private data class StatusColors(
    val fg: Color,
    val bg: Color,
    val border: Color,
    @DrawableRes val icon: Int,
)

@Composable
internal fun RdSectionCard(
    modifier: Modifier = Modifier,
    @StringRes title: Int? = null,
    headerTrailing: @Composable (() -> Unit)? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    OutlinedCard(
        modifier = modifier.fillMaxWidth(),
        shape = CardShape,
        colors = CardDefaults.outlinedCardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (title != null || headerTrailing != null) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    if (title != null) {
                        Text(
                            stringResource(title),
                            style = MaterialTheme.typography.titleMedium,
                            modifier = Modifier.weight(1f).semantics { heading() },
                        )
                    } else {
                        Spacer(Modifier.weight(1f))
                    }
                    headerTrailing?.invoke()
                }
            }
            content()
        }
    }
}

@Composable
internal fun StepErrorBanner(message: String, requestId: String? = null, modifier: Modifier = Modifier) {
    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = CardShape,
        color = MaterialTheme.colorScheme.errorContainer,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.error.copy(alpha = 0.45f)),
    ) {
        Row(
            modifier = Modifier.padding(12.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalAlignment = Alignment.Top,
        ) {
            Icon(
                painter = painterResource(R.drawable.rd_ic_error_circle),
                contentDescription = null,
                tint = MaterialTheme.colorScheme.error,
                modifier = Modifier.padding(top = 2.dp).size(18.dp),
            )
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(
                    text = message,
                    color = MaterialTheme.colorScheme.onErrorContainer,
                    style = MaterialTheme.typography.bodyMedium,
                    modifier = Modifier.testTag("step-error").semantics { liveRegion = LiveRegionMode.Polite },
                )
                if (!requestId.isNullOrBlank()) {
                    Text(
                        text = stringResource(R.string.rd_error_ref, requestId),
                        color = MaterialTheme.colorScheme.onErrorContainer.copy(alpha = 0.78f),
                        style = MaterialTheme.typography.bodySmall,
                        modifier = Modifier.testTag("step-error-ref"),
                    )
                }
            }
        }
    }
}

@Composable
internal fun FullSizeDocumentDialog(
    title: String,
    bitmap: Bitmap?,
    onDismiss: () -> Unit,
) {
    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Box(
            modifier = Modifier.fillMaxSize().background(Color.Black).safeDrawingPadding(),
        ) {
            if (bitmap != null) {
                Image(
                    bitmap = bitmap.asImageBitmap(),
                    contentDescription = title,
                    contentScale = ContentScale.Fit,
                    modifier = Modifier.fillMaxSize().padding(top = 64.dp, bottom = 24.dp),
                )
            }
            Row(
                modifier = Modifier.fillMaxWidth().align(Alignment.TopCenter).padding(horizontal = 12.dp, vertical = 8.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = title,
                    color = Color.White,
                    style = MaterialTheme.typography.titleMedium,
                    modifier = Modifier.padding(start = 8.dp).weight(1f),
                )
                IconButton(onClick = onDismiss, modifier = Modifier.testTag("viewer-close")) {
                    Icon(
                        painter = painterResource(R.drawable.rd_ic_close),
                        contentDescription = stringResource(R.string.rd_close),
                        tint = Color.White,
                    )
                }
            }
        }
    }
}
