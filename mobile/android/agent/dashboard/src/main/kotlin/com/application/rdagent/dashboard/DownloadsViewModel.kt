package com.application.rdagent.dashboard

import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.api.generated.AppListDownloadsResponse
import com.application.rdagent.common.api.generated.AppListDownloadsResponseGroupsItem
import com.application.rdagent.common.api.generated.AppListDownloadsResponseGroupsItemItemsItem
import com.application.rdagent.common.api.generated.AppListDownloadsResponseGroupsItemItemsItemContentType
import com.application.rdagent.common.api.generated.AppRoutes
import com.application.rdagent.common.net.call
import com.application.rdagent.common.net.download
import com.application.rdagent.common.ui.SaveFile
import com.application.rdagent.common.ui.SaveResult
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

internal fun AppListDownloadsResponseGroupsItemItemsItemContentType.fileLabel(): String = when (this) {
    AppListDownloadsResponseGroupsItemItemsItemContentType.APPLICATION_PDF -> "PDF"
    AppListDownloadsResponseGroupsItemItemsItemContentType.IMAGE_PNG -> "PNG"
    AppListDownloadsResponseGroupsItemItemsItemContentType.IMAGE_JPEG -> "JPEG"
    AppListDownloadsResponseGroupsItemItemsItemContentType.APPLICATION_ZIP -> "ZIP"
}

internal fun AppListDownloadsResponseGroupsItemItemsItemContentType.mimeType(): String = when (this) {
    AppListDownloadsResponseGroupsItemItemsItemContentType.APPLICATION_PDF -> "application/pdf"
    AppListDownloadsResponseGroupsItemItemsItemContentType.IMAGE_PNG -> "image/png"
    AppListDownloadsResponseGroupsItemItemsItemContentType.IMAGE_JPEG -> "image/jpeg"
    AppListDownloadsResponseGroupsItemItemsItemContentType.APPLICATION_ZIP -> "application/zip"
}

internal fun formatDownloadSize(bytes: Long): String =
    if (bytes < 1024L) "$bytes B" else "%.1f KiB".format(bytes / 1024.0)

internal fun safeDownloadFileName(
    title: String,
    contentType: AppListDownloadsResponseGroupsItemItemsItemContentType,
): String {
    val clean = title
        .replace(Regex("[^\\p{L}\\p{N} _-]+"), "-")
        .trim { it == '-' || it.isWhitespace() }
        .ifBlank { "download" }
    val ext = when (contentType) {
        AppListDownloadsResponseGroupsItemItemsItemContentType.APPLICATION_PDF -> "pdf"
        AppListDownloadsResponseGroupsItemItemsItemContentType.IMAGE_PNG -> "png"
        AppListDownloadsResponseGroupsItemItemsItemContentType.IMAGE_JPEG -> "jpeg"
        AppListDownloadsResponseGroupsItemItemsItemContentType.APPLICATION_ZIP -> "zip"
    }
    return "$clean.$ext"
}

data class DownloadsUiState(
    val loading: Boolean = false,
    val loaded: Boolean = false,
    val groups: List<AppListDownloadsResponseGroupsItem> = emptyList(),
    val search: String = "",
    val selectedCategory: String = "",
    val error: UiError? = null,
    val busyItemIds: Set<String> = emptySet(),
    val failedItemIds: Set<String> = emptySet(),
    val saveFile: SaveFile? = null,
    val savedNotice: Boolean = false,
    val saveError: String? = null,
) {
    val categories: List<String>
        get() = listOf("") + groups.map { it.category }

    val activeCategory: String
        get() = if (selectedCategory in categories) selectedCategory else ""

    val visibleGroups: List<AppListDownloadsResponseGroupsItem>
        get() {
            val term = search.trim().lowercase()
            return groups
                .filter { activeCategory.isEmpty() || it.category == activeCategory }
                .map { group ->
                    group.copy(
                        items = group.items.filter { item ->
                            if (term.isEmpty()) true
                            else listOfNotNull(
                                item.title,
                                item.description,
                                item.service,
                                group.category,
                                item.contentType.fileLabel(),
                            ).any { it.lowercase().contains(term) }
                        },
                    )
                }
                .filter { it.items.isNotEmpty() }
        }
}

class DownloadsViewModel(private val host: AgentHost) {
    private val _state = MutableStateFlow(DownloadsUiState())
    val state: StateFlow<DownloadsUiState> = _state.asStateFlow()

    private val strings get() = App13Strings.downloadsForLang(host.language.value)

    suspend fun load() {
        _state.update { it.copy(loading = true, error = null) }
        try {
            val response = host.call(
                AppRoutes.appListDownloads(),
                AppListDownloadsResponse.serializer(),
            )
            _state.update {
                it.copy(
                    loading = false,
                    loaded = true,
                    groups = response.groups,
                    error = null,
                )
            }
        } catch (t: Throwable) {
            if (t is CancellationException) {
                _state.update { it.copy(loading = false) }
                throw t
            }
            handlePossibleExpiry(host, t)
            _state.update { it.copy(loading = false, error = t.toUiError()) }
        }
    }

    fun updateSearch(query: String) {
        _state.update { it.copy(search = query) }
    }

    fun selectCategory(category: String) {
        _state.update { it.copy(selectedCategory = category) }
    }

    suspend fun downloadItem(item: AppListDownloadsResponseGroupsItemItemsItem) {
        if (item.id in _state.value.busyItemIds) return
        _state.update {
            it.copy(
                busyItemIds = it.busyItemIds + item.id,
                failedItemIds = it.failedItemIds - item.id,
                savedNotice = false,
                saveError = null,
            )
        }
        try {
            val bytes = host.download(AppRoutes.appDownloadFile(item.id))
            val file = SaveFile(
                name = safeDownloadFileName(item.title, item.contentType),
                mimeType = item.contentType.mimeType(),
                bytes = bytes,
            )
            _state.update {
                it.copy(
                    busyItemIds = it.busyItemIds - item.id,
                    saveFile = file,
                )
            }
        } catch (t: Throwable) {
            if (t is CancellationException) throw t
            handlePossibleExpiry(host, t)
            _state.update {
                it.copy(
                    busyItemIds = it.busyItemIds - item.id,
                    failedItemIds = it.failedItemIds + item.id,
                )
            }
        }
    }

    fun onSaveResult(result: SaveResult) {
        _state.update {
            it.copy(
                saveFile = null,
                savedNotice = result == SaveResult.SAVED,
                saveError = if (result == SaveResult.FAILED) strings.saveFailedMessage else null,
            )
        }
    }

    fun dismissNotices() {
        _state.update { it.copy(savedNotice = false, saveError = null) }
    }
}
