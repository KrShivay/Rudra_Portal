package com.application.rdsales

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Person
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dev.rd.kit.ui.components.KitAlertBanner
import dev.rd.kit.ui.components.KitAlertSeverity
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.components.KitEmptyState
import dev.rd.kit.ui.components.KitErrorState
import dev.rd.kit.ui.components.KitKeyValueList
import dev.rd.kit.ui.components.KitKeyValueRow
import dev.rd.kit.ui.components.KitListItem
import dev.rd.kit.ui.components.KitTopAppBar
import dev.rd.kit.ui.theme.KitTheme
import dev.rd.session.SessionAuthException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

enum class SalesTab { HOME, PROFILE }

sealed interface SalesHomeUiState {
    data object Loading : SalesHomeUiState
    data class Error(val message: String) : SalesHomeUiState
    data class Ready(
        val profile: SalesProfile,
        val menu: List<SalesMenuDestination>,
        val isRefreshing: Boolean = false,
        val refreshError: String? = null,
    ) : SalesHomeUiState
}

class SalesHomeViewModel(
    private val authApi: SalesAuthApi,
    private val session: SalesSessionManager,
    private val registeredDestinations: List<SalesMenuDestination> = emptyList(),
    private val langProvider: () -> String = { "en" },
) : ViewModel() {
    private val mutableState = MutableStateFlow<SalesHomeUiState>(SalesHomeUiState.Loading)
    val state: StateFlow<SalesHomeUiState> = mutableState.asStateFlow()

    fun loadProfile() {
        viewModelScope.launch {
            val previousReady = mutableState.value as? SalesHomeUiState.Ready
            if (previousReady != null) {
                mutableState.value = previousReady.copy(isRefreshing = true, refreshError = null)
            } else {
                mutableState.value = SalesHomeUiState.Loading
            }
            try {
                val headers = session.authHeaders()
                if (headers == null) {
                    val msg = SalesStrings.forLang(langProvider()).sessionExpiredMessage
                    mutableState.value = previousReady?.copy(isRefreshing = false, refreshError = msg)
                        ?: SalesHomeUiState.Error(msg)
                    return@launch
                }
                val me = authApi.me(headers)
                val profile = me.toSalesProfile()
                val menu = SalesMenuMapper.map(profile.permissions, registeredDestinations)
                mutableState.value = SalesHomeUiState.Ready(profile, menu)
            } catch (error: SessionAuthException) {
                if (error.isSessionExpired) {
                    session.handleUnauthorized(error)
                } else {
                    val s = SalesStrings.forLang(langProvider())
                    val msg = error.message.takeIf { it.isNotBlank() && it != error.code }
                        ?: if (error.status == null) s.noNetworkMessage else s.profileLoadFailed
                    mutableState.value = previousReady?.copy(isRefreshing = false, refreshError = msg)
                        ?: SalesHomeUiState.Error(msg)
                }
            } catch (_: Exception) {
                val msg = SalesStrings.forLang(langProvider()).noNetworkMessage
                mutableState.value = previousReady?.copy(isRefreshing = false, refreshError = msg)
                    ?: SalesHomeUiState.Error(msg)
            }
        }
    }

    fun signOut() {
        viewModelScope.launch {
            session.logout()
        }
    }
}

