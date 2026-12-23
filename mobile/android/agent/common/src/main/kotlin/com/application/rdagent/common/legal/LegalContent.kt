package com.application.rdagent.common.legal

import com.application.rdagent.common.net.AppJson
import com.application.rdagent.common.net.AppTransport
import kotlinx.serialization.Serializable

@Serializable
data class LocalizedBrandText(
    val en: String,
    val hi: String = en,
) {
    fun resolve(locale: String): String =
        if (locale.startsWith("hi", ignoreCase = true)) hi else en
}

@Serializable
data class LegalBrandUrls(
    val portalOrigin: String = "https://agent.rudrapay.example",
    val website: String = "www.rudrapay.example",
    val faqUrl: String = "https://www.rudrapay.example/app/html/FAQ-Ver1_0_1.html",
    val agentAppUrl: String = "https://apps.rudrapay.example/agent",
    val privacyPolicyUrl: String = "https://agent.rudrapay.example/privacypolicy/RudraPay-Privacy-Policy.html",
    val cancellationRefundPolicyUrl: String =
        "https://agent.rudrapay.example/privacypolicy/cancellation-and-refund-policy.html",
    val aboutUsUrl: String = "https://agent.rudrapay.example/privacypolicy/about-us.html",
    val contactUsUrl: String = "https://agent.rudrapay.example/privacypolicy/contact-us.html",
)

@Serializable
data class LegalBrandConfig(
    val name: LocalizedBrandText = LocalizedBrandText("RudraPay", "रुद्रपे"),
    val legalName: String = "RudraPay Fintech Pvt.Ltd",
    val address: LocalizedBrandText = LocalizedBrandText(
        en = "RudraPay Fintech Pvt.Ltd, 4th Floor, Kailash Tower, Sector-18, Gurugram, Haryana, Pincode- 122015",
        hi = "रुद्रपे फिनटेक प्रा. लि., चौथी मंजिल, कैलाश टॉवर, सेक्टर-18, गुरुग्राम, हरियाणा, पिनकोड- 122015",
    ),
    val phone: String = "+911244010100",
    val supportEmail: String = "support@rudrapay.example",
    val supportHours: LocalizedBrandText = LocalizedBrandText(
        en = "Mon-Sat, 9:00 AM - 7:00 PM IST",
        hi = "सोम-शनि, सुबह 9:00 - शाम 7:00 IST",
    ),
    val paymentsEmail: String = "care@rudrapay.example",
    val paymentsEscalationEmail: String = "servicehead@rudrapay.example",
    val walletEmail: String = "queries@rudrapay.example",
    val grievanceEmail: String = "grievanceofficer@rudrapay.example",
    val urls: LegalBrandUrls = LegalBrandUrls(),
) {
    companion object {
        val DEFAULT = LegalBrandConfig()
    }
}

@Serializable
private data class PortalBrandAppPayload(
    val name: String? = null,
    val appName: PortalBrandLocalizedText? = null,
    val legalName: String? = null,
    val address: PortalBrandLocalizedText? = null,
    val support: PortalBrandSupportPayload? = null,
    val urls: PortalBrandUrlsPayload? = null,
)

@Serializable
private data class PortalBrandLocalizedText(
    val en: String? = null,
    val hi: String? = null,
)

@Serializable
private data class PortalBrandSupportPayload(
    val phone: String? = null,
    val email: String? = null,
    val hours: PortalBrandLocalizedText? = null,
    val paymentsEmail: String? = null,
    val paymentsEscalationEmail: String? = null,
    val walletEmail: String? = null,
    val grievanceEmail: String? = null,
)

@Serializable
private data class PortalBrandUrlsPayload(
    val portalOrigin: String? = null,
    val website: String? = null,
    val faqUrl: String? = null,
    val agentAppUrl: String? = null,
    val privacyPolicyUrl: String? = null,
    val cancellationRefundPolicyUrl: String? = null,
    val aboutUsUrl: String? = null,
    val contactUsUrl: String? = null,
)

@Serializable
private data class PortalBrandEnvelope(
    val app: PortalBrandAppPayload? = null,
)

