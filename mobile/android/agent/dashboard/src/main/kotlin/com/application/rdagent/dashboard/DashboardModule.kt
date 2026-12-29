package com.application.rdagent.dashboard

import com.application.rdagent.common.PAYMENT_SERVICE_IDS
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Home
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.navigation.NavGraphBuilder
import androidx.navigation.NavType
import androidx.navigation.compose.composable
import androidx.navigation.navArgument
import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.AgentModule
import com.application.rdagent.common.SessionState
import com.application.rdagent.common.api.generated.AppGetProfileTermsResponseDocumentsItemDocument
import com.application.rdagent.common.legal.LegalDocument
import com.application.rdagent.common.legal.LegalDocumentScreen
import com.application.rdagent.common.ui.ReceiptModel
import com.application.rdagent.common.ui.ReceiptScreen as CommonReceiptScreen
import com.application.rdagent.common.ui.createReceiptImageUri
import com.application.rdagent.common.ui.shareReceipt
import dev.rd.kit.ui.components.KitModalDialog
import kotlinx.coroutines.launch

object DashboardModule : AgentModule {
    override val id = "dashboard"
    override val titleKey = "service.dashboard.title"
    override val defaultTitle = "Home"
    override fun localizedTitle(lang: String): String = DashboardStrings.forLang(lang).homeTitle
    override val icon = Icons.Filled.Home
    override val startRoute: String = DashboardRoutes.HOME

