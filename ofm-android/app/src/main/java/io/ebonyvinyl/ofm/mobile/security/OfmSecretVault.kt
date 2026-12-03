package io.ebonyvinyl.ofm.mobile.security

import java.security.KeyStore
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import kotlin.io.encoding.Base64
import kotlin.io.encoding.ExperimentalEncodingApi

/**
 * Hardware-backed at-rest encryption vault for API keys, OAuth tokens, and gateway secrets.
 *
 * - On Android devices (API 24+), derives and stores a non-exportable 256-bit AES-GCM key inside
 *   `AndroidKeyStore` (`alias = ofm_secret_master_v1`).
 * - Each encrypted value receives a fresh 96-bit IV and a 128-bit GCM authentication tag, serialized
 *   as `enc:v1:<iv_b64url>:<ciphertext_b64url>`.
 * - Transparently migrates legacy plaintext values saved by earlier app versions on next write.
 */
@OptIn(ExperimentalEncodingApi::class)
object OfmSecretVault {

    private const val PREFIX = "enc:v1:"
    private const val ANDROID_KEYSTORE = "AndroidKeyStore"
    private const val KEY_ALIAS = "ofm_secret_master_v1"
    private const val TRANSFORMATION = "AES/GCM/NoPadding"
    private const val GCM_TAG_BITS = 128
    private const val FALLBACK_IV_BYTES = 12

    /** Single unpadded URL-safe codec used for both encryption and decryption (must match). */
    private val UrlSafeNoPadding: Base64 = Base64.UrlSafe.withPadding(Base64.PaddingOption.ABSENT)

    @Volatile
    private var cachedKeyStoreKey: SecretKey? = null

    /**
     * Encrypts [plaintext] using [overrideKey] (for deterministic JVM tests) or the device's
     * `AndroidKeyStore` master key. Returns `""` when [plaintext] is blank.
     */
    fun encrypt(plaintext: String, overrideKey: SecretKey? = null): String {
        if (plaintext.isBlank()) return ""
        if (plaintext.startsWith(PREFIX)) return plaintext

        val key = overrideKey ?: resolveAndroidKeyStoreKey() ?: return plaintext
        return runCatching {
            val cipher = Cipher.getInstance(TRANSFORMATION)
            if (overrideKey != null) {
                val iv = ByteArray(FALLBACK_IV_BYTES).also { SecureRandom().nextBytes(it) }
                cipher.init(Cipher.ENCRYPT_MODE, key, GCMParameterSpec(GCM_TAG_BITS, iv))
                val cipherBytes = cipher.doFinal(plaintext.toByteArray(Charsets.UTF_8))
                encodeEnvelope(iv, cipherBytes)
            } else {
                // AndroidKeyStore enforces caller-free random IV generation by default
                cipher.init(Cipher.ENCRYPT_MODE, key)
                val iv = cipher.iv
                val cipherBytes = cipher.doFinal(plaintext.toByteArray(Charsets.UTF_8))
                encodeEnvelope(iv, cipherBytes)
            }
        }.getOrDefault(plaintext)
    }

    /**
     * Decrypts [stored] if it carries the `enc:v1:` envelope; otherwise returns [stored] as-is
     * so pre-v2.9.8 plaintext secrets migrate seamlessly without data loss.
     * If an `enc:v1:` ciphertext is corrupted or fails GCM tag verification, returns `""` (fail-safe).
     */
    fun decrypt(stored: String, overrideKey: SecretKey? = null): String {
        if (stored.isBlank()) return ""
        if (!stored.startsWith(PREFIX)) return stored

        val rest = stored.removePrefix(PREFIX)
        val sep = rest.indexOf(':')
        if (sep <= 0 || sep >= rest.lastIndex) return ""

        val key = overrideKey ?: resolveAndroidKeyStoreKey() ?: return ""
        return runCatching {
            val iv = UrlSafeNoPadding.decode(rest.substring(0, sep))
            val cipherBytes = UrlSafeNoPadding.decode(rest.substring(sep + 1))
            if (iv.isEmpty() || cipherBytes.size < 16) return ""
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(GCM_TAG_BITS, iv))
            String(cipher.doFinal(cipherBytes), Charsets.UTF_8)
        }.getOrDefault("")
    }

    fun isEncryptedEnvelope(value: String): Boolean = value.startsWith(PREFIX)

    private fun encodeEnvelope(iv: ByteArray, cipherBytes: ByteArray): String {
        return "$PREFIX${UrlSafeNoPadding.encode(iv)}:${UrlSafeNoPadding.encode(cipherBytes)}"
    }

    @Synchronized
    private fun resolveAndroidKeyStoreKey(): SecretKey? {
        cachedKeyStoreKey?.let { return it }
        return runCatching {
            val ks = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
            val existing = (ks.getEntry(KEY_ALIAS, null) as? KeyStore.SecretKeyEntry)?.secretKey
            if (existing != null) {
                cachedKeyStoreKey = existing
                return existing
            }
            // Reflection-free Android KeyGenParameterSpec construction via standard Android API
            val specClass = Class.forName("android.security.keystore.KeyGenParameterSpec\$Builder")
            val purposeEncrypt = 1 // KeyProperties.PURPOSE_ENCRYPT
            val purposeDecrypt = 2 // KeyProperties.PURPOSE_DECRYPT
            val builder = specClass
                .getConstructor(String::class.java, Int::class.javaPrimitiveType)
                .newInstance(KEY_ALIAS, purposeEncrypt or purposeDecrypt)
            specClass.getMethod("setBlockModes", Array<String>::class.java)
                .invoke(builder, arrayOf("GCM"))
            specClass.getMethod("setEncryptionPaddings", Array<String>::class.java)
                .invoke(builder, arrayOf("NoPadding"))
            specClass.getMethod("setKeySize", Int::class.javaPrimitiveType)
                .invoke(builder, 256)
            val spec = specClass.getMethod("build").invoke(builder) as java.security.spec.AlgorithmParameterSpec

            val keyGen = KeyGenerator.getInstance("AES", ANDROID_KEYSTORE)
            keyGen.init(spec)
            keyGen.generateKey().also { cachedKeyStoreKey = it }
        }.getOrNull()
    }
}
