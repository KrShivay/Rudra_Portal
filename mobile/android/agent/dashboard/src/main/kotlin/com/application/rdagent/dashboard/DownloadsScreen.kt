package com.application.rdagent.dashboard

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Info
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.api.generated.AppListDownloadsResponseGroupsItemItemsItem
import com.application.rdagent.common.ui.SaveFileEffect
import com.application.rdagent.common.ui.SaveResult
import dev.rd.kit.ui.components.KitAlertBanner
import dev.rd.kit.ui.components.KitAlertSeverity
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.components.KitDivider
import dev.rd.kit.ui.components.KitEmptyState
import dev.rd.kit.ui.components.KitErrorState
import dev.rd.kit.ui.components.KitSegmentedTabs
import dev.rd.kit.ui.components.KitSkeletonCard
import dev.rd.kit.ui.components.KitTextField
import dev.rd.kit.ui.components.KitTopAppBar
import dev.rd.kit.ui.theme.KitTheme
import kotlinx.coroutines.launch

@Composable
fun DashboardDownloadsRoute(host: AgentHost) {
    val vm = remember(host) { DownloadsViewModel(host) }
    val state by vm.state.collectAsState()
    val scope = rememberCoroutineScope()

    LaunchedEffect(vm) { vm.load() }
    SaveFileEffect(file = state.saveFile, onResult = vm::onSaveResult)

    DownloadsScreen(
        state = state,
        onBack = host.navigator::back,
        onRetry = { scope.launch { vm.load() } },
        onSearchChange = vm::updateSearch,
        onSelectCategory = vm::selectCategory,
        onDownload = { item -> scope.launch { vm.downloadItem(item) } },
    )
}

@Composable
fun DownloadsScreen(
    state: DownloadsUiState,
    onBack: () -> Unit,
    onRetry: () -> Unit,
    onSearchChange: (String) -> Unit,
    onSelectCategory: (String) -> Unit,
    onDownload: (AppListDownloadsResponseGroupsItemItemsItem) -> Unit,
) {
    val colors = KitTheme.colors
    val spacing = KitTheme.spacing
    val strings = rememberDownloadsStrings()

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .testTag("downloads-screen"),
    ) {
        KitTopAppBar(
            title = strings.title,
            onBack = onBack,
            backContentDescription = strings.backLabel,
        )
        LazyColumn(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .testTag("downloads-list"),
            contentPadding = PaddingValues(spacing.lg),
            verticalArrangement = Arrangement.spacedBy(spacing.md),
        ) {
            if (state.savedNotice) {
                item(key = "downloads-saved") {
                    KitAlertBanner(
                        severity = KitAlertSeverity.Success,
                        message = strings.savedMessage,
                        modifier = Modifier.testTag("downloads-saved-banner"),
                    )
                }
            }
            state.saveError?.let { saveErr ->
                item(key = "downloads-save-error") {
                    KitAlertBanner(
                        severity = KitAlertSeverity.Error,
                        message = saveErr,
                        modifier = Modifier.testTag("downloads-save-error"),
                    )
                }
            }
            when {
                state.loading && !state.loaded -> {
                    item(key = "downloads-loading") {
                        Column(
                            modifier = Modifier.fillMaxWidth().testTag("downloads-loading"),
                            verticalArrangement = Arrangement.spacedBy(spacing.md),
                        ) {
                            repeat(2) { KitSkeletonCard() }
                        }
                    }
                }
                state.error != null && !state.loaded -> {
                    item(key = "downloads-error") {
                        KitErrorState(
                            title = strings.loadError,
                            message = state.error.message,
                            retryLabel = strings.retryLabel,
                            onRetry = onRetry,
                            modifier = Modifier.testTag("downloads-error"),
                        )
                    }
                }
                else -> {
                    if (state.groups.isNotEmpty()) {
                        item(key = "downloads-filters") {
                            Column(verticalArrangement = Arrangement.spacedBy(spacing.sm)) {
                                KitTextField(
                                    value = state.search,
                                    onValueChange = onSearchChange,
                                    label = strings.searchLabel,
                                    placeholder = strings.searchPlaceholder,
                                    singleLine = true,
                                    modifier = Modifier.fillMaxWidth().testTag("downloads-search"),
                                )
                                KitSegmentedTabs(
                                    tabs = state.categories,
                                    selected = state.activeCategory,
                                    onSelect = onSelectCategory,
                                    tabLabel = { cat -> cat.ifEmpty { strings.allCategories } },
                                    modifier = Modifier.fillMaxWidth().testTag("downloads-categories"),
                                )
                            }
                        }
                    }

                    val visible = state.visibleGroups
                    if (visible.isEmpty()) {
                        item(key = "downloads-empty") {
                            KitEmptyState(
                                title = if (state.groups.isEmpty()) strings.emptyTitle else strings.noMatchesTitle,
                                description = if (state.groups.isEmpty()) strings.emptyDescription else strings.noMatchesDescription,
                                icon = Icons.Filled.Info,
                                modifier = Modifier.testTag("downloads-empty"),
                            )
                        }
                    } else {
                        visible.forEach { group ->
                            item(key = "downloads-group-${group.category}") {
                                Text(
                                    text = group.category,
                                    style = KitTheme.type.sectionTitle,
                                    color = colors.textPrimary,
                                    modifier = Modifier
                                        .padding(top = spacing.xs)
                                        .semantics { heading() },
                                )
                            }
                            items(group.items, key = { "download-${it.id}" }) { item ->
                                val busy = item.id in state.busyItemIds
                                val failed = item.id in state.failedItemIds
                                KitCard(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .testTag("downloads-row-${item.id}"),
                                ) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.spacedBy(spacing.md),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Column(
                                            modifier = Modifier.weight(1f),
                                            verticalArrangement = Arrangement.spacedBy(spacing.xs),
                                        ) {
                                            Text(
                                                text = item.title,
                                                style = KitTheme.type.bodyMedium,
                                                color = colors.textPrimary,
                                            )
                                            if (item.description.isNotBlank()) {
                                                Text(
                                                    text = item.description,
                                                    style = KitTheme.type.caption,
                                                    color = colors.textSecondary,
                                                )
                                            }
                                            Text(
                                                text = "${item.contentType.fileLabel()} · ${formatDownloadSize(item.size)}",
                                                style = KitTheme.type.caption,
                                                color = colors.textSecondary,
                                            )
                                        }
                                    }
                                    KitDivider()
                                    KitButton(
                                        label = if (busy) strings.downloadingLabel else strings.downloadLabel,
                                        onClick = { onDownload(item) },
                                        variant = KitButtonVariant.Outline,
                                        enabled = !busy,
                                        loading = busy,
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .heightIn(min = 48.dp)
                                            .testTag("downloads-save-${item.id}"),
                                    )
                                    if (failed) {
                                        KitAlertBanner(
                                            severity = KitAlertSeverity.Error,
                                            message = strings.fileError,
                                            modifier = Modifier.testTag("downloads-error-${item.id}"),
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
