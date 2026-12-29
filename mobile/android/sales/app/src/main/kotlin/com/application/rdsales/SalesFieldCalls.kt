package com.application.rdsales

import dev.rd.session.SessionAuthException
import kotlinx.coroutines.CancellationException

/** Runs one server call and turns every failure into a short text, or into the sign-in screen. */
class SalesFieldCalls(
    private val authHeadersProvider: suspend () -> Map<String, String>?,
    private val strings: () -> SalesMessageSet,
    private val onSessionExpired: (SessionAuthException?) -> Unit,
) {
    suspend fun <T> attempt(
        fallback: String,
        onError: (message: String, offline: Boolean) -> Unit,
        block: suspend (Map<String, String>) -> T,
    ): T? {
        val headers = authHeadersProvider() ?: run {
            onError(strings().sessionExpiredMessage, false)
            onSessionExpired(null)
            return null
        }
        return try {
            block(headers)
        } catch (error: CancellationException) {
            throw error
        } catch (error: SalesLeadApiException) {
            when {
                error.auth.isSessionExpired -> {
                    onError(strings().sessionExpiredMessage, false)
                    onSessionExpired(error.auth)
                }
                error.auth.status == null -> onError(strings().noNetworkMessage, true)
                else -> onError(error.auth.message.takeIf { it.isNotBlank() && it != error.auth.code } ?: fallback, false)
            }
            null
        } catch (_: Exception) {
            onError(strings().noNetworkMessage, true)
            null
        }
    }
}