    override fun register(graph: NavGraphBuilder, host: AgentHost) {
        graph.composable(DashboardRoutes.HOME) {
            DashboardHomeRoute(host, onBack = host.navigator::back)
        }

        graph.composable(DashboardRoutes.REPORTS) {
            DashboardReportsRoute(host, onBack = host.navigator::back)
        }

        graph.composable(DashboardRoutes.STATEMENT) {
            val vm = remember(host) { StatementViewModel(host) }
            val state by vm.state.collectAsState()
            val sessionState by host.session.state.collectAsState()
            val scope = rememberCoroutineScope()
            val agentCode = (sessionState as? SessionState.Active)?.agentCode

            LaunchedEffect(vm) {
                if (state.items.isEmpty() && !state.loading && state.error == null) {
                    vm.loadInitial()
                }
            }

            StatementScreen(
                state = state,
                agentCode = agentCode,
                sessionLocked = sessionState !is SessionState.Active,
                onBack = host.navigator::back,
                onRefresh = { scope.launch { vm.loadInitial() } },
                onRefreshWallet = { scope.launch { vm.refreshWallet() } },
                onLoadMore = { scope.launch { vm.loadMore() } },
                onApplyRange = { preset, custom ->
                    scope.launch { vm.applyRange(preset, custom) }
                },
                onOpenReceipt = { txnId -> host.navigator.openService(id, DashboardRoutes.receipt(txnId)) },
                onDismissOutcome = vm::dismissOutcomeError,
                onOpenReports = { host.navigator.openService(id, DashboardRoutes.REPORTS) },
            )
        }

        graph.composable(DashboardRoutes.PROFILE) {
            DashboardProfileRoute(host, onBack = host.navigator::back)
        }

        graph.composable(DashboardRoutes.PROFILE_DETAILS) {
            DashboardProfileDetailsRoute(host)
        }

        graph.composable(DashboardRoutes.PROFILE_SECURITY) {
            val vm = remember(host) { ProfileViewModel(host) }
            val state by vm.state.collectAsState()
            val biometricState = vm.biometricState?.collectAsState()?.value
            val scope = rememberCoroutineScope()
            LaunchedEffect(vm) { vm.load() }
            ProfileSecurityScreen(
                state = state,
                biometricState = biometricState,
                onSetBiometricEnabled = { enabled -> scope.launch { vm.setBiometricEnabled(enabled) } },
                onBack = host.navigator::back,
                onOpenChangePassword = {
                    host.navigator.openService(id, DashboardRoutes.PROFILE_CHANGE_PASSWORD)
                },
                onOpenChangeTpin = {
                    host.navigator.openService(id, DashboardRoutes.PROFILE_CHANGE_TPIN)
                },
            )
        }

        graph.composable(DashboardRoutes.PROFILE_CHANGE_PASSWORD) {
            val sessionState by host.session.state.collectAsState()
            val agentCode = (sessionState as? SessionState.Active)?.agentCode
            val vm = remember(host) { SecurityChangeViewModel(host) }
            val state by vm.state.collectAsState()
            val scope = rememberCoroutineScope()
            ProfileChangePasswordScreen(
                state = state,
                agentCode = agentCode,
                onSubmit = { currentPassword, newPassword, confirmPassword ->
                    scope.launch { vm.submitPasswordChange(currentPassword, newPassword, confirmPassword) }
                },
                onClearErrors = vm::clearPasswordErrors,
                onDismissOutcome = vm::dismissOutcome,
                onSuccessDone = host.navigator::back,
                onBack = host.navigator::back,
            )
        }

        graph.composable(DashboardRoutes.PROFILE_CHANGE_TPIN) {
            val sessionState by host.session.state.collectAsState()
            val agentCode = (sessionState as? SessionState.Active)?.agentCode
            val profileVm = remember(host) { ProfileViewModel(host) }
            val profileState by profileVm.state.collectAsState()
            val vm = remember(host) { SecurityChangeViewModel(host) }
            val state by vm.state.collectAsState()
            val scope = rememberCoroutineScope()
            LaunchedEffect(profileVm) { profileVm.load() }
            ProfileChangeTpinScreen(
                state = state,
                tpinSet = profileState.profile?.factors?.tpinSet ?: true,
                agentCode = agentCode,
                onSendOtp = { scope.launch { vm.sendTpinOtp() } },
                onTickTimer = vm::tickResendTimer,
                onSubmitChange = { otp, newTpin, confirmTpin ->
                    scope.launch { vm.submitTpinChange(otp, newTpin, confirmTpin) }
                },
                onSubmitSetup = { newTpin, confirmTpin ->
                    scope.launch { vm.submitTpinSetup(newTpin, confirmTpin) }
                },
                onClearErrors = vm::clearTpinErrors,
                onDismissOutcome = vm::dismissOutcome,
                onSuccessDone = host.navigator::back,
                onBack = host.navigator::back,
            )
        }

        graph.composable(DashboardRoutes.PROFILE_DEVICES) {
            val sessionState by host.session.state.collectAsState()
            val agentCode = (sessionState as? SessionState.Active)?.agentCode
            val vm = remember(host) { DevicesViewModel(host) }
            val state by vm.state.collectAsState()
            val scope = rememberCoroutineScope()
            LaunchedEffect(vm) { vm.load() }
            ProfileDevicesScreen(
                agentCode = agentCode,
                state = state,
                onBack = host.navigator::back,
                onRefresh = { scope.launch { vm.load() } },
                onSelectTab = vm::selectTab,
                onLoadSubscriptions = { scope.launch { vm.loadSubscriptions(reset = true) } },
                onLoadMoreSubscriptions = { scope.launch { vm.loadMoreSubscriptions() } },
                onLoadDispatches = { scope.launch { vm.loadDispatches(reset = true) } },
                onLoadMoreDispatches = { scope.launch { vm.loadMoreDispatches() } },
                onSelectBooking = vm::selectBooking,
                onDispatchMobileChange = vm::updateDispatchMobile,
                onLookupRecipient = { scope.launch { vm.lookupRecipient() } },
                onDispatchShippingChange = vm::updateDispatchShipping,
                onDispatchQuantityChange = vm::updateDispatchQuantity,
                onSubmitDispatch = { scope.launch { vm.submitDispatch() } },
                onCheckPendingDispatch = { scope.launch { vm.checkPendingDispatchStatus() } },
                onRetryPendingDispatch = { scope.launch { vm.retryPendingDispatch() } },
                onOpenDispatchDetail = { dispatchId -> scope.launch { vm.openDispatchDetail(dispatchId) } },
                onDismissDispatchReceipt = vm::dismissDispatchReceipt,
                onDismissDispatchOutcomeError = vm::dismissDispatchOutcomeError,
                sessionLocked = sessionState !is SessionState.Active,
                onRefreshWallet = { scope.launch { vm.refreshWallet() } },
                onStartBooking = vm::startBooking,
                onDismissBookingDialog = vm::dismissBookingDialog,
                onBookingQuantityChange = vm::updateBookingQuantity,
                onBookingFieldChange = vm::updateBookingField,
                onSubmitBooking = { scope.launch { vm.submitBooking() } },
                onResumePendingBooking = { scope.launch { vm.resumePendingBooking() } },
                onCheckPendingBookingStatus = { scope.launch { vm.checkPendingBookingStatus() } },
                onDismissBookingResult = vm::dismissBookingResult,
                onOpenBookingDetail = { bookingId -> scope.launch { vm.openBookingDetail(bookingId) } },
                onCloseBookingDetail = vm::closeBookingDetail,
            )
        }

        graph.composable(DashboardRoutes.PROFILE_COMMISSION) {
            val vm = remember(host) { CommissionViewModel(host) }
            val state by vm.state.collectAsState()
            val scope = rememberCoroutineScope()
            LaunchedEffect(vm) { vm.load() }
            ProfileCommissionScreen(
                state = state,
                onBack = host.navigator::back,
                onSelectTab = vm::selectTab,
                onSelectPreset = { preset -> scope.launch { vm.load(preset) } },
                onRefresh = { scope.launch { vm.load() } },
            )
        }

        graph.composable(DashboardRoutes.PROFILE_NETWORK_CONSENT) {
            val sessionState by host.session.state.collectAsState()
            val agentCode = (sessionState as? SessionState.Active)?.agentCode
            val vm = remember(host) { NetworkConsentViewModel(host) }
            val state by vm.state.collectAsState()
            val scope = rememberCoroutineScope()
            LaunchedEffect(vm) { vm.load() }
            ProfileNetworkConsentScreen(
                state = state,
                agentCode = agentCode,
                onBack = host.navigator::back,
                onRetry = { scope.launch { vm.load() } },
                onToggleCreditConsent = { scope.launch { vm.toggleCreditConsent() } },
                onOtpCodeChange = vm::updateOtpCode,
                onSendReversalOtp = { scope.launch { vm.sendReversalOtp() } },
                onVerifyReversalOtp = { scope.launch { vm.verifyReversalConsent() } },
                onWithdrawReversal = { scope.launch { vm.withdrawReversalConsent() } },
                onCancelOtp = vm::cancelOtp,
                onPollDelivery = { vm.pollOtpDelivery() },
                onDismissDialogError = vm::dismissDialogError,
            )
        }

        graph.composable(DashboardRoutes.PROFILE_TERMS) {
            val vm = remember(host) { ProfileViewModel(host) }
            val state by vm.state.collectAsState()
            val scope = rememberCoroutineScope()
            LaunchedEffect(vm) { vm.load() }
            ProfileTermsScreen(
                state = state,
                onBack = host.navigator::back,
                onReadTerms = { doc -> host.navigator.openService(id, DashboardRoutes.termsRead(doc.name.lowercase())) },
            )
        }

        graph.composable(
            route = DashboardRoutes.PROFILE_TERMS_READ_PATTERN,
            arguments = listOf(navArgument(DashboardRoutes.TERMS_ARG_DOC) { type = NavType.StringType }),
        ) { backStackEntry ->
            val docArg = backStackEntry.arguments?.getString(DashboardRoutes.TERMS_ARG_DOC).orEmpty()
            val vm = remember(host) { ProfileViewModel(host) }
            val state by vm.state.collectAsState()
            val scope = rememberCoroutineScope()
            LaunchedEffect(vm) { vm.load() }
            ProfileTermsReadScreen(
                document = AppGetProfileTermsResponseDocumentsItemDocument.entries
                    .firstOrNull { it.name.equals(docArg, ignoreCase = true) }
                    ?: AppGetProfileTermsResponseDocumentsItemDocument.TERMS,
                state = state,
                onBack = host.navigator::back,
                onAcceptTerms = { doc, version -> scope.launch { vm.acceptTerms(doc, version) } },
            )
        }

        graph.composable(DashboardRoutes.PROFILE_IIBF) {
            DashboardIibfRoute(host)
        }

        graph.composable(DashboardRoutes.PROFILE_PRIVACY) {
            LegalDocumentScreen(
                document = LegalDocument.PRIVACY,
                onBack = host.navigator::back,
                onOpenDocument = { host.navigator.openService(id, DashboardRoutes.PROFILE_GRIEVANCE) },
            )
        }

        graph.composable(DashboardRoutes.PROFILE_GRIEVANCE) {
            LegalDocumentScreen(document = LegalDocument.GRIEVANCE, onBack = host.navigator::back)
        }

        graph.composable(DashboardRoutes.PROFILE_PERMISSIONS) {
            LegalDocumentScreen(
                document = LegalDocument.PERMISSIONS,
                onBack = host.navigator::back,
                onOpenDocument = { host.navigator.openService(id, DashboardRoutes.PROFILE_PRIVACY) },
            )
        }

        graph.composable(
            route = DashboardRoutes.PROFILE_SUPPORT_PATTERN,
            arguments = listOf(
                navArgument(DashboardRoutes.SUPPORT_ARG_SERVICE) {
                    type = NavType.StringType
                    nullable = true
                    defaultValue = null
                },
                navArgument(DashboardRoutes.SUPPORT_ARG_REFERENCE) {
                    type = NavType.StringType
                    nullable = true
                    defaultValue = null
                },
            ),
        ) { backStackEntry ->
            val initialService = backStackEntry.arguments?.getString(DashboardRoutes.SUPPORT_ARG_SERVICE)
            val initialReference = backStackEntry.arguments?.getString(DashboardRoutes.SUPPORT_ARG_REFERENCE)
            val sessionState by host.session.state.collectAsState()
            val agentCode = (sessionState as? SessionState.Active)?.agentCode
            val vm = remember(host, initialService, initialReference) {
                SupportViewModel(host, initialService = initialService, initialReference = initialReference)
            }
            val state by vm.state.collectAsState()
            val scope = rememberCoroutineScope()

            LaunchedEffect(vm) {
                vm.refreshServices()
                vm.loadTickets(page = 1)
            }

            SupportScreen(
                agentCode = agentCode,
                state = state,
                onBack = host.navigator::back,
                onSelectService = vm::onSelectService,
                onTransactionRefChange = vm::onTransactionRefChange,
                onLookupTransaction = { scope.launch { vm.lookupTransaction() } },
                onSubjectChange = vm::onSubjectChange,
                onDescriptionChange = vm::onDescriptionChange,
                onSubmitTicket = { scope.launch { vm.submitTicket() } },
                onRetryList = { scope.launch { vm.loadTickets(state.page) } },
                onPrevPage = { scope.launch { vm.loadTickets((state.page - 1).coerceAtLeast(1)) } },
                onNextPage = { scope.launch { vm.loadTickets(state.page + 1) } },
                onToggleTicket = { ticketId -> scope.launch { vm.toggleTicketDetail(ticketId) } },
                onRetryDetail = { ticketId -> scope.launch { vm.loadTicketDetail(ticketId) } },
                onRemarkTextChange = vm::onRemarkTextChange,
                onSubmitRemark = { scope.launch { vm.submitRemark() } },
                onOpenGrievance = { host.navigator.openService(id, DashboardRoutes.PROFILE_GRIEVANCE) },
            )
        }

        graph.composable(DashboardRoutes.PROFILE_REFERRALS) {
            val vm = remember(host) { ProfileViewModel(host) }
            val state by vm.state.collectAsState()
            val scope = rememberCoroutineScope()
            LaunchedEffect(vm) { vm.loadReferrals() }
            ProfileReferralsScreen(
                state = state,
                onBack = host.navigator::back,
                onRefresh = { scope.launch { vm.loadReferrals() } },
            )
        }

        graph.composable(DashboardRoutes.DOWNLOADS) {
            DashboardDownloadsRoute(host)
        }

        graph.composable(DashboardRoutes.REFUNDS) {
            DashboardRefundsRoute(host)
        }

        graph.composable(DashboardRoutes.KYC) {
            DashboardKycRoute(host)
        }

        graph.composable(
            route = DashboardRoutes.RECEIPT_PATTERN,
            arguments = listOf(navArgument(DashboardRoutes.RECEIPT_ARG_ID) { type = NavType.StringType }),
        ) { backStackEntry ->
            val txnId = backStackEntry.arguments?.getString(DashboardRoutes.RECEIPT_ARG_ID).orEmpty()
            val vm = remember(host, txnId) { ReceiptViewModel(host) }
            val state by vm.state.collectAsState()
            val sessionState by host.session.state.collectAsState()
            val scope = rememberCoroutineScope()
            val agentCode = (sessionState as? SessionState.Active)?.agentCode

            LaunchedEffect(vm, txnId) {
                if (txnId.isNotBlank()) vm.load(txnId)
            }

            ReceiptRouteScreen(
                state = state,
                agentCode = agentCode,
                onBack = host.navigator::back,
                onRetry = { scope.launch { if (txnId.isNotBlank()) vm.load(txnId) } },
                onRaiseComplaint = { service, reference ->
                    host.navigator.openSupport(service = service, reference = reference)
                },
            )
        }
    }
}

