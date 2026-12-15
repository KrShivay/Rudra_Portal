package dev.rd.kit.core.brand

import android.content.Context
import dev.rd.kit.ui.theme.KitAppearance
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * Persists only the user's appearance choice (`Light`, `Dark`, `System`) per device.
 * Brand palette, font, and wording remain tenant-controlled.
 */
class KitAppearanceStore(context: Context) {
    private val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    private val mutableAppearance = MutableStateFlow(readSaved())
    val appearance: StateFlow<KitAppearance> = mutableAppearance.asStateFlow()

    fun setAppearance(value: KitAppearance) {
        prefs.edit().putString(KEY_APPEARANCE, value.name).apply()
        mutableAppearance.value = value
    }

    private fun readSaved(): KitAppearance {
        val raw = prefs.getString(KEY_APPEARANCE, null) ?: return KitAppearance.System
        return KitAppearance.entries.firstOrNull { it.name == raw } ?: KitAppearance.System
    }

    companion object {
        private const val PREFS_NAME = "rd_kit_appearance"
        private const val KEY_APPEARANCE = "appearance"
    }
}
