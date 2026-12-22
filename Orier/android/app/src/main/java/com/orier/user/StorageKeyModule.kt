package com.orier.user

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import java.io.File
import java.security.KeyStore
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * The key for the app's MMKV file (storage.ts): random per install, never in the APK. It's kept wrapped by an
 * Android Keystore AES key that never leaves the phone's secure hardware, so a copied file is useless anywhere else.
 * Synchronous on purpose: MMKV opens before the first screen.
 */
class StorageKeyModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
  private val prefs = ctx.getSharedPreferences("storage_key", Context.MODE_PRIVATE)

  override fun getName() = "StorageKey"

  override fun getConstants(): Map<String, Any> = runCatching { mapOf("key" to key()) }.getOrDefault(emptyMap())

  private fun key(): String {
    val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    val wrap = ks.getKey(ALIAS, null) as? SecretKey ?: KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").run {
      init(KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
        .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build())
      generateKey()
    }
    prefs.getString(WRAPPED, null)?.let { saved ->
      runCatching {
        val b = Base64.decode(saved, Base64.NO_WRAP)
        val c = Cipher.getInstance(GCM).apply { init(Cipher.DECRYPT_MODE, wrap, GCMParameterSpec(128, b, 0, 12)) }
        return String(c.doFinal(b, 12, b.size - 12))
      }
    }
    // First run on this key, or the Keystore lost its key (it can, e.g. after a lock-screen reset): no key can open the
    // old files, so they go (builds before 1.0.9 used a shared key). They only hold a cache; the session is in the Keychain.
    File(ctx.filesDir, "mmkv").deleteRecursively()
    val key = Base64.encodeToString(ByteArray(24).also(SecureRandom()::nextBytes), Base64.NO_WRAP or Base64.URL_SAFE) // 32 chars: AES-256
    val c = Cipher.getInstance(GCM).apply { init(Cipher.ENCRYPT_MODE, wrap) }
    prefs.edit().putString(WRAPPED, Base64.encodeToString(c.iv + c.doFinal(key.toByteArray()), Base64.NO_WRAP)).commit()
    return key
  }

  companion object {
    const val ALIAS = "orier.storage"
    const val GCM = "AES/GCM/NoPadding"
    const val WRAPPED = "wrapped"
  }
}

class StorageKeyPackage : ReactPackage {
  override fun createNativeModules(ctx: ReactApplicationContext) = listOf(StorageKeyModule(ctx))
  override fun createViewManagers(ctx: ReactApplicationContext) = emptyList<com.facebook.react.uimanager.ViewManager<*, *>>()
}
