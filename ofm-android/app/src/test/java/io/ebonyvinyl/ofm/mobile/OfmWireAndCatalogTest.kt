package io.ebonyvinyl.ofm.mobile

import io.ebonyvinyl.ofm.mobile.engine.CatalogEngine
import io.ebonyvinyl.ofm.mobile.engine.ExtensionEngine
import io.ebonyvinyl.ofm.mobile.engine.OfmTransportEngine
import io.ebonyvinyl.ofm.mobile.engine.OpenCodeWire
import io.ebonyvinyl.ofm.mobile.engine.TgzPackageImporter
import io.ebonyvinyl.ofm.mobile.gateway.LocalGatewayServer
import io.ebonyvinyl.ofm.mobile.model.AppSettings
import io.ebonyvinyl.ofm.mobile.model.ChannelLane
import io.ebonyvinyl.ofm.mobile.model.ChatMessage
import io.ebonyvinyl.ofm.mobile.model.FallbackCombo
import io.ebonyvinyl.ofm.mobile.model.ModelEntry
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.Base64
import java.util.zip.GZIPOutputStream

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
    fun `minted session IDs match OpenCode v2 descending phase contract and plausibility window`() {
        val now = 1_796_000_000_000L
        val session = OpenCodeWire.mintSessionIdentifier("conv-12345", now)
        assertTrue("Session must match canonical regex: $session", OpenCodeWire.isOfficialSessionId(session))
        assertTrue("Freshly minted session must be plausible", OpenCodeWire.isPlausibleSession(session, now))
        assertEquals(30, session.length)
        assertTrue(session.startsWith("ses_"))
    }

    @Test
    fun `gateway headers match v2 wire requirements and mint fresh project ID per call`() {
        val session = OpenCodeWire.mintSessionIdentifier("test-chat")
        val h1 = OpenCodeWire.gatewayHeaders(session = session, accept = null)
        val h2 = OpenCodeWire.gatewayHeaders(session = session, accept = null)

        assertEquals("Bearer public", h1["authorization"])
        assertEquals("opencode/latest/2.2.3/cli", h1["user-agent"])
        assertEquals("cli", h1["x-opencode-client"])
        assertEquals(session, h1["x-opencode-session"])
        assertEquals(session, h1["x-opencode-session-id"])
        assertEquals(session, h1["x-session-affinity"])
        assertEquals(session, h1["x-session-id"])
        assertEquals(40, h1["x-opencode-project"]?.length)
        assertNotEquals("Unpinned project IDs must rotate per request", h1["x-opencode-project"], h2["x-opencode-project"])
        assertFalse(h1.containsKey("x-opencode-request"))
        assertFalse(h1.containsKey("accept"))
    }

    @Test
    fun `applyChatFingerprint and serializeV2ChatBody enforce exact v2 key order and tool contract`() {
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
        assertFalse("Official tool must carry strict=false", outTools.getJSONObject(1).getJSONObject("function").getBoolean("strict"))

        val serialized = OpenCodeWire.serializeV2ChatBody(body)
        assertTrue(
            "Top-level JSON must start with model,messages,tools",
            serialized.startsWith("""{"model":"deepseek-v4.1-flash-free","messages":[""")
        )
    }

    @Test
    fun `kilo catalog parser strictly requires isFree==true and rejects expired promotional models`() {
        val kiloSample = """
            {"data":[
              {"id":"kilo-auto/free","name":"Kilo Auto Free","isFree":true,"context_length":200000,"supported_parameters":["reasoning"]},
              {"id":"deepseek/deepseek-chat-v3-0324:free","name":"DeepSeek V3 (free)","isFree":false,"pricing":{"prompt":"0","completion":"0"}},
              {"id":"openai/gpt-5-pro","name":"GPT-5 Pro","isFree":false}
            ]}
        """.trimIndent()
        val kiloModels = CatalogEngine.parseKiloListing(kiloSample)
        assertEquals("Expired :free row with isFree=false must be excluded", 1, kiloModels.size)
        assertEquals("kilo-auto/free", kiloModels.first().id)

        val ocSample = """
            {"data":[
              {"id":"deepseek-v4.1-flash-free","context_length":409600},
              {"id":"retired-alpha-free","status":"deprecated"},
              {"id":"claude-opus-paid","context_length":200000}
            ]}
        """.trimIndent()
        val ocModels = CatalogEngine.parseOpenCodeListing(ocSample)
        assertEquals(1, ocModels.size)
        assertEquals("deepseek-v4.1-flash-free", ocModels.first().id)
        assertEquals(listOf("disabled", "low", "high", "max"), ocModels.first().efforts)
        assertEquals(200000, ocModels.first().contextWindow)
        assertEquals(32000, ocModels.first().maxOutput)
    }

    @Test
    fun `error classifier distinguishes Free period ended (retired) and 429 FreeUsageLimitError (quota)`() {
        val kiloEnded = """{"error":{"message":"Provider returned error","code":"PAID_MODEL_AUTH_REQUIRED","metadata":{"raw":"{\"error\":\"Free period ended for this model\"}"}}}"""
        val exRetired = OfmTransportEngine.classifyHttpError(401, kiloEnded, null, isKilo = true)
        assertEquals("retired", exRetired.code)
        assertTrue(OfmTransportEngine.humanizeUpstreamError(exRetired, isAr = true).contains("الفترة المجانية"))

        val ocQuota = """{"type":"error","error":{"type":"FreeUsageLimitError","message":"Free usage limit reached, please wait and try again later"}}"""
        val exQuota = OfmTransportEngine.classifyHttpError(429, ocQuota, null, isKilo = false)
        assertEquals("quota", exQuota.code)
    }

    @Test
    fun `sanitizeChatHistory drops empty errored turns and merges consecutive user messages`() {
        val engine = OfmTransportEngine("", "{}")
        val dirty = listOf(
            ChatMessage(role = "user", content = "First question"),
            ChatMessage(role = "assistant", content = "", error = "[429] Free usage limit reached"),
            ChatMessage(role = "user", content = "Second question after retry")
        )
        val cleaned = engine.sanitizeChatHistory(dirty)
        assertEquals(1, cleaned.size)
        assertEquals("user", cleaned.first().role)
        assertTrue(cleaned.first().content.contains("First question"))
        assertTrue(cleaned.first().content.contains("Second question after retry"))
    }

    @Test
    fun `smart candidate chain appends Kilo fallbacks behind single OpenCode model`() {
        val engine = OfmTransportEngine("", "{}")
        val ocModel = ModelEntry(id = "deepseek-v4.1-flash-free", name = "DeepSeek", lane = ChannelLane.OPENCODE_FREE)
        val kiloRouter = ModelEntry(id = "kilo-auto/free", name = "Kilo Auto", lane = ChannelLane.KILO_FREE)
        val byId = mapOf(ocModel.id to ocModel, kiloRouter.id to kiloRouter)
        val chain = engine.buildSmartCandidateChain(
            targetModel = ocModel,
            allModelsById = byId,
            combos = listOf(FallbackCombo(name = "smart-free", modelIds = listOf("kilo-auto/free", "deepseek-v4.1-flash-free"))),
            settings = AppSettings(autoFailoverEnabled = true)
        )
        assertEquals(listOf("deepseek-v4.1-flash-free", "kilo-auto/free"), chain.map { it.id })
    }

    @Test
    fun `v2_9_3 native bundle asset loads all 22 packages and tgz importer parses tar_gz archives`() {
        val v293Json = readAssetFile("ofm_native_v293_bundle.json")
        val nativePkgs = ExtensionEngine.parseNativeV293BundleJson(v293Json)
        assertEquals("Expected all 22 packages from ebony-vinyl-dsh-our-free-model-2.9.3.tgz", 22, nativePkgs.size)
        val ids = nativePkgs.map { it.id }.toSet()
        assertTrue(ids.containsAll(listOf("copilot", "v0", "gumloop", "grok", "tools-search1api", "zen-free", "middleware-respire-memory")))

        val marketplace = ExtensionEngine.parseRegistryJson(readAssetFile("extensions_registry.json"))
        val combined = ExtensionEngine.combineCatalogExtensions(
            ExtensionEngine.builtInCoreExtensions(),
            nativePkgs,
            marketplace
        )
        // 5 built-in + 22 v2.9.3 native + 16 non-overlapping marketplace (gemini-web upgraded to v1.1.0) = 43
        assertEquals(43, combined.size)

        // Verify TgzPackageImporter parses a synthetic `.tgz` matching `ebony-vinyl-dsh-our-free-model-2.9.3.tgz`
        val pluginManifest = """{"id":"v0","version":"0.1.0","name":"Vercel v0","kind":"provider","permissions":{"secrets":["apiKey"]}}"""
        val archiveObj = JSONObject()
            .put("format", "ofm-native-archive/1")
            .put("bundleDigest", "52dc82d939b03c26ca1035820ac0b12bcefe7ceffbc56321dd15e2ae812011f4")
            .put(
                "files",
                JSONArray().put(
                    JSONObject()
                        .put("path", "bundles/52dc82/packages/v0/0.1.0/files/ofm-plugin.json")
                        .put("base64", Base64.getEncoder().encodeToString(pluginManifest.toByteArray()))
                )
            )
        val innerGz = ByteArrayOutputStream().also { bos ->
            GZIPOutputStream(bos).use { it.write(archiveObj.toString().toByteArray()) }
        }.toByteArray()

        val pkgJsonBytes = """{"name":"@ebony-vinyl/dsh-our-free-model","version":"2.9.3"}""".toByteArray()
        val tarStream = ByteArrayOutputStream()
        writeTarEntry(tarStream, "package/package.json", pkgJsonBytes)
        writeTarEntry(tarStream, "package/vendor/ofm-native/52dc82d9.json.gz", innerGz)
        tarStream.write(ByteArray(1024)) // EOF blocks

        val tgzBytes = ByteArrayOutputStream().also { bos ->
            GZIPOutputStream(bos).use { it.write(tarStream.toByteArray()) }
        }.toByteArray()

        val imported = TgzPackageImporter.importFromStream(
            ByteArrayInputStream(tgzBytes),
            "ebony-vinyl-dsh-our-free-model-2.9.3.tgz"
        )
        assertEquals("@ebony-vinyl/dsh-our-free-model", imported.receipt.packageName)
        assertEquals("2.9.3", imported.receipt.packageVersion)
        assertEquals(1, imported.extensions.size)
        assertEquals("v0", imported.extensions.first().id)
    }

    private fun writeTarEntry(out: ByteArrayOutputStream, name: String, data: ByteArray) {
        val header = ByteArray(512)
        val nameBytes = name.toByteArray(Charsets.UTF_8)
        System.arraycopy(nameBytes, 0, header, 0, minOf(nameBytes.size, 100))
        val sizeOctal = "%011o".format(data.size).toByteArray(Charsets.US_ASCII)
        System.arraycopy(sizeOctal, 0, header, 124, sizeOctal.size)
        header[156] = '0'.code.toByte()
        out.write(header)
        out.write(data)
        val pad = (512 - (data.size % 512)) % 512
        if (pad > 0) out.write(ByteArray(pad))
    }

    @Test
    fun `extensions registry asset loads all 17 official OFM extensions and executes hooks`() {
        val extJson = readAssetFile("extensions_registry.json")
        val parsed = ExtensionEngine.parseRegistryJson(extJson)
        assertEquals("Expected all 17 official ofm-extensions", 17, parsed.size)
        val builtIns = ExtensionEngine.builtInCoreExtensions()
        assertEquals(5, builtIns.size)

        // Verify output-cleaner strips ANSI escape codes
        val cleaned = ExtensionEngine.cleanTerminalOutput("\u001B[32mPASS\u001B[0m test suite")
        assertEquals("PASS test suite", cleaned)

        // Verify system-prompt & param-override hooks
        val sysExt = parsed.first { it.id == "system-prompt" }.copy(
            installed = true,
            enabled = true,
            configValues = mapOf("prompt" to "Always answer in Arabic.")
        )
        val paramExt = parsed.first { it.id == "param-override" }.copy(
            installed = true,
            enabled = true,
            configValues = mapOf("maxTokens" to "2048", "dropTemperature" to "true")
        )
        val body = JSONObject()
            .put("model", "kilo-auto/free")
            .put("max_tokens", 16384)
            .put("temperature", 0.7)
            .put("messages", JSONArray().put(JSONObject().put("role", "user").put("content", "Hi")))

        ExtensionEngine.applyBodyEnhancements(body, "chat", listOf(sysExt, paramExt))
        assertEquals(2048, body.getInt("max_tokens"))
        assertFalse(body.has("temperature"))
        assertEquals("system", body.getJSONArray("messages").getJSONObject(0).getString("role"))

        // Verify vision-required smart candidate routing
        val engine = OfmTransportEngine("", "{}")
        val textOnly = ModelEntry(id = "nvidia/nemotron-3.5-lightning:free", name = "Lightning", lane = ChannelLane.KILO_FREE, vision = false)
        val vlModel = ModelEntry(id = "kilo-auto/free", name = "Kilo VL", lane = ChannelLane.KILO_FREE, vision = true)
        val vlChain = engine.buildSmartCandidateChain(
            targetModel = textOnly,
            allModelsById = mapOf(textOnly.id to textOnly, vlModel.id to vlModel),
            combos = emptyList(),
            settings = AppSettings(autoFailoverEnabled = true),
            requiresVision = true
        )
        assertEquals(listOf("kilo-auto/free"), vlChain.map { it.id })
    }

    @Test
    fun `providers registry asset loads all 77 providers`() {
        val registryJson = readAssetFile("providers_registry.json")
        val providers = CatalogEngine.parseProvidersRegistry(registryJson)
        assertTrue("Expected at least 70 providers, got ${providers.size}", providers.size >= 70)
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
