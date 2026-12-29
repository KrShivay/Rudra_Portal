package com.application.rdagent.frame

import dev.rd.kit.ui.components.KitAlertSeverity
import dev.rd.kit.ui.components.KitAlertBanner
import androidx.compose.foundation.lazy.grid.GridItemSpan
import com.application.rdagent.common.ui.rememberAgentStrings
import com.application.rdagent.common.serviceOffer
import com.application.rdagent.common.ServiceOffer
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.List
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.DateRange
import androidx.compose.material.icons.filled.ExitToApp
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Phone
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.DrawerValue
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalDrawerSheet
import androidx.compose.material3.ModalNavigationDrawer
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.NavigationDrawerItem
import androidx.compose.material3.NavigationDrawerItemDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.rememberDrawerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import com.application.rdagent.AppMessageSet
import com.application.rdagent.AppStrings
import com.application.rdagent.rememberAppStrings
import com.application.rdagent.BrandLogo
import com.application.rdagent.allAgentModules
import com.application.rdagent.registration.RegistrationLinks
import com.application.rdagent.registration.RegistrationModule
import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.AgentModule
import com.application.rdagent.common.ServiceConfig
import com.application.rdagent.common.SessionState
import com.application.rdagent.common.visibleModules
import com.application.rdagent.common.ui.AgentHostMaskedBalance
import com.application.rdagent.createBackendFactory
import com.application.rdagent.dashboard.DashboardHomeRoute
import com.application.rdagent.dashboard.DashboardModule
import com.application.rdagent.dashboard.DashboardProfileRoute
import com.application.rdagent.dashboard.DashboardReportsRoute
import com.application.rdagent.dashboard.DashboardRoutes
import com.application.rdagent.dashboard.ReportsViewModel
import dev.rd.kit.ui.components.KitDivider
import dev.rd.kit.ui.components.KitModalDialog
import dev.rd.kit.ui.components.KitSegmentedTabs
import dev.rd.kit.ui.components.KitSelectableTile
import dev.rd.kit.ui.components.KitTopAppBar
import dev.rd.kit.ui.theme.KitAppearance
import dev.rd.kit.ui.theme.KitTheme
import kotlinx.coroutines.launch

enum class AppTab(val route: String, val label: String, val icon: ImageVector) {
    HOME("tab/home", AppStrings.tabHome, Icons.Default.Home),
    SERVICES("tab/services", AppStrings.tabServices, Icons.Default.Menu),
    REPORTS("tab/reports", AppStrings.tabReports, Icons.Default.DateRange),
    PROFILE("tab/profile", AppStrings.tabProfile, Icons.Default.Person),
    ;

    fun label(strings: AppMessageSet): String = when (this) {
        HOME -> strings.tabHome
        SERVICES -> strings.tabServices
        REPORTS -> strings.tabReports
        PROFILE -> strings.tabProfile
    }
}

