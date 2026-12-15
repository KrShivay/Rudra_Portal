package com.application.rdagent.common.legal

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import com.application.rdagent.common.ui.openAppPermissionSettings
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.components.KitDivider
import dev.rd.kit.ui.components.KitTopAppBar
import dev.rd.kit.ui.theme.KitTheme

/**
 * Reader for one [LegalDocument]. Needs no signed-in host, so it also works before sign-in.
 *
 * @param version shown under the title when set (for example the server's current terms version).
 * @param onOpenDocument when set, privacy and terms show a link to the grievance process
 * and the permissions screen links to the privacy policy.
 * @param footer fixed area below the text, for example an Accept button.
 */
@Composable
fun LegalDocumentScreen(
    document: LegalDocument,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
    version: String? = null,
    onOpenDocument: ((LegalDocument) -> Unit)? = null,
    footer: (@Composable () -> Unit)? = null,
) {
    val colors = KitTheme.colors
    val spacing = KitTheme.spacing
    val context = LocalContext.current
    val crossLink = when (document) {
        LegalDocument.TERMS, LegalDocument.PRIVACY -> LegalDocument.GRIEVANCE
        LegalDocument.PERMISSIONS -> LegalDocument.PRIVACY
        else -> null
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(colors.background)
            .testTag("legal-screen-${document.testTag}"),
    ) {
        KitTopAppBar(
            title = document.title,
            onBack = onBack,
            backContentDescription = LegalStrings.backLabel,
        )
        LazyColumn(
            modifier = Modifier.weight(1f).fillMaxWidth().testTag("legal-list"),
            contentPadding = PaddingValues(spacing.lg),
            verticalArrangement = Arrangement.spacedBy(spacing.md),
        ) {
            item(key = "intro") {
                Column(verticalArrangement = Arrangement.spacedBy(spacing.xs)) {
                    Text(
                        text = LegalBrand.legalName,
                        style = KitTheme.type.bodyMedium,
                        color = colors.textPrimary,
                    )
                    if (version != null) {
                        Text(
                            text = LegalStrings.versionPrefix + version,
                            style = KitTheme.type.caption,
                            color = colors.textSecondary,
                            modifier = Modifier.testTag("legal-version"),
                        )
                    }
                    if (document == LegalDocument.PERMISSIONS) {
                        Text(
                            text = LegalStrings.permissionsIntro,
                            style = KitTheme.type.body,
                            color = colors.textSecondary,
                        )
                    }
                }
            }
            items(document.sections(), key = { it.title }) { section ->
                KitCard(modifier = Modifier.fillMaxWidth().testTag("legal-section")) {
                    Text(
                        text = section.title,
                        style = KitTheme.type.sectionTitle,
                        color = colors.textPrimary,
                        modifier = Modifier.semantics { heading() },
                    )
                    KitDivider()
                    Column(verticalArrangement = Arrangement.spacedBy(spacing.sm)) {
                        section.paragraphs.forEach { paragraph ->
                            Text(text = paragraph, style = KitTheme.type.body, color = colors.textPrimary)
                        }
                        section.bullets.forEach { bullet ->
                            Text(text = "• $bullet", style = KitTheme.type.body, color = colors.textPrimary)
                        }
                    }
                }
            }
            if (document == LegalDocument.PERMISSIONS) {
                item(key = "settings") {
                    Column(verticalArrangement = Arrangement.spacedBy(spacing.sm)) {
                        Text(
                            text = LegalStrings.permissionsSettingsHint,
                            style = KitTheme.type.caption,
                            color = colors.textSecondary,
                        )
                        KitButton(
                            label = LegalStrings.openAppSettings,
                            onClick = { openAppPermissionSettings(context) },
                            modifier = Modifier.fillMaxWidth().testTag("legal-open-app-settings"),
                        )
                    }
                }
            }
            if (crossLink != null && onOpenDocument != null) {
                item(key = "cross-link") {
                    KitButton(
                        label = crossLink.title,
                        onClick = { onOpenDocument(crossLink) },
                        variant = KitButtonVariant.Secondary,
                        modifier = Modifier.fillMaxWidth().testTag("legal-open-${crossLink.testTag}"),
                    )
                }
            }
        }
        if (footer != null) {
            KitDivider()
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(colors.surface)
                    .padding(spacing.lg)
                    .testTag("legal-footer"),
            ) {
                footer()
            }
        }
    }
}
