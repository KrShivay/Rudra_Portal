package com.application.rdagent.dashboard

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import androidx.annotation.DrawableRes
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.PressInteraction
import androidx.compose.foundation.interaction.collectIsDraggedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.theme.KitTheme
import kotlinx.coroutines.delay

/**
 * Unified poster/banner model for Home carousel and pre-login placement.
 * Ready for batch RE remote image posters (`imageUrl`, placement, dates).
 */
data class PosterItem(
    val id: String,
    val title: String,
    val body: String? = null,
    val imageUrl: String? = null,
    @DrawableRes val drawableRes: Int? = null,
    val link: String? = null,
)

fun bundledStarterPosters(lang: String = "en"): List<PosterItem> {
    val hi = lang.equals("hi", ignoreCase = true)
    return listOf(
        PosterItem(
            id = "starter-bills-recharge",
            title = if (hi) "बिल और रीचार्ज" else "Bills & Recharge",
            drawableRes = R.drawable.poster_bills_recharge,
        ),
        PosterItem(
            id = "starter-money-transfer",
            title = if (hi) "मनी ट्रांसफर" else "Money Transfer",
            drawableRes = R.drawable.poster_money_transfer,
        ),
        PosterItem(
            id = "starter-qr-collections",
            title = if (hi) "QR कलेक्शन" else "QR Collections",
            drawableRes = R.drawable.poster_qr_collections,
        ),
        PosterItem(
            id = "starter-aeps-cash",
            title = if (hi) "AePS कैश" else "AePS Cash",
            drawableRes = R.drawable.poster_aeps_cash,
        ),
        PosterItem(
            id = "starter-app-intro",
            title = if (hi) "एजेंट ऐप" else "Agent App",
            drawableRes = R.drawable.poster_app_intro,
        ),
    )
}

fun isSafeHttpsLink(link: String?): Boolean {
    val trimmed = link?.trim().orEmpty()
    if (trimmed.isEmpty()) return false
    val uri = runCatching { Uri.parse(trimmed) }.getOrNull() ?: return false
    return uri.scheme.equals("https", ignoreCase = true) && !uri.host.isNullOrBlank()
}

fun openPosterLink(context: Context, link: String?): Boolean {
    if (!isSafeHttpsLink(link)) return false
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(link!!.trim()))
    return runCatching {
        context.startActivity(intent)
        true
    }.getOrDefault(false)
}

internal fun isReducedMotionEnabled(context: Context): Boolean {
    val scale = runCatching {
        Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f)
    }.getOrDefault(1f)
    return scale == 0f
}

@Composable
fun PosterCarousel(
    items: List<PosterItem>,
    modifier: Modifier = Modifier,
    autoAdvanceMillis: Long = 5_000L,
    onOpenLink: ((String) -> Unit)? = null,
) {
    if (items.isEmpty()) return
    val context = LocalContext.current
    val colors = KitTheme.colors
    val spacing = KitTheme.spacing
    val pagerState = rememberPagerState(pageCount = { items.size })
    val isDragged by pagerState.interactionSource.collectIsDraggedAsState()
    var isPressed by remember { mutableStateOf(false) }

    LaunchedEffect(pagerState.interactionSource) {
        pagerState.interactionSource.interactions.collect { interaction ->
            when (interaction) {
                is PressInteraction.Press -> isPressed = true
                is PressInteraction.Release, is PressInteraction.Cancel -> isPressed = false
            }
        }
    }

    val reducedMotion = remember(context) { isReducedMotionEnabled(context) }
    LaunchedEffect(items.size, reducedMotion, isDragged, isPressed) {
        if (items.size <= 1 || reducedMotion || isDragged || isPressed) return@LaunchedEffect
        while (true) {
            delay(autoAdvanceMillis)
            val next = (pagerState.currentPage + 1) % items.size
            pagerState.animateScrollToPage(next)
        }
    }

    Column(
        modifier = modifier
            .fillMaxWidth()
            .testTag("poster-carousel"),
        verticalArrangement = Arrangement.spacedBy(spacing.xs),
    ) {
        HorizontalPager(
            state = pagerState,
            modifier = Modifier
                .fillMaxWidth()
                .testTag("poster-pager"),
        ) { page ->
            val item = items[page]
            val clickable = isSafeHttpsLink(item.link)
            val onClick = {
                val url = item.link
                if (isSafeHttpsLink(url)) {
                    if (onOpenLink != null) {
                        onOpenLink(url!!)
                    } else {
                        openPosterLink(context, url)
                    }
                }
            }
            PosterCard(
                item = item,
                onClick = if (clickable) onClick else null,
                modifier = Modifier.testTag("poster-card-${item.id}"),
            )
        }

        if (items.size > 1) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("poster-indicators"),
                horizontalArrangement = Arrangement.Center,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                repeat(items.size) { index ->
                    val selected = index == pagerState.currentPage
                    Box(
                        modifier = Modifier
                            .padding(horizontal = 3.dp)
                            .size(if (selected) 8.dp else 6.dp)
                            .clip(CircleShape)
                            .background(if (selected) colors.primary else colors.border),
                    )
                }
            }
        }
    }
}

@Composable
fun PosterCard(
    item: PosterItem,
    onClick: (() -> Unit)? = null,
    modifier: Modifier = Modifier,
) {
    val colors = KitTheme.colors
    val spacing = KitTheme.spacing
    val res = item.drawableRes

    if (res != null) {
        Surface(
            modifier = modifier
                .fillMaxWidth()
                .aspectRatio(2f)
                .then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier),
            shape = KitTheme.shapes.card,
            color = colors.surface,
        ) {
            Image(
                painter = painterResource(res),
                contentDescription = item.title,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize(),
            )
        }
    } else {
        KitCard(
            onClick = onClick,
            modifier = modifier.fillMaxWidth(),
        ) {
            Text(
                text = item.title,
                style = KitTheme.type.bodyMedium,
                color = colors.textPrimary,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            if (!item.body.isNullOrBlank()) {
                Text(
                    text = item.body,
                    style = KitTheme.type.small,
                    color = colors.textSecondary,
                    maxLines = 3,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}
