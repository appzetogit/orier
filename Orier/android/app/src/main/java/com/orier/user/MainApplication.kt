package com.orier.user

import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.res.Resources
import android.os.Build
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost
import com.livekit.reactnative.LiveKitReactNative
import com.livekit.reactnative.audio.AudioType
import io.livekit.reactnative.webrtc.WebRTCModuleOptions
import livekit.org.webrtc.audio.JavaAudioDeviceModule

class MainApplication : Application(), ReactApplication {

  override val reactHost: ReactHost by lazy {
    getDefaultReactHost(
      context = applicationContext,
      packageList =
        PackageList(this).packages.apply {
          // Voice recognition native module
          add(VoicePackage())
          // PDF print native module
          add(PdfPackage())
          // Navigation bar color native module
          add(NavigationBarPackage())
          // Keeps room audio alive in the background
          add(RoomAudioPackage())
          // Phone details + crashes for the admin's App diagnosis page
          add(DiagnosticsPackage())
          // Fills the OTP boxes from the incoming SMS
          add(SmsOtpPackage())
          // Per-install key for the encrypted app storage
          add(StorageKeyPackage())
        },
    )
  }

  // React Native measures text with the app context, so the font size cap goes here (and on the activity)
  // React Native sizes text from these (the activity caps its own in MainActivity.attachBaseContext)
  override fun getResources(): Resources = super.getResources().withFontScaleCap()

  override fun onCreate() {
    super.onCreate()
    // First, so a crash anywhere after this is saved for the next launch to report
    DiagnosticsModule.install(this)
    // Room audio (LiveKit); must run before React Native starts
    val audio = AudioType.CommunicationAudioType()
    LiveKitReactNative.setup(this, audio)
    // Echo: on Android 10+ LiveKit hands echo cancelling to the phone's own canceller, which on many phones barely works
    // on loudspeaker, so a speaker hears "hello… hello… hello" bounce back. WebRTC's own (AEC3, as in Chrome) works the
    // same on every phone; its noise suppressor has to go with it (the phone's NS can't pair with software AEC).
    // ponytail: a JS reload in dev brings LiveKit's module back; release builds never reload
    WebRTCModuleOptions.getInstance().audioDeviceModule = JavaAudioDeviceModule.builder(this)
      .setUseHardwareAcousticEchoCanceler(false)
      .setUseHardwareNoiseSuppressor(false)
      .setAudioAttributes(audio.audioAttributes)
      .setSamplesReadyCallback(LiveKitReactNative.audioRecordSamplesDispatcher)
      .setAudioRecordStateCallback(object : JavaAudioDeviceModule.AudioRecordStateCallback {
        override fun onWebRtcAudioRecordStart() { RoomAudioModule.micOpen = true }
        override fun onWebRtcAudioRecordStop() { RoomAudioModule.micOpen = false }
      })
      .createAudioDeviceModule()
    // Pushes post here (firebase.json); without it FCM uses a silent "Miscellaneous" fallback channel
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
      getSystemService(NotificationManager::class.java).createNotificationChannel(
        NotificationChannel("orier", "Messages & activity", NotificationManager.IMPORTANCE_HIGH),
      )
    loadReactNative(this)
  }
}
