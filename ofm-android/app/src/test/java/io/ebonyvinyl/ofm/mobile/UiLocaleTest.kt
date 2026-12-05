package io.ebonyvinyl.ofm.mobile

import io.ebonyvinyl.ofm.mobile.ui.UiLocale
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class UiLocaleTest {

    @Test
    fun `right to left languages`() {
        listOf("ar", "ar-SA", "AR", "ar_EG", "fa", "ur", "he", "ckb").forEach {
            assertTrue("expected RTL for $it", UiLocale.isRtl(it))
        }
    }

    @Test
    fun `left to right languages`() {
        listOf("en", "en-US", "fr", "zh", "ru", "tr", "").forEach {
            assertFalse("expected LTR for $it", UiLocale.isRtl(it))
        }
    }

    @Test
    fun `missing setting falls back to arabic`() {
        assertEquals("ar", UiLocale.normalize(null))
        assertEquals("ar", UiLocale.normalize("   "))
        assertTrue(UiLocale.isRtl(null))
        assertEquals("ar", UiLocale.DEFAULT_LANGUAGE)
    }

    @Test
    fun `normalize trims and lowercases`() {
        assertEquals("ar-sa", UiLocale.normalize("  AR-SA "))
    }
}
