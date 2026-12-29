package com.application.rdagent.dashboard

import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.api.generated.AppGetProfileDetailsResponse
import com.application.rdagent.common.api.generated.AppLookupPostalCodeResponse
import com.application.rdagent.common.api.generated.AppLookupPostalCodeResponseOfficesItem
import com.application.rdagent.common.api.generated.AppRoutes
import com.application.rdagent.common.api.generated.AppUpdateProfileDetailsRequest
import com.application.rdagent.common.net.AgentCallException
import com.application.rdagent.common.net.AppJson
import com.application.rdagent.common.net.call
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

/** Field keys are the server's `fieldErrors` paths. */
object DetailsField {
    const val BUSINESS_NAME = "businessName"
    const val EMAIL = "email"
    const val LINE1 = "line1"
    const val LINE2 = "line2"
    const val PIN_CODE = "pinCode"
    const val POST_OFFICE = "postOffice"
    val all = listOf(BUSINESS_NAME, EMAIL, LINE1, LINE2, PIN_CODE, POST_OFFICE)
}

data class DetailsForm(
    val businessName: String = "",
    val email: String = "",
    val line1: String = "",
    val line2: String = "",
    val pinCode: String = "",
    val postOffice: String = "",
)

private fun AppGetProfileDetailsResponse.toForm() = DetailsForm(
    businessName = businessName.orEmpty(),
    email = email.orEmpty(),
    line1 = address?.line1.orEmpty(),
    line2 = address?.line2.orEmpty(),
    pinCode = address?.pinCode.orEmpty(),
    postOffice = address?.postOffice.orEmpty(),
)

private val pinPattern = Regex("^[1-9][0-9]{5}$")
private val emailPattern = Regex("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$")

data class ProfileDetailsUiState(
    val loading: Boolean = false,
    val loadError: UiError? = null,
    val saved: AppGetProfileDetailsResponse? = null,
    val form: DetailsForm = DetailsForm(),
    val offices: List<AppLookupPostalCodeResponseOfficesItem> = emptyList(),
    val pinUnknown: Boolean = false,
    val fieldErrors: Map<String, String> = emptyMap(),
    val saving: Boolean = false,
    val success: Boolean = false,
    val error: String? = null,
) {
    val office: AppLookupPostalCodeResponseOfficesItem? get() = offices.firstOrNull { it.postOffice == form.postOffice }
    val dirty: Boolean get() = saved != null && form != saved.toForm()
}

class ProfileDetailsViewModel(private val host: AgentHost) {
    private val _state = MutableStateFlow(ProfileDetailsUiState())
    val state: StateFlow<ProfileDetailsUiState> = _state.asStateFlow()

    private val strings get() = DashboardFormStrings.forLang(host.language.value)

    suspend fun load() {
        // Keep an entry in progress when the screen comes back to the front.
        if (_state.value.saved != null) return
        _state.update { it.copy(loading = true, loadError = null) }
        try {
            val details = host.call(AppRoutes.appGetProfileDetails(), AppGetProfileDetailsResponse.serializer())
            _state.update { it.copy(loading = false, saved = details, form = details.toForm()) }
        } catch (t: Throwable) {
            if (t is CancellationException) {
                _state.update { it.copy(loading = false) }
                throw t
            }
            handlePossibleExpiry(host, t)
            _state.update { it.copy(loading = false, loadError = t.toUiError()) }
        }
    }

    fun edit(field: String, value: String) {
        _state.update {
            val form = it.form
            val next = when (field) {
                DetailsField.BUSINESS_NAME -> form.copy(businessName = value.take(80))
                DetailsField.EMAIL -> form.copy(email = value.take(120))
                DetailsField.LINE1 -> form.copy(line1 = value.take(100))
                DetailsField.LINE2 -> form.copy(line2 = value.take(100))
                DetailsField.PIN_CODE -> {
                    val pin = value.filter(Char::isDigit).take(6)
                    if (pin == form.pinCode) form else form.copy(pinCode = pin, postOffice = "")
                }
                else -> form.copy(postOffice = value)
            }
            val pinChanged = next.pinCode != form.pinCode
            it.copy(
                form = next,
                offices = if (pinChanged) emptyList() else it.offices,
                pinUnknown = !pinChanged && it.pinUnknown,
                fieldErrors = it.fieldErrors - field - if (pinChanged) setOf(DetailsField.POST_OFFICE) else emptySet(),
                success = false,
            )
        }
    }

