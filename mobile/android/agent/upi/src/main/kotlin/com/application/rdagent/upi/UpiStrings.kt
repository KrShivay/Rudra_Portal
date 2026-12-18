package com.application.rdagent.upi

import androidx.compose.runtime.Composable
import androidx.compose.ui.platform.LocalConfiguration
import java.util.Locale

data class UpiMessageSet(
    val withdrawalSuccessTitle: (String) -> String,
    val withdrawalFailedTitle: String,
    val withdrawalExpiredTitle: String,
    val withdrawalLateRefundedTitle: String,
    val dynamicSuccessTitle: (String) -> String,
    val dynamicFailedTitle: String,
    val dynamicExpiredTitle: String,
    val dynamicLateRefundedTitle: String,
    val cancelledTitle: String,
    val lateCreditedTitle: String,
    val walletCreditedDetail: (String) -> String,
    val cancelledDetail: String,
    val lateRefundedDetail: String,
    val withdrawalLateCreditedDetail: (String) -> String,
    val dynamicLateCreditedDetail: (String) -> String,
    val newWithdrawal: String,
    val newCollection: String,
    val startAgain: String,
    val withdrawalWaitingBannerTitle: String,
    val withdrawalWaitingBannerDetail: String,
    val dynamicWaitingBannerTitle: String,
    val dynamicWaitingBannerDetail: String,
)

object UpiStrings {
    val en = UpiMessageSet(
        withdrawalSuccessTitle = { amount -> "Payment received. Give $amount cash to the customer." },
        withdrawalFailedTitle = "Payment failed. Do not give cash.",
        withdrawalExpiredTitle = "The QR expired. Do not give cash.",
        withdrawalLateRefundedTitle = "Paid after the QR expired. Do not give cash.",
        dynamicSuccessTitle = { amount -> "Payment of $amount received." },
        dynamicFailedTitle = "Payment failed.",
        dynamicExpiredTitle = "The QR expired.",
        dynamicLateRefundedTitle = "Paid after the QR expired.",
        cancelledTitle = "The QR was cancelled.",
        lateCreditedTitle = "Paid after the QR expired.",
        walletCreditedDetail = { amount -> "$amount is credited to your wallet." },
        cancelledDetail = "Nothing was collected.",
        lateRefundedDetail = "The payment is refunded to the customer.",
        withdrawalLateCreditedDetail = { amount ->
            "$amount is credited to your wallet. Check with the customer before giving cash."
        },
        dynamicLateCreditedDetail = { amount -> "$amount is credited to your wallet." },
        newWithdrawal = "New withdrawal",
        newCollection = "New collection",
        startAgain = "Start again",
        withdrawalWaitingBannerTitle = "Do not hand cash yet",
        withdrawalWaitingBannerDetail = "Wait for confirmation before handing cash to the customer.",
        dynamicWaitingBannerTitle = "Waiting for customer payment",
        dynamicWaitingBannerDetail = "Ask the customer to scan and pay. Your wallet updates automatically once confirmed.",
    )

    val hi = UpiMessageSet(
        withdrawalSuccessTitle = { amount -> "भुगतान प्राप्त हुआ। ग्राहक को $amount नकद दें।" },
        withdrawalFailedTitle = "भुगतान विफल रहा। नकद न दें।",
        withdrawalExpiredTitle = "QR की समय सीमा समाप्त हो गई। नकद न दें।",
        withdrawalLateRefundedTitle = "QR समाप्त होने के बाद भुगतान किया गया। नकद न दें।",
        dynamicSuccessTitle = { amount -> "$amount का भुगतान प्राप्त हुआ।" },
        dynamicFailedTitle = "भुगतान विफल रहा।",
        dynamicExpiredTitle = "QR की समय सीमा समाप्त हो गई।",
        dynamicLateRefundedTitle = "QR समाप्त होने के बाद भुगतान किया गया।",
        cancelledTitle = "QR रद्द कर दिया गया।",
        lateCreditedTitle = "QR समाप्त होने के बाद भुगतान किया गया।",
        walletCreditedDetail = { amount -> "आपके वॉलेट में $amount जमा किए गए हैं।" },
        cancelledDetail = "कोई राशि एकत्र नहीं की गई।",
        lateRefundedDetail = "भुगतान ग्राहक को वापस कर दिया गया है।",
        withdrawalLateCreditedDetail = { amount ->
            "आपके वॉलेट में $amount जमा किए गए हैं। नकद देने से पहले ग्राहक से पुष्टि करें।"
        },
        dynamicLateCreditedDetail = { amount -> "आपके वॉलेट में $amount जमा किए गए हैं।" },
        newWithdrawal = "नई निकासी",
        newCollection = "नया कलेक्शन",
        startAgain = "फिर से शुरू करें",
        withdrawalWaitingBannerTitle = "अभी नकद न दें",
        withdrawalWaitingBannerDetail = "ग्राहक को नकद देने से पहले पुष्टि की प्रतीक्षा करें।",
        dynamicWaitingBannerTitle = "ग्राहक के भुगतान की प्रतीक्षा है",
        dynamicWaitingBannerDetail = "ग्राहक से स्कैन करके भुगतान करने को कहें। पुष्टि होते ही आपका वॉलेट अपने आप अपडेट हो जाएगा।",
    )

    fun forLocale(locale: Locale): UpiMessageSet =
        if (locale.language.equals("hi", ignoreCase = true)) hi else en
}

@Composable
fun rememberUpiStrings(): UpiMessageSet {
    val config = LocalConfiguration.current
    val locale = config.locales[0] ?: Locale.getDefault()
    return UpiStrings.forLocale(locale)
}
