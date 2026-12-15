package com.application.rdagent

import android.content.Context
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * Debug-only setting that lets developers/testers clear `FLAG_SECURE` to take screenshots.
 * Excluded from release builds (verified by `ReleaseBackendAbsenceTest`).
 */
object DebugScreenshotSettings {
    private const val PREFS_NAME = "rdagent.dev.settings"
    private const val KEY_ALLOW_SCREENSHOTS = "allow_screenshots"

    private val lock = Any()
    private var loaded = false
    private val mutableAllowed = MutableStateFlow(false)

    fun flow(context: Context): StateFlow<Boolean> {
        ensureLoaded(context)
        return mutableAllowed.asStateFlow()
    }

    fun isAllowed(context: Context): Boolean {
        ensureLoaded(context)
        return mutableAllowed.value
    }

    fun setAllowed(context: Context, allowed: Boolean) = synchronized(lock) {
        val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        prefs.edit().putBoolean(KEY_ALLOW_SCREENSHOTS, allowed).apply()
        loaded = true
        mutableAllowed.value = allowed
    }

    private fun ensureLoaded(context: Context) = synchronized(lock) {
        if (loaded) return
        val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        mutableAllowed.value = prefs.getBoolean(KEY_ALLOW_SCREENSHOTS, false)
        loaded = true
    }
}