/**
 * Documents the agent can read in the app, before or after sign-in.
 * Terms, referral terms, privacy and grievance mirror the web portal pages
 * (apps/shell/src/support/LegalPage.tsx, apps/dashboard/src/ProfileTermsPage.tsx).
 */
enum class LegalDocument(val title: String, val testTag: String) {
    TERMS("Terms of use", "terms"),
    REFERRAL_TERMS("Referral terms", "referral-terms"),
    PRIVACY("Privacy policy", "privacy"),
    GRIEVANCE("Grievance redressal", "grievance"),
    PERMISSIONS("App permissions", "permissions"),
}

/** One heading with paragraphs and an optional bullet list. */
data class LegalSection(
    val title: String,
    val paragraphs: List<String> = emptyList(),
    val bullets: List<String> = emptyList(),
)

/**
 * Brand and support details. Reads the published tenant brand/support constants from the BFF
 * (`GET /portal/config/v1/brand`) and falls back to the bundled constants below when offline
 * or when no brand config is published (404).
 */
object LegalBrand {
    const val PORTAL_BRAND_PATH = "/portal/config/v1/brand"

    @Volatile
    var current: LegalBrandConfig = LegalBrandConfig.DEFAULT
        private set

    val name: String get() = current.name.en
    fun name(locale: String): String = current.name.resolve(locale)

    val legalName: String get() = current.legalName

    val address: String get() = current.address.en
    fun address(locale: String): String = current.address.resolve(locale)

    val phone: String get() = current.phone
    val supportEmail: String get() = current.supportEmail

    val supportHours: String get() = current.supportHours.en
    fun supportHours(locale: String): String = current.supportHours.resolve(locale)

    val paymentsEmail: String get() = current.paymentsEmail
    val paymentsEscalationEmail: String get() = current.paymentsEscalationEmail
    val walletEmail: String get() = current.walletEmail
    val grievanceEmail: String get() = current.grievanceEmail
    val urls: LegalBrandUrls get() = current.urls

    fun update(config: LegalBrandConfig) {
        current = config
    }

    fun resetToDefault() {
        current = LegalBrandConfig.DEFAULT
    }

    fun fromPortalBrandJson(jsonBody: String): LegalBrandConfig? {
        val envelope = runCatching { AppJson.decodeFromString<PortalBrandEnvelope>(jsonBody) }.getOrNull()
        val app = envelope?.app ?: return null
        val fallback = LegalBrandConfig.DEFAULT
        val nameEn = app.appName?.en?.takeIf { it.isNotBlank() }
            ?: app.name?.takeIf { it.isNotBlank() }
            ?: fallback.name.en
        val nameHi = app.appName?.hi?.takeIf { it.isNotBlank() } ?: fallback.name.hi
        val addressEn = app.address?.en?.takeIf { it.isNotBlank() } ?: fallback.address.en
        val addressHi = app.address?.hi?.takeIf { it.isNotBlank() } ?: fallback.address.hi
        val hoursEn = app.support?.hours?.en?.takeIf { it.isNotBlank() } ?: fallback.supportHours.en
        val hoursHi = app.support?.hours?.hi?.takeIf { it.isNotBlank() } ?: fallback.supportHours.hi
        return LegalBrandConfig(
            name = LocalizedBrandText(nameEn, nameHi),
            legalName = app.legalName?.takeIf { it.isNotBlank() } ?: fallback.legalName,
            address = LocalizedBrandText(addressEn, addressHi),
            phone = app.support?.phone?.takeIf { it.isNotBlank() } ?: fallback.phone,
            supportEmail = app.support?.email?.takeIf { it.isNotBlank() } ?: fallback.supportEmail,
            supportHours = LocalizedBrandText(hoursEn, hoursHi),
            paymentsEmail = app.support?.paymentsEmail?.takeIf { it.isNotBlank() } ?: fallback.paymentsEmail,
            paymentsEscalationEmail = app.support?.paymentsEscalationEmail?.takeIf { it.isNotBlank() }
                ?: fallback.paymentsEscalationEmail,
            walletEmail = app.support?.walletEmail?.takeIf { it.isNotBlank() } ?: fallback.walletEmail,
            grievanceEmail = app.support?.grievanceEmail?.takeIf { it.isNotBlank() } ?: fallback.grievanceEmail,
            urls = LegalBrandUrls(
                portalOrigin = app.urls?.portalOrigin?.takeIf { it.isNotBlank() } ?: fallback.urls.portalOrigin,
                website = app.urls?.website?.takeIf { it.isNotBlank() } ?: fallback.urls.website,
                faqUrl = app.urls?.faqUrl?.takeIf { it.isNotBlank() } ?: fallback.urls.faqUrl,
                agentAppUrl = app.urls?.agentAppUrl?.takeIf { it.isNotBlank() } ?: fallback.urls.agentAppUrl,
                privacyPolicyUrl = app.urls?.privacyPolicyUrl?.takeIf { it.isNotBlank() }
                    ?: fallback.urls.privacyPolicyUrl,
                cancellationRefundPolicyUrl = app.urls?.cancellationRefundPolicyUrl?.takeIf { it.isNotBlank() }
                    ?: fallback.urls.cancellationRefundPolicyUrl,
                aboutUsUrl = app.urls?.aboutUsUrl?.takeIf { it.isNotBlank() } ?: fallback.urls.aboutUsUrl,
                contactUsUrl = app.urls?.contactUsUrl?.takeIf { it.isNotBlank() } ?: fallback.urls.contactUsUrl,
            ),
        )
    }

