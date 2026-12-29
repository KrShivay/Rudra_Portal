package com.application.rdsales

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import dev.rd.kit.core.store.SecureStore
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonSize
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.components.KitTopAppBar
import dev.rd.kit.ui.theme.KitTheme

const val CURRENT_CONSENT_NOTICE_VERSION = "1"

/**
 * Remembers locally per employee which version of the DPDP privacy & data notice was shown.
 * No server-side consent record exists yet.
 */
class EmployeeConsentStore(
    private val secureStore: SecureStore,
    private val currentVersion: String = CURRENT_CONSENT_NOTICE_VERSION,
) {
    fun hasSeenCurrentVersion(employeeId: String): Boolean {
        if (employeeId.isBlank()) return false
        return runCatching { secureStore.getString(keyFor(employeeId)) == currentVersion }.getOrDefault(false)
    }

    fun markSeen(employeeId: String) {
        if (employeeId.isNotBlank()) {
            secureStore.putString(keyFor(employeeId), currentVersion)
        }
    }

    private fun keyFor(employeeId: String): String =
        "sales_dpdp_consent_${employeeId.replace(Regex("[^a-zA-Z0-9._-]"), "_")}"
}

@Composable
fun SalesConsentNoticeScreen(
    strings: SalesConsentStrings,
    requiresAcknowledgement: Boolean,
    onAccept: () -> Unit,
    onBack: () -> Unit,
) {
    BackHandler(enabled = !requiresAcknowledgement, onBack = onBack)
    val colors = KitTheme.colors
    val spacing = KitTheme.spacing

    Scaffold(
        modifier = Modifier
            .fillMaxSize()
            .safeDrawingPadding()
            .testTag("sales-consent-notice"),
        containerColor = colors.background,
        topBar = {
            if (!requiresAcknowledgement) {
                KitTopAppBar(
                    title = strings.title,
                    onBack = onBack,
                    backContentDescription = strings.backButton,
                    modifier = Modifier.testTag("sales-consent-top-bar"),
                )
            }
        },
        bottomBar = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = spacing.lg, vertical = spacing.md),
            ) {
                if (requiresAcknowledgement) {
                    KitButton(
                        label = strings.acceptButton,
                        onClick = onAccept,
                        variant = KitButtonVariant.Primary,
                        size = KitButtonSize.Lg,
                        modifier = Modifier
                            .fillMaxWidth()
                            .defaultMinSize(minHeight = 48.dp)
                            .testTag("sales-consent-accept"),
                    )
                } else {
                    KitButton(
                        label = strings.backButton,
                        onClick = onBack,
                        variant = KitButtonVariant.Outline,
                        size = KitButtonSize.Lg,
                        modifier = Modifier
                            .fillMaxWidth()
                            .defaultMinSize(minHeight = 48.dp)
                            .testTag("sales-consent-back"),
                    )
                }
            }
        },
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .padding(horizontal = spacing.lg, vertical = spacing.md)
                .verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(spacing.md),
        ) {
            Text(
                text = strings.title,
                style = KitTheme.type.pageTitle,
                color = colors.textPrimary,
                modifier = Modifier
                    .semantics { heading() }
                    .testTag("sales-consent-title"),
            )
            Text(
                text = strings.intro,
                style = KitTheme.type.body,
                color = colors.textSecondary,
            )
            ConsentSectionCard(strings.locationLabel, strings.locationBody)
            ConsentSectionCard(strings.photosLabel, strings.photosBody)
            ConsentSectionCard(strings.deviceIdLabel, strings.deviceIdBody)
            ConsentSectionCard(strings.contactLabel, strings.contactBody)
            ConsentSectionCard(strings.offlineStorageLabel, strings.offlineStorageBody)
            ConsentSectionCard(strings.crashReportsLabel, strings.crashReportsBody)
            ConsentSectionCard(strings.onboardingLabel, strings.onboardingBody)
        }
    }
}

@Composable
private fun ConsentSectionCard(label: String, body: String) {
    KitCard(modifier = Modifier.fillMaxWidth()) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text(
                text = label,
                style = KitTheme.type.sectionTitle,
                color = KitTheme.colors.textPrimary,
            )
            Text(
                text = body,
                style = KitTheme.type.body,
                color = KitTheme.colors.textSecondary,
            )
        }
    }
}
