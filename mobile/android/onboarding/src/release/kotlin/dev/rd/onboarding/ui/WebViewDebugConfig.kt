package dev.rd.onboarding.ui

import android.content.Context
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import dev.rd.onboarding.flow.HostedAttempt
import dev.rd.onboarding.flow.OnboardingStep

internal fun configureWebViewDebugging(context: Context) {
    // Release builds never enable WebView remote debugging.
}

internal fun resolveHostedAttemptForUi(attempt: HostedAttempt, step: OnboardingStep): HostedAttempt = attempt

internal fun interceptDebugHostedRequest(request: WebResourceRequest): WebResourceResponse? = null
