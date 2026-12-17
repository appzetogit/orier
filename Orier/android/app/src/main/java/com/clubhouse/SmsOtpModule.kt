package com.clubhouse

import android.app.Activity
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import androidx.core.content.ContextCompat
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.BaseActivityEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.google.android.gms.auth.api.phone.SmsRetriever
import com.google.android.gms.common.api.CommonStatusCodes
import com.google.android.gms.common.api.Status

/**
 * SMS User Consent API: no SMS permission and no app hash in the text (the DLT template is fixed).
 * The next SMS with a code shows a one-tap system "Allow" sheet; listen() resolves with the message, or null.
 */
class SmsOtpModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
  private var promise: Promise? = null
  private var receiver: BroadcastReceiver? = null

  override fun getName() = "SmsOtp"

  init {
    ctx.addActivityEventListener(object : BaseActivityEventListener() {
      override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
        if (requestCode == REQUEST) finish(if (resultCode == Activity.RESULT_OK) data?.getStringExtra(SmsRetriever.EXTRA_SMS_MESSAGE) else null)
      }
    })
  }

  @ReactMethod
  fun listen(p: Promise) {
    stop()
    promise = p
    receiver = object : BroadcastReceiver() {
      override fun onReceive(c: Context, intent: Intent) {
        if (intent.action != SmsRetriever.SMS_RETRIEVED_ACTION) return
        val status = intent.extras?.get(SmsRetriever.EXTRA_STATUS) as? Status
        val consent = intent.extras?.get(SmsRetriever.EXTRA_CONSENT_INTENT) as? Intent
        val activity = ctx.currentActivity
        if (status?.statusCode != CommonStatusCodes.SUCCESS || consent == null || activity == null) return finish(null)
        try { activity.startActivityForResult(consent, REQUEST) } catch (e: Exception) { finish(null) }
      }
    }
    // Sent by Play services, so it has to be exported; SEND_PERMISSION keeps other apps out
    ContextCompat.registerReceiver(ctx, receiver, IntentFilter(SmsRetriever.SMS_RETRIEVED_ACTION),
      SmsRetriever.SEND_PERMISSION, null, ContextCompat.RECEIVER_EXPORTED)
    SmsRetriever.getClient(ctx).startSmsUserConsent(null).addOnFailureListener { finish(null) }
  }

  @ReactMethod
  fun stop() = finish(null)

  private fun finish(message: String?) {
    receiver?.let { runCatching { ctx.unregisterReceiver(it) } }
    receiver = null
    promise?.resolve(message)
    promise = null
  }

  companion object { const val REQUEST = 4711 }
}

class SmsOtpPackage : ReactPackage {
  override fun createNativeModules(ctx: ReactApplicationContext) = listOf(SmsOtpModule(ctx))
  override fun createViewManagers(ctx: ReactApplicationContext) = emptyList<com.facebook.react.uimanager.ViewManager<*, *>>()
}