    suspend fun refresh(
        transport: AppTransport,
        headers: Map<String, String> = emptyMap(),
    ): LegalBrandConfig {
        val response = runCatching {
            transport.get(PORTAL_BRAND_PATH, requiresAuth = false, headers = headers)
        }.getOrNull() ?: return current
        return when (response.status) {
            in 200..299 -> {
                val parsed = fromPortalBrandJson(response.bodyText) ?: return current
                current = parsed
                parsed
            }
            304 -> current
            404 -> {
                current = LegalBrandConfig.DEFAULT
                current
            }
            else -> current
        }
    }
}

/** Strings of the legal reader screen. */
object LegalStrings {
    const val backLabel = "Back"
    const val versionPrefix = "Version "
    const val openAppSettings = "Open app settings"
    const val openGrievance = "Grievance redressal"
    const val openPrivacy = "Privacy policy"
    const val draftNote = "Legal supplies the final wording."
    const val permissionsIntro =
        "These are all the permissions this app declares. The app does not ask for anything else."
    const val permissionsSettingsHint =
        "You can turn location on or off for this app at any time in your phone settings."
}

/** Legal supplies the final wording for every text below. */
fun LegalDocument.sections(): List<LegalSection> = when (this) {
    LegalDocument.TERMS -> termsSections()
    LegalDocument.REFERRAL_TERMS -> referralSections()
    LegalDocument.PRIVACY -> privacySections()
    LegalDocument.GRIEVANCE -> grievanceSections()
    LegalDocument.PERMISSIONS -> permissionSections()
}

private fun termsSections() = listOf(
    LegalSection(
        "Using the app",
        listOf(
            "These terms govern access to the ${LegalBrand.name} agent portal and app and their wallet and payment services, operated by ${LegalBrand.legalName}. Use the services only through your authorized account and for lawful transactions. Provide accurate registration information and notify support when your details change.",
        ),
    ),
    LegalSection(
        "Account security",
        listOf(
            "Keep control of your account and protect your sign-in and transaction credentials. Review your transactions and tell support promptly about unauthorized activity. Keep your password, PIN, TPIN and one-time codes private.",
        ),
    ),
    LegalSection(
        "Payments, charges and refunds",
        listOf(
            "Check the recipient, account details, amount and applicable charges before authorizing a payment. Completed payments are generally final. If a payment remains unsuccessful 72 hours after a debit, contact support with the transaction reference, amount and date. If the investigation confirms a debit without delivery, the wallet refund is due within 21 working days of receipt of the complaint.",
        ),
    ),
    LegalSection(
        "Service availability and account access",
        listOf(
            "Maintenance, technical faults and payment partner outages can interrupt services. Access may be suspended or ended for prohibited activity or a violation of these terms.",
        ),
    ),
    LegalSection(
        "Dispute resolution",
        listOf(
            "The terms are governed by the laws of India. ${LegalBrand.legalName} may refer a dispute to individual arbitration in New Delhi under the Arbitration and Conciliation Act, 1996, conducted in English. The courts in New Delhi have jurisdiction subject to the arbitration provision and any agreement between the parties.",
        ),
    ),
    LegalSection(
        "Changes to these terms",
        listOf(
            "Updated terms apply prospectively when they are published in the portal or app. If a provision is unenforceable, the remaining provisions continue to apply.",
        ),
    ),
    LegalSection(
        "Questions about these terms",
        listOf(
            "Contact ${LegalBrand.supportEmail} with questions about the terms. For an unresolved concern, follow the grievance process.",
        ),
    ),
)

