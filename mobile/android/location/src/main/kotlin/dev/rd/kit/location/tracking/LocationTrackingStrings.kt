package dev.rd.kit.location.tracking

data class TrackingNotificationStrings(
    val channelName: String,
    val title: String,
    val body: String,
    val stopAction: String,
    val notificationHiddenHint: String,
)

/**
 * Bundled EN/HI copy for the foreground location tracking notification and
 * permission-refused hint. Never contains coordinates, addresses, or employee identifiers.
 */
object LocationTrackingStrings {
    private val en = TrackingNotificationStrings(
        channelName = "Field location tracking",
        title = "Location tracking active",
        body = "Recording work location points while punched in.",
        stopAction = "Stop",
        notificationHiddenHint = "Notifications are off. Location tracking is still active while you are punched in.",
    )

    private val hi = TrackingNotificationStrings(
        channelName = "फील्ड लोकेशन ट्रैकिंग",
        title = "लोकेशन ट्रैकिंग चालू है",
        body = "पंच इन के दौरान कार्य लोकेशन पॉइंट रिकॉर्ड किए जा रहे हैं।",
        stopAction = "रोकें",
        notificationHiddenHint = "सूचनाएँ बंद हैं। पंच इन के दौरान लोकेशन ट्रैकिंग अभी भी चालू है।",
    )

    fun forLang(lang: String): TrackingNotificationStrings =
        if (lang == "hi") hi else en
}
