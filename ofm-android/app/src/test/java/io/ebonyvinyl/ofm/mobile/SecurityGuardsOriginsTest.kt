package io.ebonyvinyl.ofm.mobile

import io.ebonyvinyl.ofm.mobile.security.SecurityGuards
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SecurityGuardsOriginsTest {

    private val openAi = listOf("https://api.openai.com")

    @Test
    fun `origin coverage accepts the same host and its subdomains`() {
        assertTrue(SecurityGuards.isUrlCoveredByOrigins("https://api.openai.com/v1", openAi))
        assertTrue(SecurityGuards.isUrlCoveredByOrigins("https://eu.api.openai.com/v1", openAi))
    }

    @Test
    fun `origin coverage rejects another host scheme or lookalike domain`() {
        assertFalse(SecurityGuards.isUrlCoveredByOrigins("https://evil.example/v1", openAi))
        assertFalse(SecurityGuards.isUrlCoveredByOrigins("http://api.openai.com/v1", openAi))
        assertFalse(SecurityGuards.isUrlCoveredByOrigins("https://api.openai.com.evil.io/v1", openAi))
        assertFalse(SecurityGuards.isUrlCoveredByOrigins("not a url", openAi))
    }

    @Test
    fun `local bridge origins are matched exactly with their port`() {
        val origins = listOf("http://127.0.0.1:11434")
        assertTrue(SecurityGuards.isUrlCoveredByOrigins("http://127.0.0.1:11434/v1", origins))
        assertFalse(SecurityGuards.isUrlCoveredByOrigins("http://127.0.0.1:9999/v1", origins))
    }

    @Test
    fun `endpoint policy trusts user endpoints and pins registry defaults`() {
        val origins = listOf("https://api.openai.com", "http://127.0.0.1:11434")
        assertTrue(SecurityGuards.isExtensionEndpointAllowed(true, "https://openrouter.ai/api/v1", origins))
        assertTrue(SecurityGuards.isExtensionEndpointAllowed(false, "https://api.openai.com/v1", origins))
        assertFalse(SecurityGuards.isExtensionEndpointAllowed(false, "https://attacker.example/v1", origins))
    }

    @Test
    fun `extensions without declared origins keep the legacy behaviour`() {
        assertTrue(SecurityGuards.isExtensionEndpointAllowed(false, "https://anything.example", emptyList()))
    }
}