private fun referralSections() = listOf(
    LegalSection(
        "Referral programme",
        listOf("A summary of the referral programme. Accepting these terms confirms you have read them."),
        bullets = listOf(
            "A referral counts once the new agent completes 25 financial transactions.",
            "Only financial transactions earn; balance enquiries and mini statements do not.",
            "Earnings reach your wallet within 72 hours of the referral meeting the requirement.",
            "The scheme can change or stop without prior notice.",
        ),
    ),
)

private fun privacySections() = listOf(
    LegalSection(
        "Information used by the portal and app",
        listOf(
            "${LegalBrand.legalName} uses account, contact and identity verification information to identify agents, secure their accounts and provide portal and app access. Transaction details and support correspondence help process payments, investigate problems and respond to complaints.",
        ),
    ),
    LegalSection(
        "Information the app collects from your device",
        listOf("Besides the information above, the app uses the following data from your phone."),
        bullets = listOf(
            "Device identifiers: a device ID, an app install ID, phone make and model, Android version, app version and network type (Wi-Fi or mobile). They bind your account to this device and help detect misuse. They are sent with your requests.",
            "Device and app integrity: when you submit a money transaction, the app requests a device and app integrity token from Google Play Integrity and sends it with the request. This checks that the app is a genuine Play-recognised build running on a supported device and helps prevent tampering and fraud. Our servers record the verification result (not the raw token) with the transaction.",
            "Location: the app needs your precise or approximate location while you use it. While you are signed in and the app is open, your current location is sent with each request. It is recorded with your session, your sign-in, each transaction and each account change, and shared with the bank or payment partner that processes a transaction, for regulatory and fraud checks. The app never collects location in the background or when it is closed.",
            "Biometric unlock: if you turn on fingerprint or face unlock, your phone checks it through Android BiometricPrompt. The app only receives a yes or no result. Your fingerprint or face data stays on the phone and is never sent to us.",
            "AePS fingerprint: when you take a customer fingerprint for AePS, an external fingerprint device service (RD service) installed on your phone captures it and encrypts it. The app passes the encrypted data on to complete the transaction and does not store it.",
            "Files you choose: when you upload a deposit proof in Credit, you pick a photo or document with the Android file picker. Only the file you pick is uploaded; the app cannot browse your photos or files. Receipts you share are saved briefly in the app's private storage and removed after a day.",
            "Diagnostics: when error tracking is enabled for your build, the app may send diagnostic logs and crash reports to our error-tracking service. They are redacted: they contain no personal data and never include PINs, OTPs, passwords or tokens. They hold technical details such as the screen, the failed request, error codes and the app and phone version. The app has no analytics or advertising service. Our servers keep request logs (for example device details, time and error codes) to run and secure the service.",
        ),
    ),
    LegalSection(
        "Sharing and confidentiality",
        listOf(
            "Information needed to process a transaction may be shared with the relevant payment provider. Information may also be disclosed to authorities when required by law. Account and transaction records are handled confidentially and retained as required by applicable law and regulation.",
        ),
    ),
    LegalSection(
        "Your choices",
        listOf(
            "You can withdraw the location and biometric permissions in your phone settings. Without location you cannot sign in or use the app. You can turn off biometric unlock in Profile and use your app PIN instead.",
        ),
    ),
    LegalSection(
        "Closing your account",
        listOf(
            "To close your agent account, contact support at ${LegalBrand.supportEmail} or ${LegalBrand.phone} with your agent code. Support confirms the request and closes the account, after which you can no longer sign in. Account and transaction records are not erased; they are kept for the period required by applicable law and regulation.",
        ),
    ),
    LegalSection(
        "Privacy questions",
        listOf(
            "Contact ${LegalBrand.supportEmail} for privacy questions or to request a correction to your account information. For an unresolved privacy concern, contact ${LegalBrand.grievanceEmail}.",
        ),
    ),
)

