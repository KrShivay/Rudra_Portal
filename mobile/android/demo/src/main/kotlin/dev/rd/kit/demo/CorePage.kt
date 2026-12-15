package dev.rd.kit.demo

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.rd.kit.core.FieldKit
import dev.rd.kit.core.KitEnvironment
import dev.rd.kit.core.i18n.KitStrings
import dev.rd.kit.core.ui.KitOutcome
import dev.rd.kit.ui.components.KitBandHeader
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonSize
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.components.KitKeyValueList
import dev.rd.kit.ui.components.KitKeyValueRow
import dev.rd.kit.ui.components.KitOutcomeStatus
import dev.rd.kit.ui.components.KitSegmentedTabs
import dev.rd.kit.ui.theme.KitAppearance
import dev.rd.kit.ui.theme.KitPalette
import dev.rd.kit.ui.theme.KitTheme

@Composable
internal fun CorePageScreen(
    environment: KitEnvironment,
    onSelectEnvironment: (KitEnvironment) -> Unit,
    palette: KitPalette,
    onSelectPalette: (KitPalette) -> Unit,
    appearance: KitAppearance,
    onSelectAppearance: (KitAppearance) -> Unit,
    onBack: () -> Unit,
) {
    val currentLocale by FieldKit.strings.currentLocale.collectAsState()
    val enabledLocales by FieldKit.strings.enabledLocales.collectAsState()
    val netState by FieldKit.networkMonitor.state.collectAsState()
    var showOutcome by remember { mutableStateOf(false) }

    Scaffold(
        containerColor = KitTheme.colors.background,
        topBar = {
            KitBandHeader(
                title = "Core Runtime",
                subtitle = "${environment.name} · ${currentLocale.uppercase()} · ${palette.displayName}",
                onBack = onBack,
                backContentDescription = "Back",
            )
        },
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .verticalScroll(rememberScrollState())
                .padding(KitTheme.spacing.lg),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
        ) {
            KitCard {
                Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                    Text(
                        text = "Language pack (${KitStrings.NAMESPACE_CHROME})",
                        style = KitTheme.type.sectionTitle,
                        color = KitTheme.colors.textPrimary,
                    )
                    if (enabledLocales.isNotEmpty()) {
                        KitSegmentedTabs(
                            tabs = enabledLocales,
                            selected = enabledLocales.firstOrNull { it.tag == currentLocale } ?: enabledLocales.first(),
                            onSelect = { FieldKit.strings.setLocale(it.tag) },
                            tabLabel = { it.nativeName },
                        )
                    }
                    Text(
                        text = FieldKit.strings.resolve(
                            key = "sdk.chrome.permission.deniedBody",
                            defaultEn = "Please allow the requested permission to continue.",
                            namespace = KitStrings.NAMESPACE_CHROME,
                        ),
                        style = KitTheme.type.body,
                        color = KitTheme.colors.textSecondary,
                    )
                }
            }

            KitCard {
                Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                    Text(
                        text = "Network & Device Context",
                        style = KitTheme.type.sectionTitle,
                        color = KitTheme.colors.textPrimary,
                    )
                    KitKeyValueList(
                        rows = listOf(
                            KitKeyValueRow("Backend", environment.name),
                            KitKeyValueRow("Connected", netState.isConnected.toString()),
                            KitKeyValueRow("Validated", netState.isValidated.toString()),
                            KitKeyValueRow("Transport", netState.transport.name),
                            KitKeyValueRow("Metered", netState.isMetered.toString()),
                            KitKeyValueRow("Secure screens", FieldKit.isSecureScreensEnabled().toString()),
                        ),
                    )
                }
            }

            KitCard {
                Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                    Text(
                        text = "Brand & Appearance",
                        style = KitTheme.type.sectionTitle,
                        color = KitTheme.colors.textPrimary,
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        KitButton(
                            label = "Cycle Palette",
                            onClick = {
                                val entries = KitPalette.entries
                                onSelectPalette(entries[(entries.indexOf(palette) + 1) % entries.size])
                            },
                            variant = KitButtonVariant.Secondary,
                            size = KitButtonSize.Sm,
                        )
                        KitButton(
                            label = "Cycle Theme",
                            onClick = {
                                val entries = KitAppearance.entries
                                onSelectAppearance(entries[(entries.indexOf(appearance) + 1) % entries.size])
                            },
                            variant = KitButtonVariant.Secondary,
                            size = KitButtonSize.Sm,
                        )
                    }
                    KitButton(
                        label = "Preview KitOutcome",
                        onClick = { showOutcome = true },
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }

            KitCard {
                Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                    Text(
                        text = "Developer backend",
                        style = KitTheme.type.sectionTitle,
                        color = KitTheme.colors.textPrimary,
                    )
                    KitSegmentedTabs(
                        tabs = KitEnvironment.entries,
                        selected = environment,
                        onSelect = onSelectEnvironment,
                        tabLabel = { if (it == KitEnvironment.SIMULATED) "Fake backend" else "Local deploy" },
                    )
                }
            }
        }
    }

    if (showOutcome) {
        KitOutcome(
            status = KitOutcomeStatus.Pending,
            message = FieldKit.strings.resolve(
                key = "sdk.chrome.outcome.pendingTitle",
                defaultEn = "Submitted for review",
                namespace = KitStrings.NAMESPACE_CHROME,
            ),
            supportRef = "DEMO-1234",
            requestId = "req-demo-001",
            onClose = { showOutcome = false },
        )
    }
}
