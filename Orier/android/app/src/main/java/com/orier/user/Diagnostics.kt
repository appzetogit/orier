package com.orier.user

import android.app.ActivityManager
import android.app.ApplicationExitInfo
import android.content.Context
import android.content.res.Configuration
import android.content.res.Resources
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Build
import android.os.PowerManager
import android.os.StatFs
import android.provider.Settings
import android.util.DisplayMetrics
import android.view.WindowManager
import androidx.core.app.NotificationManagerCompat
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager
import org.json.JSONObject
import java.io.File

/** Text grows with the phone's font size up to this; beyond it, screens designed for normal text start to break. */
private const val MAX_FONT_SCALE = 1.2f

/** This context with the system font scale capped at [MAX_FONT_SCALE]; unchanged when it's already within. */
fun Context.withFontScaleCap(): Context {
    if (resources.configuration.fontScale <= MAX_FONT_SCALE) return this
    // Only fontScale in the override: a full copy would freeze dark mode, screen size, density and locale as well
    return createConfigurationContext(Configuration().apply { fontScale = MAX_FONT_SCALE })
}

/**
 * These resources with the font scale capped, in place. For the Application's own: React Native sizes text from them,
 * and the system puts the phone's scale back on every configuration change, so this runs on each read.
 */
@Suppress("DEPRECATION") // updateConfiguration: the only way to change an Application's resources once it's running
fun Resources.withFontScaleCap(): Resources = apply {
    if (configuration.fontScale > MAX_FONT_SCALE)
        updateConfiguration(Configuration(configuration).apply { fontScale = MAX_FONT_SCALE }, displayMetrics)
}

/**
 * What the app's diagnostics report (src/shared/services/diagnostics.ts) needs from Android: the phone's details and
 * the crashes / freezes the app had since it last asked. Nothing personal: no ids, numbers, accounts or location.
 */
class DiagnosticsModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
    override fun getName() = "Diagnostics"

    @ReactMethod
    fun info(promise: Promise) {
        try {
            val m = Arguments.createMap()
            val pm = ctx.packageManager
            val pkg = pm.getPackageInfo(ctx.packageName, 0)
            m.putString("appVersion", pkg.versionName)
            m.putDouble("appBuild", (if (Build.VERSION.SDK_INT >= 28) pkg.longVersionCode else @Suppress("DEPRECATION") pkg.versionCode.toLong()).toDouble())
            val installer = try {
                if (Build.VERSION.SDK_INT >= 30) pm.getInstallSourceInfo(ctx.packageName).installingPackageName
                else @Suppress("DEPRECATION") pm.getInstallerPackageName(ctx.packageName)
            } catch (_: Exception) { null }
            m.putString("installer", when (installer) { null -> "sideloaded"; "com.android.vending" -> "Play Store"; else -> installer })

            m.putString("brand", Build.BRAND)
            m.putString("manufacturer", Build.MANUFACTURER)
            m.putString("model", Build.MODEL)
            m.putString("device", Build.DEVICE)
            m.putString("os", "Android ${Build.VERSION.RELEASE}")
            m.putInt("sdk", Build.VERSION.SDK_INT)
            m.putString("osBuild", Build.DISPLAY) // the maker's ROM build, for bugs that only one skin has
            m.putString("securityPatch", Build.VERSION.SECURITY_PATCH)
            if (Build.VERSION.SDK_INT >= 31) m.putString("chip", "${Build.SOC_MANUFACTURER} ${Build.SOC_MODEL}")
            m.putString("abis", Build.SUPPORTED_ABIS.joinToString(","))

            val am = ctx.getSystemService(ActivityManager::class.java)
            val mem = ActivityManager.MemoryInfo().also { am.getMemoryInfo(it) }
            m.putInt("ramMb", (mem.totalMem / 1_048_576).toInt())
            m.putBoolean("lowRamPhone", am.isLowRamDevice)
            m.putInt("freeStorageMb", (StatFs(ctx.filesDir.path).availableBytes / 1_048_576).toInt())

            // Screen: "display size" (density vs the phone's default) and "font size" are the usual reasons a layout
            // looks different on one phone
            val real = DisplayMetrics()
            @Suppress("DEPRECATION") ctx.getSystemService(WindowManager::class.java).defaultDisplay.getRealMetrics(real)
            m.putString("screenPx", "${real.widthPixels}x${real.heightPixels}")
            m.putInt("densityDpi", real.densityDpi)
            m.putInt("defaultDensityDpi", DisplayMetrics.DENSITY_DEVICE_STABLE)
            m.putDouble("systemFontScale", Resources.getSystem().configuration.fontScale.toDouble())
            @Suppress("DEPRECATION")
            m.putDouble("refreshRate", Math.round(ctx.getSystemService(WindowManager::class.java).defaultDisplay.refreshRate).toDouble())
            m.putString("navigation", when (Settings.Secure.getInt(ctx.contentResolver, "navigation_mode", -1)) {
                0 -> "3-button"; 1 -> "2-button"; 2 -> "gestures"; else -> null
            })

            val power = ctx.getSystemService(PowerManager::class.java)
            m.putBoolean("batterySaver", power.isPowerSaveMode)
            // Background limits kill the room's audio service on some phones (Vivo, Oppo, Xiaomi)
            m.putBoolean("batteryOptimized", !power.isIgnoringBatteryOptimizations(ctx.packageName))
            m.putBoolean("notifications", NotificationManagerCompat.from(ctx).areNotificationsEnabled())

            val cm = ctx.getSystemService(ConnectivityManager::class.java)
            val caps = cm.getNetworkCapabilities(cm.activeNetwork)
            m.putString("network", when {
                caps == null -> "offline"
                caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> "wifi"
                caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> "mobile data"
                caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) -> "ethernet"
                else -> "other"
            })
            m.putBoolean("vpn", caps?.hasTransport(NetworkCapabilities.TRANSPORT_VPN) == true)
            promise.resolve(m)
        } catch (e: Exception) {
            promise.reject("diagnostics", e)
        }
    }

    /** Crashes and freezes since the last call: Android's own exit records (Android 11+) plus our saved Java crash. */
    @ReactMethod
    fun exits(promise: Promise) {
        try {
            val out = Arguments.createArray()
            val saved = crashFile(ctx).takeIf { it.exists() }?.let { f -> runCatching { JSONObject(f.readText()) }.getOrNull().also { f.delete() } }
            if (saved != null)
                out.pushMap(Arguments.createMap().apply {
                    putString("kind", "crash")
                    putString("message", saved.optString("message"))
                    putString("stack", saved.optString("stack"))
                    putBoolean("fatal", true)
                    putDouble("at", saved.optDouble("at"))
                    putMap("context", Arguments.createMap().apply { putString("thread", saved.optString("thread")) })
                })
            if (Build.VERSION.SDK_INT >= 30) {
                val prefs = ctx.getSharedPreferences("diagnostics", Context.MODE_PRIVATE)
                val since = prefs.getLong("exitsSeen", 0)
                val records = ctx.getSystemService(ActivityManager::class.java).getHistoricalProcessExitReasons(ctx.packageName, 0, 20)
                // The first run only notes where the history ends: what came before may be from an older app version
                for (r in records) {
                    if (since == 0L || r.timestamp <= since) continue
                    val kind = when (r.reason) {
                        ApplicationExitInfo.REASON_ANR -> "anr"
                        ApplicationExitInfo.REASON_CRASH_NATIVE -> "crash"
                        // Plain crashes are already covered, with their stack: Java ones by install() below, JS ones by the app
                        ApplicationExitInfo.REASON_INITIALIZATION_FAILURE -> "crash"
                        ApplicationExitInfo.REASON_LOW_MEMORY ->
                            if (r.importance <= ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND) "crash" else null
                        else -> null
                    } ?: continue
                    out.pushMap(Arguments.createMap().apply {
                        putString("kind", kind)
                        putString("message", "${reasonName(r.reason)}: ${r.description ?: "no description"}")
                        // An ANR comes with the threads' stacks at the moment it froze
                        if (r.reason == ApplicationExitInfo.REASON_ANR)
                            putString("stack", runCatching { r.traceInputStream?.bufferedReader()?.use { it.readText().take(3800) } }.getOrNull() ?: "")
                        putBoolean("fatal", true)
                        putDouble("at", r.timestamp.toDouble())
                        putMap("context", Arguments.createMap().apply {
                            putString("exit", reasonName(r.reason))
                            putInt("importance", r.importance)
                            putInt("memoryMb", (r.pss / 1024).toInt())
                        })
                    })
                }
                prefs.edit().putLong("exitsSeen", maxOf(since, records.maxOfOrNull { it.timestamp } ?: System.currentTimeMillis())).apply()
            }
            promise.resolve(out)
        } catch (e: Exception) {
            promise.reject("diagnostics", e)
        }
    }

    private fun reasonName(reason: Int) = when (reason) {
        ApplicationExitInfo.REASON_ANR -> "App not responding"
        ApplicationExitInfo.REASON_CRASH -> "Crash"
        ApplicationExitInfo.REASON_CRASH_NATIVE -> "Native crash"
        ApplicationExitInfo.REASON_INITIALIZATION_FAILURE -> "Failed to start"
        ApplicationExitInfo.REASON_LOW_MEMORY -> "Killed for low memory"
        else -> "Exit $reason"
    }

    companion object {
        private fun crashFile(c: Context) = File(c.filesDir, "last-crash.json")

        /** Saves a Java crash's stack for the next launch to report, then lets Android handle the crash as usual. */
        fun install(app: Context) {
            val previous = Thread.getDefaultUncaughtExceptionHandler()
            Thread.setDefaultUncaughtExceptionHandler { thread, e ->
                // JS errors are recorded by the app with their JS stack and screen
                if (e.javaClass.name != "com.facebook.react.common.JavascriptException")
                    runCatching {
                        crashFile(app).writeText(JSONObject().apply {
                            put("message", "${e.javaClass.name}: ${e.message ?: ""}".take(480))
                            put("stack", e.stackTraceToString().take(3800))
                            put("thread", thread.name)
                            put("at", System.currentTimeMillis())
                        }.toString())
                    }
                previous?.uncaughtException(thread, e)
            }
        }
    }
}

class DiagnosticsPackage : ReactPackage {
    override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> = listOf(DiagnosticsModule(reactContext))
    override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}
