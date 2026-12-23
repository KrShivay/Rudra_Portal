package dev.rd.onboarding.ui

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.net.Uri
import android.net.http.SslError
import android.os.Build
import android.webkit.CookieManager
import android.webkit.RenderProcessGoneDetail
import android.webkit.SafeBrowsingResponse
import android.webkit.SslErrorHandler
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebStorage
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.compose.BackHandler
import androidx.activity.result.ActivityResultLauncher
import androidx.browser.auth.AuthTabIntent
import androidx.browser.customtabs.CustomTabsClient
import androidx.browser.customtabs.CustomTabsIntent
import androidx.browser.customtabs.CustomTabsService
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import dev.rd.onboarding.R
import dev.rd.onboarding.flow.HostedOriginPolicy
import dev.rd.onboarding.flow.OnboardingStep
import dev.rd.onboarding.flow.isAllowedHostedUrl
import dev.rd.onboarding.flow.matchesReturnUrl

internal enum class WebNavigationDecision {
    RETURN_TO_APP,
    ALLOW,
    BLOCK,
}

internal fun classifyWebNavigation(
    url: String,
    returnUrl: String?,
    policy: HostedOriginPolicy,
): WebNavigationDecision = when {
    matchesReturnUrl(url, returnUrl) -> WebNavigationDecision.RETURN_TO_APP
    isAllowedHostedUrl(url, policy) -> WebNavigationDecision.ALLOW
    else -> WebNavigationDecision.BLOCK
}

internal enum class HostedWebError(val messageRes: Int) {
    LOAD_FAILED(R.string.rd_hosted_load_error),
    BLOCKED_URL(R.string.rd_hosted_blocked_url),
    SSL_ERROR(R.string.rd_hosted_ssl_error),
}

internal val LocalHostedBrowserLauncher = compositionLocalOf<(OnboardingStep, String, String?) -> Boolean> {
    { _, _, _ -> false }
}

private const val AUTH_TAB_CATEGORY = "androidx.browser.auth.category.AuthTab"

internal fun isAuthTabSupported(context: Context): Boolean {
    val packageName = CustomTabsClient.getPackageName(context, null) ?: return false
    val intent = Intent(CustomTabsService.ACTION_CUSTOM_TABS_CONNECTION)
        .setPackage(packageName)
        .addCategory(AUTH_TAB_CATEGORY)
    val resolved = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        context.packageManager.resolveService(
            intent,
            PackageManager.ResolveInfoFlags.of(PackageManager.GET_RESOLVED_FILTER.toLong()),
        )
    } else {
        @Suppress("DEPRECATION")
        context.packageManager.resolveService(intent, PackageManager.GET_RESOLVED_FILTER)
    }
    return resolved != null
}

internal fun launchCustomTab(context: Context, url: String): Boolean =
    runCatching { CustomTabsIntent.Builder().build().launchUrl(context, Uri.parse(url)) }.isSuccess

internal fun launchHostedInBrowser(
    context: Context,
    url: String,
    returnUrl: String?,
    policy: HostedOriginPolicy,
    authTabLauncher: ActivityResultLauncher<Intent>?,
): Boolean {
    if (!isAllowedHostedUrl(url, policy)) return false
    val returnUri = returnUrl?.let { runCatching { Uri.parse(it) }.getOrNull() }
    val host = returnUri?.host
    val path = returnUri?.path.orEmpty().ifEmpty { "/" }
    if (authTabLauncher != null &&
        isAuthTabSupported(context) &&
        returnUri?.scheme.equals("https", ignoreCase = true) &&
        !host.isNullOrBlank()
    ) {
        val launched = runCatching {
            AuthTabIntent.Builder().build().launch(authTabLauncher, Uri.parse(url), host, path)
        }.isSuccess
        if (launched) return true
    }
    return launchCustomTab(context, url)
}

@SuppressLint("SetJavaScriptEnabled")
internal fun applyHardenedWebViewSettings(webView: WebView, context: Context) {
    configureWebViewDebugging(context)
    webView.settings.apply {
        // Provider verification pages require JS; keep every file/content/bridge surface disabled.
        javaScriptEnabled = true
        allowFileAccess = false
        allowContentAccess = false
        @Suppress("DEPRECATION")
        allowFileAccessFromFileURLs = false
        @Suppress("DEPRECATION")
        allowUniversalAccessFromFileURLs = false
        mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            safeBrowsingEnabled = true
        }
        domStorageEnabled = false
        databaseEnabled = false
        @Suppress("DEPRECATION")
        saveFormData = false
        javaScriptCanOpenWindowsAutomatically = false
        setSupportMultipleWindows(false)
        setGeolocationEnabled(false)
        cacheMode = WebSettings.LOAD_NO_CACHE
    }
    CookieManager.getInstance().apply {
        setAcceptCookie(true)
        setAcceptThirdPartyCookies(webView, false)
    }
    webView.setDownloadListener { _, _, _, _, _ ->
        // Downloads are blocked in the onboarding WebView.
    }
}