@Composable
fun SalesHomeShell(
    state: SalesHomeUiState,
    language: String,
    strings: SalesMessageSet,
    onRetryLoad: () -> Unit,
    onSelectLanguage: (String) -> Unit,
    onSignOut: () -> Unit,
    onOpenDestination: (SalesMenuDestination) -> Unit = {},
    onOpenConsentNotice: () -> Unit = {},
) {
    var selectedTab by rememberSaveable { mutableStateOf(SalesTab.HOME) }
    val colors = KitTheme.colors

    Scaffold(
        modifier = Modifier
            .fillMaxSize()
            .safeDrawingPadding(),
        containerColor = colors.background,
        topBar = {
            KitTopAppBar(
                title = if (selectedTab == SalesTab.HOME) strings.homeTitle else strings.profileTitle,
                modifier = Modifier.testTag("sales-top-bar"),
            )
        },
        bottomBar = {
            NavigationBar(
                containerColor = colors.surface,
                modifier = Modifier.testTag("sales-bottom-nav"),
            ) {
                NavigationBarItem(
                    selected = selectedTab == SalesTab.HOME,
                    onClick = { selectedTab = SalesTab.HOME },
                    icon = { Icon(Icons.Filled.Home, contentDescription = strings.homeTabLabel) },
                    label = { Text(strings.homeTabLabel) },
                    modifier = Modifier
                        .defaultMinSize(minHeight = 48.dp)
                        .testTag("sales-tab-home"),
                )
                NavigationBarItem(
                    selected = selectedTab == SalesTab.PROFILE,
                    onClick = { selectedTab = SalesTab.PROFILE },
                    icon = { Icon(Icons.Filled.Person, contentDescription = strings.profileTabLabel) },
                    label = { Text(strings.profileTabLabel) },
                    modifier = Modifier
                        .defaultMinSize(minHeight = 48.dp)
                        .testTag("sales-tab-profile"),
                )
            }
        },
    ) { innerPadding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .padding(horizontal = 16.dp, vertical = 12.dp),
        ) {
            when (state) {
                SalesHomeUiState.Loading -> {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .testTag("sales-home-loading"),
                        contentAlignment = Alignment.Center,
                    ) {
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            CircularProgressIndicator()
                            Text(strings.loadingProfile, style = KitTheme.type.body, color = colors.textSecondary)
                        }
                    }
                }

                is SalesHomeUiState.Error -> {
                    KitErrorState(
                        title = strings.profileLoadFailed,
                        message = state.message,
                        retryLabel = strings.retryButton,
                        onRetry = onRetryLoad,
                        modifier = Modifier.testTag("sales-home-error"),
                    )
                }

                is SalesHomeUiState.Ready -> {
                    when (selectedTab) {
                        SalesTab.HOME -> SalesHomeTab(
                            menu = state.menu,
                            refreshError = state.refreshError,
                            language = language,
                            strings = strings,
                            onRetryLoad = onRetryLoad,
                            onOpenDestination = onOpenDestination,
                        )
                        SalesTab.PROFILE -> SalesProfileTab(
                            profile = state.profile,
                            language = language,
                            strings = strings,
                            onSelectLanguage = onSelectLanguage,
                            onSignOut = onSignOut,
                            onOpenConsentNotice = onOpenConsentNotice,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun SalesHomeTab(
    menu: List<SalesMenuDestination>,
    refreshError: String?,
    language: String,
    strings: SalesMessageSet,
    onRetryLoad: () -> Unit,
    onOpenDestination: (SalesMenuDestination) -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .testTag("sales-home-root"),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        if (refreshError != null) {
            KitAlertBanner(
                severity = KitAlertSeverity.Warning,
                message = refreshError,
                actionLabel = strings.retryButton,
                onAction = onRetryLoad,
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("sales-home-refresh-error"),
            )
        }
        if (menu.isEmpty()) {
            KitEmptyState(
                title = strings.homeEmptyTitle,
                description = strings.homeEmptyMessage,
                modifier = Modifier.testTag("sales-home-empty"),
            )
        } else {
            menu.forEach { item ->
                KitListItem(
                    title = item.titleFor(language),
                    leading = { Icon(item.icon, contentDescription = null) },
                    onClick = { onOpenDestination(item) },
                    modifier = Modifier
                        .fillMaxWidth()
                        .defaultMinSize(minHeight = 48.dp)
                        .testTag(item.testTag),
                )
            }
        }
    }
}

@Composable
private fun SalesProfileTab(
    profile: SalesProfile,
    language: String,
    strings: SalesMessageSet,
    onSelectLanguage: (String) -> Unit,
    onSignOut: () -> Unit,
    onOpenConsentNotice: () -> Unit,
) {
    val rows = remember(profile, strings) {
        buildList {
            if (profile.name.isNotBlank()) {
                add(KitKeyValueRow(strings.profileNameLabel, profile.name))
            }
            if (profile.employeeCode.isNotBlank()) {
                add(KitKeyValueRow(strings.profileCodeLabel, profile.employeeCode))
            }
            if (profile.levelLabel.isNotBlank()) {
                add(KitKeyValueRow(strings.profileLevelLabel, profile.levelLabel))
            }
            profile.managerName?.takeIf { it.isNotBlank() }?.let { mgr ->
                add(KitKeyValueRow(strings.profileManagerLabel, mgr))
            }
            profile.maskedMobile?.takeIf { it.isNotBlank() }?.let { mobile ->
                add(KitKeyValueRow(strings.profileMobileLabel, mobile))
            }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .testTag("sales-profile-root"),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        if (rows.isNotEmpty()) {
            KitCard(modifier = Modifier.fillMaxWidth()) {
                KitKeyValueList(
                    rows = rows,
                    modifier = Modifier
                        .padding(16.dp)
                        .testTag("sales-profile-fields"),
                )
            }
        }

        KitCard(modifier = Modifier.fillMaxWidth()) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text(
                    text = strings.profileLanguageLabel,
                    style = KitTheme.type.sectionTitle,
                    color = KitTheme.colors.textPrimary,
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    KitButton(
                        label = strings.languageEnglish,
                        onClick = { onSelectLanguage("en") },
                        variant = if (language == "en") KitButtonVariant.Primary else KitButtonVariant.Secondary,
                        modifier = Modifier
                            .weight(1f)
                            .defaultMinSize(minHeight = 48.dp)
                            .semantics { contentDescription = strings.languageEnglish }
                            .testTag("sales-lang-en"),
                    )
                    KitButton(
                        label = strings.languageHindi,
                        onClick = { onSelectLanguage("hi") },
                        variant = if (language == "hi") KitButtonVariant.Primary else KitButtonVariant.Secondary,
                        modifier = Modifier
                            .weight(1f)
                            .defaultMinSize(minHeight = 48.dp)
                            .semantics { contentDescription = strings.languageHindi }
                            .testTag("sales-lang-hi"),
                    )
                }
            }
        }

        KitButton(
            label = strings.profileConsentButton,
            onClick = onOpenConsentNotice,
            variant = KitButtonVariant.Outline,
            modifier = Modifier
                .fillMaxWidth()
                .defaultMinSize(minHeight = 48.dp)
                .testTag("sales-profile-consent-notice"),
        )

        KitButton(
            label = strings.signOutButton,
            onClick = onSignOut,
            variant = KitButtonVariant.Secondary,
            modifier = Modifier
                .fillMaxWidth()
                .defaultMinSize(minHeight = 48.dp)
                .testTag("sales-signout-button"),
        )
    }
}