/**
 * Home shortcuts for the [offered] services, in the usual order. One without a module in this build
 * (insurance) would do nothing on tap, so it is left out.
 */
internal fun homeShortcuts(offered: Set<String>, moduleIds: Set<String>?): List<String> {
    val known = DashboardServiceLabels.allReportServices.filter { it in offered }
    val extras = offered.filter { it !in DashboardServiceLabels.allReportServices && it != "dashboard" }
    return (known + extras).filter { moduleIds?.contains(it) != false }
}

/**
 * Home screen with its view model. Used by the pushed route (with Back) and by the app frame's
 * bottom tab (no Back; the frame passes its own top-bar actions).
 */
@Composable
fun DashboardHomeRoute(
    host: AgentHost,
    onBack: (() -> Unit)?,
    frameActions: (@Composable () -> Unit)? = null,
    onOpenDrawer: (() -> Unit)? = null,
    brandLogo: (@Composable () -> Unit)? = null,
) {
    val vm = remember(host) { HomeViewModel(host) }
    val state by vm.state.collectAsState()
    val services by host.services.collectAsState()
    val sessionState by host.session.state.collectAsState()
    val scope = rememberCoroutineScope()
    val agentCode = (sessionState as? SessionState.Active)?.agentCode

    val orderedServices = remember(services) {
        val unfinished = PAYMENT_SERVICE_IDS.filter {
            services.enabledServices.isNotEmpty() && host.money.pendingRecords(it).isNotEmpty()
        }
        homeShortcuts(services.enabledServices + services.registerServices + unfinished, host.moduleIds)
    }

    val kycVm = remember(host) { KycViewModel(host) }
    val kycState by kycVm.state.collectAsState()

    LaunchedEffect(vm) {
        vm.load(isRefresh = false)
    }
    LaunchedEffect(kycVm) {
        kycVm.load()
    }

    HomeScreen(
        state = state,
        enabledServiceCodes = orderedServices,
        registerServiceCodes = services.registerServices - services.enabledServices,
        agentCode = agentCode,
        sessionLocked = sessionState !is SessionState.Active,
        kycBanner = kycState.kyc,
        onOpenKyc = { host.navigator.openService(DashboardModule.id, DashboardRoutes.KYC) },
        onBack = onBack,
        frameActions = frameActions,
        onOpenDrawer = onOpenDrawer,
        brandLogo = brandLogo,
        onRefresh = { scope.launch { vm.load(isRefresh = true) } },
        onSelectRecentFilter = vm::selectRecentFilter,
        onOpenService = { serviceId -> host.navigator.openService(serviceId) },
        onOpenStatement = { host.navigator.openService(DashboardModule.id, DashboardRoutes.STATEMENT) },
        onOpenReports = { host.navigator.openService(DashboardModule.id, DashboardRoutes.REPORTS) },
        onOpenReceipt = { txnId -> host.navigator.openService(DashboardModule.id, DashboardRoutes.receipt(txnId)) },
        onDismissOutcome = vm::dismissOutcomeError,
    )
}