private fun grievanceSections() = listOf(
    LegalSection(
        "Start with customer care",
        listOf(
            "Send your transaction reference and a description of the issue. For payments, contact ${LegalBrand.paymentsEmail}. For wallet queries, contact ${LegalBrand.walletEmail}. You can also call ${LegalBrand.phone}. Keep your complaint reference and keep credentials out of your correspondence.",
        ),
    ),
    LegalSection(
        "Escalate an unresolved complaint",
        listOf(
            "Include the complaint reference and previous correspondence. Escalate payment issues to ${LegalBrand.paymentsEscalationEmail} and wallet issues to ${LegalBrand.supportEmail}. If the issue remains unresolved, email the grievance officer at ${LegalBrand.grievanceEmail}.",
            LegalBrand.address,
        ),
    ),
    LegalSection(
        "Estimated response times",
        listOf("Response times depend on the investigation. Keep your complaint reference for follow-up."),
        bullets = listOf(
            "Initial response within 24 hours",
            "Follow-up within 48 hours",
            "Escalated cases within 7 days",
            "Grievance review within 21 days",
        ),
    ),
)

// Matches the merged AndroidManifest of :agent:app (debug and release).
private fun permissionSections() = listOf(
    LegalSection(
        "Location (precise and approximate)",
        listOf(
            "Permissions: ACCESS_FINE_LOCATION, ACCESS_COARSE_LOCATION. Asked at run time.",
            "Why: transaction location is recorded for regulatory and fraud checks when you submit a money transaction such as a recharge, bill payment or money transfer.",
            "When: whenever you use the app while signed in; never in the background.",
            "Optional: No. The app cannot be used without location. The legal pages stay available.",
        ),
    ),
    LegalSection(
        "Internet",
        listOf(
            "Permission: INTERNET. Granted automatically at install.",
            "Why: the app talks to our servers for sign-in, balances, transactions and reports.",
            "Optional: no. The app cannot work offline.",
        ),
    ),
    LegalSection(
        "Network state",
        listOf(
            "Permission: ACCESS_NETWORK_STATE. Granted automatically at install.",
            "Why: to tell whether you are online and show a clear message when the connection is down. The network type is also sent with requests for fraud checks.",
            "Optional: no.",
        ),
    ),
    LegalSection(
        "Fingerprint and face unlock",
        listOf(
            "Permissions: USE_BIOMETRIC, USE_FINGERPRINT. Granted automatically at install.",
            "Why: to unlock the app with your phone's fingerprint or face check instead of the app PIN. The check is done by Android; your biometric data stays on the phone.",
            "Optional: yes. You can use the app PIN only.",
        ),
    ),
    LegalSection(
        "Fingerprint device (AePS)",
        listOf(
            "AePS needs a registered fingerprint device and its RD service app installed on your phone. The app sends a request to that app to capture a fingerprint. The RD service encrypts the fingerprint data, and this app does not store it. No extra permission is needed for this.",
        ),
    ),
    LegalSection(
        "Phone and SIM state",
        listOf(
            "Permission: READ_PHONE_STATE. Asked at run time only during SIM binding.",
            "Why: to list active SIM slots on dual-SIM phones so you can choose which SIM sends the device-binding verification SMS.",
            "Optional: yes, if you choose SMS OTP sign-in when SIM binding is not required.",
        ),
    ),
    LegalSection(
        "Send verification SMS",
        listOf(
            "Permission: SEND_SMS. Asked at run time only during SIM binding.",
            "Why: to send one verification SMS from your chosen SIM to confirm your registered mobile number on this device. The app never reads your SMS inbox.",
            "Optional: yes, if you choose SMS OTP sign-in when SIM binding is not required.",
        ),
    ),
    LegalSection(
        "Not requested",
        listOf(
            "The app does not ask for camera, microphone, contacts, SMS inbox read access, call log, storage access, or background location. Deposit proofs are chosen through the Android file picker, which needs no permission and shares only the file you pick.",
        ),
    ),
)
