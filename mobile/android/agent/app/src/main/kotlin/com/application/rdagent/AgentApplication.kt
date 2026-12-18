package com.application.rdagent

import android.app.Application
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.ProcessLifecycleOwner

class AgentApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        AppDiagnostics.init(this)
        AppGraph.init(this)
        ProcessLifecycleOwner.get().lifecycle.addObserver(object : DefaultLifecycleObserver {
            override fun onStop(owner: LifecycleOwner) {
                AppGraph.session.onBackground()
            }

            override fun onStart(owner: LifecycleOwner) {
                AppGraph.session.onForeground()
            }
        })
    }
}
