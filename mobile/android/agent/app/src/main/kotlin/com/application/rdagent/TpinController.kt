package com.application.rdagent

import com.application.rdagent.common.money.TpinPrompter
import com.application.rdagent.common.money.TpinRequest
import kotlinx.coroutines.CancellableContinuation
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlin.coroutines.resume

data class TpinPromptState(
    val request: TpinRequest,
    val busy: Boolean = false,
)

/**
 * Serialises TPIN prompts across all modules so only one [com.application.rdagent.common.ui.TpinSheet]
 * is visible at a time. Suspends the caller until digits are submitted or the sheet is dismissed.
 */
class TpinController : TpinPrompter {
    private val mutex = Mutex()
    private val mutableCurrent = MutableStateFlow<TpinPromptState?>(null)
    val current: StateFlow<TpinPromptState?> = mutableCurrent.asStateFlow()

    @Volatile
    private var activeContinuation: CancellableContinuation<String?>? = null

    override suspend fun requestTpin(request: TpinRequest): String? = mutex.withLock {
        try {
            suspendCancellableCoroutine { continuation ->
                activeContinuation = continuation
                mutableCurrent.value = TpinPromptState(request = request, busy = false)
                continuation.invokeOnCancellation {
                    activeContinuation = null
                    mutableCurrent.value = null
                }
            }
        } finally {
            activeContinuation = null
            mutableCurrent.value = null
        }
    }

    fun submit(digits: String) {
        val cont = activeContinuation ?: return
        activeContinuation = null
        mutableCurrent.value = null
        if (cont.isActive) cont.resume(digits)
    }

    fun dismiss() {
        val cont = activeContinuation ?: return
        activeContinuation = null
        mutableCurrent.value = null
        if (cont.isActive) cont.resume(null)
    }
}