    suspend fun lookupPostal() {
        val pin = _state.value.form.pinCode
        if (!pinPattern.matches(pin)) return
        try {
            val response = host.call(AppRoutes.appLookupPostalCode(pin), AppLookupPostalCodeResponse.serializer())
            _state.update { if (it.form.pinCode == pin) it.copy(offices = response.offices, pinUnknown = false) else it }
        } catch (t: Throwable) {
            if (t is CancellationException) throw t
            handlePossibleExpiry(host, t)
            val unknown = (t as? AgentCallException)?.status == 404
            _state.update {
                when {
                    it.form.pinCode != pin -> it
                    unknown -> it.copy(offices = emptyList(), pinUnknown = true)
                    // No answer is not "no such PIN code"; saving asks again.
                    else -> it.copy(error = t.toUiError().message)
                }
            }
        }
    }

    private fun validate(state: ProfileDetailsUiState): Map<String, String> = buildMap {
        val form = state.form
        val words = strings
        if (form.businessName.trim().length < 2) put(DetailsField.BUSINESS_NAME, words.businessNameRequired)
        val email = form.email.trim()
        if (email.isNotEmpty() && !emailPattern.matches(email)) put(DetailsField.EMAIL, words.emailInvalid)
        if (form.line1.trim().length < 3) put(DetailsField.LINE1, words.line1Required)
        if (!pinPattern.matches(form.pinCode)) {
            put(DetailsField.PIN_CODE, words.pinCodeInvalid)
        } else if (state.pinUnknown) {
            put(DetailsField.PIN_CODE, words.pinCodeNotFound)
        }
        if (state.office == null) put(DetailsField.POST_OFFICE, words.postOfficeRequired)
    }

    suspend fun save() {
        if (_state.value.saving || _state.value.saved == null) return
        if (_state.value.offices.isEmpty() && !_state.value.pinUnknown) {
            _state.update { it.copy(error = null, success = false) }
            lookupPostal()
            // Still no answer: keep that message, the post office cannot be checked.
            if (_state.value.error != null) return
        }
        val current = _state.value
        val errors = validate(current)
        _state.update { it.copy(fieldErrors = errors, success = false, error = null) }
        if (errors.isNotEmpty()) return
        val form = current.form
        val body = AppUpdateProfileDetailsRequest(
            businessName = form.businessName.trim(),
            email = form.email.trim().ifEmpty { null },
            line1 = form.line1.trim(),
            line2 = form.line2.trim().ifEmpty { null },
            pinCode = form.pinCode,
            postOffice = form.postOffice,
        )
        _state.update { it.copy(saving = true) }
        try {
            val saved = host.call(
                AppRoutes.appUpdateProfileDetails(),
                AppGetProfileDetailsResponse.serializer(),
                jsonBody = AppJson.encodeToString(AppUpdateProfileDetailsRequest.serializer(), body),
            )
            _state.update { it.copy(saving = false, saved = saved, form = saved.toForm(), success = true) }
        } catch (t: Throwable) {
            if (t is CancellationException) throw t
            handlePossibleExpiry(host, t)
            val server = (t as? AgentCallException)?.fieldErrors.orEmpty()
                .filterKeys { it in DetailsField.all }
                .mapValues { it.value.first() }
            _state.update {
                it.copy(saving = false, fieldErrors = server, error = if (server.isEmpty()) t.toUiError().message else null)
            }
        }
    }
}