@Composable
fun AppFrameScreen(
    host: AgentHost,
    selectedTab: AppTab,
    services: ServiceConfig,
    tpinSetupNoticeVisible: Boolean,
    onSelectTab: (AppTab) -> Unit,
    onOpenModule: (AgentModule) -> Unit,
    onLockNow: () -> Unit,
    onDismissTpinNotice: () -> Unit,
    logoUrl: String? = null,
    appearance: KitAppearance = KitAppearance.System,
    onSelectAppearance: (KitAppearance) -> Unit = {},
    language: String = "en",
    onSelectLanguage: (String) -> Unit = {},
    appVersionLabel: String = "",
    onSignOut: () -> Unit = {},
) {
    val colors = KitTheme.colors
    val spacing = KitTheme.spacing
    val strings = rememberAppStrings()
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val backendFactory = remember { createBackendFactory() }
    val developerPanel = backendFactory.developerPanel
    val sessionState by host.session.state.collectAsState()
    val agentCode = (sessionState as? SessionState.Active)?.agentCode

    var showDevSheet by remember { mutableStateOf(false) }
    var showAboutDialog by remember { mutableStateOf(false) }
    var showSignOutConfirm by remember { mutableStateOf(false) }

    // Hoist ReportsViewModel above the tab switch so filter/date selections survive tab changes (AU7).
    val reportsViewModel = remember(host) { ReportsViewModel(host) }
    val drawerState = rememberDrawerState(DrawerValue.Closed)

    val frameActions: @Composable () -> Unit = {
        if (developerPanel != null) {
            IconButton(
                onClick = { showDevSheet = true },
                modifier = Modifier.testTag("frame-dev-settings-button"),
            ) {
                Icon(
                    imageVector = Icons.Default.Settings,
                    contentDescription = developerPanel.title,
                    tint = colors.textSecondary,
                )
            }
        }
        IconButton(
            onClick = onLockNow,
            modifier = Modifier.testTag("frame-lock-button"),
        ) {
            Icon(
                imageVector = Icons.Default.Lock,
                contentDescription = strings.lockNowLabel,
                tint = colors.textSecondary,
            )
        }
    }

    ModalNavigationDrawer(
        drawerState = drawerState,
        drawerContent = {
            AppNavigationDrawerContent(
                host = host,
                logoUrl = logoUrl,
                agentCode = agentCode,
                appearance = appearance,
                onSelectAppearance = onSelectAppearance,
                language = language,
                onSelectLanguage = onSelectLanguage,
                onNavigateSubPage = { route ->
                    scope.launch { drawerState.close() }
                    host.navigator.openService(DashboardModule.id, route)
                },
                onOpenRegistration = {
                    scope.launch { drawerState.close() }
                    host.navigator.openService(RegistrationModule.id, RegistrationLinks.LIST_ROUTE)
                },
                onOpenAbout = {
                    scope.launch { drawerState.close() }
                    showAboutDialog = true
                },
                onRequestSignOut = {
                    scope.launch { drawerState.close() }
                    showSignOutConfirm = true
                },
            )
        },
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(colors.background),
        ) {
            if (selectedTab == AppTab.SERVICES) {
                KitTopAppBar(
                    title = selectedTab.label(strings),
                    actions = { frameActions() },
                )
            }

            Box(modifier = Modifier.weight(1f)) {
                when (selectedTab) {
                    AppTab.HOME -> DashboardHomeRoute(
                        host = host,
                        onBack = null,
                        frameActions = frameActions,
                        onOpenDrawer = { scope.launch { drawerState.open() } },
                        brandLogo = { BrandLogo(logoUrl = logoUrl, size = 28.dp) },
                    )
                    AppTab.SERVICES -> ServicesTabContent(
                        services = services,
                        hasUnfinished = { host.money.pendingRecords(it).isNotEmpty() },
                        language = language,
                        onOpenModule = onOpenModule,
                    )
                    AppTab.REPORTS -> DashboardReportsRoute(
                        host = host,
                        onBack = null,
                        frameActions = frameActions,
                        viewModel = reportsViewModel,
                    )
                    AppTab.PROFILE -> DashboardProfileRoute(host, onBack = null, frameActions = frameActions)
                }
            }

            KitDivider()
            NavigationBar(
                containerColor = colors.surface,
                contentColor = colors.textPrimary,
                modifier = Modifier
                    .fillMaxWidth()
                    .navigationBarsPadding(),
            ) {
                AppTab.entries.forEach { tab ->
                    val isSelected = tab == selectedTab
                    NavigationBarItem(
                        selected = isSelected,
                        onClick = { onSelectTab(tab) },
                        icon = { Icon(imageVector = tab.icon, contentDescription = tab.label(strings)) },
                        label = { Text(tab.label(strings), style = KitTheme.type.caption) },
                        colors = NavigationBarItemDefaults.colors(
                            selectedIconColor = colors.primary,
                            selectedTextColor = colors.primary,
                            indicatorColor = colors.primarySubtle,
                            unselectedIconColor = colors.textSecondary,
                            unselectedTextColor = colors.textSecondary,
                        ),
                        modifier = Modifier.testTag("nav-${tab.name.lowercase()}"),
                    )
                }
            }
        }
    }

    if (showDevSheet && developerPanel != null) {
        developerPanel.FrameContent(onDismiss = { showDevSheet = false })
    }

    if (showAboutDialog) {
        KitModalDialog(
            title = strings.drawerAbout,
            onDismissRequest = { showAboutDialog = false },
            confirmLabel = strings.drawerCloseLabel,
            onConfirm = { showAboutDialog = false },
            modifier = Modifier.testTag("drawer-about-dialog"),
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(spacing.xs)) {
                Text(
                    text = "${strings.appDescriptor} $appVersionLabel".trim(),
                    style = KitTheme.type.bodyMedium,
                    color = colors.textPrimary,
                )
                Text(
                    text = strings.aboutBody,
                    style = KitTheme.type.body,
                    color = colors.textSecondary,
                )
            }
        }
    }

    if (showSignOutConfirm) {
        KitModalDialog(
            title = strings.drawerSignOutConfirmTitle,
            onDismissRequest = { showSignOutConfirm = false },
            confirmLabel = strings.drawerSignOut,
            onConfirm = {
                showSignOutConfirm = false
                onSignOut()
            },
            dismissLabel = strings.drawerCancelLabel,
            onDismiss = { showSignOutConfirm = false },
            modifier = Modifier.testTag("drawer-sign-out-dialog"),
        ) {
            Text(
                text = strings.drawerSignOutConfirmBody,
                style = KitTheme.type.body,
                color = colors.textPrimary,
            )
        }
    }

    if (tpinSetupNoticeVisible) {
        KitModalDialog(
            title = strings.tpinSetupNoticeTitle,
            onDismissRequest = onDismissTpinNotice,
            confirmLabel = strings.tpinSetupNoticeAcknowledge,
            onConfirm = onDismissTpinNotice,
            dismissible = false,
            modifier = Modifier.testTag("tpin-setup-notice-dialog"),
        ) {
            Text(
                text = strings.tpinSetupNoticeMessage,
                style = KitTheme.type.body,
                color = colors.textPrimary,
            )
        }
    }
}

