package com.application.rdagent.common.ui

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContract
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.platform.LocalContext
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** A downloaded file held in memory until the agent picks where to save it. */
class SaveFile(val name: String, val mimeType: String, val bytes: ByteArray)

enum class SaveResult { SAVED, CANCELLED, FAILED }

/** The system "save as" screen. Needs no storage permission. */
class SaveFileContract : ActivityResultContract<SaveFile, Uri?>() {
    override fun createIntent(context: Context, input: SaveFile): Intent =
        Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType(input.mimeType)
            .putExtra(Intent.EXTRA_TITLE, input.name)

    override fun parseResult(resultCode: Int, intent: Intent?): Uri? =
        intent?.data.takeIf { resultCode == Activity.RESULT_OK }
}

/** Opens the save screen once for each new [file] and writes it where the agent chose. */
@Composable
fun SaveFileEffect(file: SaveFile?, onResult: (SaveResult) -> Unit) {
    // Screens without a file must work without an activity result owner (previews, specs).
    if (file == null) return
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val launcher = rememberLauncherForActivityResult(SaveFileContract()) { uri ->
        if (uri == null) {
            onResult(SaveResult.CANCELLED)
        } else {
            scope.launch {
                val saved = withContext(Dispatchers.IO) { writeTo(context, uri, file.bytes) }
                onResult(if (saved) SaveResult.SAVED else SaveResult.FAILED)
            }
        }
    }
    LaunchedEffect(file) {
        // A phone without any file app cannot show the save screen.
        runCatching { launcher.launch(file) }.onFailure { onResult(SaveResult.FAILED) }
    }
}

internal fun writeTo(context: Context, uri: Uri, bytes: ByteArray): Boolean = runCatching {
    requireNotNull(context.contentResolver.openOutputStream(uri, "wt")).use { it.write(bytes) }
}.isSuccess
