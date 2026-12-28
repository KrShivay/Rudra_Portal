package com.application.rdsales

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.ViewModelStore
import androidx.lifecycle.ViewModelStoreOwner
import androidx.lifecycle.createSavedStateHandle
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

    val homeVm: SalesHomeViewModel = remember(owner) {
        ViewModelProvider(
            owner,
            object : ViewModelProvider.Factory {
                @Suppress("UNCHECKED_CAST")
                override fun <T : ViewModel> create(modelClass: Class<T>, extras: CreationExtras): T {
                    return SalesHomeViewModel(
                        authApi = SalesGraph.authApi,
                        session = SalesGraph.session,
                        langProvider = { SalesGraph.language.value },
                    ) as T
                }
            },
        )[SalesHomeViewModel::class.java]
    }
    val homeState by homeVm.state.collectAsState()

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
                    SalesHomeShell(
                        state = homeState,
                        language = language,
                        strings = strings,
                        onRetryLoad = { homeVm.loadProfile() },
                        onSelectLanguage = { SalesGraph.setLanguage(it) },
                        onSignOut = { homeVm.signOut() },
                    )
                } else {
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
