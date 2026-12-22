package com.application.rdagent

import android.app.Application
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.ProcessLifecycleOwner
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob

class AgentApplication : Application() {
    private val appScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val brandRefresher = LegalBrandRefresher()

    override fun onCreate() {
        super.onCreate()
        AppDiagnostics.init(this)
        AppGraph.init(this)
        brandRefresher.refreshIfDue(appScope) { AppGraph.transport }
        ProcessLifecycleOwner.get().lifecycle.addObserver(object : DefaultLifecycleObserver {
            override fun onStop(owner: LifecycleOwner) {
                AppGraph.session.onBackground()
            }

            override fun onStart(owner: LifecycleOwner) {
                AppGraph.session.onForeground()
                brandRefresher.refreshIfDue(appScope) { AppGraph.transport }
            }
        })
    }
}
