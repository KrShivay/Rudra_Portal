package com.application.rdagent.signin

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
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import com.application.rdagent.common.legal.LegalDocument
import com.application.rdagent.common.legal.LegalDocumentScreen
import com.application.rdagent.rememberAppStrings
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.brand.KitLoadingScreen
import dev.rd.kit.ui.theme.KitTheme

/** Shows [content] only once the terms of use need nothing more from the agent. */
@Composable
internal fun TermsGate(
    viewModel: TermsViewModel,
    onSignOut: () -> Unit,
    content: @Composable () -> Unit,
) {
    val state by viewModel.state.collectAsState()
    LaunchedEffect(viewModel, state == TermsState.Checking) { viewModel.check() }
    when (val current = state) {
        TermsState.Checking -> KitLoadingScreen(
            label = rememberAppStrings().termsLoading,
            modifier = Modifier.testTag("terms-loading"),
        )
        is TermsState.Due -> TermsScreen(current, onAccept = viewModel::submit, onSignOut = onSignOut)
        TermsState.Cleared -> content()
    }
}

/** Full screen held until the current terms of use are accepted. Back leaves the app. */
@Composable
private fun TermsScreen(state: TermsState.Due, onAccept: () -> Unit, onSignOut: () -> Unit) {
    var reading by rememberSaveable { mutableStateOf<LegalDocument?>(null) }
    val open = reading
    if (open != null) {
        BackHandler { reading = null }
        LegalDocumentScreen(
            document = open,
            version = state.version.takeIf { open == LegalDocument.TERMS },
            onBack = { reading = null },
            onOpenDocument = { reading = it },
        )
        return
    }

    val strings = rememberAppStrings()
    val colors = KitTheme.colors
    val spacing = KitTheme.spacing
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .statusBarsPadding()
            .navigationBarsPadding()
            .verticalScroll(rememberScrollState())
            .padding(spacing.lg)
            .testTag("terms-page"),
        verticalArrangement = Arrangement.spacedBy(spacing.md, Alignment.CenterVertically),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            text = strings.termsTitle,
            style = KitTheme.type.sectionTitle,
            color = colors.textPrimary,
            textAlign = TextAlign.Center,
            modifier = Modifier.semantics { heading() },
        )
        Text(
            text = if (state.updated) strings.termsUpdatedBody else strings.termsBody,
            style = KitTheme.type.body,
            color = colors.textPrimary,
            textAlign = TextAlign.Center,
            modifier = Modifier.testTag("terms-body"),
        )
        KitButton(
            label = strings.termsReadLabel,
            onClick = { reading = LegalDocument.TERMS },
            variant = KitButtonVariant.Outline,
            modifier = Modifier.fillMaxWidth().testTag("terms-read"),
        )
        Text(
            text = "${strings.termsVersionLabel} ${state.version}",
            style = KitTheme.type.caption,
            color = colors.textSecondary,
            modifier = Modifier.testTag("terms-version"),
        )
        if (state.failed) {
            Text(
                text = state.error?.takeIf { it.isNotBlank() } ?: strings.termsAcceptFailed,
                style = KitTheme.type.body,
                color = colors.error,
                textAlign = TextAlign.Center,
                modifier = Modifier
                    .testTag("terms-error")
                    .semantics { liveRegion = LiveRegionMode.Polite },
            )
        }
        KitButton(
            label = strings.termsAcceptLabel,
            onClick = onAccept,
            enabled = !state.accepting,
            modifier = Modifier.fillMaxWidth().testTag("terms-accept"),
        )
        KitButton(
            label = strings.drawerSignOut,
            onClick = onSignOut,
            variant = KitButtonVariant.Text,
            modifier = Modifier.fillMaxWidth().testTag("terms-logout"),
        )
    }
}
