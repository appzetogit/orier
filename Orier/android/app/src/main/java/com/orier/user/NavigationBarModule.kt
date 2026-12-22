package com.orier.user

import android.graphics.Color
import android.os.Build
import android.view.View
import android.view.WindowInsetsController
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.UiThreadUtil

class NavigationBarModule(private val reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {
  override fun getName(): String = "NavigationBarModule"

  @ReactMethod
  fun setColor(colorHex: String, light: Boolean) {
    reactContext.currentActivity?.let { activity ->
      UiThreadUtil.runOnUiThread {
        try {
          val window = activity.window
          val color = Color.parseColor(colorHex)
          window.navigationBarColor = color

          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val controller = window.insetsController
            if (controller != null) {
              if (light) {
                controller.setSystemBarsAppearance(
                  WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS,
                  WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
                )
              } else {
                controller.setSystemBarsAppearance(
                  0,
                  WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
                )
              }
            }
          } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            @Suppress("DEPRECATION")
            var flags = window.decorView.systemUiVisibility
            flags = if (light) {
              flags or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
            } else {
              flags and View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR.inv()
            }
            @Suppress("DEPRECATION")
            window.decorView.systemUiVisibility = flags
          }
        } catch (e: Exception) {
          e.printStackTrace()
        }
      }
    }
  }

  @ReactMethod
  fun setHidden(hidden: Boolean) {
    reactContext.currentActivity?.let { activity ->
      UiThreadUtil.runOnUiThread {
        try {
          val window = activity.window
          val insetsController = WindowCompat.getInsetsController(window, window.decorView)
          insetsController.systemBarsBehavior =
            WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
          if (hidden) {
            insetsController.hide(WindowInsetsCompat.Type.navigationBars())
            @Suppress("DEPRECATION")
            window.decorView.systemUiVisibility = (
              window.decorView.systemUiVisibility
                or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                or View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
            )
          } else {
            insetsController.show(WindowInsetsCompat.Type.navigationBars())
            @Suppress("DEPRECATION")
            window.decorView.systemUiVisibility = (
              window.decorView.systemUiVisibility
                and View.SYSTEM_UI_FLAG_HIDE_NAVIGATION.inv()
                and View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY.inv()
            )
          }
        } catch (e: Exception) {
          e.printStackTrace()
        }
      }
    }
  }

  @ReactMethod
  fun getLatestCameraPhoto(promise: Promise) {
    try {
      val cacheDir = reactContext.cacheDir
      val files = cacheDir.listFiles { _, name ->
        name.startsWith("rn_image_picker_lib_temp_") && (name.endsWith(".jpg") || name.endsWith(".jpeg") || name.endsWith(".png"))
      }
      if (files != null && files.isNotEmpty()) {
        val latestFile = files.maxByOrNull { it.lastModified() }
        if (latestFile != null && (System.currentTimeMillis() - latestFile.lastModified()) < 180_000) {
          promise.resolve("file://${latestFile.absolutePath}")
          return
        }
      }
      promise.resolve(null)
    } catch (e: Exception) {
      promise.resolve(null)
    }
  }
}

