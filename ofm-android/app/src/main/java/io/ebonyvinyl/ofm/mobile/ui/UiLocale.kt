package io.ebonyvinyl.ofm.mobile.ui

import java.util.Locale

/**
 * Language/direction rules for the app shell, kept free of Android and Compose types so they can be
 * unit-tested on the JVM.
 */
object UiLocale {

    /** Arabic is the app's own second language; the rest are the usual right-to-left scripts. */
    val RTL_LANGUAGES: Set<String> = setOf("ar", "fa", "he", "iw", "ur", "yi", "ps", "sd", "ug", "dv", "ckb")

    /** The app is written in Arabic first, so an empty or unknown setting still renders RTL. */
    const val DEFAULT_LANGUAGE = "ar"

    fun normalize(language: String?): String =
        language?.trim()?.lowercase(Locale.ROOT)?.takeIf { it.isNotEmpty() } ?: DEFAULT_LANGUAGE

    /** True for right-to-left languages, using the primary subtag only (`ar-SA`, `fa_IR`, ...). */
    fun isRtl(language: String?): Boolean {
        val normalized = normalize(language)
        val primary = normalized.substringBefore('-').substringBefore('_')
        return primary in RTL_LANGUAGES
    }
}