/**
 * Reports screen with its view model. Used by the pushed route (with Back) and by the app frame's
 * bottom tab (no Back; the frame passes its own top-bar actions).
 */
@Composable
fun DashboardReportsRoute(
    host: AgentHost,
    onBack: (() -> Unit)?,
    frameActions: (@Composable () -> Unit)? = null,
    viewModel: ReportsViewModel? = null,
) {
    val vm = viewModel ?: remember(host) { ReportsViewModel(host) }
    val state by vm.state.collectAsState()
    val sessionState by host.session.state.collectAsState()
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val agentCode = (sessionState as? SessionState.Active)?.agentCode
    var previewReceipt by remember { mutableStateOf<ReceiptModel?>(null) }

    LaunchedEffect(vm) {
        if (state.rows.isEmpty() && !state.loading && state.error == null) {
            vm.loadInitial()
        }
    }

    ReportsScreen(
        state = state,
        availableServices = vm.availableServices,
        agentCode = agentCode,
        onBack = onBack,
        frameActions = frameActions,
        onRefresh = { scope.launch { vm.loadInitial() } },
        onLoadMore = { scope.launch { vm.loadMore() } },
        onSelectService = { service -> scope.launch { vm.selectService(service) } },
        onApplyFilters = { service, status, preset, custom ->
            scope.launch { vm.applyFilters(service, status, preset, custom) }
        },
        onApplyFiltersFull = { service, status, preset, custom, search, svcFilters ->
            scope.launch { vm.applyFilters(service, status, preset, custom, search, svcFilters) }
        },
        onClearFilters = { scope.launch { vm.clearFilters() } },
        supportsDetailForRow = vm::supportsDetailForRow,
        onRowClick = { rowId ->
            if (vm.supportsDetailForRow(rowId)) {
                host.navigator.openService(DashboardModule.id, DashboardRoutes.receipt(rowId))
            }
        },
        onInvoiceClick = { rowId ->
            if (vm.supportsDetailForRow(rowId)) {
                host.navigator.openService(DashboardModule.id, DashboardRoutes.receipt(rowId))
            } else {
                vm.itemById(rowId)?.let { item ->
                    previewReceipt = item.toReceiptModel(host.language.value)
                }
            }
        },
        onOpenStatement = { host.navigator.openService(DashboardModule.id, DashboardRoutes.STATEMENT) },
        onDismissOutcome = vm::dismissOutcomeError,
        onExport = { scope.launch { vm.export() } },
        onExportSaved = vm::onExportSaved,
    )

    val strings = rememberDashboardStrings()
    val localReceipt = previewReceipt
    if (localReceipt != null) {
        KitModalDialog(
            title = strings.receiptTitle,
            onDismissRequest = { previewReceipt = null },
            confirmLabel = strings.closeLabel,
            onConfirm = { previewReceipt = null },
        ) {
            CommonReceiptScreen(
                receipt = localReceipt,
                onShare = {
                    scope.launch {
                        val uri = createReceiptImageUri(context, localReceipt)
                        shareReceipt(context, uri)
                    }
                },
                onDone = { previewReceipt = null },
            )
        }
    }
}

