package dev.rd.kit.core

import android.app.Activity
import android.os.Build
import android.view.View
import android.view.WindowManager

/**
 * Applies or clears [WindowManager.LayoutParams.FLAG_SECURE] on an SDK [Activity]
 * and disables platform autofill on API 26+ when [secure] is true.
 *
 * Defaults to [FieldKit.isSecureScreensEnabled] (true by default).
 */
fun Activity.applyKitFlagSecure(secure: Boolean = FieldKit.isSecureScreensEnabled()) {
    if (secure) {
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            window.decorView.importantForAutofill = View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS
        }
    } else {
        window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
    }
}
