package io.ebonyvinyl.ofm.mobile.ui

import android.content.ClipData
import android.content.ClipDescription
import android.content.ClipboardManager
import android.content.Context
import android.os.Build
import android.os.PersistableBundle

/**
 * Clipboard helper for values that must not appear in the system clipboard preview, the keyboard's
 * clipboard history, or Android 13+ "copied text" overlays (API keys for the local gateway, tokens,
 * device codes).
 *
 * Compose's `LocalClipboardManager` cannot mark a clip as sensitive, so anything secret goes
 * through the platform [ClipboardManager] with [ClipDescription.EXTRA_IS_SENSITIVE] on API 33+.
 */
object SensitiveClipboard {

    fun copy(context: Context, label: String, text: String) {
        if (text.isEmpty()) return
        val manager = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager ?: return
        val clip = ClipData.newPlainText(label, text)
        if (Build.VERSION.SDK_INT >= 33) {
            clip.description.extras = PersistableBundle().apply {
                putBoolean(ClipDescription.EXTRA_IS_SENSITIVE, true)
            }
        }
        runCatching { manager.setPrimaryClip(clip) }
    }
}
