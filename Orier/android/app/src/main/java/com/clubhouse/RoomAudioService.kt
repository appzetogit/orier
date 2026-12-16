package com.clubhouse

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.media.AudioManager
import android.os.Build
import android.os.IBinder
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.livekit.reactnative.LivekitReactNativeModule
import com.twilio.audioswitch.AudioDevice

/**
 * Keeps room audio (and the mic, for speakers) alive while the app is in the background,
 * with an ongoing "You're in a room" notification. Android 11+ silences the mic of
 * background apps without this.
 */
class RoomAudioService : Service() {
    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val title = intent?.getStringExtra("title") ?: "Live room"
        try {
            val manager = getSystemService(NotificationManager::class.java)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
                manager.createNotificationChannel(
                    NotificationChannel(CHANNEL, "Live rooms", NotificationManager.IMPORTANCE_LOW),
                )
            val open = packageManager.getLaunchIntentForPackage(packageName)?.let {
                PendingIntent.getActivity(this, 0, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
            }
            val notification = NotificationCompat.Builder(this, CHANNEL)
                .setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle("You’re in a room")
                .setContentText(title)
                .setOngoing(true)
                .setContentIntent(open)
                .build()
            // The microphone type is only allowed once the person has granted the mic permission
            val micGranted = intent?.getBooleanExtra("mic", false) == true &&
                ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
            val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK or
                    (if (micGranted) ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE else 0)
            } else 0
            ServiceCompat.startForeground(this, NOTIFICATION_ID, notification, type)
        } catch (e: Exception) {
            // Never take the app down over a notification: audio still plays while the app is open
            Log.w("RoomAudioService", "Couldn't start foreground", e)
            stopSelf()
        }
        return START_NOT_STICKY
    }

    companion object {
        private const val CHANNEL = "live_room"
        private const val NOTIFICATION_ID = 4201
    }
}

class RoomAudioModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "RoomAudio"

    /** Called while the app is open (joining a room, going on stage), so a plain startService is allowed. */
    @ReactMethod
    fun start(title: String, mic: Boolean) {
        try {
            reactContext.startService(
                Intent(reactContext, RoomAudioService::class.java).putExtra("title", title).putExtra("mic", mic),
            )
        } catch (e: Exception) {
            Log.w("RoomAudioModule", "Couldn't start room audio service", e)
        }
    }

    /**
     * Android 12+ drops call mode about 6 s after an app sets it if no voice is playing or recording yet (a quiet room).
     * The phone then records in normal mode, where its echo canceller doesn't work, and others hear themselves back.
     * Called when audio actually starts (mic on, someone's voice arrives), so it sticks.
     */
    @ReactMethod
    fun callMode() {
        val audio = reactContext.getSystemService(AudioManager::class.java) ?: return
        if (audio.mode != AudioManager.MODE_IN_COMMUNICATION) audio.mode = AudioManager.MODE_IN_COMMUNICATION
        // Rooms play on the loudspeaker. Some phones lose that route along with the dropped call mode (voices move to the
        // earpiece), so put back the output LiveKit picked: the speaker, unless a headset is plugged in or paired.
        val lk = (reactContext.getNativeModule("LivekitReactNativeModule") as? LivekitReactNativeModule)?.audioManager ?: return
        if (lk.selectedAudioDevice() is AudioDevice.Speakerphone) lk.enableSpeakerphone(true)
    }

    @ReactMethod
    fun stop() {
        try {
            reactContext.stopService(Intent(reactContext, RoomAudioService::class.java))
        } catch (e: Exception) {
            Log.w("RoomAudioModule", "Couldn't stop room audio service", e)
        }
    }
}
