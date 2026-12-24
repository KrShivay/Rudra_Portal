package dev.rd.onboarding

import android.content.Context
import android.webkit.CookieManager
import android.webkit.WebSettings
import android.webkit.WebView
import androidx.test.core.app.ApplicationProvider
import dev.rd.onboarding.flow.CheckStatus
import dev.rd.onboarding.flow.HostedAttempt
import dev.rd.onboarding.flow.HostedOriginPolicy
import dev.rd.onboarding.flow.effectiveOriginPolicy
import dev.rd.onboarding.flow.isAllowedHostedUrl
import dev.rd.onboarding.flow.matchesReturnUrl
import dev.rd.onboarding.flow.useExternalBrowser
import dev.rd.onboarding.ui.WebNavigationDecision
import dev.rd.onboarding.ui.applyHardenedWebViewSettings
import dev.rd.onboarding.ui.classifyWebNavigation
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class HostedPolicyTest {

    @Test
    fun effectiveOriginPolicyIntersectsServerAndHostOriginsWhenBothAreProvided() {
        assertEquals(HostedOriginPolicy.AnyHttps, effectiveOriginPolicy(emptySet(), emptySet()))

        val serverOnly = effectiveOriginPolicy(setOf("https://wallet.example", "https://cdn.wallet.example/"), emptySet())
        assertEquals(
            HostedOriginPolicy.AllowList(setOf("https://wallet.example", "https://cdn.wallet.example")),
            serverOnly,
        )

        val intersected = effectiveOriginPolicy(
            serverOrigins = setOf("https://wallet.example", "https://extra.example"),
            hostOrigins = setOf("https://wallet.example:443"),
        )
        assertEquals(HostedOriginPolicy.AllowList(setOf("https://wallet.example")), intersected)
        assertTrue(isAllowedHostedUrl("https://wallet.example/step/1", intersected))
        assertFalse(isAllowedHostedUrl("https://extra.example/step/1", intersected))

        val disjoint = effectiveOriginPolicy(
            serverOrigins = setOf("https://wallet.example"),
            hostOrigins = setOf("https://other.example"),
        )
        assertFalse(isAllowedHostedUrl("https://wallet.example/step/1", disjoint))
        assertFalse(isAllowedHostedUrl("https://other.example/step/1", disjoint))
    }

    @Test
    fun classifyWebNavigationInterceptsReturnUrlAllowsAllowlistAndBlocksEverythingElse() {
        val policy = effectiveOriginPolicy(setOf("https://esign.example"), emptySet())
        val returnUrl = "https://portal.v2.localhost:8443/onboarding/return/esign"

        assertEquals(
            WebNavigationDecision.RETURN_TO_APP,
            classifyWebNavigation(
                "https://portal.v2.localhost:8443/onboarding/return/esign?attemptId=att-1&outcome=success",
                returnUrl,
                policy,
            ),
        )
        assertEquals(
            WebNavigationDecision.ALLOW,
            classifyWebNavigation("https://esign.example/otp?step=2", returnUrl, policy),
        )
        assertEquals(
            WebNavigationDecision.BLOCK,
            classifyWebNavigation("https://evil.example/phish", returnUrl, policy),
        )
        assertEquals(
            WebNavigationDecision.BLOCK,
            classifyWebNavigation("http://esign.example/downgrade", returnUrl, policy),
        )
        assertEquals(
            WebNavigationDecision.BLOCK,
            classifyWebNavigation("file:///etc/hosts", returnUrl, policy),
        )
    }

    @Test
    fun matchesReturnUrlRequiresSameHttpsOriginAndPath() {
        val expected = "https://portal.v2.localhost:8443/onboarding/return/wallet"
        assertTrue(matchesReturnUrl("$expected?attemptId=a1&outcome=success", expected))
        assertFalse(matchesReturnUrl("https://portal.v2.localhost:8443/onboarding/return/esign", expected))
        assertFalse(matchesReturnUrl("https://portal.v2.localhost/onboarding/return/wallet", expected))
        assertFalse(matchesReturnUrl("http://portal.v2.localhost:8443/onboarding/return/wallet", expected))
    }

    @Test
    fun useExternalBrowserRequiresExplicitTrueFlag() {
        assertFalse(useExternalBrowser(null))
        val defaultAttempt = HostedAttempt("att-1", CheckStatus.PENDING, "https://sign.example/1")
        assertFalse(useExternalBrowser(defaultAttempt))
        assertTrue(useExternalBrowser(defaultAttempt.copy(openInBrowser = true)))
    }

    @Test
    fun applyHardenedWebViewSettingsDisablesFileContentMixedContentAndThirdPartyCookies() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val webView = WebView(context)
        try {
            applyHardenedWebViewSettings(webView, context)
            val settings = webView.settings
            assertTrue(settings.javaScriptEnabled)
            assertFalse(settings.allowFileAccess)
            assertFalse(settings.allowContentAccess)
            assertEquals(WebSettings.MIXED_CONTENT_NEVER_ALLOW, settings.mixedContentMode)
            assertFalse(settings.javaScriptCanOpenWindowsAutomatically)
            assertFalse(settings.setSupportMultipleWindowsCalledOrSupported())
            assertFalse(CookieManager.getInstance().acceptThirdPartyCookies(webView))
        } finally {
            webView.destroy()
        }
    }

    private fun WebSettings.setSupportMultipleWindowsCalledOrSupported(): Boolean = supportMultipleWindows()
}
