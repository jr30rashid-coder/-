package io.ebonyvinyl.ofm.mobile.gateway

import io.ebonyvinyl.ofm.mobile.engine.OfmTransportEngine
import io.ebonyvinyl.ofm.mobile.model.AppSettings
import io.ebonyvinyl.ofm.mobile.model.ChannelLane
import io.ebonyvinyl.ofm.mobile.model.FallbackCombo
import io.ebonyvinyl.ofm.mobile.model.ModelEntry
import io.ebonyvinyl.ofm.mobile.model.ProviderConfig
import io.ebonyvinyl.ofm.mobile.model.StreamEvent
import io.ebonyvinyl.ofm.mobile.model.UsageRecord
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.io.OutputStream
import java.net.Inet4Address
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.NetworkInterface
import java.net.ServerSocket
import java.net.Socket
import java.security.MessageDigest
import java.util.UUID
import java.util.concurrent.atomic.AtomicBoolean

class LocalGatewayServer(
    private val transport: OfmTransportEngine,
    private val snapshotProvider: () -> GatewayRuntimeSnapshot,
    private val onUsageRecorded: (UsageRecord) -> Unit
) {
    data class GatewayRuntimeSnapshot(
        val settings: AppSettings,
        val models: List<ModelEntry>,
        val combos: List<FallbackCombo>,
        val providersById: Map<String, ProviderConfig>
    )

    private val running = AtomicBoolean(false)
    private var scope: CoroutineScope? = null
    private var loopbackSocket: ServerSocket? = null
    private var lanSocket: ServerSocket? = null

    @Volatile
    var boundLoopbackPort: Int? = null
        private set

    @Volatile
    var boundLanPort: Int? = null
        private set

    @Volatile
    var lastError: String? = null
        private set

    val isRunning: Boolean get() = running.get()

    @Synchronized
    fun start(settings: AppSettings): Boolean {
        stop()
        lastError = null
        val newScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
        return try {
            val lb = ServerSocket()
            lb.reuseAddress = true
            lb.bind(InetSocketAddress(InetAddress.getLoopbackAddress(), settings.gatewayPort))
            loopbackSocket = lb
            boundLoopbackPort = lb.localPort

            if (settings.lanRelayEnabled) {
                val wifiIp = detectLocalIpv4Addresses().firstOrNull()
                if (wifiIp != null) {
                    runCatching {
                        val lan = ServerSocket()
                        lan.reuseAddress = true
                        lan.bind(InetSocketAddress(InetAddress.getByName(wifiIp), settings.lanPort))
                        lanSocket = lan
                        boundLanPort = lan.localPort
                    }.onFailure { err ->
                        lastError = "LAN port ${settings.lanPort}: ${err.message}"
                    }
                } else {
                    lastError = "Connect to Wi-Fi first to bind LAN address"
                }
            }

            running.set(true)
            scope = newScope
            newScope.launch { acceptLoop(lb, isLan = false) }
            lanSocket?.let { ls -> newScope.launch { acceptLoop(ls, isLan = true) } }
            true
        } catch (e: Exception) {
            lastError = e.message ?: "Failed to bind port ${settings.gatewayPort}"
            newScope.cancel()
            stop()
            false
        }
    }

    @Synchronized
    fun stop() {
        running.set(false)
        runCatching { loopbackSocket?.close() }
        runCatching { lanSocket?.close() }
        loopbackSocket = null
        lanSocket = null
        boundLoopbackPort = null
        boundLanPort = null
        scope?.cancel()
        scope = null
    }

    private fun acceptLoop(serverSocket: ServerSocket, isLan: Boolean) {
        while (running.get() && !serverSocket.isClosed) {
            val client = try {
                serverSocket.accept()
            } catch (_: Exception) {
                break
            }
            scope?.launch {
                handleClient(client, isLan)
            }
        }
    }

    private fun handleClient(socket: Socket, isLan: Boolean) {
        socket.use { sock ->
            sock.soTimeout = 180_000
            val input = BufferedInputStream(sock.getInputStream())
            val output = sock.getOutputStream()

            val req = readHttpRequest(input) ?: return
            if (req.method == "OPTIONS") {
                writeJson(output, 204, "")
                return
            }

            val snap = snapshotProvider()
            val cleanPath = req.path.substringBefore('?').trimEnd('/').ifEmpty { "/" }

            if (req.method == "GET" && cleanPath == "/health" && !isLan) {
                val health = JSONObject()
                    .put("status", "ok")
                    .put("product", "our-free-model-mobile")
                    .put("version", "2.9.2-mobile")
                    .put("modelsCount", snap.models.size)
                writeJson(output, 200, health.toString())
                return
            }

            // Constant-time key verification (loopback key vs LAN key)
            val expectedKey = if (isLan) snap.settings.lanKey else snap.settings.gatewayKey
            val presentedKey = extractAuthKey(req.headers)
            if (!constantTimeEquals(presentedKey, expectedKey)) {
                writeOpenAiError(output, 401, "invalid_api_key", "Unauthorized: invalid or missing OFM gateway API key")
                return
            }

            when {
                req.method == "GET" && (cleanPath == "/v1/models" || cleanPath == "/models") -> {
                    val dataArr = JSONArray()
                    val created = System.currentTimeMillis() / 1000L
                    for (m in snap.models) {
                        dataArr.put(
                            JSONObject()
                                .put("id", m.id)
                                .put("object", "model")
                                .put("created", created)
                                .put("owned_by", m.lane.wireKey)
                                .put("context_length", m.contextWindow)
                                .put("max_output", m.maxOutput)
                        )
                    }
                    val resp = JSONObject()
                        .put("object", "list")
                        .put("data", dataArr)
                    writeJson(output, 200, resp.toString())
                }

                req.method == "POST" && (cleanPath == "/v1/chat/completions" || cleanPath == "/chat/completions") -> {
                    handleChatCompletions(output, req.body, snap)
                }

                req.method == "POST" && (cleanPath == "/v1/messages" || cleanPath == "/messages") -> {
                    handleAnthropicMessages(output, req.body, snap)
                }

                else -> {
                    writeOpenAiError(output, 404, "not_found", "Unsupported route: ${req.method} $cleanPath")
                }
            }
        }
    }

    private fun handleChatCompletions(
        output: OutputStream,
        rawBody: String,
        snap: GatewayRuntimeSnapshot
    ) {
        val bodyJson = runCatching { JSONObject(rawBody) }.getOrElse {
            writeOpenAiError(output, 400, "invalid_request_error", "Request body must be valid JSON")
            return
        }
        val requestedModelId = bodyJson.optString("model", "").trim()
        val byId = snap.models.associateBy { it.id }
        val resolvedModel = resolveTargetModel(requestedModelId, snap, byId)
        if (resolvedModel == null) {
            writeOpenAiError(output, 404, "model_not_found", "Model '$requestedModelId' is not in the catalog")
            return
        }

        val wantsStream = bodyJson.optBoolean("stream", false)
        val completionId = "chatcmpl-${UUID.randomUUID().toString().replace("-", "").take(24)}"
        val createdSec = System.currentTimeMillis() / 1000L
        val startedMs = System.currentTimeMillis()
        var ttftMs: Long? = null
        var inTok = 0
        var outTok = 0
        var reasonTok = 0

        if (wantsStream) {
            var headersSent = false
            fun ensureSseHeaders() {
                if (!headersSent) {
                    val hdr = buildString {
                        append("HTTP/1.1 200 OK\r\n")
                        append("Content-Type: text/event-stream; charset=utf-8\r\n")
                        append("Cache-Control: no-cache, no-transform\r\n")
                        append("Connection: close\r\n")
                        append("Access-Control-Allow-Origin: *\r\n\r\n")
                    }
                    output.write(hdr.toByteArray(Charsets.UTF_8))
                    output.flush()
                    headersSent = true
                }
            }

            try {
                runBlocking {
                    transport.streamRawGatewayChatRequest(
                        model = resolvedModel,
                        rawRequestBody = bodyJson,
                        providersById = snap.providersById,
                        settings = snap.settings
                    ) { ev ->
                        when (ev) {
                            is StreamEvent.ReasoningDelta -> {
                                if (ttftMs == null) ttftMs = System.currentTimeMillis() - startedMs
                                ensureSseHeaders()
                                val delta = JSONObject().put("reasoning_content", ev.text)
                                val chunk = buildSseChunk(completionId, createdSec, requestedModelId, delta, null)
                                writeSseData(output, chunk.toString())
                            }
                            is StreamEvent.ContentDelta -> {
                                if (ttftMs == null) ttftMs = System.currentTimeMillis() - startedMs
                                ensureSseHeaders()
                                val delta = JSONObject().put("content", ev.text)
                                val chunk = buildSseChunk(completionId, createdSec, requestedModelId, delta, null)
                                writeSseData(output, chunk.toString())
                            }
                            is StreamEvent.ToolCallDelta -> {
                                ensureSseHeaders()
                                val fnObj = JSONObject()
                                ev.name?.let { fnObj.put("name", it) }
                                ev.argumentsDelta?.let { fnObj.put("arguments", it) }
                                val tcObj = JSONObject()
                                    .put("index", ev.index)
                                    .put("type", "function")
                                    .put("function", fnObj)
                                ev.id?.let { tcObj.put("id", it) }
                                val delta = JSONObject().put("tool_calls", JSONArray().put(tcObj))
                                val chunk = buildSseChunk(completionId, createdSec, requestedModelId, delta, null)
                                writeSseData(output, chunk.toString())
                            }
                            is StreamEvent.Usage -> {
                                inTok = ev.inputTokens
                                outTok = ev.outputTokens
                                reasonTok = ev.reasoningTokens
                            }
                            is StreamEvent.Completed -> {
                                ensureSseHeaders()
                                val finishChunk = buildSseChunk(
                                    completionId,
                                    createdSec,
                                    requestedModelId,
                                    JSONObject(),
                                    ev.finishReason
                                )
                                if (inTok > 0 || outTok > 0) {
                                    finishChunk.put(
                                        "usage",
                                        JSONObject()
                                            .put("prompt_tokens", inTok)
                                            .put("completion_tokens", outTok)
                                            .put("total_tokens", inTok + outTok)
                                    )
                                }
                                writeSseData(output, finishChunk.toString())
                                writeSseData(output, "[DONE]")
                            }
                        }
                    }
                }
                onUsageRecorded(
                    UsageRecord(
                        modelId = resolvedModel.id,
                        lane = "gateway:${resolvedModel.lane.wireKey}",
                        success = true,
                        durationMs = System.currentTimeMillis() - startedMs,
                        ttftMs = ttftMs,
                        inputTokens = inTok,
                        outputTokens = outTok,
                        reasoningTokens = reasonTok
                    )
                )
            } catch (e: Exception) {
                onUsageRecorded(
                    UsageRecord(
                        modelId = resolvedModel.id,
                        lane = "gateway:${resolvedModel.lane.wireKey}",
                        success = false,
                        durationMs = System.currentTimeMillis() - startedMs,
                        errorSummary = e.message?.take(160)
                    )
                )
                if (!headersSent) {
                    writeOpenAiError(output, 502, "upstream_error", e.message ?: "Upstream stream failed")
                } else {
                    val errPayload = JSONObject().put("error", JSONObject().put("message", e.message ?: "stream interrupted"))
                    runCatching {
                        writeSseData(output, errPayload.toString())
                        writeSseData(output, "[DONE]")
                    }
                }
            }
        } else {
            val contentSb = StringBuilder()
            val reasoningSb = StringBuilder()
            var finishReason = "stop"
            try {
                runBlocking {
                    transport.streamRawGatewayChatRequest(
                        model = resolvedModel,
                        rawRequestBody = bodyJson,
                        providersById = snap.providersById,
                        settings = snap.settings
                    ) { ev ->
                        when (ev) {
                            is StreamEvent.ReasoningDelta -> {
                                if (ttftMs == null) ttftMs = System.currentTimeMillis() - startedMs
                                reasoningSb.append(ev.text)
                            }
                            is StreamEvent.ContentDelta -> {
                                if (ttftMs == null) ttftMs = System.currentTimeMillis() - startedMs
                                contentSb.append(ev.text)
                            }
                            is StreamEvent.Usage -> {
                                inTok = ev.inputTokens
                                outTok = ev.outputTokens
                                reasonTok = ev.reasoningTokens
                            }
                            is StreamEvent.Completed -> finishReason = ev.finishReason
                            else -> Unit
                        }
                    }
                }
                val msgObj = JSONObject()
                    .put("role", "assistant")
                    .put("content", contentSb.toString())
                if (reasoningSb.isNotEmpty()) {
                    msgObj.put("reasoning_content", reasoningSb.toString())
                }
                val responseJson = JSONObject()
                    .put("id", completionId)
                    .put("object", "chat.completion")
                    .put("created", createdSec)
                    .put("model", requestedModelId)
                    .put(
                        "choices",
                        JSONArray().put(
                            JSONObject()
                                .put("index", 0)
                                .put("message", msgObj)
                                .put("finish_reason", finishReason)
                        )
                    )
                    .put(
                        "usage",
                        JSONObject()
                            .put("prompt_tokens", inTok)
                            .put("completion_tokens", outTok)
                            .put("total_tokens", inTok + outTok)
                    )
                onUsageRecorded(
                    UsageRecord(
                        modelId = resolvedModel.id,
                        lane = "gateway:${resolvedModel.lane.wireKey}",
                        success = true,
                        durationMs = System.currentTimeMillis() - startedMs,
                        ttftMs = ttftMs,
                        inputTokens = inTok,
                        outputTokens = outTok,
                        reasoningTokens = reasonTok
                    )
                )
                writeJson(output, 200, responseJson.toString())
            } catch (e: Exception) {
                onUsageRecorded(
                    UsageRecord(
                        modelId = resolvedModel.id,
                        lane = "gateway:${resolvedModel.lane.wireKey}",
                        success = false,
                        durationMs = System.currentTimeMillis() - startedMs,
                        errorSummary = e.message?.take(160)
                    )
                )
                writeOpenAiError(output, 502, "upstream_error", e.message ?: "Request failed")
            }
        }
    }

    private fun handleAnthropicMessages(
        output: OutputStream,
        rawBody: String,
        snap: GatewayRuntimeSnapshot
    ) {
        val anthropicJson = runCatching { JSONObject(rawBody) }.getOrElse {
            writeOpenAiError(output, 400, "invalid_request_error", "Invalid JSON")
            return
        }
        val modelId = anthropicJson.optString("model", "").trim()
        val byId = snap.models.associateBy { it.id }
        val resolved = resolveTargetModel(modelId, snap, byId)
        if (resolved == null) {
            writeOpenAiError(output, 404, "not_found_error", "Model '$modelId' not found")
            return
        }

        // Convert Anthropic Messages payload to OpenAI Chat shape for unified routing
        val openAiMessages = JSONArray()
        val sys = anthropicJson.opt("system")
        if (sys is String && sys.isNotBlank()) {
            openAiMessages.put(JSONObject().put("role", "system").put("content", sys))
        }
        val incoming = anthropicJson.optJSONArray("messages") ?: JSONArray()
        for (i in 0 until incoming.length()) {
            val m = incoming.optJSONObject(i) ?: continue
            val role = m.optString("role", "user")
            val contentAny = m.opt("content")
            val contentStr = when (contentAny) {
                is String -> contentAny
                is JSONArray -> buildString {
                    for (j in 0 until contentAny.length()) {
                        val blk = contentAny.optJSONObject(j) ?: continue
                        if (blk.optString("type") == "text") append(blk.optString("text", ""))
                    }
                }
                else -> ""
            }
            openAiMessages.put(JSONObject().put("role", role).put("content", contentStr))
        }
        val converted = JSONObject()
            .put("model", resolved.id)
            .put("messages", openAiMessages)
            .put("max_tokens", anthropicJson.optInt("max_tokens", 8192))
            .put("stream", false)

        val contentSb = StringBuilder()
        var inTok = 0
        var outTok = 0
        try {
            runBlocking {
                transport.streamRawGatewayChatRequest(
                    model = resolved,
                    rawRequestBody = converted,
                    providersById = snap.providersById,
                    settings = snap.settings
                ) { ev ->
                    when (ev) {
                        is StreamEvent.ContentDelta -> contentSb.append(ev.text)
                        is StreamEvent.Usage -> {
                            inTok = ev.inputTokens
                            outTok = ev.outputTokens
                        }
                        else -> Unit
                    }
                }
            }
            val reply = JSONObject()
                .put("id", "msg_${UUID.randomUUID().toString().replace("-", "").take(20)}")
                .put("type", "message")
                .put("role", "assistant")
                .put("model", modelId)
                .put("content", JSONArray().put(JSONObject().put("type", "text").put("text", contentSb.toString())))
                .put("stop_reason", "end_turn")
                .put("usage", JSONObject().put("input_tokens", inTok).put("output_tokens", outTok))
            writeJson(output, 200, reply.toString())
        } catch (e: Exception) {
            writeOpenAiError(output, 502, "api_error", e.message ?: "Upstream failure")
        }
    }

    private fun resolveTargetModel(
        requestedId: String,
        snap: GatewayRuntimeSnapshot,
        byId: Map<String, ModelEntry>
    ): ModelEntry? {
        if (requestedId.startsWith("combo:", ignoreCase = true)) {
            val comboName = requestedId.substringAfter(':').trim()
            val combo = snap.combos.firstOrNull { it.name.trim().equals(comboName, ignoreCase = true) }
            return combo?.modelIds?.firstNotNullOfOrNull { byId[it] }
        }
        byId[requestedId]?.let { return it }
        // Fallback suffix-insensitive match
        return snap.models.firstOrNull {
            it.lane != ChannelLane.COMBO && it.id.equals(requestedId, ignoreCase = true)
        } ?: snap.models.firstOrNull { it.lane != ChannelLane.COMBO }
    }

    private fun buildSseChunk(
        id: String,
        created: Long,
        model: String,
        delta: JSONObject,
        finishReason: String?
    ): JSONObject {
        val choice = JSONObject()
            .put("index", 0)
            .put("delta", delta)
            .put("finish_reason", finishReason ?: JSONObject.NULL)
        return JSONObject()
            .put("id", id)
            .put("object", "chat.completion.chunk")
            .put("created", created)
            .put("model", model)
            .put("choices", JSONArray().put(choice))
    }

    private fun writeSseData(output: OutputStream, data: String) {
        output.write("data: $data\n\n".toByteArray(Charsets.UTF_8))
        output.flush()
    }

    private fun writeJson(output: OutputStream, status: Int, body: String) {
        val bytes = body.toByteArray(Charsets.UTF_8)
        val statusText = when (status) {
            200 -> "OK"
            204 -> "No Content"
            400 -> "Bad Request"
            401 -> "Unauthorized"
            404 -> "Not Found"
            else -> "Bad Gateway"
        }
        val header = buildString {
            append("HTTP/1.1 $status $statusText\r\n")
            append("Content-Type: application/json; charset=utf-8\r\n")
            append("Content-Length: ${bytes.size}\r\n")
            append("Cache-Control: no-store\r\n")
            append("Access-Control-Allow-Origin: *\r\n")
            append("Access-Control-Allow-Headers: Authorization, Content-Type, X-Api-Key, Anthropic-Version\r\n")
            append("Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n")
            append("Connection: close\r\n\r\n")
        }
        output.write(header.toByteArray(Charsets.UTF_8))
        if (bytes.isNotEmpty()) output.write(bytes)
        output.flush()
    }

    private fun writeOpenAiError(output: OutputStream, status: Int, type: String, message: String) {
        val err = JSONObject().put(
            "error",
            JSONObject()
                .put("message", message)
                .put("type", type)
                .put("code", JSONObject.NULL)
        )
        writeJson(output, status, err.toString())
    }

    private data class ParsedHttpRequest(
        val method: String,
        val path: String,
        val headers: Map<String, String>,
        val body: String
    )

    private fun readHttpRequest(input: BufferedInputStream): ParsedHttpRequest? {
        val headerBytes = ByteArrayOutputStream()
        var state = 0
        while (headerBytes.size() < 32_768) {
            val b = input.read()
            if (b == -1) return null
            headerBytes.write(b)
            state = when {
                state == 0 && b == '\r'.code -> 1
                state == 1 && b == '\n'.code -> 2
                state == 2 && b == '\r'.code -> 3
                state == 3 && b == '\n'.code -> 4
                else -> if (b == '\r'.code) 1 else 0
            }
            if (state == 4) break
        }
        val headerStr = headerBytes.toString("UTF-8")
        val lines = headerStr.split("\r\n").filter { it.isNotEmpty() }
        if (lines.isEmpty()) return null
        val requestLine = lines.first().split(' ')
        if (requestLine.size < 2) return null
        val method = requestLine[0].uppercase()
        val path = requestLine[1]

        val headers = HashMap<String, String>()
        for (i in 1 until lines.size) {
            val idx = lines[i].indexOf(':')
            if (idx > 0) {
                headers[lines[i].substring(0, idx).trim().lowercase()] = lines[i].substring(idx + 1).trim()
            }
        }

        val contentLength = headers["content-length"]?.toIntOrNull()?.coerceIn(0, 8 * 1024 * 1024) ?: 0
        val bodyBuf = ByteArray(contentLength)
        var readTotal = 0
        while (readTotal < contentLength) {
            val n = input.read(bodyBuf, readTotal, contentLength - readTotal)
            if (n <= 0) break
            readTotal += n
        }
        return ParsedHttpRequest(
            method = method,
            path = path,
            headers = headers,
            body = String(bodyBuf, 0, readTotal, Charsets.UTF_8)
        )
    }

    companion object {
        fun extractAuthKey(headers: Map<String, String>): String {
            val auth = headers["authorization"].orEmpty()
            if (auth.startsWith("Bearer ", ignoreCase = true)) {
                return auth.substring(7).trim()
            }
            return headers["x-api-key"].orEmpty().trim()
        }

        fun constantTimeEquals(presented: String, expected: String): Boolean {
            if (presented.isEmpty() || expected.isEmpty()) return false
            val md = MessageDigest.getInstance("SHA-256")
            val a = md.digest(presented.toByteArray(Charsets.UTF_8))
            val b = MessageDigest.getInstance("SHA-256").digest(expected.toByteArray(Charsets.UTF_8))
            return MessageDigest.isEqual(a, b)
        }

        fun detectLocalIpv4Addresses(): List<String> {
            val result = ArrayList<String>()
            runCatching {
                val interfaces = NetworkInterface.getNetworkInterfaces() ?: return emptyList()
                while (interfaces.hasMoreElements()) {
                    val nif = interfaces.nextElement()
                    if (!nif.isUp || nif.isLoopback) continue
                    val addrs = nif.inetAddresses
                    while (addrs.hasMoreElements()) {
                        val addr = addrs.nextElement()
                        if (addr is Inet4Address && !addr.isLoopbackAddress) {
                            addr.hostAddress?.let { result.add(it) }
                        }
                    }
                }
            }
            return result.distinct()
        }
    }
}
