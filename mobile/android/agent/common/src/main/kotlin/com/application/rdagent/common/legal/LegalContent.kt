package com.application.rdagent.common.legal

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
 * Brand and support details. The Android app has no config source for these yet,
 * so the values are copied from packages/tokens/brand.json and packages/config/portal-brand.ts.
 * Keep them in step with the web brand config until the BFF serves them.
 */
object LegalBrand {
    const val name = "RudraPay"
    const val legalName = "RudraPay Fintech Pvt.Ltd"
    const val address = "RudraPay Fintech Pvt.Ltd, 4th Floor, Kailash Tower, Sector-18, Gurugram, Haryana, Pincode- 122015"
    const val phone = "+911244010100"
    const val supportEmail = "support@rudrapay.example"
    const val paymentsEmail = "care@rudrapay.example"
    const val paymentsEscalationEmail = "servicehead@rudrapay.example"
    const val walletEmail = "queries@rudrapay.example"
    const val grievanceEmail = "grievanceofficer@rudrapay.example"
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
    LegalDocument.TERMS -> termsSections
    LegalDocument.REFERRAL_TERMS -> referralSections
    LegalDocument.PRIVACY -> privacySections
    LegalDocument.GRIEVANCE -> grievanceSections
    LegalDocument.PERMISSIONS -> permissionSections
}

private val termsSections = listOf(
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

private val referralSections = listOf(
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

private val privacySections = listOf(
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

private val grievanceSections = listOf(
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
private val permissionSections = listOf(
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
