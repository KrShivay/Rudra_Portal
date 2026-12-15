package dev.rd.kit.core.net

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

enum class NetworkTransport {
    WIFI,
    CELLULAR,
    ETHERNET,
    OTHER,
    NONE,
}

data class NetworkState(
    val isConnected: Boolean = false,
    val isValidated: Boolean = false,
    val transport: NetworkTransport = NetworkTransport.NONE,
    val isMetered: Boolean = false,
)

/**
 * Observes active network connectivity, validation, transport type, and meteredness.
 */
class NetworkMonitor(context: Context) {
    private val connectivityManager =
        context.applicationContext.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager

    private val mutableState = MutableStateFlow(readCurrentState())
    val state: StateFlow<NetworkState> = mutableState.asStateFlow()

    private val callback = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) {
            mutableState.value = readCurrentState()
        }

        override fun onCapabilitiesChanged(network: Network, networkCapabilities: NetworkCapabilities) {
            mutableState.value = readCurrentState()
        }

        override fun onLost(network: Network) {
            mutableState.value = readCurrentState()
        }
    }

    @Volatile
    private var registered = false

    fun start() {
        if (registered) return
        val cm = connectivityManager ?: return
        runCatching {
            cm.registerDefaultNetworkCallback(callback)
            registered = true
            mutableState.value = readCurrentState()
        }
    }

    fun stop() {
        if (!registered) return
        val cm = connectivityManager ?: return
        runCatching { cm.unregisterNetworkCallback(callback) }
        registered = false
    }

    fun readCurrentState(): NetworkState {
        val cm = connectivityManager ?: return NetworkState()
        val active = cm.activeNetwork ?: return NetworkState()
        val caps = cm.getNetworkCapabilities(active) ?: return NetworkState()
        val hasInternet = caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
        val isValidated = caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
        val isMetered = !caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED)
        val transport = when {
            caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> NetworkTransport.WIFI
            caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> NetworkTransport.CELLULAR
            caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) -> NetworkTransport.ETHERNET
            hasInternet -> NetworkTransport.OTHER
            else -> NetworkTransport.NONE
        }
        return NetworkState(
            isConnected = hasInternet,
            isValidated = isValidated,
            transport = transport,
            isMetered = isMetered,
        )
    }
}
