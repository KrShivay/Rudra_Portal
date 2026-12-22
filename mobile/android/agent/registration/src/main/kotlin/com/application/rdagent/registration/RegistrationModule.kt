package com.application.rdagent.registration

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.navigation.NavGraphBuilder
import androidx.navigation.compose.composable
import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.AgentModule
import com.application.rdagent.common.aeps.RdPidOptionsCaptureProvider
import com.application.rdagent.common.aeps.RdPidOptionsOutcome
import java.util.WeakHashMap
import kotlinx.coroutines.launch

/**
 * CORE-6f-3: the single Registration screen. Reached from the app drawer (not a service tile: it
 * is not an entitlement), by server redirects and by `rd://registration[/<option>]` links.
 */
object RegistrationModule : AgentModule {
    override val id = "registration"
    override val titleKey = "service.registration.title"
    override val defaultTitle = "Registration"
    override fun localizedTitle(lang: String): String = RegistrationStrings.title(lang)
    override val icon = Icons.Filled.CheckCircle
    override val startRoute: String = RegistrationLinks.LIST_ROUTE

    private val optionPattern = Regex("^[a-z][a-z0-9_-]{0,63}$")

    private class Holder(val host: AgentHost) {
        private val api = HostRegistrationApi(host)
        val list = RegistrationListViewModel(api) { host.language.value }
        private val flows = HashMap<String, RegistrationFlowViewModel>()

        @Synchronized
        fun flow(option: String): RegistrationFlowViewModel = flows.getOrPut(option) {
            RegistrationFlowViewModel(
                option = option,
                api = api,
                langProvider = { host.language.value },
                capture = { pidOptions ->
                    (host.rdCaptureProvider as? RdPidOptionsCaptureProvider)?.captureWithPidOptions(pidOptions)
                        ?: RdPidOptionsOutcome.RdMissing
                },
            )
        }
    }

    private val holders = WeakHashMap<AgentHost, Holder>()

    private fun holderFor(host: AgentHost): Holder = synchronized(holders) {
        holders.getOrPut(host) { Holder(host) }
    }

    override fun onSessionEnded() {
        synchronized(holders) { holders.clear() }
        RegistrationRedirects.reset()
    }

    /** Opens a validated link from inside the registration screens. */
    private fun openFromScreen(host: AgentHost, link: RegistrationLink) {
        val option = link.option
        if (option == null) host.navigator.back() else host.navigator.openService(id, RegistrationLinks.optionRoute(option))
    }

    override fun register(graph: NavGraphBuilder, host: AgentHost) {
        graph.composable(RegistrationLinks.LIST_ROUTE) {
            val holder = remember(host) { holderFor(host) }
            val vm = holder.list
            val state by vm.state.collectAsState()
            val lang by host.language.collectAsState()
            val scope = rememberCoroutineScope()

            LaunchedEffect(vm) { vm.load() }
            LaunchedEffect(state.pendingRedirect) {
                val link = state.pendingRedirect ?: return@LaunchedEffect
                vm.consumeRedirect()
                if (link.option != null) openFromScreen(host, link)
            }
            LaunchedEffect(state.sessionExpired) {
                if (state.sessionExpired) host.navigator.sessionExpired()
            }

            RegistrationListScreen(
                state = state,
                lang = lang,
                onBack = host.navigator::back,
                onOpen = { option -> host.navigator.openService(id, RegistrationLinks.optionRoute(option)) },
                onReload = { scope.launch { vm.load() } },
            )
        }

        graph.composable(RegistrationLinks.OPTION_ROUTE) { entry ->
            val option = entry.arguments?.getString("option")?.takeIf { optionPattern.matches(it) }
            if (option == null) {
                LaunchedEffect(Unit) { host.navigator.back() }
                return@composable
            }
            val holder = remember(host) { holderFor(host) }
            val vm = remember(holder, option) { holder.flow(option) }
            val state by vm.state.collectAsState()
            val listState by holder.list.state.collectAsState()
            val lang by host.language.collectAsState()
            val scope = rememberCoroutineScope()
            val title = listState.items.firstOrNull { it.option == option }?.let { optionTitle(it, lang) }
                ?: RegistrationStrings.optionFallbackTitle(option)

            // Reopen and Back both resume at the server's current step.
            LaunchedEffect(vm) { vm.load() }
            LaunchedEffect(state.pendingRedirect) {
                val link = state.pendingRedirect ?: return@LaunchedEffect
                vm.consumeRedirect()
                openFromScreen(host, link)
            }
            LaunchedEffect(state.sessionExpired) {
                if (state.sessionExpired) host.navigator.sessionExpired()
            }

            RegistrationFlowScreen(
                option = option,
                title = title,
                state = state,
                lang = lang,
                actions = RegistrationFlowActions(
                    onBack = host.navigator::back,
                    onReload = { scope.launch { vm.load() } },
                    onValueChange = vm::updateValue,
                    onSubmitForm = { scope.launch { vm.submitForm() } },
                    onOtpChange = vm::updateOtp,
                    onVerifyOtp = { scope.launch { vm.verifyOtp() } },
                    onResendOtp = { scope.launch { vm.resendOtp() } },
                    onCapture = { scope.launch { vm.captureBiometric() } },
                    onInfoAction = { scope.launch { vm.runInfoAction() } },
                    onBackToList = host.navigator::back,
                ),
            )
        }
    }
}
