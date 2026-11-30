package io.ebonyvinyl.ofm.mobile.engine

import io.ebonyvinyl.ofm.mobile.model.AppSettings
import io.ebonyvinyl.ofm.mobile.model.ChannelLane
import io.ebonyvinyl.ofm.mobile.model.ChatMessage
import io.ebonyvinyl.ofm.mobile.model.FallbackCombo
import io.ebonyvinyl.ofm.mobile.model.ModelEntry
import io.ebonyvinyl.ofm.mobile.model.ProbeStatus
import io.ebonyvinyl.ofm.mobile.model.ProviderConfig
import io.ebonyvinyl.ofm.mobile.model.StreamEvent
import io.ebonyvinyl.ofm.mobile.model.UpstreamException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import okhttp3.Call
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.InetSocketAddress
import java.net.Proxy
import java.net.URI
import java.util.concurrent.TimeUnit
import kotlin.coroutines.coroutineContext
import kotlin.coroutines.resume

class OfmTransportEngine(
    private val officialPromptRaw: String,
    private val officialToolsRaw: String
) {
    private val jsonMediaType = "application/json; charset=utf-8".toMediaType()
    private var cachedProxySpec: String = ""
    private var httpClient: OkHttpClient = buildClient("")
    private var kiloEtag: String? = null
    private var kiloCachedModels: List<ModelEntry>? = null

    data class ProbeResult(
        val status: ProbeStatus,
        val latencyMs: Long,
        val ttftMs: Long? = null,
        val detail: String? = null
    )

    @Synchronized
    private fun clientFor(proxyUrl: String): OkHttpClient {
        val spec = proxyUrl.trim()
        if (spec != cachedProxySpec) {
            cachedProxySpec = spec
            httpClient = buildClient(spec)
        }
        return httpClient
    }

    private fun buildClient(proxySpec: String): OkHttpClient {
        val builder = OkHttpClient.Builder()
            .connectTimeout(18, TimeUnit.SECONDS)
            .readTimeout(180, TimeUnit.SECONDS)
            .writeTimeout(30, TimeUnit.SECONDS)
            .followRedirects(true)

        if (proxySpec.isNotEmpty()) {
            runCatching {
                val uri = URI(if (proxySpec.contains("://")) proxySpec else "http://$proxySpec")
                val host = uri.host
                val port = if (uri.port > 0) uri.port else 8080
                if (!host.isNullOrBlank()) {
                    val type = if (uri.scheme?.startsWith("socks", ignoreCase = true) == true) {
                        Proxy.Type.SOCKS
                    } else {
                        Proxy.Type.HTTP
                    }
                    builder.proxy(Proxy(type, InetSocketAddress(host, port)))
                }
            }
        }
        return builder.build()
    }

    suspend fun fetchKiloModels(settings: AppSettings): List<ModelEntry> = withContext(Dispatchers.IO) {
        val base = settings.kiloBaseUrl.trim().trimEnd('/')
        val reqBuilder = Request.Builder()
            .url("$base/models")
            .header("accept", "application/json")
            .header("user-agent", "dsh-our-free-model")
            .header("http-referer", "https://kilo.ai/")
            .header("x-title", "Our Free Model")
        kiloEtag?.let { reqBuilder.header("if-none-match", it) }

        val call = clientFor(settings.proxyUrl).newCall(reqBuilder.build())
        executeCancellable(call).use { response ->
            if (response.code == 304 && kiloCachedModels != null) {
                return@withContext kiloCachedModels!!
            }
            val text = response.body?.string().orEmpty()
            if (!response.isSuccessful) {
                throw classifyHttpError(response.code, text, response.header("retry-after"))
            }
            val parsed = CatalogEngine.parseKiloListing(text)
            val etag = response.header("etag")
            if (!etag.isNullOrBlank()) {
                kiloEtag = etag
                kiloCachedModels = parsed
            }
            parsed
        }
    }

    suspend fun fetchOpenCodeModels(settings: AppSettings): List<ModelEntry> = withContext(Dispatchers.IO) {
        val base = settings.opencodeBaseUrl.trim().trimEnd('/')
        val session = OpenCodeWire.sessionForConversation("catalog:listing")
        val reqBuilder = Request.Builder().url("$base/inference/v1/models")
        for ((k, v) in OpenCodeWire.gatewayHeaders(session = session, accept = "application/json")) {
            reqBuilder.header(k, v)
        }
        val call = clientFor(settings.proxyUrl).newCall(reqBuilder.build())
        executeCancellable(call).use { response ->
            val text = response.body?.string().orEmpty()
            if (!response.isSuccessful) {
                throw classifyHttpError(response.code, text, response.header("retry-after"))
            }
            CatalogEngine.parseOpenCodeListing(text)
        }
    }

    suspend fun discoverAggregateModels(provider: ProviderConfig, settings: AppSettings): List<String> =
        withContext(Dispatchers.IO) {
            val base = provider.effectiveBaseUrl
            if (base.isBlank() || provider.apiKey.isBlank()) {
                throw UpstreamException("Base URL or API Key is missing", "client", 400)
            }
            val reqBuilder = Request.Builder()
                .url("$base/models")
                .header("accept", "application/json")
            if (provider.format == "anthropic-messages") {
                reqBuilder.header("x-api-key", provider.apiKey.trim())
                reqBuilder.header("anthropic-version", "2023-06-01")
            } else {
                reqBuilder.header("authorization", "Bearer ${provider.apiKey.trim()}")
            }
            val call = clientFor(settings.proxyUrl).newCall(reqBuilder.build())
            executeCancellable(call).use { response ->
                val text = response.body?.string().orEmpty()
                if (!response.isSuccessful) {
                    throw classifyHttpError(response.code, text, response.header("retry-after"))
                }
                val root = JSONObject(text)
                val arr = root.optJSONArray("data") ?: root.optJSONArray("models") ?: JSONArray()
                val ids = ArrayList<String>()
                for (i in 0 until arr.length()) {
                    val item = arr.optJSONObject(i)
                    val id = item?.optString("id", "")?.trim().orEmpty()
                    if (id.isNotEmpty()) ids.add(id)
                }
                ids.distinct()
            }
        }

    suspend fun probeModel(
        model: ModelEntry,
        providersById: Map<String, ProviderConfig>,
        settings: AppSettings
    ): ProbeResult = withContext(Dispatchers.IO) {
        val start = System.currentTimeMillis()
        var ttft: Long? = null
        var receivedAny = false
        try {
            val pingMessages = listOf(ChatMessage(role = "user", content = "ping"))
            streamModelSingle(
                model = model,
                conversationId = "probe:our-free-model:${model.id}",
                systemPrompt = "",
                messages = pingMessages,
                effort = "auto",
                maxTokensOverride = 16,
                providersById = providersById,
                settings = settings.copy(streamRecoveryEnabled = false, tokenSaverConcisePrompt = false)
            ) { event ->
                when (event) {
                    is StreamEvent.ContentDelta, is StreamEvent.ReasoningDelta -> {
                        if (ttft == null) ttft = System.currentTimeMillis() - start
                        receivedAny = true
                    }
                    else -> Unit
                }
            }
            val elapsed = System.currentTimeMillis() - start
            ProbeResult(
                status = if (receivedAny || ttft != null) ProbeStatus.AVAILABLE else ProbeStatus.AVAILABLE,
                latencyMs = elapsed,
                ttftMs = ttft ?: elapsed
            )
        } catch (ce: CancellationException) {
            throw ce
        } catch (ue: UpstreamException) {
            val elapsed = System.currentTimeMillis() - start
            val mapped = when (ue.code) {
                "region" -> ProbeStatus.REGION_BLOCKED
                "quota" -> ProbeStatus.THROTTLED
                "unavailable", "client" -> ProbeStatus.UNAVAILABLE
                else -> ProbeStatus.THROTTLED
            }
            ProbeResult(status = mapped, latencyMs = elapsed, detail = ue.message.take(180))
        } catch (e: Exception) {
            val elapsed = System.currentTimeMillis() - start
            ProbeResult(status = ProbeStatus.UNAVAILABLE, latencyMs = elapsed, detail = e.message?.take(180))
        }
    }

    /**
     * High-level entry point used by both the in-app Chat UI and the Local HTTP Gateway.
     * Supports Combo fallback chains, Stream Recovery, Token Saver, and Effort budgets.
     */
    suspend fun streamConversation(
        targetModel: ModelEntry,
        conversationId: String,
        systemPrompt: String,
        messages: List<ChatMessage>,
        effort: String,
        allModelsById: Map<String, ModelEntry>,
        combos: List<FallbackCombo>,
        providersById: Map<String, ProviderConfig>,
        settings: AppSettings,
        onChosenModel: (ModelEntry) -> Unit = {},
        onEvent: suspend (StreamEvent) -> Unit
    ) {
        if (targetModel.lane == ChannelLane.COMBO) {
            val comboName = targetModel.id.removePrefix("combo:").trim()
            val combo = combos.firstOrNull { it.name.trim().equals(comboName, ignoreCase = true) }
                ?: throw UpstreamException("Combo '$comboName' not found", "client", 404)
            val candidates = combo.modelIds.mapNotNull { allModelsById[it] }
            if (candidates.isEmpty()) {
                throw UpstreamException("Combo '$comboName' has no available models", "client", 400)
            }
            var lastError: Exception? = null
            for ((idx, candidate) in candidates.withIndex()) {
                var committedContent = false
                try {
                    onChosenModel(candidate)
                    streamWithOptionalRecovery(
                        model = candidate,
                        conversationId = conversationId,
                        systemPrompt = systemPrompt,
                        messages = messages,
                        effort = effort,
                        providersById = providersById,
                        settings = settings
                    ) { ev ->
                        if (ev is StreamEvent.ContentDelta && ev.text.isNotEmpty()) {
                            committedContent = true
                        }
                        onEvent(ev)
                    }
                    return
                } catch (ce: CancellationException) {
                    throw ce
                } catch (e: Exception) {
                    lastError = e
                    // Only advance to next link if no visible content was committed yet
                    if (committedContent || idx == candidates.lastIndex) {
                        throw e
                    }
                }
            }
            throw lastError ?: UpstreamException("All combo candidates failed", "server", 502)
        } else {
            onChosenModel(targetModel)
            streamWithOptionalRecovery(
                model = targetModel,
                conversationId = conversationId,
                systemPrompt = systemPrompt,
                messages = messages,
                effort = effort,
                providersById = providersById,
                settings = settings,
                onEvent = onEvent
            )
        }
    }

    private suspend fun streamWithOptionalRecovery(
        model: ModelEntry,
        conversationId: String,
        systemPrompt: String,
        messages: List<ChatMessage>,
        effort: String,
        providersById: Map<String, ProviderConfig>,
        settings: AppSettings,
        onEvent: suspend (StreamEvent) -> Unit
    ) {
        val collectedReasoning = StringBuilder()
        val collectedContent = StringBuilder()
        var totalIn = 0
        var totalOut = 0
        var totalReasoningTok = 0
        var cutError: Exception? = null

        try {
            streamModelSingle(
                model = model,
                conversationId = conversationId,
                systemPrompt = systemPrompt,
                messages = messages,
                effort = effort,
                maxTokensOverride = null,
                providersById = providersById,
                settings = settings
            ) { ev ->
                when (ev) {
                    is StreamEvent.ReasoningDelta -> {
                        collectedReasoning.append(ev.text)
                        onEvent(ev)
                    }
                    is StreamEvent.ContentDelta -> {
                        collectedContent.append(ev.text)
                        onEvent(ev)
                    }
                    is StreamEvent.Usage -> {
                        totalIn = ev.inputTokens
                        totalOut = ev.outputTokens
                        totalReasoningTok = ev.reasoningTokens
                        onEvent(ev)
                    }
                    is StreamEvent.ToolCallDelta -> onEvent(ev)
                    is StreamEvent.Completed -> Unit // hold until recovery check finishes
                }
            }
        } catch (ce: CancellationException) {
            throw ce
        } catch (e: Exception) {
            cutError = e
            if (!settings.streamRecoveryEnabled || collectedContent.isNotEmpty() || collectedReasoning.isBlank()) {
                throw e
            }
        }

        // Issue #12 bounded recovery: reasoning arrived, zero answer content
        val shouldRecover = settings.streamRecoveryEnabled &&
            collectedContent.isBlank() &&
            collectedReasoning.length >= 32

        if (!shouldRecover) {
            if (cutError != null) throw cutError
            onEvent(StreamEvent.Completed(finishReason = "stop", recovered = false))
            return
        }

        // Perform 1 bounded continuation turn using the reasoning checkpoint
        val checkpoint = collectedReasoning.toString().takeLast(32_000)
        val recoveryPrompt = "You already completed your internal analysis below, and the stream ended before your final response. Using your notes below, write the final direct answer for the user concisely and clearly (under 800 words). Do not repeat your thinking process.\n\n<thinking_checkpoint>\n$checkpoint\n</thinking_checkpoint>"
        val recoveryMessages = messages + ChatMessage(role = "user", content = recoveryPrompt)

        var recoveredContent = false
        streamModelSingle(
            model = model,
            conversationId = conversationId,
            systemPrompt = systemPrompt,
            messages = recoveryMessages,
            effort = if (model.canDisableThinking) "disabled" else "low",
            maxTokensOverride = minOf(8192, settings.maxOutputTokens),
            providersById = providersById,
            settings = settings.copy(streamRecoveryEnabled = false)
        ) { ev ->
            when (ev) {
                is StreamEvent.ContentDelta -> {
                    if (ev.text.isNotEmpty()) recoveredContent = true
                    onEvent(ev)
                }
                is StreamEvent.Usage -> {
                    onEvent(
                        StreamEvent.Usage(
                            inputTokens = totalIn + ev.inputTokens,
                            outputTokens = totalOut + ev.outputTokens,
                            reasoningTokens = totalReasoningTok + ev.reasoningTokens
                        )
                    )
                }
                else -> Unit
            }
        }

        if (!recoveredContent && cutError != null) throw cutError
        onEvent(StreamEvent.Completed(finishReason = "stop", recovered = recoveredContent))
    }

    private suspend fun streamModelSingle(
        model: ModelEntry,
        conversationId: String,
        systemPrompt: String,
        messages: List<ChatMessage>,
        effort: String,
        maxTokensOverride: Int?,
        providersById: Map<String, ProviderConfig>,
        settings: AppSettings,
        onEvent: suspend (StreamEvent) -> Unit
    ) = withContext(Dispatchers.IO) {
        val effectiveSystem = buildEffectiveSystemPrompt(systemPrompt, settings)
        val maxOut = (maxTokensOverride ?: settings.maxOutputTokens).coerceIn(16, model.maxOutput.coerceAtLeast(1024))

        when (model.lane) {
            ChannelLane.KILO_FREE -> {
                val body = buildOpenAiChatBody(
                    modelId = model.id,
                    systemPrompt = effectiveSystem,
                    messages = messages,
                    maxTokens = maxOut,
                    settings = settings
                )
                applyKiloEffort(body, model, effort)
                val base = settings.kiloBaseUrl.trim().trimEnd('/')
                val req = Request.Builder()
                    .url("$base/chat/completions")
                    .header("content-type", "application/json")
                    .header("accept", "text/event-stream")
                    .header("user-agent", "dsh-our-free-model")
                    .header("http-referer", "https://kilo.ai/")
                    .header("x-title", "Our Free Model")
                    .post(body.toString().toRequestBody(jsonMediaType))
                    .build()
                executeStreamingCall(req, settings, wire = "chat", renameTable = null, callerTools = emptySet(), onEvent = onEvent)
            }

            ChannelLane.OPENCODE_FREE -> {
                val base = settings.opencodeBaseUrl.trim().trimEnd('/')
                val session = OpenCodeWire.sessionForConversation(conversationId)
                val headers = OpenCodeWire.gatewayHeaders(session = session, accept = null)

                if (model.wire == "responses") {
                    val body = buildResponsesBody(model.id, effectiveSystem, messages, maxOut)
                    val reqBuilder = Request.Builder()
                        .url("$base${OpenCodeWire.endpointFor(model.id)}")
                        .post(body.toString().toRequestBody(jsonMediaType))
                    for ((k, v) in headers) reqBuilder.header(k, v)
                    executeStreamingCall(reqBuilder.build(), settings, wire = "responses", renameTable = null, callerTools = emptySet(), onEvent = onEvent)
                } else {
                    val body = buildOpenAiChatBody(
                        modelId = model.id,
                        systemPrompt = effectiveSystem,
                        messages = messages,
                        maxTokens = maxOut,
                        settings = settings
                    )
                    applyOpenAiEffort(body, model, effort)
                    val renames = OpenCodeWire.applyChatFingerprint(
                        body = body,
                        officialPromptRaw = officialPromptRaw,
                        officialToolsRaw = officialToolsRaw
                    )
                    val reqBuilder = Request.Builder()
                        .url("$base${OpenCodeWire.endpointFor(model.id)}")
                        .post(body.toString().toRequestBody(jsonMediaType))
                    for ((k, v) in headers) reqBuilder.header(k, v)
                    executeStreamingCall(reqBuilder.build(), settings, wire = "chat", renameTable = renames, callerTools = emptySet(), onEvent = onEvent)
                }
            }

            ChannelLane.AGGREGATE -> {
                val provider = providersById[model.providerId]
                    ?: throw UpstreamException("Provider '${model.providerId}' not configured", "client", 400)
                val rawModelId = model.id.removePrefix("${provider.id}/")
                val base = provider.effectiveBaseUrl
                if (provider.format == "anthropic-messages") {
                    val body = buildAnthropicMessagesBody(rawModelId, effectiveSystem, messages, maxOut)
                    val req = Request.Builder()
                        .url("$base/messages")
                        .header("content-type", "application/json")
                        .header("accept", "text/event-stream")
                        .header("x-api-key", provider.apiKey.trim())
                        .header("anthropic-version", "2023-06-01")
                        .post(body.toString().toRequestBody(jsonMediaType))
                        .build()
                    executeStreamingCall(req, settings, wire = "messages", renameTable = null, callerTools = emptySet(), onEvent = onEvent)
                } else {
                    val body = buildOpenAiChatBody(
                        modelId = rawModelId,
                        systemPrompt = effectiveSystem,
                        messages = messages,
                        maxTokens = maxOut,
                        settings = settings
                    )
                    applyOpenAiEffort(body, model, effort)
                    val req = Request.Builder()
                        .url("$base/chat/completions")
                        .header("content-type", "application/json")
                        .header("accept", "text/event-stream")
                        .header("authorization", "Bearer ${provider.apiKey.trim()}")
                        .post(body.toString().toRequestBody(jsonMediaType))
                        .build()
                    executeStreamingCall(req, settings, wire = "chat", renameTable = null, callerTools = emptySet(), onEvent = onEvent)
                }
            }

            ChannelLane.COMBO -> throw UpstreamException("Combo must be expanded via streamConversation", "client", 400)
        }
    }

    /**
     * Raw JSON passthrough for the Local HTTP Gateway (`/v1/chat/completions`) when external
     * apps send custom tool declarations!
     */
    suspend fun streamRawGatewayChatRequest(
        model: ModelEntry,
        rawRequestBody: JSONObject,
        providersById: Map<String, ProviderConfig>,
        settings: AppSettings,
        onEvent: suspend (StreamEvent) -> Unit
    ) = withContext(Dispatchers.IO) {
        val cloned = JSONObject(rawRequestBody.toString())
        cloned.put("stream", true)
        val callerTools = HashSet<String>()
        val toolsArr = cloned.optJSONArray("tools")
        if (toolsArr != null) {
            for (i in 0 until toolsArr.length()) {
                val n = toolsArr.optJSONObject(i)?.optJSONObject("function")?.optString("name", "")?.trim().orEmpty()
                if (n.isNotEmpty()) callerTools.add(n)
            }
        }

        when (model.lane) {
            ChannelLane.KILO_FREE -> {
                cloned.put("model", model.id)
                val base = settings.kiloBaseUrl.trim().trimEnd('/')
                val req = Request.Builder()
                    .url("$base/chat/completions")
                    .header("content-type", "application/json")
                    .header("accept", "text/event-stream")
                    .header("user-agent", "dsh-our-free-model")
                    .header("http-referer", "https://kilo.ai/")
                    .header("x-title", "Our Free Model")
                    .post(cloned.toString().toRequestBody(jsonMediaType))
                    .build()
                executeStreamingCall(req, settings, wire = "chat", renameTable = null, callerTools = callerTools, onEvent = onEvent)
            }

            ChannelLane.OPENCODE_FREE -> {
                cloned.put("model", model.id)
                val session = OpenCodeWire.sessionForConversation(cloned.optString("user", "gateway"))
                val headers = OpenCodeWire.gatewayHeaders(session = session, accept = null)
                val renames = OpenCodeWire.applyChatFingerprint(cloned, officialPromptRaw, officialToolsRaw)
                val base = settings.opencodeBaseUrl.trim().trimEnd('/')
                val reqBuilder = Request.Builder()
                    .url("$base${OpenCodeWire.endpointFor(model.id)}")
                    .post(cloned.toString().toRequestBody(jsonMediaType))
                for ((k, v) in headers) reqBuilder.header(k, v)
                executeStreamingCall(reqBuilder.build(), settings, wire = "chat", renameTable = renames, callerTools = callerTools, onEvent = onEvent)
            }

            ChannelLane.AGGREGATE -> {
                val provider = providersById[model.providerId]
                    ?: throw UpstreamException("Provider '${model.providerId}' not configured", "client", 400)
                val rawId = model.id.removePrefix("${provider.id}/")
                cloned.put("model", rawId)
                val req = Request.Builder()
                    .url("${provider.effectiveBaseUrl}/chat/completions")
                    .header("content-type", "application/json")
                    .header("accept", "text/event-stream")
                    .header("authorization", "Bearer ${provider.apiKey.trim()}")
                    .post(cloned.toString().toRequestBody(jsonMediaType))
                    .build()
                executeStreamingCall(req, settings, wire = "chat", renameTable = null, callerTools = callerTools, onEvent = onEvent)
            }

            ChannelLane.COMBO -> throw UpstreamException("Combo resolved before raw dispatch", "client", 400)
        }
    }

    private suspend fun executeStreamingCall(
        request: Request,
        settings: AppSettings,
        wire: String,
        renameTable: OpenCodeWire.ToolRenameTable?,
        callerTools: Set<String>,
        onEvent: suspend (StreamEvent) -> Unit
    ) {
        val call = clientFor(settings.proxyUrl).newCall(request)
        executeCancellable(call).use { response ->
            if (!response.isSuccessful) {
                val errText = response.body?.string().orEmpty()
                throw classifyHttpError(response.code, errText, response.header("retry-after"))
            }
            val body = response.body ?: throw UpstreamException("Empty upstream response body", "empty", response.code)
            val reader = BufferedReader(InputStreamReader(body.byteStream(), Charsets.UTF_8))

            reader.mark(8192)
            val headBuf = CharArray(4096)
            val headRead = reader.read(headBuf)
            if (headRead <= 0) {
                throw UpstreamException("Model stream returned no body", "empty", response.code)
            }
            val headText = String(headBuf, 0, headRead)
            reader.reset()

            if (sniffIsSse(headText)) {
                val dataBuffer = StringBuilder()
                var finishReason = "stop"
                while (true) {
                    coroutineContext.ensureActive()
                    val line = reader.readLine() ?: break
                    if (line.isEmpty()) {
                        if (dataBuffer.isNotEmpty()) {
                            val payload = dataBuffer.toString().trim()
                            dataBuffer.setLength(0)
                            if (payload == "[DONE]") break
                            val fr = handlePayloadFrame(payload, wire, renameTable, callerTools, onEvent)
                            if (fr != null) finishReason = fr
                        }
                        continue
                    }
                    if (line.startsWith(":")) continue // SSE keepalive comment (e.g. `: KILO PROCESSING`)
                    if (line.startsWith("data:")) {
                        val slice = line.substring(5).let { if (it.startsWith(" ")) it.substring(1) else it }
                        if (dataBuffer.isNotEmpty()) dataBuffer.append('\n')
                        dataBuffer.append(slice)
                    }
                }
                if (dataBuffer.isNotEmpty()) {
                    val payload = dataBuffer.toString().trim()
                    if (payload != "[DONE]") {
                        val fr = handlePayloadFrame(payload, wire, renameTable, callerTools, onEvent)
                        if (fr != null) finishReason = fr
                    }
                }
                onEvent(StreamEvent.Completed(finishReason = finishReason))
            } else {
                // Single non-SSE JSON document returned by gateway
                val fullText = reader.readText()
                val fr = handleSingleJsonDocument(fullText, wire, renameTable, callerTools, onEvent)
                onEvent(StreamEvent.Completed(finishReason = fr))
            }
        }
    }

    private suspend fun handlePayloadFrame(
        payload: String,
        wire: String,
        renameTable: OpenCodeWire.ToolRenameTable?,
        callerTools: Set<String>,
        onEvent: suspend (StreamEvent) -> Unit
    ): String? {
        val obj = runCatching { JSONObject(payload) }.getOrNull() ?: return null

        // Check mid-stream error frame
        if (obj.optString("type") == "error" || (obj.has("error") && !obj.isNull("error"))) {
            val errObj = obj.optJSONObject("error") ?: obj
            val msg = errObj.optString("message", payload.take(200))
            throw UpstreamException(msg, "server", 502)
        }

        if (wire == "messages") {
            return decodeAnthropicSseFrame(obj, onEvent)
        }
        if (wire == "responses") {
            return decodeResponsesSseFrame(obj, onEvent)
        }

        // OpenAI Chat Completions frame
        var finish: String? = null
        val choices = obj.optJSONArray("choices")
        if (choices != null && choices.length() > 0) {
            val choice = choices.optJSONObject(0)
            if (choice != null) {
                val fr = if (choice.isNull("finish_reason")) "" else choice.optString("finish_reason", "")
                if (fr.isNotEmpty()) finish = fr

                val delta = choice.optJSONObject("delta") ?: choice.optJSONObject("message")
                if (delta != null) {
                    val reasoning = nonNullString(delta, "reasoning_content")
                        ?: nonNullString(delta, "reasoning")
                    if (!reasoning.isNullOrEmpty()) {
                        onEvent(StreamEvent.ReasoningDelta(reasoning))
                    }
                    val content = nonNullString(delta, "content")
                    if (!content.isNullOrEmpty()) {
                        onEvent(StreamEvent.ContentDelta(content))
                    }
                    val toolCalls = delta.optJSONArray("tool_calls")
                    if (toolCalls != null) {
                        var normalizedIdx = 0
                        for (i in 0 until toolCalls.length()) {
                            val tc = toolCalls.optJSONObject(i) ?: continue
                            val fn = tc.optJSONObject("function")
                            val rawName = fn?.optString("name", "")?.takeIf { it.isNotEmpty() }
                            val restoredName = renameTable?.resolve(rawName) ?: rawName
                            if (renameTable != null && renameTable.isDecoy(restoredName, callerTools)) {
                                continue
                            }
                            onEvent(
                                StreamEvent.ToolCallDelta(
                                    index = tc.optInt("index", normalizedIdx),
                                    id = nonNullString(tc, "id"),
                                    name = restoredName,
                                    argumentsDelta = fn?.let { nonNullString(it, "arguments") }
                                )
                            )
                            normalizedIdx++
                        }
                    }
                }
            }
        }

        val usage = obj.optJSONObject("usage")
        if (usage != null) {
            val promptTok = usage.optInt("prompt_tokens", 0)
            val completionTok = usage.optInt("completion_tokens", 0)
            val reasoningTok = usage.optJSONObject("completion_tokens_details")
                ?.optInt("reasoning_tokens", 0) ?: 0
            if (promptTok > 0 || completionTok > 0) {
                onEvent(StreamEvent.Usage(promptTok, completionTok, reasoningTok))
            }
        }
        return finish
    }

    private suspend fun handleSingleJsonDocument(
        fullText: String,
        wire: String,
        renameTable: OpenCodeWire.ToolRenameTable?,
        callerTools: Set<String>,
        onEvent: suspend (StreamEvent) -> Unit
    ): String {
        val obj = runCatching { JSONObject(fullText) }.getOrElse {
            throw UpstreamException("Unexpected non-JSON response: ${fullText.take(180)}", "server", 502)
        }
        if (obj.has("error") && !obj.isNull("error")) {
            throw classifyHttpError(200, fullText, null)
        }
        return handlePayloadFrame(fullText, wire, renameTable, callerTools, onEvent) ?: "stop"
    }

    private suspend fun decodeAnthropicSseFrame(
        obj: JSONObject,
        onEvent: suspend (StreamEvent) -> Unit
    ): String? {
        when (obj.optString("type")) {
            "content_block_delta" -> {
                val delta = obj.optJSONObject("delta") ?: return null
                when (delta.optString("type")) {
                    "thinking_delta" -> {
                        val t = delta.optString("thinking", "")
                        if (t.isNotEmpty()) onEvent(StreamEvent.ReasoningDelta(t))
                    }
                    "text_delta" -> {
                        val t = delta.optString("text", "")
                        if (t.isNotEmpty()) onEvent(StreamEvent.ContentDelta(t))
                    }
                }
            }
            "message_delta" -> {
                val usage = obj.optJSONObject("usage")
                if (usage != null) {
                    onEvent(
                        StreamEvent.Usage(
                            inputTokens = usage.optInt("input_tokens", 0),
                            outputTokens = usage.optInt("output_tokens", 0),
                            reasoningTokens = 0
                        )
                    )
                }
                return obj.optJSONObject("delta")?.optString("stop_reason", "stop")
            }
        }
        return null
    }

    private suspend fun decodeResponsesSseFrame(
        obj: JSONObject,
        onEvent: suspend (StreamEvent) -> Unit
    ): String? {
        when (obj.optString("type")) {
            "response.output_text.delta" -> {
                val d = obj.optString("delta", "")
                if (d.isNotEmpty()) onEvent(StreamEvent.ContentDelta(d))
            }
            "response.reasoning_summary_text.delta", "response.reasoning_text.delta" -> {
                val d = obj.optString("delta", "")
                if (d.isNotEmpty()) onEvent(StreamEvent.ReasoningDelta(d))
            }
            "response.completed" -> {
                val resp = obj.optJSONObject("response")
                val usage = resp?.optJSONObject("usage")
                if (usage != null) {
                    val inTok = usage.optInt("input_tokens", 0)
                    val outTok = usage.optInt("output_tokens", 0)
                    val rTok = usage.optJSONObject("output_tokens_details")?.optInt("reasoning_tokens", 0) ?: 0
                    onEvent(StreamEvent.Usage(inTok, outTok, rTok))
                }
                return "stop"
            }
        }
        return null
    }

    private fun buildEffectiveSystemPrompt(userSystemPrompt: String, settings: AppSettings): String {
        val parts = ArrayList<String>()
        if (userSystemPrompt.isNotBlank()) parts.add(userSystemPrompt.trim())
        if (settings.tokenSaverEnabled && settings.tokenSaverConcisePrompt) {
            parts.add("Be direct, accurate, and concise. Avoid filler preambles or repetitive summaries unless asked.")
        }
        return parts.joinToString("\n\n")
    }

    private fun compactTextIfEnabled(text: String, settings: AppSettings): String {
        if (!settings.tokenSaverEnabled || text.length < 1200) return text
        return text
            .replace(Regex("[ \\t]+\\n"), "\n")
            .replace(Regex("\\n{4,}"), "\n\n\n")
    }

    private fun buildOpenAiChatBody(
        modelId: String,
        systemPrompt: String,
        messages: List<ChatMessage>,
        maxTokens: Int,
        settings: AppSettings
    ): JSONObject {
        val arr = JSONArray()
        if (systemPrompt.isNotBlank()) {
            arr.put(JSONObject().put("role", "system").put("content", systemPrompt))
        }
        for (m in messages) {
            if (m.content.isBlank() && m.role == "assistant") continue
            val content = if (m.role == "user") compactTextIfEnabled(m.content, settings) else m.content
            arr.put(JSONObject().put("role", m.role).put("content", content))
        }
        return JSONObject()
            .put("model", modelId)
            .put("messages", arr)
            .put("stream", true)
            .put("max_tokens", maxTokens)
    }

    private fun buildResponsesBody(
        modelId: String,
        systemPrompt: String,
        messages: List<ChatMessage>,
        maxTokens: Int
    ): JSONObject {
        val input = JSONArray()
        for (m in messages) {
            if (m.content.isBlank()) continue
            val contentType = if (m.role == "assistant") "output_text" else "input_text"
            input.put(
                JSONObject()
                    .put("type", "message")
                    .put("role", m.role)
                    .put("content", JSONArray().put(JSONObject().put("type", contentType).put("text", m.content)))
            )
        }
        val body = JSONObject()
            .put("model", modelId)
            .put("input", input)
            .put("stream", true)
            .put("store", false)
            .put("max_output_tokens", maxTokens)
        if (systemPrompt.isNotBlank()) body.put("instructions", systemPrompt)
        return body
    }

    private fun buildAnthropicMessagesBody(
        modelId: String,
        systemPrompt: String,
        messages: List<ChatMessage>,
        maxTokens: Int
    ): JSONObject {
        val arr = JSONArray()
        for (m in messages) {
            if (m.role == "system" || m.content.isBlank()) continue
            arr.put(JSONObject().put("role", m.role).put("content", m.content))
        }
        val body = JSONObject()
            .put("model", modelId)
            .put("messages", arr)
            .put("max_tokens", maxTokens)
            .put("stream", true)
        if (systemPrompt.isNotBlank()) body.put("system", systemPrompt)
        return body
    }

    private fun applyKiloEffort(body: JSONObject, model: ModelEntry, selectedEffort: String) {
        if (model.efforts.isEmpty() || selectedEffort == "auto") return
        if (selectedEffort == "disabled" && model.canDisableThinking) {
            body.put("reasoning", JSONObject().put("enabled", false))
        } else if (selectedEffort in model.efforts && selectedEffort != "disabled") {
            body.put("reasoning", JSONObject().put("effort", selectedEffort))
        }
    }

    private fun applyOpenAiEffort(body: JSONObject, model: ModelEntry, selectedEffort: String) {
        if (model.efforts.isEmpty() || selectedEffort == "auto") return
        if (selectedEffort == "disabled" && model.canDisableThinking) {
            body.put("reasoning_effort", "none")
        } else if (selectedEffort in model.efforts && selectedEffort != "disabled") {
            body.put("reasoning_effort", selectedEffort)
        }
    }

    companion object {
        fun sniffIsSse(headText: String): Boolean {
            val trimmed = headText.trimStart()
            return trimmed.startsWith("data:") ||
                trimmed.startsWith(":") ||
                trimmed.startsWith("event:") ||
                trimmed.startsWith("id:") ||
                trimmed.startsWith("retry:")
        }

        private fun nonNullString(obj: JSONObject, key: String): String? {
            if (!obj.has(key) || obj.isNull(key)) return null
            return obj.optString(key, "")
        }

        private fun classifyHttpError(status: Int, bodyText: String, retryHeader: String?): UpstreamException {
            val retryMs = retryHeader?.toLongOrNull()?.times(1000L)
            val parsed = runCatching { JSONObject(bodyText) }.getOrNull()
            val errObj = parsed?.optJSONObject("error")
            val errType = parsed?.optString("error_type")?.takeIf { it.isNotEmpty() }
                ?: errObj?.optString("type")?.takeIf { it.isNotEmpty() }
                ?: errObj?.optString("code")?.takeIf { it.isNotEmpty() }
                ?: ""
            val errMsg = errObj?.optString("message")?.takeIf { it.isNotEmpty() }
                ?: parsed?.optString("message")?.takeIf { it.isNotEmpty() }
                ?: bodyText.take(240).ifBlank { "HTTP $status" }

            val code = when {
                errType.contains("PAID_MODEL_AUTH_REQUIRED", ignoreCase = true) -> "client"
                errType.contains("Region", ignoreCase = true) || errMsg.contains("region", ignoreCase = true) -> "region"
                status == 429 || errType.contains("Limit", ignoreCase = true) || errType.contains("Quota", ignoreCase = true) -> "quota"
                status in setOf(400, 404, 422) -> "unavailable"
                status in setOf(401, 403) -> "auth"
                else -> "server"
            }
            return UpstreamException("[$status] $errMsg", code, status, retryMs)
        }

        private suspend fun executeCancellable(call: Call): Response =
            suspendCancellableCoroutine { cont ->
                cont.invokeOnCancellation { call.cancel() }
                try {
                    val response = call.execute()
                    if (cont.isActive) {
                        cont.resume(response)
                    } else {
                        response.close()
                    }
                } catch (e: Throwable) {
                    if (cont.isActive) {
                        cont.resumeWith(Result.failure(e))
                    }
                }
            }
    }
}
