package com.orier.user

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.media.AudioManager
import android.media.AudioRecordingConfiguration
import android.media.MediaRecorder
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.jstasks.HeadlessJsTaskConfig
import com.facebook.react.jstasks.HeadlessJsTaskContext
import com.livekit.reactnative.LivekitReactNativeModule
import com.twilio.audioswitch.AudioDevice
import io.livekit.reactnative.webrtc.WebRTCModuleOptions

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

    // --- phone calls -------------------------------------------------------------------------------
    // While the person is on a call (phone, WhatsApp, Meet…) the room mustn't hear it and the call mustn't hear the room, so
    // both directions are cut here, natively, the moment it starts. JS ("roomCall") only shows it and tells the others.
    // A ringing phone changes nothing until it's answered. Needs no phone permission. All of this runs on the main thread.
    private val main = Handler(Looper.getMainLooper())
    private val audio = reactContext.getSystemService(AudioManager::class.java)
    private var watching = false
    private var onCall = false
    private var aliveTask = 0 // keeps JS timers running behind other screens, see index.js
    private val check = Runnable { checkCall() }
    // Some app started or stopped recording. Wait a moment: our own recorder shows up here just before micOpen is set
    private val recordings = object : AudioManager.AudioRecordingCallback() {
        override fun onRecordingConfigChanged(configs: MutableList<AudioRecordingConfiguration>?) = checkIn(300)
    }
    private val modes by lazy { AudioManager.OnModeChangedListener { checkCall() } }

    private fun checkIn(ms: Long) {
        main.removeCallbacks(check)
        main.postDelayed(check, ms)
    }

    private fun checkCall() {
        if (!watching) return
        // Phone calls have an audio mode of their own. Internet calls share ours, but also record as "voice communication"
        val voices = audio.activeRecordingConfigurations.count { it.clientAudioSource == MediaRecorder.AudioSource.VOICE_COMMUNICATION }
        val now = audio.mode == AudioManager.MODE_IN_CALL || voices > (if (micOpen) 1 else 0)
        if (now != onCall) setOnCall(now)
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) checkIn(500) // no mode listener before Android 12
    }

    private fun setOnCall(on: Boolean) {
        onCall = on
        WebRTCModuleOptions.getInstance().audioDeviceModule?.run {
            setMicrophoneMute(on)
            setSpeakerMute(on)
        }
        if (!on) main.postDelayed({ if (watching) callMode() }, 500) // the call took the mode and the loudspeaker with it
        reactContext.emitDeviceEvent("roomCall", on)
    }

    private fun watchCalls(on: Boolean) {
        main.post {
            if (on == watching) return@post
            watching = on
            val tasks = HeadlessJsTaskContext.getInstance(reactContext)
            if (on) {
                aliveTask = tasks.startTask(HeadlessJsTaskConfig("RoomAlive", Arguments.createMap(), 0, true))
                audio.registerAudioRecordingCallback(recordings, main)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) audio.addOnModeChangedListener(ContextCompat.getMainExecutor(reactContext), modes)
                checkIn(300)
            } else {
                tasks.finishTask(aliveTask)
                audio.unregisterAudioRecordingCallback(recordings)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) audio.removeOnModeChangedListener(modes)
                main.removeCallbacks(check)
                if (onCall) setOnCall(false)
            }
        }
    }

    /** Called while the app is open (joining a room, going on stage), so a plain startService is allowed. */
    @ReactMethod
    fun start(title: String, mic: Boolean) {
        watchCalls(true)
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
        if (onCall) return // the mode and the loudspeaker are the call's now
        if (audio.mode != AudioManager.MODE_IN_COMMUNICATION) audio.mode = AudioManager.MODE_IN_COMMUNICATION
        // Rooms play on the loudspeaker. Some phones lose that route along with the dropped call mode (voices move to the
        // earpiece), so put back the output LiveKit picked: the speaker, unless a headset is plugged in or paired.
        val lk = (reactContext.getNativeModule("LivekitReactNativeModule") as? LivekitReactNativeModule)?.audioManager ?: return
        if (lk.selectedAudioDevice() is AudioDevice.Speakerphone) lk.enableSpeakerphone(true)
    }

    @ReactMethod
    fun stop() {
        watchCalls(false)
        try {
            reactContext.stopService(Intent(reactContext, RoomAudioService::class.java))
        } catch (e: Exception) {
            Log.w("RoomAudioModule", "Couldn't stop room audio service", e)
        }
    }

    companion object {
        /** Our own recorder is running (set from MainApplication's audio module). */
        @Volatile var micOpen = false
    }
}
