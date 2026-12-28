package com.application.rdsales

import dev.rd.kit.core.http.KitHttpClient
import dev.rd.kit.core.log.Diagnostics
import dev.rd.kit.location.LocationFixCoordinator
import dev.rd.session.KitSessionTransport
import dev.rd.session.SessionTransport
import dev.rd.session.appVersionHeaders

internal fun createSalesBackendFactory(): SalesBackendFactory = ReleaseSalesBackendFactory

private object ReleaseSalesBackendFactory : SalesBackendFactory {
    override fun createTransport(localeProvider: () -> String): SessionTransport = KitSessionTransport(
        client = KitHttpClient(
            baseUrl = BuildConfig.DEFAULT_BASE_URL,
            authProvider = { null },
            localeProvider = localeProvider,
            logger = Diagnostics.sharedHttpLogger,
            geoProvider = { LocationFixCoordinator.shared.currentFreshFix(SalesGraph.appContext) },
            defaultHeaders = appVersionHeaders(BuildConfig.VERSION_CODE),
        ),
        onLocationProblem = { LocationFixCoordinator.shared.onLocationRequiredFromServer(SalesGraph.appContext) },
    )
}
