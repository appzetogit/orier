package com.clubhouse

import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager
import android.os.Build
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost
import com.livekit.reactnative.LiveKitReactNative
import com.livekit.reactnative.audio.AudioType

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
        },
    )
  }

  override fun onCreate() {
    super.onCreate()
    // Room audio (LiveKit); must run before React Native starts
    LiveKitReactNative.setup(this, AudioType.CommunicationAudioType())
    // Pushes post here (firebase.json); without it FCM uses a silent "Miscellaneous" fallback channel
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
      getSystemService(NotificationManager::class.java).createNotificationChannel(
        NotificationChannel("orier", "Messages & activity", NotificationManager.IMPORTANCE_HIGH),
      )
    loadReactNative(this)
  }
}
