package com.application.rdagent.dashboard

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import android.os.ParcelFileDescriptor
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.api.generated.AppGetIibfCertificateResponseStatus
import com.application.rdagent.common.ui.AgentLeaveGuard
import com.application.rdagent.common.ui.AgentLeavePolicy
import com.application.rdagent.common.ui.SaveFileEffect
import dev.rd.kit.ui.components.KitAlertBanner
import dev.rd.kit.ui.components.KitAlertSeverity
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.components.KitDivider
import dev.rd.kit.ui.components.KitErrorState
import dev.rd.kit.ui.components.KitKeyValueList
import dev.rd.kit.ui.components.KitKeyValueRow
import dev.rd.kit.ui.components.KitSkeletonCard
import dev.rd.kit.ui.components.KitTopAppBar
import dev.rd.kit.ui.theme.KitTheme
import java.io.File
import java.io.InputStream
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** Reads at most one byte past the limit, so a huge file is refused without loading it. */
internal fun InputStream.readCertificate(limit: Int = IibfRules.MAX_BYTES): ByteArray {
    val buffer = ByteArray(limit + 1)
    var size = 0
    while (size < buffer.size) {
        val read = read(buffer, size, buffer.size - size)
        if (read < 0) break
        size += read
    }
    return buffer.copyOf(size)
}

private fun readPicked(context: Context, uri: Uri): Pair<ByteArray?, String> {
    val type = runCatching { context.contentResolver.getType(uri) }.getOrNull().orEmpty()
    val bytes = runCatching { context.contentResolver.openInputStream(uri)?.use { it.readCertificate() } }.getOrNull()
    return bytes to type
}

@Composable
fun DashboardIibfRoute(host: AgentHost) {
    val vm = remember(host) { IibfViewModel(host) }
    val state by vm.state.collectAsState()
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val words = rememberDashboardFormStrings()
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) {
            scope.launch {
                val (bytes, type) = withContext(Dispatchers.IO) { readPicked(context, uri) }
                vm.pick(bytes, type)
            }
        }
    }
    LaunchedEffect(vm) { vm.load() }
    AgentLeaveGuard(
        host.navigator,
        when {
            state.uploading -> AgentLeavePolicy.Block(words.leaveUploading)
            state.picked != null -> AgentLeavePolicy.Confirm(words.leaveUpload)
            else -> null
        },
    )
    // Declared after the guard so that Back closes the preview first.
    BackHandler(enabled = state.preview != null) { vm.closePreview() }
    SaveFileEffect(file = state.saveFile, onResult = vm::onSaved)
    ProfileIibfScreen(
        state = state,
        onBack = { if (state.preview != null) vm.closePreview() else host.navigator.back() },
        onRefresh = { scope.launch { vm.load() } },
        onChooseFile = { runCatching { picker.launch(IibfRules.types.toTypedArray()) } },
        onUpload = { scope.launch { vm.upload() } },
        onView = { scope.launch { vm.open() } },
        onDownload = vm::requestSave,
        onClosePreview = vm::closePreview,
    )
}

