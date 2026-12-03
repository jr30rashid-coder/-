package io.ebonyvinyl.ofm.mobile.gateway

import io.ebonyvinyl.ofm.mobile.engine.OfmTransportEngine
import io.ebonyvinyl.ofm.mobile.model.AppSettings
import io.ebonyvinyl.ofm.mobile.model.ChannelLane
import io.ebonyvinyl.ofm.mobile.model.ChatMessage
import io.ebonyvinyl.ofm.mobile.model.FallbackCombo
import io.ebonyvinyl.ofm.mobile.model.ModelEntry
import io.ebonyvinyl.ofm.mobile.model.ProviderConfig
import io.ebonyvinyl.ofm.mobile.model.StreamEvent
import io.ebonyvinyl.ofm.mobile.model.UsageRecord
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.io.OutputStream
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.util.UUID
import java.util.concurrent.atomic.AtomicBoolean

class LocalGatewayServer(
    private val transport: OfmTransportEngine,
    private val stateProvider: () -> GatewaySnapshot,
    private val onUsageRecorded: (UsageRecord) -> Unit
) {
    data class GatewaySnapshot(
        val settings: AppSettings,
        val models: List<ModelEntry>,
        val combos: List<FallbackCombo>,
        val providersById: Map<String, ProviderConfig>
    )

    private val running = AtomicBoolean(false)
    private var scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var localServerSocket: ServerSocket? = null
    private var lanServerSocket: ServerSocket? = null
    private var localAcceptJob: Job? = null
    private var lanAcceptJob: Job? = null

    val isRunning: Boolean get() = running.get()
    var activeLocalPort: Int = 18900
        private set
    var activeLanPort: Int? = null
        private set
    var lastError: String? = null
        private set

    @Synchronized
    fun start(settings: AppSettings): Boolean {
        stop()
        scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
        return try {
            val localSock = ServerSocket(settings.gatewayPort, 50, InetAddress.getByName("127.0.0.1"))
            localSock.reuseAddress = true
            localServerSocket = localSock
            activeLocalPort = localSock.localPort
            running.set(true)
            lastError = null

            localAcceptJob = scope.launch {
                acceptLoop(localSock, isLanPort = false)
            }

            if (settings.lanRelayEnabled) {
                runCatching {
                    val lanSock = ServerSocket(settings.lanPort, 50, InetAddress.getByName("0.0.0.0"))
                    lanSock.reuseAddress = true
                    lanServerSocket = lanSock
                    activeLanPort = lanSock.localPort
                    lanAcceptJob = scope.launch {
                        acceptLoop(lanSock, isLanPort = true)
                    }
                }.onFailure {
                    activeLanPort = null
                }
            } else {
                activeLanPort = null
            }
            true
        } catch (e: Exception) {
            lastError = e.message ?: "Failed to bind gateway port"
            stop()
            false
        }
    }

    @Synchronized
    fun stop() {
        running.set(false)
        runCatching { localServerSocket?.close() }
        runCatching { lanServerSocket?.close() }
        localServerSocket = null
        lanServerSocket = null
        localAcceptJob?.cancel()
        lanAcceptJob?.cancel()
        activeLanPort = null
    }

    private suspend fun acceptLoop(serverSocket: ServerSocket, isLanPort: Boolean) {
        while (running.get() && !serverSocket.isClosed) {
            val client = runCatching { serverSocket.accept() }.getOrNull() ?: break
            scope.launch {
                handleClient(client, isLanPort)
            }
        }
    }

    private fun handleClient(socket: Socket, isLanPort: Boolean) {
        socket.use { sock ->
            sock.soTimeout = 160_000
            val input = BufferedInputStream(sock.getInputStream())
            val output = sock.getOutputStream()

            val req = readHttpRequest(input) ?: return
            if (req.method.equals("OPTIONS", ignoreCase = true)) {
                writeJsonResponse(output, 204, "")
                return
            }

            val snap = stateProvider()
            val cleanPath = req.path.substringBefore('?')

            if (cleanPath == "/" || cleanPath == "/health") {
                val health = JSONObject()
                    .put("status", "ok")
                    .put("service", "our-free-model-android")
                    .put("version", "2.9.6-mobile")
                    .put("models", snap.models.size)
                    .put("localPort", activeLocalPort)
                    .put("lanPort", activeLanPort ?: JSONObject.NULL)
                writeJsonResponse(output, 200, health.toString())
                return
            }

            // Auth check
            val expectedKey = if (isLanPort) snap.settings.lanKey else snap.settings.gatewayKey
            if (expectedKey.isNotBlank() && !checkRequestAuth(req.headers, expectedKey)) {
                val err = JSONObject().put(
                    "error",
                    JSONObject()
                        .put("message", "Invalid or missing API key for OFM Mobile Gateway")
                        .put("type", "authentication_error")
                )
                writeJsonResponse(output, 401, err.toString())
                return
            }

            when {
                req.method.equals("GET", true) && (cleanPath == "/v1/models" || cleanPath == "/models") -> {
                    val data = JSONArray()
                    val nowSec = System.currentTimeMillis() / 1000L
                    for (m in snap.models) {
                        data.put(
                            JSONObject()
                                .put("id", m.id)
                                .put("object", "model")
                                .put("created", nowSec)
                                .put("owned_by", m.lane.wireKey)
                                .put("context_length", m.contextWindow)
                        )
                    }
                    val resp = JSONObject()
                        .put("object", "list")
                        .put("data", data)
                    writeJsonResponse(output, 200, resp.toString())
                }

                req.method.equals("POST", true) && (cleanPath == "/v1/chat/completions" || cleanPath == "/chat/completions") -> {
                    handleOpenAiChatCompletions(req.bodyText, snap, output)
                }

                req.method.equals("POST", true) && (cleanPath == "/v1/messages" || cleanPath == "/messages") -> {
                    handleAnthropicMessages(req.bodyText, snap, output)
                }

                else -> {
                    val notFound = JSONObject().put(
                        "error",
                        JSONObject().put("message", "Unknown endpoint: ${req.method} $cleanPath")
                    )
                    writeJsonResponse(output, 404, notFound.toString())
                }
            }
        }
    }

    private fun handleOpenAiChatCompletions(
        bodyText: String,
        snap: GatewaySnapshot,
        output: OutputStream
    ) {
        val reqJson = runCatching { JSONObject(bodyText) }.getOrElse {
            writeJsonResponse(output, 400, """{"error":{"message":"Invalid JSON request body"}}""")
            return
        }
        val requestedModelId = reqJson.optString("model", "").trim()
        val wantStream = reqJson.optBoolean("stream", false)
        val byId = snap.models.associateBy { it.id }

        val target = resolveTargetModel(requestedModelId, byId, snap.combos)
        if (target == null) {
            writeJsonResponse(
                output,
                404,
                JSONObject().put("error", JSONObject().put("message", "Model '$requestedModelId' not found")).toString()
            )
            return
        }

        val completionId = "chatcmpl-${UUID.randomUUID().toString().replace("-", "").take(24)}"
        val created = System.currentTimeMillis() / 1000L
        val startedMs = System.currentTimeMillis()
        var ttftMs: Long? = null
        var inTok = 0
        var outTok = 0
        var rTok = 0

        if (wantStream) {
            var headersSent = false
            fun ensureSseHeaders() {
                if (!headersSent) {
                    headersSent = true
                    writeSseHeaders(output)
                }
            }
            try {
                runBlocking {
                    transport.streamRawGatewayChatRequest(
                        targetModel = target,
                        rawRequestBody = reqJson,
                        allModelsById = byId,
                        combos = snap.combos,
                        providersById = snap.providersById,
                        settings = snap.settings
                    ) { ev ->
                        when (ev) {
                            is StreamEvent.ReasoningDelta -> {
                                ensureSseHeaders()
                                if (ttftMs == null) ttftMs = System.currentTimeMillis() - startedMs
                                val chunk = buildOpenAiChunk(
                                    completionId, created, requestedModelId.ifEmpty { target.id },
                                    JSONObject().put("reasoning_content", ev.text), null
                                )
                                writeSseData(output, chunk.toString())
                            }
                            is StreamEvent.ContentDelta -> {
                                ensureSseHeaders()
                                if (ttftMs == null) ttftMs = System.currentTimeMillis() - startedMs
                                val chunk = buildOpenAiChunk(
                                    completionId, created, requestedModelId.ifEmpty { target.id },
                                    JSONObject().put("content", ev.text), null
                                )
                                writeSseData(output, chunk.toString())
                            }
                            is StreamEvent.ToolCallDelta -> {
                                ensureSseHeaders()
                                val fnObj = JSONObject()
                                ev.name?.let { fnObj.put("name", it) }
                                ev.argumentsDelta?.let { fnObj.put("arguments", it) }
                                val tcObj = JSONObject().put("index", ev.index).put("function", fnObj)
                                ev.id?.let { tcObj.put("id", it).put("type", "function") }
                                val delta = JSONObject().put("tool_calls", JSONArray().put(tcObj))
                                val chunk = buildOpenAiChunk(completionId, created, target.id, delta, null)
                                writeSseData(output, chunk.toString())
                            }
                            is StreamEvent.Usage -> {
                                inTok = ev.inputTokens
                                outTok = ev.outputTokens
                                rTok = ev.reasoningTokens
                            }
                            is StreamEvent.Completed -> {
                                ensureSseHeaders()
                                val endChunk = buildOpenAiChunk(
                                    completionId, created, requestedModelId.ifEmpty { target.id },
                                    JSONObject(), ev.finishReason
                                )
                                writeSseData(output, endChunk.toString())
                                writeSseData(output, "[DONE]")
                            }
                        }
                    }
                }
                onUsageRecorded(
                    UsageRecord(
                        modelId = target.id,
                        lane = target.lane.wireKey,
                        success = true,
                        durationMs = System.currentTimeMillis() - startedMs,
                        ttftMs = ttftMs,
                        inputTokens = inTok,
                        outputTokens = outTok,
                        reasoningTokens = rTok
                    )
                )
            } catch (e: Exception) {
                onUsageRecorded(
                    UsageRecord(
                        modelId = target.id,
                        lane = target.lane.wireKey,
                        success = false,
                        durationMs = System.currentTimeMillis() - startedMs,
                        errorSummary = e.message?.take(120)
                    )
                )
                if (!headersSent) {
                    val err = JSONObject().put("error", JSONObject().put("message", e.message ?: "Upstream stream error"))
                    writeJsonResponse(output, 502, err.toString())
                } else {
                    val errFrame = JSONObject().put("error", JSONObject().put("message", e.message ?: "Stream error"))
                    runCatching {
                        writeSseData(output, errFrame.toString())
                        writeSseData(output, "[DONE]")
                    }
                }
            }
        } else {
            val contentBuf = StringBuilder()
            val reasoningBuf = StringBuilder()
            var finishReason = "stop"
            try {
                runBlocking {
                    transport.streamRawGatewayChatRequest(
                        targetModel = target,
                        rawRequestBody = reqJson,
                        allModelsById = byId,
                        combos = snap.combos,
                        providersById = snap.providersById,
                        settings = snap.settings
                    ) { ev ->
                        when (ev) {
                            is StreamEvent.ReasoningDelta -> {
                                if (ttftMs == null) ttftMs = System.currentTimeMillis() - startedMs
                                reasoningBuf.append(ev.text)
                            }
                            is StreamEvent.ContentDelta -> {
                                if (ttftMs == null) ttftMs = System.currentTimeMillis() - startedMs
                                contentBuf.append(ev.text)
                            }
                            is StreamEvent.Usage -> {
                                inTok = ev.inputTokens
                                outTok = ev.outputTokens
                                rTok = ev.reasoningTokens
                            }
                            is StreamEvent.Completed -> finishReason = ev.finishReason
                            else -> Unit
                        }
                    }
                }
                val msgObj = JSONObject()
                    .put("role", "assistant")
                    .put("content", contentBuf.toString())
                if (reasoningBuf.isNotEmpty()) {
                    msgObj.put("reasoning_content", reasoningBuf.toString())
                }
                val resp = JSONObject()
                    .put("id", completionId)
                    .put("object", "chat.completion")
                    .put("created", created)
                    .put("model", requestedModelId.ifEmpty { target.id })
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
                        modelId = target.id,
                        lane = target.lane.wireKey,
                        success = true,
                        durationMs = System.currentTimeMillis() - startedMs,
                        ttftMs = ttftMs,
                        inputTokens = inTok,
                        outputTokens = outTok,
                        reasoningTokens = rTok
                    )
                )
                writeJsonResponse(output, 200, resp.toString())
            } catch (e: Exception) {
                val err = JSONObject().put("error", JSONObject().put("message", e.message ?: "Gateway error"))
                writeJsonResponse(output, 502, err.toString())
            }
        }
    }

    private fun handleAnthropicMessages(
        bodyText: String,
        snap: GatewaySnapshot,
        output: OutputStream
    ) {
        val reqJson = runCatching { JSONObject(bodyText) }.getOrElse {
            writeJsonResponse(output, 400, """{"type":"error","error":{"message":"Invalid JSON"}}""")
            return
        }
        val requestedModelId = reqJson.optString("model", "").trim()
        val systemText = when (val sys = reqJson.opt("system")) {
            is String -> sys
            is JSONArray -> buildString {
                for (i in 0 until sys.length()) {
                    val t = sys.optJSONObject(i)?.optString("text", "").orEmpty()
                    if (t.isNotEmpty()) {
                        if (isNotEmpty()) append("\n")
                        append(t)
                    }
                }
            }
            else -> ""
        }
        val msgsArr = reqJson.optJSONArray("messages") ?: JSONArray()
        val chatMessages = ArrayList<ChatMessage>()
        for (i in 0 until msgsArr.length()) {
            val m = msgsArr.optJSONObject(i) ?: continue
            val role = m.optString("role", "user")
            val c = when (val rawC = m.opt("content")) {
                is String -> rawC
                is JSONArray -> buildString {
                    for (j in 0 until rawC.length()) {
                        val blk = rawC.optJSONObject(j)
                        if (blk?.optString("type") == "text") append(blk.optString("text", ""))
                    }
                }
                else -> ""
            }
            if (c.isNotEmpty()) chatMessages.add(ChatMessage(role = role, content = c))
        }

        val byId = snap.models.associateBy { it.id }
        val target = resolveTargetModel(requestedModelId, byId, snap.combos)
        if (target == null) {
            writeJsonResponse(output, 404, """{"type":"error","error":{"message":"Model not found"}}""")
            return
        }

        val answer = StringBuilder()
        var inTok = 0
        var outTok = 0
        try {
            runBlocking {
                transport.streamConversation(
                    targetModel = target,
                    conversationId = "anthropic-gw",
                    systemPrompt = systemText,
                    messages = chatMessages,
                    effort = "auto",
                    allModelsById = byId,
                    combos = snap.combos,
                    providersById = snap.providersById,
                    settings = snap.settings,
                    onEvent = { ev ->
                        when (ev) {
                            is StreamEvent.ContentDelta -> answer.append(ev.text)
                            is StreamEvent.Usage -> {
                                inTok = ev.inputTokens
                                outTok = ev.outputTokens
                            }
                            else -> Unit
                        }
                    }
                )
            }
            val resp = JSONObject()
                .put("id", "msg_${UUID.randomUUID().toString().replace("-", "").take(20)}")
                .put("type", "message")
                .put("role", "assistant")
                .put("model", requestedModelId.ifEmpty { target.id })
                .put("content", JSONArray().put(JSONObject().put("type", "text").put("text", answer.toString())))
                .put("stop_reason", "end_turn")
                .put("usage", JSONObject().put("input_tokens", inTok).put("output_tokens", outTok))
            writeJsonResponse(output, 200, resp.toString())
        } catch (e: Exception) {
            val err = JSONObject()
                .put("type", "error")
                .put("error", JSONObject().put("type", "api_error").put("message", e.message ?: "Gateway error"))
            writeJsonResponse(output, 502, err.toString())
        }
    }

    private fun resolveTargetModel(
        requested: String,
        byId: Map<String, ModelEntry>,
        combos: List<FallbackCombo>
    ): ModelEntry? {
        if (requested.isBlank()) {
            return byId["combo:smart-free"]
                ?: byId["kilo-auto/free"]
                ?: byId.values.firstOrNull()
        }
        byId[requested]?.let { return it }
        if (requested.startsWith("combo:", ignoreCase = true)) {
            val name = requested.substringAfter(':').trim()
            val combo = combos.firstOrNull { it.name.trim().equals(name, ignoreCase = true) }
            if (combo != null) {
                return ModelEntry(
                    id = combo.comboModelId,
                    name = combo.name,
                    lane = ChannelLane.COMBO,
                    providerId = "combo"
                )
            }
        }
        return byId.values.firstOrNull { it.id.endsWith("/$requested") || it.id.equals(requested, ignoreCase = true) }
    }

    private fun buildOpenAiChunk(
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

    private fun checkRequestAuth(headers: Map<String, String>, expectedKey: String): Boolean {
        val auth = headers["authorization"].orEmpty()
        if (auth.startsWith("Bearer ", ignoreCase = true)) {
            val token = auth.substring(7).trim()
            if (constantTimeEquals(token, expectedKey)) return true
        }
        val apiKey = headers["x-api-key"].orEmpty().trim()
        return constantTimeEquals(apiKey, expectedKey)
    }

    companion object {
        fun constantTimeEquals(a: String, b: String): Boolean {
            val aBytes = a.toByteArray(Charsets.UTF_8)
            val bBytes = b.toByteArray(Charsets.UTF_8)
            if (aBytes.size != bBytes.size) return false
            var diff = 0
            for (i in aBytes.indices) {
                diff = diff or (aBytes[i].toInt() xor bBytes[i].toInt())
            }
            return diff == 0
        }
    }

    private data class RawHttpRequest(
        val method: String,
        val path: String,
        val headers: Map<String, String>,
        val bodyText: String
    )

    private fun readHttpRequest(input: BufferedInputStream): RawHttpRequest? {
        val headerBytes = ByteArrayOutputStream()
        var state = 0
        while (true) {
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
            if (state == 4 || headerBytes.size() > 65_536) break
        }
        val headerText = headerBytes.toString("UTF-8")
        val lines = headerText.split("\r\n").filter { it.isNotEmpty() }
        if (lines.isEmpty()) return null
        val parts = lines[0].split(' ')
        if (parts.size < 2) return null
        val method = parts[0].trim()
        val path = parts[1].trim()

        val headers = HashMap<String, String>()
        for (i in 1 until lines.size) {
            val idx = lines[i].indexOf(':')
            if (idx > 0) {
                headers[lines[i].substring(0, idx).trim().lowercase()] = lines[i].substring(idx + 1).trim()
            }
        }
        val contentLen = headers["content-length"]?.toIntOrNull()?.coerceIn(0, 16 * 1024 * 1024) ?: 0
        val bodyBuf = ByteArray(contentLen)
        var offset = 0
        while (offset < contentLen) {
            val read = input.read(bodyBuf, offset, contentLen - offset)
            if (read <= 0) break
            offset += read
        }
        val bodyText = String(bodyBuf, 0, offset, Charsets.UTF_8)
        return RawHttpRequest(method, path, headers, bodyText)
    }

    private fun writeJsonResponse(output: OutputStream, status: Int, body: String) {
        val bytes = body.toByteArray(Charsets.UTF_8)
        val statusText = when (status) {
            200 -> "OK"
            204 -> "No Content"
            400 -> "Bad Request"
            401 -> "Unauthorized"
            404 -> "Not Found"
            else -> "Bad Gateway"
        }
        val head = buildString {
            append("HTTP/1.1 $status $statusText\r\n")
            append("Content-Type: application/json; charset=utf-8\r\n")
            append("Content-Length: ${bytes.size}\r\n")
            append("Access-Control-Allow-Origin: *\r\n")
            append("Access-Control-Allow-Headers: Content-Type, Authorization, x-api-key, anthropic-version\r\n")
            append("Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n")
            append("Connection: close\r\n\r\n")
        }
        output.write(head.toByteArray(Charsets.UTF_8))
        if (bytes.isNotEmpty()) output.write(bytes)
        output.flush()
    }

    private fun writeSseHeaders(output: OutputStream) {
        val head = buildString {
            append("HTTP/1.1 200 OK\r\n")
            append("Content-Type: text/event-stream; charset=utf-8\r\n")
            append("Cache-Control: no-cache\r\n")
            append("Access-Control-Allow-Origin: *\r\n")
            append("Connection: close\r\n\r\n")
        }
        output.write(head.toByteArray(Charsets.UTF_8))
        output.flush()
    }

    private fun writeSseData(output: OutputStream, data: String) {
        output.write("data: $data\n\n".toByteArray(Charsets.UTF_8))
        output.flush()
    }
}
