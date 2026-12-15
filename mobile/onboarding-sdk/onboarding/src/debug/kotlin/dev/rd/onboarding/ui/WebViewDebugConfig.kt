package dev.rd.onboarding.ui

import android.content.Context
import android.content.pm.ApplicationInfo
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import dev.rd.onboarding.flow.HostedAttempt
import dev.rd.onboarding.flow.OnboardingStep
import java.io.ByteArrayInputStream

/** Debug-only hook for offline screenshot / instrumentation tests of the hosted WebView. */
object HostedWebViewFixture {
    var simulatedPageHtml: ((kind: String, returnUrl: String) -> String)? = null
}

internal fun configureWebViewDebugging(context: Context) {
    val debuggable = context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0
    if (debuggable) {
        WebView.setWebContentsDebuggingEnabled(true)
    }
}

internal fun resolveHostedAttemptForUi(attempt: HostedAttempt, step: OnboardingStep): HostedAttempt {
    if (attempt.redirectUrl != null || HostedWebViewFixture.simulatedPageHtml == null) return attempt
    val kind = if (step == OnboardingStep.ESIGN) "esign" else "wallet"
    return attempt.copy(
        redirectUrl = "https://onboarding.example/simulated/$kind/${attempt.attemptId}",
        allowedOrigins = setOf("https://onboarding.example"),
        returnUrl = "https://portal.example.test/onboarding/return/$kind",
        openInBrowser = false,
    )
}

internal fun interceptDebugHostedRequest(request: WebResourceRequest): WebResourceResponse? {
    val provider = HostedWebViewFixture.simulatedPageHtml ?: return null
    val uri = request.url ?: return null
    if (!uri.scheme.equals("https", ignoreCase = true) ||
        !uri.host.equals("onboarding.example", ignoreCase = true)
    ) {
        return null
    }
    val path = uri.path.orEmpty()
    if (!path.startsWith("/simulated/")) return null
    val kind = if (path.startsWith("/simulated/esign")) "esign" else "wallet"
    val returnUrl = "https://portal.example.test/onboarding/return/$kind"
    val html = provider(kind, returnUrl)
    return WebResourceResponse("text/html", "utf-8", ByteArrayInputStream(html.toByteArray(Charsets.UTF_8)))
}
