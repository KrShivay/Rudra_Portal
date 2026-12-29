package com.application.rdsales

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.List
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.DateRange
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Warning
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.ViewModelStore
import androidx.lifecycle.ViewModelStoreOwner
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.createSavedStateHandle
import androidx.lifecycle.repeatOnLifecycle
import androidx.lifecycle.viewmodel.CreationExtras
import dev.rd.kit.location.KitLocationGate
import dev.rd.kit.location.LocationFixCoordinator
import dev.rd.kit.ui.components.LocalKitStrings

@OptIn(ExperimentalComposeUiApi::class)
@Composable
fun SalesRoot(
    locationCoordinator: LocationFixCoordinator = LocationFixCoordinator.shared,
) {
    val language by SalesGraph.language.collectAsState()
    val strings = remember(language) { SalesStrings.forLang(language) }
    val sessionState by SalesGraph.session.state.collectAsState()
    val context = LocalContext.current
    val owner: ViewModelStoreOwner = remember(context) {
        (context as? ViewModelStoreOwner) ?: object : ViewModelStoreOwner {
            override val viewModelStore = ViewModelStore()
        }
    }

    val signInVm: SalesSignInViewModel = remember(owner) {
        ViewModelProvider(
            owner,
            object : ViewModelProvider.Factory {
                @Suppress("UNCHECKED_CAST")
                override fun <T : ViewModel> create(modelClass: Class<T>, extras: CreationExtras): T {
                    val handle = runCatching { extras.createSavedStateHandle() }
                        .getOrElse { SavedStateHandle() }
                    return SalesSignInViewModel(
                        savedStateHandle = handle,
                        authApi = SalesGraph.authApi,
                        session = SalesGraph.session,
                        tokenStore = SalesGraph.tokenStore,
                        deviceKeys = SalesGraph.deviceKeys,
                        deviceModel = SalesGraph.deviceModel,
                        appVersion = SalesGraph.appVersion,
                        langProvider = { SalesGraph.language.value },
                    ) as T
                }
            },
        )[SalesSignInViewModel::class.java]
    }
    val signInState by signInVm.state.collectAsState()

    val registeredDestinations = remember {
        listOf(
            SalesMenuDestination(
                id = "sales.attendance.self",
                titleEn = SalesStrings.forLang("en").attendance.menuTitle,
                titleHi = SalesStrings.forLang("hi").attendance.menuTitle,
                icon = Icons.Filled.DateRange,
                testTag = "sales-menu-attendance",
            ),
            SalesMenuDestination(
                id = "sales.leads.read",
                titleEn = SalesStrings.forLang("en").leads.menuTitle,
                titleHi = SalesStrings.forLang("hi").leads.menuTitle,
                icon = Icons.Filled.CheckCircle,
                testTag = "sales-menu-leads",
            ),
            SalesMenuDestination(
                id = "sales.leads.create",
                titleEn = SalesStrings.forLang("en").leads.newLeadMenuTitle,
                titleHi = SalesStrings.forLang("hi").leads.newLeadMenuTitle,
                icon = Icons.Filled.Add,
                testTag = "sales-menu-new-lead",
            ),
            SalesMenuDestination(
                id = "sales.joiners.read",
                titleEn = SalesStrings.forLang("en").joiners.menuTitle,
                titleHi = SalesStrings.forLang("hi").joiners.menuTitle,
                icon = Icons.Filled.Person,
                testTag = "sales-menu-joiners",
            ),
            SalesMenuDestination(
                id = "sales.overdue.read",
                titleEn = SalesStrings.forLang("en").overdue.menuTitle,
                titleHi = SalesStrings.forLang("hi").overdue.menuTitle,
                icon = Icons.Filled.Warning,
                testTag = "sales-menu-overdue",
            ),
            SalesMenuDestination(
                id = "sales.dsr.read",
                titleEn = SalesStrings.forLang("en").dsr.menuTitle,
                titleHi = SalesStrings.forLang("hi").dsr.menuTitle,
                icon = Icons.AutoMirrored.Filled.List,
                testTag = "sales-menu-dsr",
            ),
            SalesMenuDestination(
                id = "sales.reports.read",
                titleEn = SalesStrings.forLang("en").reports.menuTitle,
                titleHi = SalesStrings.forLang("hi").reports.menuTitle,
                icon = Icons.AutoMirrored.Filled.List,
                testTag = "sales-menu-reports",
            ),
        )
    }

    val homeVm: SalesHomeViewModel = remember(owner) {
        ViewModelProvider(
            owner,
            object : ViewModelProvider.Factory {
                @Suppress("UNCHECKED_CAST")
                override fun <T : ViewModel> create(modelClass: Class<T>, extras: CreationExtras): T {
                    return SalesHomeViewModel(
                        authApi = SalesGraph.authApi,
                        session = SalesGraph.session,
                        registeredDestinations = registeredDestinations,
                        langProvider = { SalesGraph.language.value },
                    ) as T
                }
            },
        )[SalesHomeViewModel::class.java]
    }
    val homeState by homeVm.state.collectAsState()
    var activeScreen by rememberSaveable { mutableStateOf("home") }
    var showConsentFromProfile by rememberSaveable { mutableStateOf(false) }
    var consentSeen by rememberSaveable { mutableStateOf(true) }

    LaunchedEffect(signInVm) {
        signInVm.bootstrap()
    }
    LaunchedEffect(sessionState) {
        val notice = if (sessionState is SalesSessionState.SignedOut && SalesGraph.session.consumeSessionReplaced()) {
            SalesStrings.forLang(SalesGraph.language.value).sessionReplacedMessage
        } else {
            null
        }
        signInVm.onSessionStateChanged(sessionState, notice)
        if (sessionState is SalesSessionState.Active) {
            homeVm.loadProfile()
        }
    }
    val activeProfile = (homeState as? SalesHomeUiState.Ready)?.profile
    val lifecycleOwner = LocalLifecycleOwner.current
    LaunchedEffect(sessionState, lifecycleOwner) {
        if (sessionState is SalesSessionState.Active) {
            // Every return to the app resumes tracking and any waiting offline leads.
            lifecycleOwner.repeatOnLifecycle(Lifecycle.State.STARTED) {
                SalesGraph.tracking.onAppOpen()
                val empId = SalesGraph.activeEmployeeStore.get()
                if (!empId.isNullOrBlank()) {
                    SalesGraph.resumePendingLeadUploads(empId)
                }
            }
        }
    }
    LaunchedEffect(activeProfile?.employeeId) {
        val empId = activeProfile?.employeeId
        if (!empId.isNullOrBlank()) {
            consentSeen = SalesGraph.consentStore.hasSeenCurrentVersion(empId)
            SalesGraph.resumePendingLeadUploads(empId)
        }
    }

    CompositionLocalProvider(LocalKitStrings provides strings.kitStrings) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .semantics { testTagsAsResourceId = true },
        ) {
            KitLocationGate(
                strings = strings.locationStrings,
                coordinator = locationCoordinator,
            ) {
                if (signInState.authenticated && sessionState is SalesSessionState.Active) {
                    val profile = activeProfile
                    val empId = profile?.employeeId?.takeIf { it.isNotBlank() }
                        ?: SalesGraph.activeEmployeeStore.get()?.takeIf { it.isNotBlank() }
                    when {
                        empId != null && profile != null && !consentSeen -> {
                            SalesConsentNoticeScreen(
                                strings = strings.consent,
                                requiresAcknowledgement = true,
                                onAccept = {
                                    SalesGraph.consentStore.markSeen(empId)
                                    consentSeen = true
                                },
                                onBack = {},
                            )
                        }
                        showConsentFromProfile -> {
                            SalesConsentNoticeScreen(
                                strings = strings.consent,
                                requiresAcknowledgement = false,
                                onAccept = { showConsentFromProfile = false },
                                onBack = { showConsentFromProfile = false },
                            )
                        }
                        empId != null && activeScreen == "sales.attendance.self" -> {
                            val attVm = remember(owner, empId) {
                                ViewModelProvider(
                                    owner,
                                    object : ViewModelProvider.Factory {
                                        @Suppress("UNCHECKED_CAST")
                                        override fun <T : ViewModel> create(modelClass: Class<T>, extras: CreationExtras): T {
                                            return SalesAttendanceViewModel(
                                                employeeId = empId,
                                                api = SalesGraph.attendanceApi,
                                                authHeadersProvider = { SalesGraph.session.authHeaders() },
                                                sdkSessions = SalesGraph.sdkSessions,
                                                pendingStore = SalesGraph.pendingPunchStore,
                                                mediaStore = SalesGraph.mediaStore,
                                                disclosureStore = SalesGraph.disclosureStore,
                                                onPunchTracking = { SalesGraph.tracking.onPunch(it) },
                                                onSessionExpired = { SalesGraph.session.handleUnauthorized(it) },
                                                geoProvider = { SalesGraph.currentGeoFix() },
                                                langProvider = { SalesGraph.language.value },
                                            ) as T
                                        }
                                    },
                                ).get("sales_att_$empId", SalesAttendanceViewModel::class.java)
                            }
                            SalesAttendanceRoute(
                                vm = attVm,
                                strings = strings,
                                onBack = { activeScreen = "home" },
                            )
                        }
                        // Wait for the profile: the view model keeps the permissions it starts with.
                        empId != null && profile != null &&
                            (activeScreen == "sales.leads.read" || activeScreen == "sales.leads.create") -> {
                            val perms = profile.permissions
                            val initialMode = if (activeScreen == "sales.leads.create") {
                                SalesLeadScreenMode.CREATE
                            } else {
                                SalesLeadScreenMode.LIST
                            }
                            val leadsVm = remember(owner, empId, activeScreen) {
                                ViewModelProvider(
                                    owner,
                                    object : ViewModelProvider.Factory {
                                        @Suppress("UNCHECKED_CAST")
                                        override fun <T : ViewModel> create(modelClass: Class<T>, extras: CreationExtras): T {
                                            return SalesLeadsViewModel(
                                                employeeId = empId,
                                                permissions = perms,
                                                api = SalesGraph.leadsApi,
                                                authHeadersProvider = { SalesGraph.session.authHeaders() },
                                                sdkSessions = SalesGraph.sdkSessions,
                                                draftStore = SalesGraph.leadDraftStore,
                                                queueStore = SalesGraph.leadQueueStore,
                                                mediaStore = SalesGraph.mediaStore,
                                                queueSender = SalesGraph.leadQueueSender,
                                                enqueueWorker = { id -> SalesLeadUploadWorker.enqueue(SalesGraph.appContext, id) },
                                                geoProvider = { SalesGraph.currentGeoFix() },
                                                resolveAddress = { fix -> SalesGraph.resolveAddressForGeo(fix) },
                                                onSessionExpired = { SalesGraph.session.handleUnauthorized(it) },
                                                langProvider = { SalesGraph.language.value },
                                                initialMode = initialMode,
                                                onboardingBaseUrl = SalesGraph.backendFactory.onboardingBaseUrl,
                                                onboardingDebugHostAddress = SalesGraph.backendFactory.onboardingDebugHostAddress,
                                                visitsApi = SalesGraph.visitsApi,
                                                visitQueueStore = SalesGraph.visitQueueStore,
                                                visitQueueSender = SalesGraph.visitQueueSender,
                                                visitOptionsCache = SalesGraph.visitOptionsCache,
                                            ) as T
                                        }
                                    },
                                ).get("sales_leads_${empId}_$activeScreen", SalesLeadsViewModel::class.java)
                            }
                            SalesLeadsRoute(
                                vm = leadsVm,
                                strings = strings,
                                onBack = {
                                    leadsVm.resetScreen()
                                    activeScreen = "home"
                                },
                            )
                        }
                        empId != null && profile != null && activeScreen == "sales.joiners.read" -> {
                            val perms = profile.permissions
                            val joinersVm = remember(owner, empId) {
                                ViewModelProvider(
                                    owner,
                                    object : ViewModelProvider.Factory {
                                        @Suppress("UNCHECKED_CAST")
                                        override fun <T : ViewModel> create(modelClass: Class<T>, extras: CreationExtras): T {
                                            return SalesJoinersViewModel(
                                                employeeId = empId,
                                                permissions = perms,
                                                joinersApi = SalesGraph.joinersApi,
                                                visitsApi = SalesGraph.visitsApi,
                                                leadPhotoBytes = { headers, leadId -> SalesGraph.leadsApi.photoBytes(headers, leadId) },
                                                teamList = { headers -> SalesGraph.leadsApi.teamList(headers, limit = 100, offset = 0).items },
                                                authHeadersProvider = { SalesGraph.session.authHeaders() },
                                                mediaStore = SalesGraph.mediaStore,
                                                visitQueueStore = SalesGraph.visitQueueStore,
                                                visitQueueSender = SalesGraph.visitQueueSender,
                                                visitOptionsCache = SalesGraph.visitOptionsCache,
                                                enqueueWorker = { id -> SalesLeadUploadWorker.enqueue(SalesGraph.appContext, id) },
                                                geoProvider = { SalesGraph.currentGeoFix() },
                                                onSessionExpired = { SalesGraph.session.handleUnauthorized(it) },
                                                langProvider = { SalesGraph.language.value },
                                            ) as T
                                        }
                                    },
                                ).get("sales_joiners_$empId", SalesJoinersViewModel::class.java)
                            }
                            SalesJoinersRoute(
                                vm = joinersVm,
                                strings = strings,
                                onBack = {
                                    joinersVm.resetScreen()
                                    activeScreen = "home"
                                },
                            )
                        }
                        empId != null && profile != null && activeScreen == "sales.overdue.read" -> {
                            val perms = profile.permissions
                            val overdueVm = remember(owner, empId) {
                                ViewModelProvider(
                                    owner,
                                    object : ViewModelProvider.Factory {
                                        @Suppress("UNCHECKED_CAST")
                                        override fun <T : ViewModel> create(modelClass: Class<T>, extras: CreationExtras): T {
                                            return SalesOverdueViewModel(
                                                employeeId = empId,
                                                permissions = perms,
                                                api = SalesGraph.overdueApi,
                                                teamList = { headers -> SalesGraph.leadsApi.teamList(headers, limit = 100, offset = 0).items },
                                                authHeadersProvider = { SalesGraph.session.authHeaders() },
                                                mediaStore = SalesGraph.mediaStore,
                                                queueStore = SalesGraph.visitQueueStore,
                                                queueSender = SalesGraph.visitQueueSender,
                                                optionsCache = SalesGraph.overdueOptionsCache,
                                                enqueueWorker = { id -> SalesLeadUploadWorker.enqueue(SalesGraph.appContext, id) },
                                                geoProvider = { SalesGraph.currentGeoFix() },
                                                onSessionExpired = { SalesGraph.session.handleUnauthorized(it) },
                                                langProvider = { SalesGraph.language.value },
                                            ) as T
                                        }
                                    },
                                ).get("sales_overdue_$empId", SalesOverdueViewModel::class.java)
                            }
                            SalesOverdueRoute(
                                vm = overdueVm,
                                strings = strings,
                                language = language,
                                onBack = {
                                    overdueVm.resetScreen()
                                    activeScreen = "home"
                                },
                            )
                        }
                        empId != null && profile != null && activeScreen == "sales.dsr.read" -> {
                            val perms = profile.permissions
                            val dsrVm = remember(owner, empId) {
                                ViewModelProvider(
                                    owner,
                                    object : ViewModelProvider.Factory {
                                        @Suppress("UNCHECKED_CAST")
                                        override fun <T : ViewModel> create(modelClass: Class<T>, extras: CreationExtras): T {
                                            return SalesDsrViewModel(
                                                employeeId = empId,
                                                permissions = perms,
                                                api = SalesGraph.dsrApi,
                                                authHeadersProvider = { SalesGraph.session.authHeaders() },
                                                onSessionExpired = { SalesGraph.session.handleUnauthorized(it) },
                                                langProvider = { SalesGraph.language.value },
                                            ) as T
                                        }
                                    },
                                ).get("sales_dsr_$empId", SalesDsrViewModel::class.java)
                            }
                            SalesDsrRoute(
                                vm = dsrVm,
                                strings = strings,
                                onBack = {
                                    dsrVm.resetScreen()
                                    activeScreen = "home"
                                },
                            )
                        }
                        empId != null && profile != null && activeScreen == "sales.reports.read" -> {
                            val perms = profile.permissions
                            val reportsVm = remember(owner, empId) {
                                ViewModelProvider(
                                    owner,
                                    object : ViewModelProvider.Factory {
                                        @Suppress("UNCHECKED_CAST")
                                        override fun <T : ViewModel> create(modelClass: Class<T>, extras: CreationExtras): T {
                                            return SalesReportsViewModel(
                                                permissions = perms,
                                                api = SalesGraph.reportsApi,
                                                authHeadersProvider = { SalesGraph.session.authHeaders() },
                                                onSessionExpired = { SalesGraph.session.handleUnauthorized(it) },
                                                langProvider = { SalesGraph.language.value },
                                            ) as T
                                        }
                                    },
                                ).get("sales_reports_$empId", SalesReportsViewModel::class.java)
                            }
                            SalesReportsRoute(
                                vm = reportsVm,
                                strings = strings,
                                onBack = {
                                    reportsVm.resetScreen()
                                    activeScreen = "home"
                                },
                            )
                        }
                        else -> SalesHomeShell(
                            state = homeState,
                            language = language,
                            strings = strings,
                            onRetryLoad = { homeVm.loadProfile() },
                            onSelectLanguage = { SalesGraph.setLanguage(it) },
                            onSignOut = {
                                activeScreen = "home"
                                showConsentFromProfile = false
                                homeVm.signOut()
                            },
                            onOpenDestination = { dest -> activeScreen = dest.id },
                            onOpenConsentNotice = { showConsentFromProfile = true },
                        )
                    }
                } else {
                    activeScreen = "home"
                    showConsentFromProfile = false
                    SalesSignInScreen(
                        state = signInState,
                        strings = strings,
                        developerPanel = SalesGraph.backendFactory.developerPanel,
                        onRefreshCaptcha = { signInVm.refreshCaptcha() },
                        onSubmitLogin = { mobile, captcha -> signInVm.submitLogin(mobile, captcha) },
                        onSubmitOtp = { code -> signInVm.submitOtp(code) },
                        onResendOtp = { signInVm.resendOtp() },
                        onChangeNumber = { signInVm.changeNumber() },
                        onDismissSessionNotice = { signInVm.dismissSessionNotice() },
                        onDismissOutcomeError = { signInVm.dismissOutcomeError() },
                    )
                }
            }
        }
    }
}
