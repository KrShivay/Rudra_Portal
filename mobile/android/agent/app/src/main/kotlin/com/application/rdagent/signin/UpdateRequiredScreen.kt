package com.application.rdagent.signin

import android.content.ActivityNotFoundException
import android.content.Intent
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.core.net.toUri
import com.application.rdagent.rememberAppStrings
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.theme.KitTheme

/** Opens the Play listing: the store app, else the web page. False when neither opens. */
internal fun openPlayListing(packageName: String, open: (Intent) -> Unit): Boolean =
    listOf("market://details", "https://play.google.com/store/apps/details").any { page ->
        try {
            open(Intent(Intent.ACTION_VIEW, "$page?id=$packageName".toUri()))
            true
        } catch (_: ActivityNotFoundException) {
            false
        } catch (_: SecurityException) {
            false
        }
    }

/** Full screen for `APP_UPDATE_REQUIRED`. Nothing is signed out or cleared; Back and Close leave the app. */
@Composable
internal fun UpdateRequiredScreen(onClose: () -> Unit) {
    val strings = rememberAppStrings()
    val context = LocalContext.current
    val colors = KitTheme.colors
    val spacing = KitTheme.spacing
    var storeUnavailable by remember { mutableStateOf(false) }
    BackHandler(onBack = onClose)
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .statusBarsPadding()
            .navigationBarsPadding()
            .verticalScroll(rememberScrollState())
            .padding(spacing.lg)
            .testTag("update-required-screen"),
        verticalArrangement = Arrangement.spacedBy(spacing.md, Alignment.CenterVertically),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            text = strings.updateRequiredTitle,
            style = KitTheme.type.sectionTitle,
            color = colors.textPrimary,
            textAlign = TextAlign.Center,
            modifier = Modifier.semantics { heading() },
        )
        Text(
            text = strings.updateRequiredBody,
            style = KitTheme.type.body,
            color = colors.textPrimary,
            textAlign = TextAlign.Center,
        )
        if (storeUnavailable) {
            Text(
                text = strings.updateStoreUnavailable,
                style = KitTheme.type.body,
                color = colors.textPrimary,
                textAlign = TextAlign.Center,
                modifier = Modifier
                    .testTag("update-required-store-error")
                    .semantics { liveRegion = LiveRegionMode.Polite },
            )
        }
        KitButton(
            label = strings.updateAppLabel,
            onClick = { storeUnavailable = !openPlayListing(context.packageName, context::startActivity) },
            modifier = Modifier.fillMaxWidth().testTag("update-required-update"),
        )
        KitButton(
            label = strings.updateCloseLabel,
            onClick = onClose,
            variant = KitButtonVariant.Text,
            modifier = Modifier.fillMaxWidth().testTag("update-required-close"),
        )
    }
}
