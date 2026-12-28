package com.application.rdagent.push

import android.content.Context
import android.content.Intent
import com.application.rdagent.common.AgentModule
import com.application.rdagent.common.ServiceConfig
import com.application.rdagent.common.api.generated.AppDeletePushTokenRequest
import com.application.rdagent.common.api.generated.AppRegisterPushTokenRequest
import com.application.rdagent.common.api.generated.AppRegisterPushTokenRequestPlatform
import com.application.rdagent.common.api.generated.AppRoutes
import com.application.rdagent.common.net.AppJson
import com.application.rdagent.common.net.AppTransport
import com.application.rdagent.common.session.AgentSessionManager
import com.application.rdagent.frame.AppTab
import com.application.rdagent.registration.RegistrationLink
import com.application.rdagent.registration.RegistrationLinks
import kotlinx.serialization.encodeToString

interface PushTokenProvider {
    suspend fun currentToken(context: Context): String?
}

/**
 * Release push token provider. Reads a deployment-supplied token only when Firebase/push
 * configuration is provided at build/deploy time; never bundles project secrets in the repo.
 */
class ReleasePushTokenProvider : PushTokenProvider {
    override suspend fun currentToken(context: Context): String? {
        val resId = context.resources.getIdentifier("google_app_id", "string", context.packageName)
        if (resId == 0) return null
        val prefs = context.getSharedPreferences("rdagent.push", Context.MODE_PRIVATE)
        return prefs.getString("fcm_token", null)?.takeIf { it.length >= 16 && !it.any(Char::isWhitespace) }
    }
}

class PushTokenRegistrar(
    private val transport: AppTransport,
    private val session: AgentSessionManager,
    private val tokenProvider: PushTokenProvider,
) {
    suspend fun registerIfReady(context: Context, deviceId: String?) {
        val id = deviceId?.takeIf { it.isNotBlank() } ?: return
        val headers = session.authHeaders() ?: return
        val token = tokenProvider.currentToken(context)
            ?.takeIf { it.length in 16..4096 && !it.any(Char::isWhitespace) }
            ?: return
        val route = AppRoutes.appRegisterPushToken()
        val body = AppJson.encodeToString(
            AppRegisterPushTokenRequest(
                deviceId = id,
                token = token,
                platform = AppRegisterPushTokenRequestPlatform.ANDROID,
            ),
        )
        runCatching {
            transport.postJson(route.path, body, requiresAuth = route.requiresAuth, headers = headers)
        }
    }

    suspend fun unregister(deviceId: String?) {
        val id = deviceId?.takeIf { it.isNotBlank() } ?: return
        val headers = session.authHeaders() ?: return
        val route = AppRoutes.appDeletePushToken()
        val body = AppJson.encodeToString(AppDeletePushTokenRequest(deviceId = id))
        runCatching {
            transport.delete(route.path, requiresAuth = route.requiresAuth, headers = headers)
        }
    }
}

sealed interface InAppTarget {
    data class Tab(val tab: AppTab) : InAppTarget
    data class SubRoute(val route: String) : InAppTarget
    data class Service(val serviceId: String, val route: String) : InAppTarget

    /** `rd://registration` (list) or `rd://registration/<option>`; see [RegistrationLinks]. */
    data class Registration(val link: RegistrationLink) : InAppTarget
}

/**
 * CORE-6f owner rule: parses `rd://<route>` server-controlled redirects and opens ONLY known
 * in-app routes; ignores unknown schemes, traversal, and unknown or disabled routes.
 */
object InAppDeepLinkRouter {
    private val tabRoutes = mapOf(
        "home" to AppTab.HOME,
        "services" to AppTab.SERVICES,
        "reports" to AppTab.REPORTS,
        "profile" to AppTab.PROFILE,
    )

    // Link path -> real dashboard nav route.
    private val dashboardSubRoutes = mapOf(
        "profile/details" to "dashboard/profile/details",
        "profile/security" to "dashboard/profile/security",
        "profile/devices" to "dashboard/profile/devices",
        "profile/commission" to "dashboard/profile/commission",
        "support" to "dashboard/profile/support",
    )

    private val knownServiceRoutes = mapOf(
        "credit" to setOf("credit/home", "credit/deposit-banks"),
        "settlement" to setOf("settlement/home"),
        "dmt" to setOf("dmt/home"),
        "upi" to setOf("upi/home"),
        "recharge" to setOf("recharge/home"),
        "bbps" to setOf("bbps/home"),
        "cms" to setOf("cms/home"),
        "aeps" to setOf("aeps/home"),
        "network" to setOf("network/home"),
        "pg" to setOf("pg/home"),
    )

    fun extractTargetLink(intent: Intent?): String? {
        if (intent == null) return null
        return intent.dataString?.takeIf { it.startsWith("rd://") }
            ?: intent.getStringExtra("target")?.takeIf { it.startsWith("rd://") }
            ?: intent.getStringExtra("link")?.takeIf { it.startsWith("rd://") }
            ?: intent.getStringExtra("route")?.takeIf { it.startsWith("rd://") }
    }

    fun resolve(
        rawLink: String?,
        services: ServiceConfig,
        modules: List<AgentModule>,
    ): InAppTarget? {
        val raw = rawLink?.trim() ?: return null
        if (!raw.startsWith("rd://")) return null
        // Registration is not an entitlement: one shared parser decides, for push and server redirects.
        RegistrationLinks.parse(raw)?.let { return InAppTarget.Registration(it) }
        if (raw.removePrefix("rd://").startsWith("registration")) return null
        val path = raw.removePrefix("rd://").trimStart('/').trimEnd('/')
        if (path.isEmpty() || ".." in path || '?' in path || '#' in path) return null

        tabRoutes[path]?.let { return InAppTarget.Tab(it) }
        dashboardSubRoutes[path]?.let { return InAppTarget.SubRoute(it) }

        val module = modules.firstOrNull { path == it.id || path == it.startRoute || path.startsWith("${it.id}/") }
            ?: return null
        val resolvedRoute = if (path == module.id) module.startRoute else path
        // A service waiting for registration opens its Register screen; nothing deeper.
        if (module.id !in services.enabledServices &&
            (module.id !in services.registerServices || resolvedRoute != module.startRoute)
        ) return null
        val allowed = knownServiceRoutes[module.id].orEmpty() + module.startRoute
        return if (resolvedRoute in allowed) {
            InAppTarget.Service(module.id, resolvedRoute)
        } else {
            null
        }
    }
}