@Composable
internal fun AppNavigationDrawerContent(
    logoUrl: String?,
    agentCode: String?,
    appearance: KitAppearance,
    onSelectAppearance: (KitAppearance) -> Unit,
    language: String,
    onSelectLanguage: (String) -> Unit,
    onNavigateSubPage: (String) -> Unit,
    onOpenAbout: () -> Unit,
    onRequestSignOut: () -> Unit,
    host: AgentHost? = null,
    onOpenRegistration: () -> Unit = {},
) {
    val colors = KitTheme.colors
    val spacing = KitTheme.spacing
    ModalDrawerSheet(
        drawerContainerColor = colors.surface,
        drawerContentColor = colors.textPrimary,
        modifier = Modifier
            .width(304.dp)
            .testTag("app-navigation-drawer"),
    ) {
        AppNavigationDrawerBody(
            host = host,
            logoUrl = logoUrl,
            agentCode = agentCode,
            appearance = appearance,
            onSelectAppearance = onSelectAppearance,
            language = language,
            onSelectLanguage = onSelectLanguage,
            onNavigateSubPage = onNavigateSubPage,
            onOpenAbout = onOpenAbout,
            onRequestSignOut = onRequestSignOut,
            onOpenRegistration = onOpenRegistration,
        )
    }
}

