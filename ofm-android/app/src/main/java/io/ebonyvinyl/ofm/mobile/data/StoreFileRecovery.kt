package io.ebonyvinyl.ofm.mobile.data

import org.json.JSONObject
import java.io.File

/**
 * Recovery helper for JSON state files.
 *
 * Before v2.9.10 a corrupt `settings.json` / `conversations.json` was silently treated as "no
 * data": the reader returned `null`, the caller produced defaults, and the next save overwrote
 * the damaged file — losing conversations, provider keys and gateway keys for good.
 *
 * This helper keeps the damaged bytes by moving the file aside to `<name>.corrupt-<timestamp>`
 * before anything can overwrite it. It is deliberately Android-free so it can be unit tested on
 * the JVM.
 */
internal object StoreFileRecovery {

    /**
     * Moves [file] to a timestamped quarantine name and returns the new file, or `null` when the
     * move did not happen (missing file / nothing to preserve).
     */
    fun quarantine(file: File, nowMs: Long = System.currentTimeMillis()): File? {
        if (!file.isFile) return null
        val stamp = nowMs.toString()
        var target = File(file.parentFile, "${file.name}.corrupt-$stamp")
        var attempt = 1
        while (target.exists()) {
            target = File(file.parentFile, "${file.name}.corrupt-$stamp-$attempt")
            attempt += 1
        }
        val moved = runCatching { file.renameTo(target) }.getOrDefault(false)
        if (moved) return target
        // renameTo can fail across volumes / when the file handle is held by another process.
        return runCatching {
            file.copyTo(target, overwrite = false)
            file.delete()
            target
        }.getOrNull()
    }

    /**
     * Parses [text] as a JSON object. Returns `null` for blank or malformed input so the caller can
     * decide to quarantine the source file instead of writing defaults over it.
     */
    fun parseObject(text: String?): JSONObject? {
        if (text.isNullOrBlank()) return null
        return runCatching { JSONObject(text) }.getOrNull()
    }
}
