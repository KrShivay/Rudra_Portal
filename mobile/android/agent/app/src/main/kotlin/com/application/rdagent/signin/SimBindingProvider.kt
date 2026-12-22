package com.application.rdagent.signin

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.os.Build
import android.telephony.SmsManager
import android.telephony.SubscriptionManager
import androidx.core.content.ContextCompat
import java.util.UUID
import kotlin.coroutines.resume
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withTimeoutOrNull

data class SimSlotInfo(
    val subscriptionId: Int,
    val slotIndex: Int,
    val displayName: String,
    val carrierName: String,
)

sealed interface SmsSendResult {
    data object Sent : SmsSendResult
    data class Failed(val reason: String) : SmsSendResult
}

interface SimBindingProvider {
    fun hasPermissions(context: Context): Boolean
    fun activeSims(context: Context): List<SimSlotInfo>
    suspend fun sendBindingSms(
        context: Context,
        subscriptionId: Int,
        destination: String,
        payload: String,
        challengeId: String,
    ): SmsSendResult
}

class AndroidSimBindingProvider : SimBindingProvider {
    override fun hasPermissions(context: Context): Boolean {
        val phoneGranted = ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.READ_PHONE_STATE,
        ) == PackageManager.PERMISSION_GRANTED
        val smsGranted = ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.SEND_SMS,
        ) == PackageManager.PERMISSION_GRANTED
        return phoneGranted && smsGranted
    }

    @SuppressLint("MissingPermission")
    override fun activeSims(context: Context): List<SimSlotInfo> {
        if (!hasPermissions(context)) return emptyList()
        val manager = context.getSystemService(Context.TELEPHONY_SUBSCRIPTION_SERVICE) as? SubscriptionManager
            ?: return emptyList()
        val list = runCatching { manager.activeSubscriptionInfoList }.getOrNull().orEmpty()
        return list.map { info ->
            SimSlotInfo(
                subscriptionId = info.subscriptionId,
                slotIndex = info.simSlotIndex,
                displayName = info.displayName?.toString()?.takeIf { it.isNotBlank() }
                    ?: "SIM ${info.simSlotIndex + 1}",
                carrierName = info.carrierName?.toString()?.takeIf { it.isNotBlank() } ?: "",
            )
        }
    }

    override suspend fun sendBindingSms(
        context: Context,
        subscriptionId: Int,
        destination: String,
        payload: String,
        challengeId: String,
    ): SmsSendResult {
        if (!hasPermissions(context)) {
            return SmsSendResult.Failed("SMS permission not granted")
        }
        val appContext = context.applicationContext
        val action = "com.application.rdagent.SMS_SENT.${UUID.randomUUID()}"
        val result = withTimeoutOrNull(15_000L) {
            suspendCancellableCoroutine<SmsSendResult> { cont ->
                val receiver = object : BroadcastReceiver() {
                    override fun onReceive(ctx: Context?, intent: Intent?) {
                        runCatching { appContext.unregisterReceiver(this) }
                        if (cont.isActive) {
                            val outcome = if (resultCode == Activity.RESULT_OK) {
                                SmsSendResult.Sent
                            } else {
                                SmsSendResult.Failed("SMS send failed (code $resultCode)")
                            }
                            cont.resume(outcome)
                        }
                    }
                }
                val filter = IntentFilter(action)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    appContext.registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED)
                } else {
                    @Suppress("UnspecifiedRegisterReceiverFlag")
                    appContext.registerReceiver(receiver, filter)
                }
                cont.invokeOnCancellation {
                    runCatching { appContext.unregisterReceiver(receiver) }
                }
                val flags = PendingIntent.FLAG_ONE_SHOT or PendingIntent.FLAG_IMMUTABLE
                val sentIntent = PendingIntent.getBroadcast(appContext, 0, Intent(action), flags)
                try {
                    val smsManager = smsManagerFor(appContext, subscriptionId)
                    smsManager.sendTextMessage(destination, null, payload, sentIntent, null)
                } catch (err: Exception) {
                    runCatching { appContext.unregisterReceiver(receiver) }
                    if (cont.isActive) {
                        cont.resume(SmsSendResult.Failed(err.message ?: "Unable to send SMS"))
                    }
                }
            }
        }
        return result ?: SmsSendResult.Failed("SMS send timed out")
    }

    @Suppress("DEPRECATION")
    private fun smsManagerFor(context: Context, subscriptionId: Int): SmsManager {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val base = context.getSystemService(SmsManager::class.java)
            if (subscriptionId >= 0) base.createForSubscriptionId(subscriptionId) else base
        } else if (subscriptionId >= 0) {
            SmsManager.getSmsManagerForSubscriptionId(subscriptionId)
        } else {
            SmsManager.getDefault()
        }
    }
}