@Composable
internal fun AppNavigationDrawerBody(
    logoUrl: String?,
    agentCode: String?,
    appearance: KitAppearance,
    onSelectAppearance: (KitAppearance) -> Unit,
    language: String,
    onSelectLanguage: (String) -> Unit,
    onNavigateSubPage: (String) -> Unit,
    onOpenAbout: () -> Unit,
    onRequestSignOut: () -> Unit,
    host: AgentHost? = null,
    onOpenRegistration: () -> Unit = {},
) {
    val colors = KitTheme.colors
    val spacing = KitTheme.spacing
    val strings = rememberAppStrings()
    Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .statusBarsPadding()
                .navigationBarsPadding()
                .padding(spacing.lg),
            verticalArrangement = Arrangement.spacedBy(spacing.md),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(spacing.sm),
            ) {
                BrandLogo(logoUrl = logoUrl, size = 40.dp)
                Column {
                    Text(
                        text = strings.appDescriptor,
                        style = KitTheme.type.sectionTitle,
                        color = colors.textPrimary,
                    )
                    if (!agentCode.isNullOrBlank()) {
                        Text(
                            text = agentCode,
                            style = KitTheme.type.caption,
                            color = colors.textSecondary,
                        )
                    }
                }
            }
            if (host != null) {
                AgentHostMaskedBalance(
                    host = host,
                    modifier = Modifier.testTag("drawer-wallet-balance"),
                )
            }
            KitDivider()

            Column(verticalArrangement = Arrangement.spacedBy(spacing.xs)) {
                Text(
                    text = strings.drawerAppearanceLabel,
                    style = KitTheme.type.caption,
                    color = colors.textSecondary,
                )
                KitSegmentedTabs(
                    tabs = KitAppearance.entries,
                    selected = appearance,
                    onSelect = onSelectAppearance,
                    tabLabel = { mode ->
                        when (mode) {
                            KitAppearance.System -> strings.drawerAppearanceSystem
                            KitAppearance.Light -> strings.drawerAppearanceLight
                            KitAppearance.Dark -> strings.drawerAppearanceDark
                        }
                    },
                    modifier = Modifier.testTag("drawer-appearance-tabs"),
                )
            }

            Column(verticalArrangement = Arrangement.spacedBy(spacing.xs)) {
                Text(
                    text = strings.drawerLanguageLabel,
                    style = KitTheme.type.caption,
                    color = colors.textSecondary,
                )
                KitSegmentedTabs(
                    tabs = listOf("en", "hi"),
                    selected = if (language == "hi") "hi" else "en",
                    onSelect = onSelectLanguage,
                    tabLabel = { code ->
                        if (code == "hi") strings.drawerLanguageHi else strings.drawerLanguageEn
                    },
                    modifier = Modifier.testTag("drawer-language-tabs"),
                )
            }

            KitDivider()

            val itemColors = NavigationDrawerItemDefaults.colors(
                unselectedContainerColor = colors.surface,
                unselectedTextColor = colors.textPrimary,
                unselectedIconColor = colors.textSecondary,
            )

            NavigationDrawerItem(
                label = { Text(strings.drawerRegistration, style = KitTheme.type.bodyMedium) },
                selected = false,
                onClick = onOpenRegistration,
                icon = { Icon(Icons.Default.CheckCircle, contentDescription = null) },
                colors = itemColors,
                modifier = Modifier.testTag("drawer-item-registration"),
            )
            NavigationDrawerItem(
                label = { Text(strings.drawerSecurity, style = KitTheme.type.bodyMedium) },
                selected = false,
                onClick = { onNavigateSubPage(DashboardRoutes.PROFILE_SECURITY) },
                icon = { Icon(Icons.Default.Lock, contentDescription = null) },
                colors = itemColors,
                modifier = Modifier.testTag("drawer-item-security"),
            )
            NavigationDrawerItem(
                label = { Text(strings.drawerDevices, style = KitTheme.type.bodyMedium) },
                selected = false,
                onClick = { onNavigateSubPage(DashboardRoutes.PROFILE_DEVICES) },
                icon = { Icon(Icons.Default.Phone, contentDescription = null) },
                colors = itemColors,
                modifier = Modifier.testTag("drawer-item-devices"),
            )
            NavigationDrawerItem(
                label = { Text(strings.drawerDownloads, style = KitTheme.type.bodyMedium) },
                selected = false,
                onClick = { onNavigateSubPage(DashboardRoutes.DOWNLOADS) },
                icon = { Icon(Icons.AutoMirrored.Filled.List, contentDescription = null) },
                colors = itemColors,
                modifier = Modifier.testTag("drawer-item-downloads"),
            )
            NavigationDrawerItem(
                label = { Text(strings.drawerRefunds, style = KitTheme.type.bodyMedium) },
                selected = false,
                onClick = { onNavigateSubPage(DashboardRoutes.REFUNDS) },
                icon = { Icon(Icons.AutoMirrored.Filled.List, contentDescription = null) },
                colors = itemColors,
                modifier = Modifier.testTag("drawer-item-refunds"),
            )
            NavigationDrawerItem(
                label = { Text(strings.drawerKyc, style = KitTheme.type.bodyMedium) },
                selected = false,
                onClick = { onNavigateSubPage(DashboardRoutes.KYC) },
                icon = { Icon(Icons.Default.CheckCircle, contentDescription = null) },
                colors = itemColors,
                modifier = Modifier.testTag("drawer-item-kyc"),
            )
            NavigationDrawerItem(
                label = { Text(strings.drawerSupport, style = KitTheme.type.bodyMedium) },
                selected = false,
                onClick = { onNavigateSubPage(DashboardRoutes.PROFILE_SUPPORT) },
                icon = { Icon(Icons.Default.Info, contentDescription = null) },
                colors = itemColors,
                modifier = Modifier.testTag("drawer-item-support"),
            )
            NavigationDrawerItem(
                label = { Text(strings.drawerTerms, style = KitTheme.type.bodyMedium) },
                selected = false,
                onClick = { onNavigateSubPage(DashboardRoutes.PROFILE_TERMS) },
                icon = { Icon(Icons.AutoMirrored.Filled.List, contentDescription = null) },
                colors = itemColors,
                modifier = Modifier.testTag("drawer-item-terms"),
            )
            NavigationDrawerItem(
                label = { Text(strings.drawerPrivacy, style = KitTheme.type.bodyMedium) },
                selected = false,
                onClick = { onNavigateSubPage(DashboardRoutes.PROFILE_PRIVACY) },
                icon = { Icon(Icons.Default.Lock, contentDescription = null) },
                colors = itemColors,
                modifier = Modifier.testTag("drawer-item-privacy"),
            )
            NavigationDrawerItem(
                label = { Text(strings.drawerPermissions, style = KitTheme.type.bodyMedium) },
                selected = false,
                onClick = { onNavigateSubPage(DashboardRoutes.PROFILE_PERMISSIONS) },
                icon = { Icon(Icons.Default.Settings, contentDescription = null) },
                colors = itemColors,
                modifier = Modifier.testTag("drawer-item-permissions"),
            )
            NavigationDrawerItem(
                label = { Text(strings.drawerAbout, style = KitTheme.type.bodyMedium) },
                selected = false,
                onClick = onOpenAbout,
                icon = { Icon(Icons.Default.Info, contentDescription = null) },
                colors = itemColors,
                modifier = Modifier.testTag("drawer-item-about"),
            )

            KitDivider()
            Spacer(modifier = Modifier.weight(1f, fill = false))

            NavigationDrawerItem(
                label = { Text(strings.drawerSignOut, style = KitTheme.type.bodyMedium, color = colors.error) },
                selected = false,
                onClick = onRequestSignOut,
                icon = { Icon(Icons.Default.ExitToApp, contentDescription = null, tint = colors.error) },
                colors = itemColors,
                modifier = Modifier.testTag("drawer-item-signout"),
            )
        }
    }

