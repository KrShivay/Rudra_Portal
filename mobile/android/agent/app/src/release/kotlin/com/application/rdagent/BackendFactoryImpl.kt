package com.application.rdagent

import android.content.Intent
import androidx.activity.result.ActivityResult
import com.application.rdagent.aeps.IntentRdCaptureProvider
import com.application.rdagent.common.aeps.RdCaptureProvider
import com.application.rdagent.common.net.AppTransport
import com.application.rdagent.common.net.KitAppTransport
import com.application.rdagent.common.ui.lastKnownGeoFix
import dev.rd.kit.core.http.KitHttpClient
import dev.rd.kit.core.log.Diagnostics

internal fun createBackendFactory(): AppBackendFactory = ReleaseBackendFactory

private object ReleaseBackendFactory : AppBackendFactory {
    override fun createTransport(localeProvider: () -> String): AppTransport = KitAppTransport(
        KitHttpClient(
            baseUrl = BuildConfig.DEFAULT_BASE_URL,
            authProvider = { null },
            localeProvider = localeProvider,
            logger = Diagnostics.sharedHttpLogger,
            geoProvider = { lastKnownGeoFix(AppGraph.appContext) },
        ),
    )

    override fun createRdCaptureProvider(launch: suspend (Intent) -> ActivityResult?): RdCaptureProvider =
        IntentRdCaptureProvider(langProvider = { AppGraph.language.value }, launch = launch)
}
