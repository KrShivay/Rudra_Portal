package com.application.rdagent.signin

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.application.rdagent.common.api.generated.AppAcceptProfileTermsRequest
import com.application.rdagent.common.api.generated.AppAcceptProfileTermsRequestDocument
import com.application.rdagent.common.api.generated.AppGetProfileTermsResponse
import com.application.rdagent.common.api.generated.AppGetProfileTermsResponseDocumentsItemDocument
import com.application.rdagent.common.net.AgentCallException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

internal sealed interface TermsState {
    data object Checking : TermsState

    /** [updated]: an older version was accepted before. [error] is shown above the Accept button. */
    data class Due(
        val version: String,
        val updated: Boolean,
        val accepting: Boolean = false,
        val failed: Boolean = false,
        /** The server's message for a failed accept, when it sent one. */
        val error: String? = null,
    ) : TermsState

    /** Accepted, or not known: the app opens. */
    data object Cleared : TermsState
}

/**
 * TNC-1: whether the current terms of use still have to be accepted in this unlocked session.
 * A failed check opens the app and the next unlock asks again, so an agent is never locked out.
 */
internal class TermsViewModel(
    private val load: suspend () -> AppGetProfileTermsResponse,
    private val accept: suspend (AppAcceptProfileTermsRequest) -> Unit,
    private val onSessionExpired: () -> Unit,
) : ViewModel() {
    private val mutableState = MutableStateFlow<TermsState>(TermsState.Checking)
    val state = mutableState.asStateFlow()
    private var job: Job? = null

    /** Asks the server once; does nothing after an answer until [reset]. */
    fun check() {
        if (mutableState.value != TermsState.Checking || job?.isActive == true) return
        job = viewModelScope.launch { mutableState.value = fetch() }
    }

    fun submit() {
        val due = mutableState.value as? TermsState.Due ?: return
        if (due.accepting) return
        mutableState.value = due.copy(accepting = true, failed = false, error = null)
        job = viewModelScope.launch {
            try {
                accept(AppAcceptProfileTermsRequest(AppAcceptProfileTermsRequestDocument.TERMS, due.version))
                mutableState.value = TermsState.Cleared
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                val call = error as? AgentCallException
                if (call?.isSessionExpired == true) onSessionExpired()
                mutableState.value = if (call?.code == "TERMS_VERSION_CHANGED") {
                    // A newer version was published while this screen was open.
                    when (val next = fetch()) {
                        is TermsState.Due -> next.copy(failed = true, error = call.message)
                        else -> next
                    }
                } else {
                    due.copy(accepting = false, failed = true, error = call?.message)
                }
            }
        }
    }

    /** Lock or sign-out: the next unlock asks the server again. */
    fun reset() {
        job?.cancel()
        job = null
        mutableState.value = TermsState.Checking
    }

    private suspend fun fetch(): TermsState = try {
        val terms = load().documents.firstOrNull { it.document == AppGetProfileTermsResponseDocumentsItemDocument.TERMS }
        if (terms == null || terms.acceptedVersion == terms.currentVersion) {
            TermsState.Cleared
        } else {
            TermsState.Due(version = terms.currentVersion, updated = terms.acceptedVersion != null)
        }
    } catch (cancelled: CancellationException) {
        throw cancelled
    } catch (_: Exception) {
        TermsState.Cleared
    }
}
