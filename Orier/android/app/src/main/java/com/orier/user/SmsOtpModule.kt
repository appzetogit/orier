package com.orier.user

import android.app.Activity
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.telephony.TelephonyManager
import android.util.Base64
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
import java.security.MessageDigest
import java.util.Locale

/**
 * Reads the OTP SMS without any SMS permission; listen() resolves with its text, or null.
 * An SMS carrying this build's appHash arrives by itself (SMS Retriever). One without it (the server doesn't know this
 * signing key, see SMS_APP_HASHES) falls back to the one-tap system "Allow" sheet (SMS User Consent).
 */
class SmsOtpModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
  private var promise: Promise? = null
  private var receiver: BroadcastReceiver? = null

  override fun getName() = "SmsOtp"

  override fun getConstants() = mapOf("appHash" to appHash(), "country" to country())

  /** Where the phone is from, for the sign-in country: SIM, then the network it is on, then the device region. No permission needed. */
  private fun country(): String {
    val tm = ctx.getSystemService(Context.TELEPHONY_SERVICE) as? TelephonyManager
    return listOf({ tm?.simCountryIso }, { tm?.networkCountryIso }, { Locale.getDefault().country })
      .firstNotNullOfOrNull { runCatching(it).getOrNull()?.takeIf(String::isNotBlank) }?.uppercase(Locale.ROOT) ?: ""
  }

  /** Google's formula: the first 11 base64 characters of SHA-256("<package> <signing certificate in hex>"). */
  @Suppress("DEPRECATION")
  private fun appHash(): String? = runCatching {
    val cert = ctx.packageManager.getPackageInfo(ctx.packageName, PackageManager.GET_SIGNATURES).signatures!![0].toCharsString()
    val sha = MessageDigest.getInstance("SHA-256").digest("${ctx.packageName} $cert".toByteArray())
    Base64.encodeToString(sha, Base64.NO_WRAP).take(11)
  }.getOrNull()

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
        intent.extras?.getString(SmsRetriever.EXTRA_SMS_MESSAGE)?.let { return finish(it) }
        val consent = intent.extras?.get(SmsRetriever.EXTRA_CONSENT_INTENT) as? Intent
        val activity = ctx.currentActivity
        if (status?.statusCode != CommonStatusCodes.SUCCESS || consent == null || activity == null) return finish(null)
        try { activity.startActivityForResult(consent, REQUEST) } catch (e: Exception) { finish(null) }
      }
    }
    // Sent by Play services, so it has to be exported; SEND_PERMISSION keeps other apps out
    ContextCompat.registerReceiver(ctx, receiver, IntentFilter(SmsRetriever.SMS_RETRIEVED_ACTION),
      SmsRetriever.SEND_PERMISSION, null, ContextCompat.RECEIVER_EXPORTED)
    SmsRetriever.getClient(ctx).run {
      startSmsRetriever()
      startSmsUserConsent(null).addOnFailureListener { finish(null) }
    }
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