@Composable
fun ProfileIibfScreen(
    state: IibfUiState,
    onBack: () -> Unit,
    onRefresh: () -> Unit,
    onChooseFile: () -> Unit,
    onUpload: () -> Unit,
    onView: () -> Unit,
    onDownload: () -> Unit,
    onClosePreview: () -> Unit,
) {
    val strings = rememberDashboardStrings()
    val words = rememberDashboardFormStrings()
    val spacing = KitTheme.spacing

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(KitTheme.colors.background)
            .testTag("profile-iibf-screen"),
    ) {
        KitTopAppBar(title = strings.iibfTitle, onBack = onBack, backContentDescription = strings.backLabel)
        Column(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(spacing.lg),
            verticalArrangement = Arrangement.spacedBy(spacing.lg),
        ) {
            val view = state.view
            val preview = state.preview
            state.error?.let {
                KitAlertBanner(
                    severity = KitAlertSeverity.Error,
                    message = it,
                    modifier = Modifier.testTag("profile-iibf-error"),
                )
            }
            when {
                preview != null -> CertificatePreview(preview, state.saved, words, onDownload, onClosePreview)
                view == null && state.loadError != null -> KitErrorState(
                    title = strings.errorTitle,
                    message = state.loadError.message,
                    retryLabel = strings.retryLabel,
                    onRetry = onRefresh,
                )
                view == null -> KitSkeletonCard()
                else -> {
                    KitCard(modifier = Modifier.fillMaxWidth().testTag("profile-iibf-card")) {
                        Column(verticalArrangement = Arrangement.spacedBy(spacing.md)) {
                            CardTitle(strings.iibfSection)
                            KitDivider()
                            KitKeyValueList(
                                rows = buildList {
                                    val status = when (view.status) {
                                        AppGetIibfCertificateResponseStatus.NOT_UPLOADED -> words.statusNotUploaded
                                        AppGetIibfCertificateResponseStatus.PENDING_REVIEW -> words.statusPending
                                        AppGetIibfCertificateResponseStatus.APPROVED -> words.statusApproved
                                        AppGetIibfCertificateResponseStatus.REJECTED -> words.statusRejected
                                    }
                                    add(KitKeyValueRow(strings.iibfStatusLabel, status))
                                    view.uploadedAt?.let {
                                        add(KitKeyValueRow(strings.iibfUploadedLabel, formatIstDateTimeSafe(it)))
                                    }
                                    view.reviewReason?.takeIf { it.isNotBlank() }?.let {
                                        add(KitKeyValueRow(strings.iibfReviewReasonLabel, it))
                                    }
                                },
                            )
                            if (view.status == AppGetIibfCertificateResponseStatus.REJECTED) {
                                KitAlertBanner(severity = KitAlertSeverity.Error, message = words.rejected)
                            }
                            if (view.status != AppGetIibfCertificateResponseStatus.NOT_UPLOADED) {
                                KitButton(
                                    label = words.viewCertificate,
                                    onClick = onView,
                                    variant = KitButtonVariant.Outline,
                                    loading = state.opening,
                                    modifier = Modifier.fillMaxWidth().testTag("profile-iibf-view"),
                                )
                            }
                        }
                    }
                    KitCard(modifier = Modifier.fillMaxWidth()) {
                        Column(verticalArrangement = Arrangement.spacedBy(spacing.md)) {
                            val first = view.status == AppGetIibfCertificateResponseStatus.NOT_UPLOADED
                            CardTitle(if (first) words.uploadTitle else words.replaceTitle)
                            Body(words.uploadRules)
                            if (state.uploaded) {
                                KitAlertBanner(
                                    severity = KitAlertSeverity.Success,
                                    message = words.uploaded,
                                    modifier = Modifier.testTag("profile-iibf-success"),
                                )
                            }
                            if (!state.canUpload) {
                                KitAlertBanner(severity = KitAlertSeverity.Info, message = words.approvedLocked)
                            } else {
                                state.picked?.let {
                                    val chosen = if (it.isPdf) words.pdfChosen else words.imageChosen
                                    Body("$chosen · ${(it.bytes.size + 1023) / 1024} KB")
                                }
                                KitButton(
                                    label = words.chooseFile,
                                    onClick = onChooseFile,
                                    variant = KitButtonVariant.Outline,
                                    enabled = !state.uploading,
                                    modifier = Modifier.fillMaxWidth().testTag("profile-iibf-file"),
                                )
                                KitButton(
                                    label = words.uploadCertificate,
                                    onClick = onUpload,
                                    enabled = state.picked != null,
                                    loading = state.uploading,
                                    modifier = Modifier.fillMaxWidth().testTag("profile-iibf-upload"),
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun CardTitle(text: String) {
    Text(
        text = text,
        style = KitTheme.type.sectionTitle,
        color = KitTheme.colors.textPrimary,
        modifier = Modifier.semantics { heading() },
    )
}

@Composable
private fun Body(text: String) {
    Text(text = text, style = KitTheme.type.small, color = KitTheme.colors.textSecondary)
}

private const val PREVIEW_WIDTH_PX = 1440
private const val PREVIEW_MAX_PAGES = 5

/** PDF pages need a file descriptor: a private cache file, deleted as soon as it is open. */
private fun renderPdf(context: Context, bytes: ByteArray): List<Bitmap> {
    val file = File.createTempFile("preview", null, context.cacheDir)
    try {
        file.writeBytes(bytes)
        val descriptor = ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
        file.delete()
        return PdfRenderer(descriptor).use { renderer ->
            (0 until minOf(renderer.pageCount, PREVIEW_MAX_PAGES)).map { index ->
                renderer.openPage(index).use { page ->
                    val height = (PREVIEW_WIDTH_PX.toLong() * page.height / page.width).toInt().coerceIn(1, PREVIEW_WIDTH_PX * 3)
                    Bitmap.createBitmap(PREVIEW_WIDTH_PX, height, Bitmap.Config.ARGB_8888).also {
                        it.eraseColor(Color.WHITE)
                        page.render(it, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                    }
                }
            }
        }
    } finally {
        file.delete()
    }
}

private fun decodeImage(bytes: ByteArray): List<Bitmap> {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
    var sample = 1
    while (maxOf(bounds.outWidth, bounds.outHeight) / sample > PREVIEW_WIDTH_PX * 2) sample *= 2
    val options = BitmapFactory.Options().apply { inSampleSize = sample }
    return listOfNotNull(BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options))
}

@Composable
private fun CertificatePreview(
    file: CertificateFile,
    saved: Boolean,
    words: DashboardFormMessageSet,
    onDownload: () -> Unit,
    onClose: () -> Unit,
) {
    val context = LocalContext.current
    val pages by produceState<List<Bitmap>?>(initialValue = null, file) {
        value = withContext(Dispatchers.IO) {
            runCatching { if (file.isPdf) renderPdf(context, file.bytes) else decodeImage(file.bytes) }.getOrDefault(emptyList())
        }
    }
    Column(
        modifier = Modifier.fillMaxWidth().testTag("profile-iibf-preview"),
        verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
    ) {
        if (saved) {
            KitAlertBanner(
                severity = KitAlertSeverity.Success,
                message = words.certificateSaved,
                modifier = Modifier.testTag("profile-iibf-saved"),
            )
        }
        KitButton(label = words.download, onClick = onDownload, modifier = Modifier.fillMaxWidth().testTag("profile-iibf-download"))
        KitButton(
            label = words.close,
            onClick = onClose,
            variant = KitButtonVariant.Outline,
            modifier = Modifier.fillMaxWidth().testTag("profile-iibf-close"),
        )
        val rendered = pages
        when {
            rendered == null -> KitSkeletonCard()
            rendered.isEmpty() -> KitAlertBanner(severity = KitAlertSeverity.Warning, message = words.cannotPreview)
            else -> rendered.forEach {
                Image(
                    bitmap = it.asImageBitmap(),
                    contentDescription = words.previewDescription,
                    contentScale = ContentScale.FillWidth,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
    }
}
