package io.ebonyvinyl.ofm.mobile

import io.ebonyvinyl.ofm.mobile.data.StoreFileRecovery
import io.ebonyvinyl.ofm.mobile.engine.CrossHostRedirectGuard
import io.ebonyvinyl.ofm.mobile.engine.OfmTransportEngine
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.nio.file.Files

/**
 * Regression tests for the v2.9.10 hardening pass:
 *  - credential headers must not survive a cross-host redirect,
 *  - same-host redirects keep working (no functional regression),
 *  - corrupt JSON state files are preserved instead of being overwritten.
 */
class RedirectAndStoreRecoveryTest {

    private fun testClient() = OfmTransportEngine("", "").buildClient("")

    private fun credentialHeaders(): Map<String, String> = mapOf(
        "Authorization" to "Bearer bearer-token-123",
        "x-api-key" to "x-api-key-token-123",
        "Api-Key" to "api-key-token-123",
        "x-auth-key" to "x-auth-token-123",
        "X-Authorization" to "Bearer x-authz-token-123",
        "X-DeepAI-Code-Machine" to "machine-token-123"
    )

    @Test
    fun `cross host redirect never forwards credential headers`() {
        val target = MockWebServer()
        val origin = MockWebServer()
        try {
            target.enqueue(MockResponse().setResponseCode(200).setBody("{\"ok\":true}"))
            origin.enqueue(
                MockResponse()
                    .setResponseCode(302)
                    .setHeader("Location", target.url("/v1/chat/completions").toString())
            )

            val client = testClient()
            val builder = Request.Builder().url(origin.url("/v1/chat/completions"))
            credentialHeaders().forEach { (name, value) -> builder.header(name, value) }
            client.newCall(builder.build()).execute().use { response ->
                assertEquals(200, response.code)
                assertEquals("{\"ok\":true}", response.body?.string())
            }

            origin.takeRequest()
            val redirected = target.takeRequest()
            assertEquals("/v1/chat/completions", redirected.path)
            val leaked = credentialHeaders().keys.filter { redirected.getHeader(it) != null }
            assertTrue(
                "Credential headers leaked across hosts: $leaked",
                leaked.isEmpty()
            )
        } finally {
            origin.shutdown()
            target.shutdown()
        }
    }

    @Test
    fun `same host redirect keeps credentials and completes`() {
        val server = MockWebServer()
        try {
            server.enqueue(
                MockResponse()
                    .setResponseCode(307)
                    .setHeader("Location", "/v2/moved")
            )
            server.enqueue(MockResponse().setResponseCode(200).setBody("ok"))

            val client = testClient()
            val request = Request.Builder()
                .url(server.url("/v1/original"))
                .header("x-api-key", "keep-me")
                .build()
            client.newCall(request).execute().use { response ->
                assertEquals(200, response.code)
            }

            server.takeRequest()
            val second = server.takeRequest()
            assertEquals("/v2/moved", second.path)
            assertEquals("keep-me", second.getHeader("x-api-key"))
        } finally {
            server.shutdown()
        }
    }

    @Test
    fun `cross host post downgraded to get after 303 without body headers`() {
        val target = MockWebServer()
        val origin = MockWebServer()
        try {
            target.enqueue(MockResponse().setResponseCode(200).setBody("ok"))
            origin.enqueue(
                MockResponse()
                    .setResponseCode(303)
                    .setHeader("Location", target.url("/done").toString())
            )
            val client = testClient()
            val request = Request.Builder()
                .url(origin.url("/submit"))
                .post("payload".toRequestBody())
                .header("x-api-key", "secret")
                .header("Content-Type", "application/json")
                .build()
            client.newCall(request).execute().use { assertEquals(200, it.code) }

            origin.takeRequest()
            val forwarded = target.takeRequest()
            assertEquals("GET", forwarded.method)
            assertNull(forwarded.getHeader("x-api-key"))
            assertNull(forwarded.getHeader("Content-Type"))
            assertEquals(0L, forwarded.bodySize)
        } finally {
            origin.shutdown()
            target.shutdown()
        }
    }

    @Test
    fun `corrupt json file is quarantined and readable copy survives`() {
        val dir = Files.createTempDirectory("ofm-store-recovery").toFile()
        try {
            val state = File(dir, "conversations.json")
            state.writeText("{ this is not json", Charsets.UTF_8)

            assertNull(StoreFileRecovery.parseObject(state.readText()))

            val quarantined = StoreFileRecovery.quarantine(state)
            assertNotNull("Corrupt file must be preserved", quarantined)
            assertFalse("Original name must be released for a fresh write", state.exists())
            assertTrue(quarantined!!.name.startsWith("conversations.json.corrupt-"))
            assertEquals("{ this is not json", quarantined.readText(Charsets.UTF_8))
        } finally {
            dir.deleteRecursively()
        }
    }

    @Test
    fun `valid json parses and missing file is not quarantined`() {
        val dir = Files.createTempDirectory("ofm-store-valid").toFile()
        try {
            assertNotNull(StoreFileRecovery.parseObject("{\"a\":1}"))
            assertNull(StoreFileRecovery.parseObject("   "))
            assertNull(StoreFileRecovery.quarantine(File(dir, "absent.json")))
        } finally {
            dir.deleteRecursively()
        }
    }

    @Test
    fun `guard exposes the exact sensitive header set used by providers`() {
        val expected = setOf(
            "Authorization",
            "x-api-key",
            "Api-Key",
            "x-auth-key",
            "X-Authorization",
            "X-DeepAI-Code-Machine"
        )
        assertTrue(CrossHostRedirectGuard.SENSITIVE_HEADERS.containsAll(expected))
    }
}
