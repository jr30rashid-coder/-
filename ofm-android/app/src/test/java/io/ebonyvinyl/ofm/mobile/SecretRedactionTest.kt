package io.ebonyvinyl.ofm.mobile

import io.ebonyvinyl.ofm.mobile.security.SecurityGuards
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SecretRedactionTest {

    @Test
    fun `bearer tokens are redacted`() {
        val redacted = SecurityGuards.redactSecrets("401 Unauthorized: Bearer gsk_live_ABCdef123456789 failed")
        assertFalse(redacted.contains("gsk_live_ABCdef123456789"))
        assertTrue(redacted.contains("Bearer ***"))
    }

    @Test
    fun `sk style keys are redacted`() {
        val redacted = SecurityGuards.redactSecrets("Incorrect API key provided: sk-proj-abcdef123456")
        assertFalse(redacted.contains("sk-proj-abcdef123456"))
        assertTrue(redacted.contains("sk-***"))
    }

    @Test
    fun `query string keys are redacted`() {
        val redacted = SecurityGuards.redactSecrets("GET https://x.example/v1?key=AIzaSyD-1234567890&alt=sse failed")
        assertFalse(redacted.contains("AIzaSyD-1234567890"))
        assertTrue(redacted.contains("key=***"))
        assertTrue(redacted.contains("alt=sse"))
    }

    @Test
    fun `json style credentials are redacted`() {
        val redacted = SecurityGuards.redactSecrets("""{"api_key":"averylongsecretvalue1","password":"hunter2hunter2"}""")
        assertFalse(redacted.contains("averylongsecretvalue1"))
        assertFalse(redacted.contains("hunter2hunter2"))
        assertTrue(redacted.contains("api_key=***"))
    }

    @Test
    fun `ordinary error text is untouched`() {
        val original = "HTTP 429: rate limit reached, retry after 12s"
        assertEquals(original, SecurityGuards.redactSecrets(original))
        assertEquals("", SecurityGuards.redactSecrets(""))
    }
}
