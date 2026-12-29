package com.application.rdagent.dashboard

import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.api.generated.AppGetIibfCertificateResponse
import com.application.rdagent.common.api.generated.AppGetIibfCertificateResponseContentType
import com.application.rdagent.common.api.generated.AppGetIibfCertificateResponseStatus
import com.application.rdagent.common.api.generated.AppRoutes
import com.application.rdagent.common.net.call
import com.application.rdagent.common.net.download
import com.application.rdagent.common.net.upload
import com.application.rdagent.common.ui.SaveFile
import com.application.rdagent.common.ui.SaveResult
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

/** The server's certificate rules: the same size limit, types and first bytes. */
object IibfRules {
    const val MAX_BYTES = 1_048_576
    private val signatures = mapOf(
        "image/png" to byteArrayOf(0x89.toByte(), 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a),
        "image/jpeg" to byteArrayOf(0xff.toByte(), 0xd8.toByte(), 0xff.toByte()),
        "application/pdf" to byteArrayOf(0x25, 0x50, 0x44, 0x46, 0x2d),
    )
    val types: List<String> = signatures.keys.toList()

    /** Null when the file may be uploaded. */
    fun problem(bytes: ByteArray, contentType: String, words: DashboardFormMessageSet): String? {
        val signature = signatures[contentType] ?: return words.wrongType
        return when {
            bytes.isEmpty() -> words.emptyFile
            bytes.size > MAX_BYTES -> words.fileTooLarge
            bytes.size < signature.size || signature.indices.any { bytes[it] != signature[it] } -> words.contentMismatch
            else -> null
        }
    }
}

/** A certificate held in memory only. */
class CertificateFile(val bytes: ByteArray, val contentType: String) {
    val isPdf: Boolean get() = contentType == "application/pdf"
    val saveName: String
        get() = "iibf-certificate." + when (contentType) {
            "application/pdf" -> "pdf"
            "image/png" -> "png"
            else -> "jpg"
        }
}

private fun AppGetIibfCertificateResponseContentType.mime() = when (this) {
    AppGetIibfCertificateResponseContentType.IMAGE_PNG -> "image/png"
    AppGetIibfCertificateResponseContentType.IMAGE_JPEG -> "image/jpeg"
    AppGetIibfCertificateResponseContentType.APPLICATION_PDF -> "application/pdf"
}

data class IibfUiState(
    val loading: Boolean = false,
    val loadError: UiError? = null,
    val view: AppGetIibfCertificateResponse? = null,
    val picked: CertificateFile? = null,
    val uploading: Boolean = false,
    val uploaded: Boolean = false,
    val error: String? = null,
    val opening: Boolean = false,
    val preview: CertificateFile? = null,
    val saveFile: SaveFile? = null,
    val saved: Boolean = false,
) {
    val canUpload: Boolean get() = view != null && view.status != AppGetIibfCertificateResponseStatus.APPROVED
}

class IibfViewModel(private val host: AgentHost) {
    private val _state = MutableStateFlow(IibfUiState())
    val state: StateFlow<IibfUiState> = _state.asStateFlow()

    private val strings get() = DashboardFormStrings.forLang(host.language.value)

    suspend fun load() {
        _state.update { it.copy(loading = true, loadError = null) }
        try {
            val view = host.call(AppRoutes.appGetIibfCertificate(), AppGetIibfCertificateResponse.serializer())
            _state.update { it.copy(loading = false, view = view) }
        } catch (t: Throwable) {
            if (t is CancellationException) {
                _state.update { it.copy(loading = false) }
                throw t
            }
            handlePossibleExpiry(host, t)
            _state.update { it.copy(loading = false, loadError = t.toUiError()) }
        }
    }

    /** [bytes] is null when the chosen file could not be read. */
    fun pick(bytes: ByteArray?, contentType: String) {
        val problem = if (bytes == null) strings.fileUnreadable else IibfRules.problem(bytes, contentType, strings)
        _state.update {
            it.copy(
                picked = if (bytes != null && problem == null) CertificateFile(bytes, contentType) else null,
                error = problem,
                uploaded = false,
                saved = false,
            )
        }
    }

    suspend fun upload() {
        val file = _state.value.picked ?: return
        if (_state.value.uploading) return
        _state.update { it.copy(uploading = true, error = null, uploaded = false) }
        try {
            val view = host.upload(
                AppRoutes.appUploadIibfCertificate(),
                file.bytes,
                file.contentType,
                AppGetIibfCertificateResponse.serializer(),
            )
            _state.update { it.copy(uploading = false, uploaded = true, picked = null, view = view) }
        } catch (t: Throwable) {
            if (t is CancellationException) {
                _state.update { it.copy(uploading = false) }
                throw t
            }
            handlePossibleExpiry(host, t)
            _state.update { it.copy(uploading = false, error = t.toUiError().message) }
        }
    }

    suspend fun open() {
        val type = _state.value.view?.contentType?.mime() ?: return
        if (_state.value.opening) return
        _state.update { it.copy(opening = true, error = null, saved = false) }
        try {
            val bytes = host.download(AppRoutes.appDownloadIibfCertificate())
            _state.update { it.copy(opening = false, preview = CertificateFile(bytes, type)) }
        } catch (t: Throwable) {
            if (t is CancellationException) throw t
            handlePossibleExpiry(host, t)
            _state.update { it.copy(opening = false, error = t.toUiError().message) }
        }
    }

    fun closePreview() = _state.update { it.copy(preview = null, saved = false, error = null) }

    fun requestSave() = _state.update {
        val file = it.preview ?: return@update it
        it.copy(saveFile = SaveFile(file.saveName, file.contentType, file.bytes), saved = false, error = null)
    }

    fun onSaved(result: SaveResult) = _state.update {
        it.copy(
            saveFile = null,
            saved = result == SaveResult.SAVED,
            error = if (result == SaveResult.FAILED) strings.saveFailed else null,
        )
    }
}
