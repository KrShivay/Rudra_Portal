package com.application.rdsales

import android.app.Application

class SalesApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        SalesGraph.init(this)
    }
}
