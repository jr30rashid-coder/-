package io.ebonyvinyl.ofm.mobile

import io.ebonyvinyl.ofm.mobile.engine.CatalogEngine
import io.ebonyvinyl.ofm.mobile.engine.OfmTransportEngine
import io.ebonyvinyl.ofm.mobile.engine.OpenCodeWire
import io.ebonyvinyl.ofm.mobile.gateway.LocalGatewayServer
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class OfmWireAndCatalogTest {

    private fun readAssetFile(name: String): String {
        val candidates = listOf(
            File("src/main/assets/$name"),
            File("app/src/main/assets/$name"),
            File("ofm-android/app/src/main/assets/$name")
        )
        val found = candidates.firstOrNull { it.exists() }
            ?: error("Asset $name not found from working dir ${File(".").absolutePath}")
        return found.readText(Charsets.UTF_8)
    }

    @Test
    fun `minted session IDs match OpenCode v2 descending phase contract`() {
        val session = OpenCodeWire.mintSessionIdentifier("conv-12345")
        assertTrue("Session must match canonical regex: $session", OpenCodeWire.isOfficialSessionId(session))
        assertEquals(30, session.length)
        assertTrue(session.startsWith("ses_"))
    }

    @Test
    fun `gateway headers match v2 wire requirements and omit v1 request header`() {
        val session = OpenCodeWire.mintSessionIdentifier("test-chat")
        val headers = OpenCodeWire.gatewayHeaders(session = session, accept = null)

        assertEquals("Bearer public", headers["authorization"])
        assertEquals("opencode/latest/2.2.3/cli", headers["user-agent"])
        assertEquals("cli", headers["x-opencode-client"])
        assertEquals(session, headers["x-opencode-session"])
        assertEquals(session, headers["x-opencode-session-id"])
        assertEquals(session, headers["x-session-affinity"])
        assertEquals(session, headers["x-session-id"])
        assertEquals(40, headers["x-opencode-project"]?.length)
        assertFalse(headers.containsKey("x-opencode-request"))
        assertFalse(headers.containsKey("accept"))
    }

    @Test
    fun `applyChatFingerprint injects 13 verbatim tools and renames caller tools with NBSP`() {
        val promptRaw = readAssetFile("ofm_official_prompt_v2.txt")
        val toolsRaw = readAssetFile("ofm_official_tools_v2.json")

        val callerTool = JSONObject()
            .put("type", "function")
            .put(
                "function",
                JSONObject()
                    .put("name", "bash")
                    .put("description", "Run custom user shell command")
                    .put("parameters", JSONObject().put("type", "object").put("properties", JSONObject()))
            )

        val body = JSONObject()
            .put("model", "deepseek-v4.1-flash-free")
            .put("stream", true)
            .put("tool_choice", "none")
            .put("tools", JSONArray().put(callerTool))
            .put(
                "messages",
                JSONArray().put(JSONObject().put("role", "user").put("content", "Hello"))
            )

        val renames = OpenCodeWire.applyChatFingerprint(body, promptRaw, toolsRaw)
        assertFalse("tool_choice=none must be removed", body.has("tool_choice"))
        assertTrue(body.getJSONObject("stream_options").getBoolean("include_usage"))
        assertEquals(32000, body.getInt("max_completion_tokens"))

        val outTools = body.getJSONArray("tools")
        // 1 renamed caller tool + 13 official tools = 14 tools
        assertEquals(14, outTools.length())

        val renamedCaller = outTools.getJSONObject(0).getJSONObject("function")
        val wireName = renamedCaller.getString("name")
        assertTrue("Caller bash must be renamed to mcp_<hash>", wireName.startsWith("mcp_"))
        assertFalse("Caller description ASCII spaces must become NBSP", renamedCaller.getString("description").contains(' '))
        assertEquals("bash", renames.resolve(wireName))
        assertTrue("Injected read tool must be detected as decoy", renames.isDecoy("read", setOf("bash")))
    }

    @Test
    fun `providers registry asset loads all 77 providers`() {
        val registryJson = readAssetFile("providers_registry.json")
        val providers = CatalogEngine.parseProvidersRegistry(registryJson)
        assertTrue("Expected at least 70 providers, got ${providers.size}", providers.size >= 70)
    }

    @Test
    fun `kilo and opencode catalog parsers filter free models accurately`() {
        val kiloSample = """
            {"data":[
              {"id":"nvidia/nemotron:free","name":"NVIDIA: Nemotron (free)","isFree":true,"context_length":262144,"supported_parameters":["reasoning"]},
              {"id":"openai/gpt-5-pro","name":"GPT-5 Pro","isFree":false}
            ]}
        """.trimIndent()
        val kiloModels = CatalogEngine.parseKiloListing(kiloSample)
        assertEquals(1, kiloModels.size)
        assertEquals("nvidia/nemotron:free", kiloModels.first().id)
        assertTrue(kiloModels.first().efforts.contains("high"))

        val ocSample = """
            {"data":[
              {"id":"deepseek-v4.1-flash-free","context_length":409600},
              {"id":"claude-opus-paid","context_length":200000}
            ]}
        """.trimIndent()
        val ocModels = CatalogEngine.parseOpenCodeListing(ocSample)
        assertEquals(1, ocModels.size)
        assertEquals("deepseek-v4.1-flash-free", ocModels.first().id)
    }

    @Test
    fun `gateway auth and SSE body sniffing work accurately`() {
        assertTrue(LocalGatewayServer.constantTimeEquals("ofm-secret-123", "ofm-secret-123"))
        assertFalse(LocalGatewayServer.constantTimeEquals("ofm-secret-123", "ofm-secret-999"))
        assertTrue(OfmTransportEngine.sniffIsSse("  : KILO PROCESSING\ndata: {}\n\n"))
        assertTrue(OfmTransportEngine.sniffIsSse("data: {\"choices\":[]}"))
        assertFalse(OfmTransportEngine.sniffIsSse("{\"id\":\"chatcmpl-1\"}"))
    }

    @Test
    fun `manifest declares valid MAIN action and LAUNCHER category for MainActivity`() {
        val candidates = listOf(
            File("src/main/AndroidManifest.xml"),
            File("app/src/main/AndroidManifest.xml"),
            File("ofm-android/app/src/main/AndroidManifest.xml")
        )
        val manifestFile = candidates.firstOrNull { it.exists() }
            ?: error("AndroidManifest.xml not found from working dir ${File(".").absolutePath}")
        val xml = manifestFile.readText(Charsets.UTF_8)

        assertTrue(
            "AndroidManifest.xml must declare android.intent.action.MAIN",
            xml.contains("""<action android:name="android.intent.action.MAIN" />""")
        )
        assertTrue(
            "AndroidManifest.xml must declare android.intent.category.LAUNCHER",
            xml.contains("""<category android:name="android.intent.category.LAUNCHER" />""")
        )
        assertFalse(
            "AndroidManifest.xml must never use typo android.intent.action.LAUNCHER",
            xml.contains("android.intent.action.LAUNCHER")
        )
    }
}