internal fun clearWebViewSession(webView: WebView) {
    runCatching {
        webView.stopLoading()
        webView.loadUrl("about:blank")
        webView.clearHistory()
        webView.clearFormData()
        webView.clearCache(true)
        WebStorage.getInstance().deleteAllData()
        CookieManager.getInstance().removeAllCookies(null)
        CookieManager.getInstance().flush()
        webView.destroy()
    }
}

@Composable
internal fun HostedWebViewScreen(
    titleRes: Int,
    initialUrl: String,
    returnUrl: String?,
    policy: HostedOriginPolicy,
    onReturnDetected: () -> Unit,
    onAbandon: () -> Unit,
) {
    val context = LocalContext.current
    var loading by remember(initialUrl) { mutableStateOf(true) }
    var progress by remember(initialUrl) { mutableIntStateOf(15) }
    var error by remember(initialUrl) {
        mutableStateOf(
            if (isAllowedHostedUrl(initialUrl, policy)) null else HostedWebError.BLOCKED_URL,
        )
    }
    var showLeaveConfirm by remember { mutableStateOf(false) }
    var webViewRef by remember { mutableStateOf<WebView?>(null) }
    var returned by remember(initialUrl) { mutableStateOf(false) }
    var reloadGeneration by remember(initialUrl) { mutableIntStateOf(0) }
    var rendererCrashed by remember(initialUrl) { mutableStateOf(false) }

    fun finishOnReturn() {
        if (!returned) {
            returned = true
            webViewRef?.stopLoading()
            onReturnDetected()
        }
    }

    BackHandler { showLeaveConfirm = true }

    DisposableEffect(initialUrl, reloadGeneration) {
        onDispose {
            webViewRef?.let(::clearWebViewSession)
            webViewRef = null
        }
    }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        topBar = {
            Surface(color = MaterialTheme.colorScheme.surface) {
                Column(modifier = Modifier.fillMaxWidth().statusBarsPadding()) {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        IconButton(
                            onClick = { showLeaveConfirm = true },
                            modifier = Modifier.testTag("hosted-webview-close"),
                        ) {
                            Icon(
                                painter = painterResource(R.drawable.rd_ic_close),
                                contentDescription = stringResource(R.string.rd_close),
                            )
                        }
                        Text(
                            text = stringResource(titleRes),
                            style = MaterialTheme.typography.titleLarge,
                            modifier = Modifier.weight(1f).padding(end = 12.dp),
                        )
                    }
                    if (loading && error == null) {
                        LinearProgressIndicator(
                            progress = { (progress.coerceIn(10, 100)) / 100f },
                            modifier = Modifier.fillMaxWidth().height(3.dp).testTag("hosted-webview-loading"),
                        )
                    } else {
                        HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                    }
                }
            }
        },
    ) { innerPadding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .navigationBarsPadding(),
        ) {
            if (isAllowedHostedUrl(initialUrl, policy)) {
                key(initialUrl, reloadGeneration) {
                    AndroidView(
                        modifier = Modifier.fillMaxSize().testTag("hosted-webview"),
                        factory = { viewContext ->
                            WebView(viewContext).apply {
                                applyHardenedWebViewSettings(this, context)
                                webChromeClient = object : WebChromeClient() {
                                    override fun onProgressChanged(view: WebView?, newProgress: Int) {
                                        progress = newProgress
                                        if (newProgress >= 100) loading = false
                                    }
                                }
                                webViewClient = object : WebViewClient() {
                                    override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
                                        if (url != null && matchesReturnUrl(url, returnUrl)) {
                                            finishOnReturn()
                                            return
                                        }
                                        loading = true
                                    }

                                    override fun onPageFinished(view: WebView?, url: String?) {
                                        loading = false
                                    }

                                    override fun shouldInterceptRequest(
                                        view: WebView?,
                                        request: WebResourceRequest?,
                                    ): WebResourceResponse? {
                                        if (request == null) return null
                                        return interceptDebugHostedRequest(request)
                                    }

                                    override fun shouldOverrideUrlLoading(
                                        view: WebView,
                                        request: WebResourceRequest,
                                    ): Boolean {
                                        val candidate = request.url?.toString().orEmpty()
                                        if (!request.isForMainFrame) {
                                            val scheme = request.url?.scheme?.lowercase()
                                            return scheme != "https"
                                        }
                                        return when (classifyWebNavigation(candidate, returnUrl, policy)) {
                                            WebNavigationDecision.RETURN_TO_APP -> {
                                                finishOnReturn()
                                                true
                                            }
                                            WebNavigationDecision.ALLOW -> false
                                            WebNavigationDecision.BLOCK -> {
                                                view.stopLoading()
                                                loading = false
                                                error = HostedWebError.BLOCKED_URL
                                                true
                                            }
                                        }
                                    }

                                    override fun onReceivedSslError(
                                        view: WebView,
                                        handler: SslErrorHandler,
                                        sslError: SslError,
                                    ) {
                                        handler.cancel()
                                        view.stopLoading()
                                        loading = false
                                        error = HostedWebError.SSL_ERROR
                                    }

                                    override fun onReceivedError(
                                        view: WebView,
                                        request: WebResourceRequest,
                                        webError: WebResourceError,
                                    ) {
                                        if (request.isForMainFrame && !returned) {
                                            loading = false
                                            error = HostedWebError.LOAD_FAILED
                                        }
                                    }

                                    override fun onReceivedHttpError(
                                        view: WebView,
                                        request: WebResourceRequest,
                                        errorResponse: WebResourceResponse,
                                    ) {
                                        if (request.isForMainFrame && errorResponse.statusCode >= 400 && !returned) {
                                            loading = false
                                            error = HostedWebError.LOAD_FAILED
                                        }
                                    }

                                    override fun onSafeBrowsingHit(
                                        view: WebView,
                                        request: WebResourceRequest,
                                        threatType: Int,
                                        callback: SafeBrowsingResponse,
                                    ) {
                                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
                                            callback.backToSafety(true)
                                        }
                                        loading = false
                                        error = HostedWebError.BLOCKED_URL
                                    }

                                    override fun onRenderProcessGone(
                                        view: WebView,
                                        detail: RenderProcessGoneDetail,
                                    ): Boolean {
                                        loading = false
                                        rendererCrashed = true
                                        error = HostedWebError.LOAD_FAILED
                                        return true
                                    }
                                }
                                webViewRef = this
                                loadUrl(initialUrl)
                            }
                        },
                    )
                }
            }
            if (error != null) {
                Surface(
                    color = MaterialTheme.colorScheme.background,
                    modifier = Modifier.fillMaxSize(),
                ) {
                    Column(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(20.dp),
                        verticalArrangement = Arrangement.Center,
                    ) {
                        RdSectionCard {
                            Text(
                                text = stringResource(error!!.messageRes),
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.error,
                                modifier = Modifier.testTag("hosted-webview-error"),
                            )
                            Button(
                                onClick = {
                                    if (isAllowedHostedUrl(initialUrl, policy)) {
                                        error = null
                                        loading = true
                                        progress = 15
                                        if (rendererCrashed || webViewRef == null) {
                                            rendererCrashed = false
                                            reloadGeneration++
                                        } else {
                                            webViewRef?.loadUrl(initialUrl)
                                        }
                                    } else {
                                        error = HostedWebError.BLOCKED_URL
                                    }
                                },
                                shape = FieldShape,
                                modifier = Modifier.fillMaxWidth().height(48.dp).testTag("hosted-webview-retry"),
                            ) {
                                Text(stringResource(R.string.rd_retry))
                            }
                            OutlinedButton(
                                onClick = { showLeaveConfirm = true },
                                shape = FieldShape,
                                modifier = Modifier.fillMaxWidth().height(44.dp).testTag("hosted-webview-cancel"),
                            ) {
                                Text(stringResource(R.string.rd_cancel))
                            }
                        }
                    }
                }
            }
        }
    }

    if (showLeaveConfirm) {
        AlertDialog(
            onDismissRequest = { showLeaveConfirm = false },
            title = { Text(stringResource(R.string.rd_hosted_leave_title)) },
            text = { Text(stringResource(R.string.rd_hosted_leave_message)) },
            confirmButton = {
                TextButton(
                    onClick = {
                        showLeaveConfirm = false
                        onAbandon()
                    },
                    modifier = Modifier.testTag("hosted-leave-confirm"),
                ) {
                    Text(stringResource(R.string.rd_hosted_leave))
                }
            },
            dismissButton = {
                TextButton(
                    onClick = { showLeaveConfirm = false },
                    modifier = Modifier.testTag("hosted-leave-stay"),
                ) {
                    Text(stringResource(R.string.rd_hosted_stay))
                }
            },
            modifier = Modifier.testTag("hosted-leave-dialog"),
        )
    }
}