/**
 * Profile screen with its view model. Used by the pushed route (with Back) and by the app frame's
 * bottom tab (no Back; the frame passes its own top-bar actions).
 */
@Composable
fun DashboardProfileRoute(
    host: AgentHost,
    onBack: (() -> Unit)?,
    frameActions: (@Composable () -> Unit)? = null,
) {
    val vm = remember(host) { ProfileViewModel(host) }
    val state by vm.state.collectAsState()
    val biometricState = vm.biometricState?.collectAsState()?.value
    val scope = rememberCoroutineScope()

    LaunchedEffect(vm) {
        vm.load()
    }

    ProfileScreen(
        state = state,
        biometricState = biometricState,
        onSetBiometricEnabled = { enabled -> scope.launch { vm.setBiometricEnabled(enabled) } },
        onBack = onBack,
        frameActions = frameActions,
        onRefresh = { scope.launch { vm.load() } },
        onAcceptTerms = { doc, version ->
            scope.launch { vm.acceptTerms(doc, version) }
        },
        onSignOut = { scope.launch { vm.signOut() } },
        onDismissOutcome = vm::dismissOutcome,
        onOpenDetails = { host.navigator.openService(DashboardModule.id, DashboardRoutes.PROFILE_DETAILS) },
        onOpenSecurity = { host.navigator.openService(DashboardModule.id, DashboardRoutes.PROFILE_SECURITY) },
        onOpenDevices = { host.navigator.openService(DashboardModule.id, DashboardRoutes.PROFILE_DEVICES) },
        onOpenCommission = { host.navigator.openService(DashboardModule.id, DashboardRoutes.PROFILE_COMMISSION) },
        onOpenTerms = { host.navigator.openService(DashboardModule.id, DashboardRoutes.PROFILE_TERMS) },
        onOpenIibf = { host.navigator.openService(DashboardModule.id, DashboardRoutes.PROFILE_IIBF) },
        onOpenSupport = { host.navigator.openService(DashboardModule.id, DashboardRoutes.PROFILE_SUPPORT) },
        onOpenReferrals = { host.navigator.openService(DashboardModule.id, DashboardRoutes.PROFILE_REFERRALS) },
        onOpenNetworkConsent = { host.navigator.openService(DashboardModule.id, DashboardRoutes.PROFILE_NETWORK_CONSENT) },
        onOpenDownloads = { host.navigator.openService(DashboardModule.id, DashboardRoutes.DOWNLOADS) },
        onOpenRefunds = { host.navigator.openService(DashboardModule.id, DashboardRoutes.REFUNDS) },
        onOpenKyc = { host.navigator.openService(DashboardModule.id, DashboardRoutes.KYC) },
    )
}