@Composable
internal fun ServicesTabContent(
    services: ServiceConfig,
    hasUnfinished: (String) -> Boolean,
    language: String,
    onOpenModule: (AgentModule) -> Unit,
) {
    val strings = rememberAgentStrings()
    val modules = visibleModules(allAgentModules, services, hasUnfinished)
    val offers = modules.associate { it.id to serviceOffer(it.id, services, hasUnfinished(it.id)) }
    val resumeOnly = modules.filter { offers[it.id] == ServiceOffer.RESUME_ONLY }
    LazyVerticalGrid(
        columns = GridCells.Fixed(2),
        modifier = Modifier
            .fillMaxSize()
            .testTag("services-grid"),
        contentPadding = PaddingValues(16.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        if (resumeOnly.isNotEmpty()) {
            item(key = "service-off-notice", span = { GridItemSpan(maxLineSpan) }) {
                KitAlertBanner(
                    severity = KitAlertSeverity.Warning,
                    message = resumeOnly.joinToString { it.localizedTitle(language) } + ": " +
                        strings.serviceUnavailable,
                    modifier = Modifier.testTag("service-unavailable-notice"),
                )
            }
        }
        items(modules, key = { it.id }) { module ->
            KitSelectableTile(
                title = module.localizedTitle(language),
                subtitle = strings.serviceRegisterHint.takeIf { offers[module.id] == ServiceOffer.REGISTER },
                icon = module.icon,
                selected = false,
                onClick = { onOpenModule(module) },
                modifier = Modifier.testTag("service-tile-${module.id}"),
            )
        }
    }
}
