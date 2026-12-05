package io.ebonyvinyl.ofm.mobile.gateway

import io.ebonyvinyl.ofm.mobile.engine.OfmTransportEngine
import io.ebonyvinyl.ofm.mobile.model.AppSettings
import io.ebonyvinyl.ofm.mobile.model.ChannelLane
import io.ebonyvinyl.ofm.mobile.model.ChatMessage
import io.ebonyvinyl.ofm.mobile.model.FallbackCombo
import io.ebonyvinyl.ofm.mobile.model.ModelEntry
import io.ebonyvinyl.ofm.mobile.model.OfmExtensionEntry
import io.ebonyvinyl.ofm.mobile.model.ProviderConfig
import io.ebonyvinyl.ofm.mobile.model.StreamEvent
import io.ebonyvinyl.ofm.mobile.model.UsageRecord
import io.ebonyvinyl.ofm.mobile.security.GatewayAuthThrottle
import io.ebonyvinyl.ofm.mobile.security.SecurityGuards
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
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
import java.util.concurrent.Semaphore
import java.util.concurrent.TimeUnit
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
        val providersById: Map<String, ProviderConfig>,
        val extensions: List<OfmExtensionEntry> = emptyList()
    )

    private val running = AtomicBoolean(false)
    private val clientPermits = Semaphore(MAX_CONCURRENT_CLIENTS, true)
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
        scope.cancel()
        activeLanPort = null
    }

    private suspend fun acceptLoop(serverSocket: ServerSocket, isLanPort: Boolean) {
        while (running.get() && !serverSocket.isClosed) {
            val client = runCatching { serverSocket.accept() }.getOrNull() ?: break
            scope.launch {
                val acquired = runCatching {
                    clientPermits.tryAcquire(2, TimeUnit.SECONDS)
                }.getOrDefault(false)
                if (!acquired) {
                    runCatching {
                        client.use { sock ->
                            sock.soTimeout = 3_000
                            writeJsonResponse(
                                sock.getOutputStream(),
                                503,
                                """{"error":{"message":"Gateway busy, try again shortly","type":"rate_limit_error"}}""",
                                corsOrigin = null
                            )
                        }
                    }
                    return@launch
                }
                try {
                    runCatching { handleClient(client, isLanPort) }
                } finally {
                    clientPermits.release()
                }
            }
        }
    }

    private fun handleClient(socket: Socket, isLanPort: Boolean) {
        socket.use { sock ->
            // Short timeout while reading the request headers (anti slow-loris); the long timeout
            // is only applied after a complete request has been received.
            sock.soTimeout = HEADER_READ_TIMEOUT_MS
            val input = BufferedInputStream(sock.getInputStream())
            val output = sock.getOutputStream()

            val parsed = when (val readRes = readHttpRequest(input)) {
                is HttpReadOutcome.Success -> readRes.request
                is HttpReadOutcome.PayloadTooLarge -> {
                    writeJsonResponse(
                        output,
                        413,
                        """{"error":{"message":"Request payload exceeds 4 MB limit","type":"invalid_request_error"}}""",
                        corsOrigin = null
                    )
                    return
                }
                is HttpReadOutcome.BadRequest -> {
                    writeJsonResponse(
                        output,
                        400,
                        """{"error":{"message":"Malformed HTTP request","type":"invalid_request_error"}}""",
                        corsOrigin = null
                    )
                    return
                }
                HttpReadOutcome.Closed -> return
            }

            sock.soTimeout = 160_000 // long read timeout only once a complete request arrived

            if (parsed.headers.containsKey("transfer-encoding")) {
                writeJsonResponse(
                    output,
                    501,
                    """{"error":{"message":"Chunked request bodies are not supported","type":"invalid_request_error"}}""",
                    corsOrigin = null
                )
                return
            }

            // DNS-Rebinding defense on loopback interface
            if (!isLanPort && !SecurityGuards.isAllowedLoopbackHostHeader(parsed.headers["host"])) {
                writeJsonResponse(
                    output,
                    403,
                    """{"error":{"message":"Forbidden Host header on loopback gateway","type":"security_error"}}""",
                    corsOrigin = null
                )
                return
            }

            val corsOrigin = SecurityGuards.allowedCorsOrigin(parsed.headers["origin"])

            if (parsed.method.equals("OPTIONS", ignoreCase = true)) {
                writeJsonResponse(output, 204, "", corsOrigin)
                return
            }

            val snap = stateProvider()
            val cleanPath = parsed.path.substringBefore('?')

            if (cleanPath == "/" || cleanPath == "/health") {
                val health = JSONObject()
                    .put("status", "ok")
                    .put("service", "our-free-model-android")
                    .put("version", "${io.ebonyvinyl.ofm.mobile.BuildConfig.VERSION_NAME}-mobile")
                writeJsonResponse(output, 200, health.toString(), corsOrigin)
                return
            }

            // Fail-closed authentication check (never bypasses when key is empty)
            val expectedKey = if (isLanPort) snap.settings.lanKey else snap.settings.gatewayKey
            val peerIp = sock.inetAddress?.hostAddress ?: "unknown"
            if (isAuthThrottled(peerIp, System.currentTimeMillis())) {
                writeJsonResponse(
                    output,
                    429,
                    """{"error":{"message":"Too many failed authentication attempts, retry in a minute","type":"rate_limit_error"}}""",
                    corsOrigin
                )
                return
            }
            if (expectedKey.isBlank() || !checkRequestAuth(parsed.headers, expectedKey)) {
                noteAuthFailure(peerIp, System.currentTimeMillis())
                val err = JSONObject().put(
                    "error",
                    JSONObject()
                        .put("message", "Invalid or missing API key for OFM Mobile Gateway")
                        .put("type", "authentication_error")
                )
                writeJsonResponse(output, 401, err.toString(), corsOrigin)
                return
            }

            clearAuthFailures(peerIp)
            recordTrace(parsed.method, cleanPath, isLanPort)

            when {
                parsed.method.equals("GET", true) && cleanPath == "/v1/ofm/trace" -> {
                    val arr = JSONArray()
                    for (entry in trace) arr.put(entry)
                    val body = JSONObject().put("object", "list").put("data", arr)
                    writeJsonResponse(output, 200, body.toString(), corsOrigin)
                }

                parsed.method.equals("GET", true) && (cleanPath == "/v1/models" || cleanPath == "/models") -> {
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
                    writeJsonResponse(output, 200, resp.toString(), corsOrigin)
                }

                parsed.method.equals("POST", true) && (cleanPath == "/v1/chat/completions" || cleanPath == "/chat/completions") -> {
                    handleOpenAiChatCompletions(parsed.bodyText, snap, output, corsOrigin)
                }

                parsed.method.equals("POST", true) && (cleanPath == "/v1/messages" || cleanPath == "/messages") -> {
                    handleAnthropicMessages(parsed.bodyText, snap, output, corsOrigin)
                }

                else -> {
                    val notFound = JSONObject().put(
                        "error",
                        JSONObject().put("message", "Unknown endpoint: ${parsed.method} $cleanPath")
                    )
                    writeJsonResponse(output, 404, notFound.toString(), corsOrigin)
                }
            }
        }
    }

    private fun handleOpenAiChatCompletions(
        bodyText: String,
        snap: GatewaySnapshot,
        output: OutputStream,
        corsOrigin: String?
    ) {
        val reqJson = runCatching { JSONObject(bodyText) }.getOrElse {
            writeJsonResponse(output, 400, """{"error":{"message":"Invalid JSON request body"}}""", corsOrigin)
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
                JSONObject().put("error", JSONObject().put("message", "Model '$requestedModelId' not found")).toString(),
                corsOrigin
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
                    writeSseHeaders(output, corsOrigin)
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
                        settings = snap.settings,
                        extensions = snap.extensions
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
                val safeErrMsg = sanitizeErrorMessage(e)
                onUsageRecorded(
                    UsageRecord(
                        modelId = target.id,
                        lane = target.lane.wireKey,
                        success = false,
                        durationMs = System.currentTimeMillis() - startedMs,
                        errorSummary = safeErrMsg.take(120)
                    )
                )
                if (!headersSent) {
                    val err = JSONObject().put("error", JSONObject().put("message", safeErrMsg))
                    writeJsonResponse(output, 502, err.toString(), corsOrigin)
                } else {
                    val errFrame = JSONObject().put("error", JSONObject().put("message", safeErrMsg))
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
                        settings = snap.settings,
                        extensions = snap.extensions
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
                writeJsonResponse(output, 200, resp.toString(), corsOrigin)
            } catch (e: Exception) {
                val safeErrMsg = sanitizeErrorMessage(e)
                val err = JSONObject().put("error", JSONObject().put("message", safeErrMsg))
                writeJsonResponse(output, 502, err.toString(), corsOrigin)
            }
        }
    }

    private fun handleAnthropicMessages(
        bodyText: String,
        snap: GatewaySnapshot,
        output: OutputStream,
        corsOrigin: String?
    ) {
        val reqJson = runCatching { JSONObject(bodyText) }.getOrElse {
            writeJsonResponse(output, 400, """{"type":"error","error":{"message":"Invalid JSON"}}""", corsOrigin)
            return
        }
        val requestedModelId = reqJson.optString("model", "").trim()
        val wantStream = reqJson.optBoolean("stream", false)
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
            writeJsonResponse(output, 404, """{"type":"error","error":{"message":"Model not found"}}""", corsOrigin)
            return
        }

        val msgId = "msg_${UUID.randomUUID().toString().replace("-", "").take(20)}"
        val effectiveModelName = requestedModelId.ifEmpty { target.id }
        val startedMs = System.currentTimeMillis()
        var ttftMs: Long? = null
        var inTok = 0
        var outTok = 0

        if (wantStream) {
            var headersSent = false
            fun ensureAnthropicStart() {
                if (!headersSent) {
                    headersSent = true
                    writeSseHeaders(output, corsOrigin)
                    val startPayload = JSONObject()
                        .put("type", "message_start")
                        .put(
                            "message",
                            JSONObject()
                                .put("id", msgId)
                                .put("type", "message")
                                .put("role", "assistant")
                                .put("model", effectiveModelName)
                                .put("content", JSONArray())
                                .put("stop_reason", JSONObject.NULL)
                                .put("usage", JSONObject().put("input_tokens", 0).put("output_tokens", 0))
                        )
                    writeAnthropicSseEvent(output, "message_start", startPayload.toString())
                    val blockStart = JSONObject()
                        .put("type", "content_block_start")
                        .put("index", 0)
                        .put("content_block", JSONObject().put("type", "text").put("text", ""))
                    writeAnthropicSseEvent(output, "content_block_start", blockStart.toString())
                }
            }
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
                        extensions = snap.extensions,
                        settings = snap.settings,
                        onEvent = { ev ->
                            when (ev) {
                                is StreamEvent.ContentDelta -> {
                                    ensureAnthropicStart()
                                    if (ttftMs == null) ttftMs = System.currentTimeMillis() - startedMs
                                    val delta = JSONObject()
                                        .put("type", "content_block_delta")
                                        .put("index", 0)
                                        .put("delta", JSONObject().put("type", "text_delta").put("text", ev.text))
                                    writeAnthropicSseEvent(output, "content_block_delta", delta.toString())
                                }
                                is StreamEvent.Usage -> {
                                    inTok = ev.inputTokens
                                    outTok = ev.outputTokens
                                }
                                else -> Unit
                            }
                        }
                    )
                }
                ensureAnthropicStart()
                writeAnthropicSseEvent(
                    output,
                    "content_block_stop",
                    JSONObject().put("type", "content_block_stop").put("index", 0).toString()
                )
                writeAnthropicSseEvent(
                    output,
                    "message_delta",
                    JSONObject()
                        .put("type", "message_delta")
                        .put("delta", JSONObject().put("stop_reason", "end_turn").put("stop_sequence", JSONObject.NULL))
                        .put("usage", JSONObject().put("output_tokens", outTok))
                        .toString()
                )
                writeAnthropicSseEvent(output, "message_stop", """{"type":"message_stop"}""")
                onUsageRecorded(
                    UsageRecord(
                        modelId = target.id,
                        lane = target.lane.wireKey,
                        success = true,
                        durationMs = System.currentTimeMillis() - startedMs,
                        ttftMs = ttftMs,
                        inputTokens = inTok,
                        outputTokens = outTok
                    )
                )
            } catch (e: Exception) {
                val safeErrMsg = sanitizeErrorMessage(e)
                if (!headersSent) {
                    val err = JSONObject()
                        .put("type", "error")
                        .put("error", JSONObject().put("type", "api_error").put("message", safeErrMsg))
                    writeJsonResponse(output, 502, err.toString(), corsOrigin)
                } else {
                    val err = JSONObject()
                        .put("type", "error")
                        .put("error", JSONObject().put("type", "api_error").put("message", safeErrMsg))
                    runCatching { writeAnthropicSseEvent(output, "error", err.toString()) }
                }
            }
        } else {
            val answer = StringBuilder()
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
                        extensions = snap.extensions,
                        settings = snap.settings,
                        onEvent = { ev ->
                            when (ev) {
                                is StreamEvent.ContentDelta -> {
                                    if (ttftMs == null) ttftMs = System.currentTimeMillis() - startedMs
                                    answer.append(ev.text)
                                }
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
                    .put("id", msgId)
                    .put("type", "message")
                    .put("role", "assistant")
                    .put("model", effectiveModelName)
                    .put("content", JSONArray().put(JSONObject().put("type", "text").put("text", answer.toString())))
                    .put("stop_reason", "end_turn")
                    .put("usage", JSONObject().put("input_tokens", inTok).put("output_tokens", outTok))
                onUsageRecorded(
                    UsageRecord(
                        modelId = target.id,
                        lane = target.lane.wireKey,
                        success = true,
                        durationMs = System.currentTimeMillis() - startedMs,
                        ttftMs = ttftMs,
                        inputTokens = inTok,
                        outputTokens = outTok
                    )
                )
                writeJsonResponse(output, 200, resp.toString(), corsOrigin)
            } catch (e: Exception) {
                val safeErrMsg = sanitizeErrorMessage(e)
                val err = JSONObject()
                    .put("type", "error")
                    .put("error", JSONObject().put("type", "api_error").put("message", safeErrMsg))
                writeJsonResponse(output, 502, err.toString(), corsOrigin)
            }
        }
    }

    private fun sanitizeErrorMessage(e: Exception): String {
        return (e.message ?: "Gateway upstream error")
            .replace("\r", " ")
            .replace("\n", " ")
            .take(240)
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

    // Failed-authentication throttle: 10 failures per 60 s window => 60 s block per peer.
    private val authThrottle = GatewayAuthThrottle()

    internal fun isAuthThrottled(ip: String, nowMs: Long): Boolean = authThrottle.isThrottled(ip, nowMs)

    internal fun noteAuthFailure(ip: String, nowMs: Long) = authThrottle.noteFailure(ip, nowMs)

    internal fun clearAuthFailures(ip: String) = authThrottle.clear(ip)

    // --- developer trace: last 200 authenticated requests (no bodies, no keys) ---
    private val trace = java.util.concurrent.ConcurrentLinkedDeque<JSONObject>()

    private fun recordTrace(method: String, path: String, lan: Boolean) {
        trace.addFirst(
            JSONObject()
                .put("t", System.currentTimeMillis())
                .put("method", method.take(16))
                .put("path", path.take(200))
                .put("lan", lan)
        )
        while (trace.size > MAX_TRACE_ENTRIES) trace.pollLast()
    }

    internal fun checkRequestAuth(headers: Map<String, String>, expectedKey: String): Boolean {
        if (expectedKey.isBlank()) return false
        val auth = headers["authorization"].orEmpty()
        if (auth.startsWith("Bearer ", ignoreCase = true)) {
            val token = auth.substring(7).trim()
            if (constantTimeEquals(token, expectedKey)) return true
        }
        val apiKey = headers["x-api-key"].orEmpty().trim()
        return constantTimeEquals(apiKey, expectedKey)
    }

    companion object {
        private const val MAX_CONCURRENT_CLIENTS = 16
        private const val HEADER_READ_TIMEOUT_MS = 10_000
        private const val MAX_TRACE_ENTRIES = 200
        private const val MAX_HEADER_BYTES = 32_768
        private const val MAX_BODY_BYTES = 4 * 1024 * 1024

        fun constantTimeEquals(a: String, b: String): Boolean {
            return SecurityGuards.constantTimeTokenEquals(a, b)
        }
    }

    private sealed interface HttpReadOutcome {
        data class Success(val request: RawHttpRequest) : HttpReadOutcome
        data object Closed : HttpReadOutcome
        data object BadRequest : HttpReadOutcome
        data object PayloadTooLarge : HttpReadOutcome
    }

    private data class RawHttpRequest(
        val method: String,
        val path: String,
        val headers: Map<String, String>,
        val bodyText: String
    )

    private fun readHttpRequest(input: BufferedInputStream): HttpReadOutcome {
        val headerBytes = ByteArrayOutputStream(1024)
        var state = 0
        while (true) {
            val b = input.read()
            if (b == -1) {
                return if (headerBytes.size() == 0) HttpReadOutcome.Closed else HttpReadOutcome.BadRequest
            }
            headerBytes.write(b)
            state = when {
                state == 0 && b == '\r'.code -> 1
                state == 1 && b == '\n'.code -> 2
                state == 2 && b == '\r'.code -> 3
                state == 3 && b == '\n'.code -> 4
                else -> if (b == '\r'.code) 1 else 0
            }
            if (state == 4) break
            if (headerBytes.size() > MAX_HEADER_BYTES) return HttpReadOutcome.BadRequest
        }
        val headerText = headerBytes.toString("UTF-8")
        val lines = headerText.split("\r\n").filter { it.isNotEmpty() }
        if (lines.isEmpty()) return HttpReadOutcome.BadRequest
        val parts = lines[0].split(' ')
        if (parts.size < 2) return HttpReadOutcome.BadRequest
        val method = parts[0].trim()
        val path = parts[1].trim()
        if (method.length > 16 || path.length > 2048 || !path.startsWith("/")) {
            return HttpReadOutcome.BadRequest
        }

        val headers = HashMap<String, String>()
        for (i in 1 until lines.size) {
            val idx = lines[i].indexOf(':')
            if (idx > 0) {
                headers[lines[i].substring(0, idx).trim().lowercase()] = lines[i].substring(idx + 1).trim()
            }
        }
        val rawContentLen = headers["content-length"]?.trim()
        val contentLen = if (rawContentLen.isNullOrEmpty()) {
            0L
        } else {
            rawContentLen.toLongOrNull() ?: return HttpReadOutcome.BadRequest
        }
        if (contentLen < 0L) return HttpReadOutcome.BadRequest
        if (contentLen > MAX_BODY_BYTES.toLong()) return HttpReadOutcome.PayloadTooLarge

        val targetLen = contentLen.toInt()
        if (targetLen == 0) {
            return HttpReadOutcome.Success(RawHttpRequest(method, path, headers, ""))
        }

        // Incremental 8 KB chunked read so an unfulfilled Content-Length header never pre-allocates MBs
        val bodyOut = ByteArrayOutputStream(minOf(targetLen, 16_384))
        val chunk = ByteArray(8_192)
        var remaining = targetLen
        while (remaining > 0) {
            val read = input.read(chunk, 0, minOf(chunk.size, remaining))
            if (read <= 0) break
            bodyOut.write(chunk, 0, read)
            remaining -= read
        }
        val bodyText = bodyOut.toString("UTF-8")
        return HttpReadOutcome.Success(RawHttpRequest(method, path, headers, bodyText))
    }

    private fun writeJsonResponse(
        output: OutputStream,
        status: Int,
        body: String,
        corsOrigin: String?
    ) {
        val bytes = body.toByteArray(Charsets.UTF_8)
        val statusText = when (status) {
            200 -> "OK"
            204 -> "No Content"
            400 -> "Bad Request"
            401 -> "Unauthorized"
            403 -> "Forbidden"
            404 -> "Not Found"
            413 -> "Payload Too Large"
            503 -> "Service Unavailable"
            else -> "Bad Gateway"
        }
        val head = buildString {
            append("HTTP/1.1 $status $statusText\r\n")
            append("Content-Type: application/json; charset=utf-8\r\n")
            append("Content-Length: ${bytes.size}\r\n")
            append("X-Content-Type-Options: nosniff\r\n")
            if (corsOrigin != null) {
                append("Access-Control-Allow-Origin: $corsOrigin\r\n")
                append("Vary: Origin\r\n")
                append("Access-Control-Allow-Headers: Content-Type, Authorization, x-api-key, anthropic-version\r\n")
                append("Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n")
            }
            append("Connection: close\r\n\r\n")
        }
        output.write(head.toByteArray(Charsets.UTF_8))
        if (bytes.isNotEmpty()) output.write(bytes)
        output.flush()
    }

    private fun writeSseHeaders(output: OutputStream, corsOrigin: String?) {
        val head = buildString {
            append("HTTP/1.1 200 OK\r\n")
            append("Content-Type: text/event-stream; charset=utf-8\r\n")
            append("Cache-Control: no-cache\r\n")
            append("X-Content-Type-Options: nosniff\r\n")
            if (corsOrigin != null) {
                append("Access-Control-Allow-Origin: $corsOrigin\r\n")
                append("Vary: Origin\r\n")
            }
            append("Connection: close\r\n\r\n")
        }
        output.write(head.toByteArray(Charsets.UTF_8))
        output.flush()
    }

    private fun writeSseData(output: OutputStream, data: String) {
        output.write("data: $data\n\n".toByteArray(Charsets.UTF_8))
        output.flush()
    }

    private fun writeAnthropicSseEvent(output: OutputStream, event: String, data: String) {
        output.write("event: $event\ndata: $data\n\n".toByteArray(Charsets.UTF_8))
        output.flush()
    }
}
