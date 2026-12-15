package com.application.rdagent

import android.content.Intent
import androidx.activity.result.ActivityResult
import com.application.rdagent.aeps.IntentRdCaptureProvider
import com.application.rdagent.common.aeps.RdCaptureProvider
import com.application.rdagent.common.net.AppTransport
import com.application.rdagent.common.net.KitAppTransport
import dev.rd.kit.core.http.KitHttpClient

internal fun createBackendFactory(): AppBackendFactory = ReleaseBackendFactory

private object ReleaseBackendFactory : AppBackendFactory {
    override fun createTransport(): AppTransport = KitAppTransport(
        KitHttpClient(
            baseUrl = BuildConfig.DEFAULT_BASE_URL,
            authProvider = { null },
        ),
    )

    override fun createRdCaptureProvider(launch: suspend (Intent) -> ActivityResult?): RdCaptureProvider =
        IntentRdCaptureProvider(launch)
}
