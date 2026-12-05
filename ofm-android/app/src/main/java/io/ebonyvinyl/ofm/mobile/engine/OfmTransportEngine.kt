package io.ebonyvinyl.ofm.mobile.engine

import io.ebonyvinyl.ofm.mobile.model.AppSettings
import io.ebonyvinyl.ofm.mobile.model.ChannelLane
import io.ebonyvinyl.ofm.mobile.model.ChatConversation
import io.ebonyvinyl.ofm.mobile.model.ChatMessage
import io.ebonyvinyl.ofm.mobile.model.FallbackCombo
import io.ebonyvinyl.ofm.mobile.model.ModelEntry
import io.ebonyvinyl.ofm.mobile.model.OfmExtensionEntry
import io.ebonyvinyl.ofm.mobile.model.ProbeStatus
import io.ebonyvinyl.ofm.mobile.model.ProviderConfig
import io.ebonyvinyl.ofm.mobile.model.StreamEvent
import io.ebonyvinyl.ofm.mobile.model.UpstreamException
import io.ebonyvinyl.ofm.mobile.security.SecurityGuards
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
import java.net.UnknownHostException
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit
import kotlin.coroutines.coroutineContext
import kotlin.coroutines.resume

class OfmTransportEngine(
    private val officialPromptRaw: String,
    private val officialToolsRaw: String
) {
    private val jsonMediaType = "application/json; charset=utf-8".toMediaType()
    // Written from the sync/IO dispatchers and read from UI-triggered calls.
    @Volatile
    private var cachedProxySpec: String = ""

    @Volatile
    private var httpClient: OkHttpClient = buildClient("")

    @Volatile
    private var kiloEtag: String? = null

    @Volatile
    private var kiloCachedModels: List<ModelEntry>? = null

    /**
     * Bounded circuit-breaker cooldown for OpenCode's anonymous egress quota (`429 FreeUsageLimitError`
     * or `403` IP gate), matching `freeLaneGate` in `dsh-our-free-model/src/adapter.js`.
     * While active, smart failover immediately routes through Kilo Free / Aggregate models
     * without stalling or extending the upstream IP block.
     */
    @Volatile
    var openCodeCooldownUntilMs: Long = 0L
        private set

    @Volatile
    var openCodeCooldownReason: String? = null
        private set

    /** Models confirmed retired / ended free period (`401 Free period ended`, `410`, `unavailable`). */
    private val retiredModelIds: MutableSet<String> = ConcurrentHashMap.newKeySet()

    /** Per-model short cooldowns when an individual Kilo/Aggregate model hits 429 or 503. */
    private val modelCooldownUntilMs = ConcurrentHashMap<String, Long>()

    data class ProbeResult(
        val status: ProbeStatus,
        val latencyMs: Long,
        val ttftMs: Long? = null,
        val detail: String? = null
    )

    fun isOpenCodeCoolingDown(nowMs: Long = System.currentTimeMillis()): Boolean {
        return openCodeCooldownUntilMs > nowMs
    }

    fun clearLaneCooldowns() {
        openCodeCooldownUntilMs = 0L
        openCodeCooldownReason = null
        modelCooldownUntilMs.clear()
        retiredModelIds.clear()
    }

    fun retiredModelsSnapshot(): Set<String> = HashSet(retiredModelIds)

    private fun recordModelOutcome(model: ModelEntry, error: Exception?) {
        val now = System.currentTimeMillis()
        if (error == null) {
            modelCooldownUntilMs.remove(model.id)
            if (model.lane == ChannelLane.OPENCODE_FREE) {
                openCodeCooldownUntilMs = 0L
                openCodeCooldownReason = null
            }
            return
        }
        if (error is UpstreamException) {
            if (error.code in setOf("retired", "unavailable")) {
                retiredModelIds.add(model.id)
                return
            }
            if (model.lane == ChannelLane.OPENCODE_FREE && error.code in setOf("quota", "lane_locked", "auth")) {
                val cooldown = (error.retryAfterMs ?: DEFAULT_OPENCODE_COOLDOWN_MS)
                    .coerceIn(60_000L, MAX_OPENCODE_COOLDOWN_MS)
                openCodeCooldownUntilMs = now + cooldown
                openCodeCooldownReason = error.message
                return
            }
            if (error.code in setOf("quota", "server")) {
                modelCooldownUntilMs[model.id] = now + 90_000L
            }
        }
    }

    fun httpClientFor(settings: AppSettings): OkHttpClient = clientFor(settings.proxyUrl)

    /** Human readable reason the configured proxy was rejected; `null` when the proxy is valid or unset. */
    var lastProxyError: String? = null
        private set

    @Synchronized
    private fun clientFor(proxyUrl: String): OkHttpClient {
        val spec = proxyUrl.trim()
        if (spec != cachedProxySpec) {
            cachedProxySpec = spec
            httpClient = buildClient(spec)
        }
        return httpClient
    }

    internal fun buildClient(proxySpec: String): OkHttpClient {
        val builder = OkHttpClient.Builder()
            .connectTimeout(16, TimeUnit.SECONDS)
            .readTimeout(150, TimeUnit.SECONDS)
            .writeTimeout(30, TimeUnit.SECONDS)
            // Redirects are followed by CrossHostRedirectGuard, which drops credential headers
            // (x-api-key, Api-Key, x-auth-key, X-Authorization, …) on any cross-host hop.
            // OkHttp's own follower only removes `Authorization`.
            .followRedirects(false)
            .followSslRedirects(false)
            .addInterceptor(CrossHostRedirectGuard())

        if (proxySpec.isNotEmpty()) {
            val parsed = runCatching { parseProxySpec(proxySpec) }
            val proxy = parsed.getOrNull()
            if (proxy == null) {
                // Fail closed: never silently ignore a configured proxy and send traffic direct.
                lastProxyError = parsed.exceptionOrNull()?.message ?: "Invalid proxy configuration"
                builder.proxy(Proxy(Proxy.Type.HTTP, InetSocketAddress("127.0.0.1", 1)))
            } else {
                lastProxyError = null
                builder.proxy(proxy)
            }
        } else {
            lastProxyError = null
        }
        return builder.build()
    }

    private fun requireSafeBaseUrl(rawUrl: String): String {
        return try {
            SecurityGuards.validateSafeHttpEndpoint(rawUrl, allowLocalCleartext = true)
        } catch (e: IllegalArgumentException) {
            throw UpstreamException(e.message ?: "Invalid endpoint URL", "client", 400)
        }
    }

    private fun kiloCandidateBases(settings: AppSettings): List<String> {
        val rawPrimary = settings.kiloBaseUrl.trim().trimEnd('/').ifEmpty { DEFAULT_KILO_BASE }
        val primary = requireSafeBaseUrl(rawPrimary)
        return if (primary == DEFAULT_KILO_BASE) {
            listOf(DEFAULT_KILO_BASE, FALLBACK_KILO_BASE)
        } else {
            listOf(primary)
        }
    }

    suspend fun fetchKiloModels(settings: AppSettings): List<ModelEntry> = withContext(Dispatchers.IO) {
        var lastError: Exception? = null
        for (base in kiloCandidateBases(settings)) {
            try {
                val reqBuilder = Request.Builder()
                    .url("$base/models")
                    .header("accept", "application/json")
                    .header("user-agent", "dsh-our-free-model")
                    .header("http-referer", "https://kilo.ai/")
                    .header("x-title", "Our Free Model")
                kiloEtag?.let { reqBuilder.header("if-none-match", it) }

                val call = clientFor(settings.proxyUrl).newCall(reqBuilder.build())
                return@withContext executeCancellable(call).use { response ->
                    if (response.code == 304 && kiloCachedModels != null) {
                        return@use kiloCachedModels!!
                    }
                    val text = response.body?.string().orEmpty()
                    if (!response.isSuccessful) {
                        throw classifyHttpError(response.code, text, response.header("retry-after"), isKilo = true)
                    }
                    val parsed = CatalogEngine.parseKiloListing(text)
                    val etag = response.header("etag")
                    if (!etag.isNullOrBlank()) {
                        kiloEtag = etag
                        kiloCachedModels = parsed
                    }
                    parsed
                }
            } catch (ce: CancellationException) {
                throw ce
            } catch (e: Exception) {
                lastError = e
            }
        }
        throw lastError ?: UpstreamException("Failed to fetch Kilo models", "transport", null)
    }

    suspend fun fetchOpenCodeModels(settings: AppSettings): List<ModelEntry> = withContext(Dispatchers.IO) {
        val base = requireSafeBaseUrl(settings.opencodeBaseUrl)
        val session = OpenCodeWire.sessionForConversation("catalog:listing")
        val reqBuilder = Request.Builder().url("$base/inference/v1/models")
        for ((k, v) in OpenCodeWire.gatewayHeaders(session = session, accept = "application/json")) {
            reqBuilder.header(k, v)
        }
        val call = clientFor(settings.proxyUrl).newCall(reqBuilder.build())
        executeCancellable(call).use { response ->
            val text = response.body?.string().orEmpty()
            if (!response.isSuccessful) {
                throw classifyHttpError(response.code, text, response.header("retry-after"), isKilo = false)
            }
            CatalogEngine.parseOpenCodeListing(text)
        }
    }

    suspend fun fetchExtensionsRegistry(settings: AppSettings): String = withContext(Dispatchers.IO) {
        var lastErr: Exception? = null
        for (url in ExtensionEngine.REGISTRY_URLS) {
            try {
                val req = Request.Builder()
                    .url(url)
                    .header("accept", "application/json")
                    .header("user-agent", "dsh-our-free-model")
                    .build()
                val call = clientFor(settings.proxyUrl).newCall(req)
                return@withContext executeCancellable(call).use { resp ->
                    val text = resp.body?.string().orEmpty()
                    if (!resp.isSuccessful || text.isBlank()) {
                        throw UpstreamException("HTTP ${resp.code}", "server", resp.code)
                    }
                    text
                }
            } catch (ce: CancellationException) {
                throw ce
            } catch (e: Exception) {
                lastErr = e
            }
        }
        throw lastErr ?: UpstreamException("Could not sync extensions registry", "transport", null)
    }

    suspend fun discoverAggregateModels(provider: ProviderConfig, settings: AppSettings): List<String> =
        withContext(Dispatchers.IO) {
            val rawBase = provider.effectiveBaseUrl
            if (rawBase.isBlank()) {
                throw UpstreamException("Base URL is missing", "client", 400)
            }
            val base = requireSafeBaseUrl(rawBase)
            val isLocal = runCatching {
                val host = URI(base).host.orEmpty()
                SecurityGuards.isLoopbackOrPrivateLanHost(host)
            }.getOrDefault(false)
            if (!isLocal && provider.apiKey.isBlank()) {
                throw UpstreamException("API Key is missing", "client", 400)
            }
            val reqBuilder = Request.Builder()
                .url("$base/models")
                .header("accept", "application/json")
            if (provider.format == "anthropic-messages") {
                if (provider.apiKey.isNotBlank()) reqBuilder.header("x-api-key", provider.apiKey.trim())
                reqBuilder.header("anthropic-version", "2023-06-01")
            } else if (provider.apiKey.isNotBlank()) {
                reqBuilder.header("authorization", "Bearer ${provider.apiKey.trim()}")
            }
            val call = clientFor(settings.proxyUrl).newCall(reqBuilder.build())
            executeCancellable(call).use { response ->
                val text = response.body?.string().orEmpty()
                if (!response.isSuccessful) {
                    throw classifyHttpError(response.code, text, response.header("retry-after"), isKilo = false)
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
        settings: AppSettings,
        extensions: List<OfmExtensionEntry> = emptyList()
    ): ProbeResult = withContext(Dispatchers.IO) {
        val isAr = settings.language == "ar"
        if (model.lane == ChannelLane.OPENCODE_FREE && isOpenCodeCoolingDown()) {
            return@withContext ProbeResult(
                status = ProbeStatus.THROTTLED,
                latencyMs = 0L,
                detail = if (isAr) {
                    "مسار OpenCode في فترة تهدئة مؤقتة (429) — استخدم نماذج Kilo المجانية الآن أو صفّر التهدئة من الإعدادات."
                } else {
                    "OpenCode lane is in 429 quota cooldown — Kilo Free models remain active."
                }
            )
        }

        val start = System.currentTimeMillis()
        var ttft: Long? = null
        try {
            val pingMessages = listOf(ChatMessage(role = "user", content = "ping"))
            streamModelSingle(
                model = model,
                conversationId = "probe:our-free-model:${model.id}",
                systemPrompt = "",
                messages = pingMessages,
                effort = if (model.canDisableThinking && "disabled" in model.efforts) "disabled" else "low",
                maxTokensOverride = 16,
                providersById = providersById,
                extensions = extensions,
                settings = settings.copy(streamRecoveryEnabled = false, tokenSaverConcisePrompt = false)
            ) { event ->
                when (event) {
                    is StreamEvent.ContentDelta, is StreamEvent.ReasoningDelta -> {
                        if (ttft == null) ttft = System.currentTimeMillis() - start
                    }
                    else -> Unit
                }
            }
            recordModelOutcome(model, null)
            val elapsed = System.currentTimeMillis() - start
            ProbeResult(
                status = ProbeStatus.AVAILABLE,
                latencyMs = elapsed,
                ttftMs = ttft ?: elapsed
            )
        } catch (ce: CancellationException) {
            throw ce
        } catch (ue: UpstreamException) {
            recordModelOutcome(model, ue)
            val elapsed = System.currentTimeMillis() - start
            val mapped = when (ue.code) {
                "region" -> ProbeStatus.REGION_BLOCKED
                "quota", "lane_locked" -> ProbeStatus.THROTTLED
                "retired", "unavailable", "client", "auth" -> ProbeStatus.UNAVAILABLE
                else -> ProbeStatus.THROTTLED
            }
            ProbeResult(
                status = mapped,
                latencyMs = elapsed,
                detail = humanizeUpstreamError(ue, isAr).take(220)
            )
        } catch (e: Exception) {
            val elapsed = System.currentTimeMillis() - start
            ProbeResult(
                status = ProbeStatus.UNAVAILABLE,
                latencyMs = elapsed,
                detail = humanizeGenericException(e, isAr).take(220)
            )
        }
    }

    /**
     * Builds an ordered list of concrete candidate models for a turn.
     * - Expands `COMBO` entries first.
     * - When `settings.autoFailoverEnabled` is true (default), appends healthy cross-lane
     *   free fallbacks (prioritizing Kilo Free routers & models when OpenCode hits 429,
     *   skipping retired models and cooling lanes) so the user's conversation continues
     *   seamlessly instead of breaking after 1-2 replies.
     */
    fun buildSmartCandidateChain(
        targetModel: ModelEntry,
        allModelsById: Map<String, ModelEntry>,
        combos: List<FallbackCombo>,
        settings: AppSettings,
        requiresVision: Boolean = false
    ): List<ModelEntry> {
        val now = System.currentTimeMillis()
        val ocCooling = isOpenCodeCoolingDown(now)
        val primaryList = ArrayList<ModelEntry>()
        val seenIds = HashSet<String>()

        fun addCandidate(m: ModelEntry?, allowCoolingPrimary: Boolean = false, enforceVision: Boolean = false) {
            if (m == null || m.lane == ChannelLane.COMBO) return
            if (m.id in retiredModelIds) return
            if (enforceVision && !m.vision) return
            if (!allowCoolingPrimary) {
                if (m.lane == ChannelLane.OPENCODE_FREE && ocCooling) return
                val modelCool = modelCooldownUntilMs[m.id] ?: 0L
                if (modelCool > now) return
            }
            if (seenIds.add(m.id)) primaryList.add(m)
        }

        if (targetModel.lane == ChannelLane.COMBO) {
            val comboName = targetModel.id.removePrefix("combo:").trim()
            val combo = combos.firstOrNull { it.name.trim().equals(comboName, ignoreCase = true) }
            combo?.modelIds?.forEach { id ->
                addCandidate(allModelsById[id], allowCoolingPrimary = false, enforceVision = requiresVision)
            }
        } else {
            val skipKnownLockedOpenCode = settings.autoFailoverEnabled &&
                targetModel.lane == ChannelLane.OPENCODE_FREE &&
                ocCooling
            val skipNonVisionWhenAuto = settings.autoFailoverEnabled && requiresVision && !targetModel.vision
            if (!skipKnownLockedOpenCode && !skipNonVisionWhenAuto) {
                addCandidate(targetModel, allowCoolingPrimary = !settings.autoFailoverEnabled)
            }
        }

        if (settings.autoFailoverEnabled) {
            // 1. Top resilient Kilo auto-routers first
            addCandidate(allModelsById["kilo-auto/free"], enforceVision = requiresVision)
            addCandidate(allModelsById["openrouter/free"], enforceVision = requiresVision)

            // 2. Remaining healthy Kilo Free models (prefer non-throttled)
            allModelsById.values
                .filter { it.lane == ChannelLane.KILO_FREE && it.probeStatus != ProbeStatus.UNAVAILABLE }
                .sortedBy { if (it.probeStatus == ProbeStatus.AVAILABLE) 0 else 1 }
                .forEach { addCandidate(it, enforceVision = requiresVision) }

            // 3. Enabled user Aggregate & Extension models
            allModelsById.values
                .filter { it.lane == ChannelLane.AGGREGATE || it.lane == ChannelLane.EXTENSION }
                .forEach { addCandidate(it, enforceVision = requiresVision) }

            // 4. Healthy OpenCode Free models (when OpenCode lane is not cooling)
            allModelsById.values
                .filter { it.lane == ChannelLane.OPENCODE_FREE && it.probeStatus != ProbeStatus.UNAVAILABLE }
                .forEach { addCandidate(it, enforceVision = requiresVision) }
        }

        // Last-resort safety: if every candidate was filtered out, try the explicit target anyway
        if (primaryList.isEmpty() && targetModel.lane != ChannelLane.COMBO) {
            primaryList.add(targetModel)
        } else if (primaryList.isEmpty()) {
            allModelsById.values.firstOrNull { it.lane != ChannelLane.COMBO }?.let { primaryList.add(it) }
        }

        return primaryList.take(MAX_FAILOVER_CANDIDATES)
    }

    /**
     * High-level entry point used by both the in-app Chat UI and the Local HTTP Gateway.
     * Supports Combo chains, Smart Cross-Lane Auto-Failover, Multimodal Attachments,
     * OFM Extensions (`web-search`, `history-recall`, `system-prompt`, `output-cleaner`, etc.),
     * Stream Recovery, Token Saver, and Effort budgets.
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
        extensions: List<OfmExtensionEntry> = emptyList(),
        allConversations: List<ChatConversation> = emptyList(),
        forceWebSearch: Boolean = false,
        settings: AppSettings,
        onChosenModel: (ModelEntry) -> Unit = {},
        onEvent: suspend (StreamEvent) -> Unit
    ) {
        val requiresVision = messages.any { m -> m.attachments.any { it.kind == "image" && it.base64Data.isNotBlank() } }
        val candidates = buildSmartCandidateChain(
            targetModel = targetModel,
            allModelsById = allModelsById,
            combos = combos,
            settings = settings,
            requiresVision = requiresVision
        )
        if (candidates.isEmpty()) {
            throw UpstreamException("No available models in catalog", "unavailable", 404)
        }

        // Run OFM Enhancement hooks (`output-cleaner`, `context-compression`, `context-folding`, `web-search`, `history-recall`)
        val preparedMessages = withContext(Dispatchers.IO) {
            val cleaned = ExtensionEngine.preprocessConversationHistory(messages, extensions)
            val lastIdx = cleaned.indexOfLast { it.role == "user" }
            if (lastIdx >= 0) {
                val u = cleaned[lastIdx]
                val augmentedText = ExtensionEngine.augmentLatestUserTurn(
                    rawUserText = u.content,
                    forceWebSearch = forceWebSearch,
                    currentConvId = conversationId,
                    allConversations = allConversations,
                    extensions = extensions,
                    httpClient = clientFor(settings.proxyUrl)
                )
                cleaned.toMutableList().apply {
                    set(lastIdx, u.copy(content = augmentedText))
                }
            } else {
                cleaned
            }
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
                    messages = preparedMessages,
                    effort = sanitizeEffortForModel(effort, candidate),
                    providersById = providersById,
                    extensions = extensions,
                    settings = settings
                ) { ev ->
                    if (ev is StreamEvent.ContentDelta && ev.text.isNotEmpty()) {
                        committedContent = true
                    }
                    onEvent(ev)
                }
                recordModelOutcome(candidate, null)
                return
            } catch (ce: CancellationException) {
                throw ce
            } catch (e: Exception) {
                recordModelOutcome(candidate, e)
                lastError = e
                val deterministicRequestError = e is UpstreamException && e.code == "deterministic_client"
                if (committedContent || deterministicRequestError || idx == candidates.lastIndex) {
                    throw translateForUi(e, settings.language == "ar")
                }
            }
        }
        val finalErr = lastError ?: UpstreamException("All model candidates failed", "server", 502)
        throw translateForUi(finalErr, settings.language == "ar")
    }

    private fun translateForUi(error: Exception, isAr: Boolean): Exception {
        return when (error) {
            is UpstreamException -> UpstreamException(
                message = humanizeUpstreamError(error, isAr),
                code = error.code,
                status = error.status,
                retryAfterMs = error.retryAfterMs
            )
            else -> UpstreamException(
                message = humanizeGenericException(error, isAr),
                code = "transport",
                status = null
            )
        }
    }

    private fun sanitizeEffortForModel(requestedEffort: String, model: ModelEntry): String {
        if (requestedEffort == "auto" || requestedEffort.isBlank()) return "auto"
        if (model.efforts.isEmpty()) return "auto"
        return if (requestedEffort in model.efforts) requestedEffort else "auto"
    }

    private suspend fun streamWithOptionalRecovery(
        model: ModelEntry,
        conversationId: String,
        systemPrompt: String,
        messages: List<ChatMessage>,
        effort: String,
        providersById: Map<String, ProviderConfig>,
        extensions: List<OfmExtensionEntry> = emptyList(),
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
                extensions = extensions,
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
                    is StreamEvent.Completed -> Unit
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

        val checkpoint = collectedReasoning.toString().takeLast(32_000)
        val recoveryPrompt = "You already completed your internal analysis below, and the stream ended before your final response. Using your notes below, write the final direct answer for the user concisely and clearly (under 800 words). Do not call tools and do not repeat your thinking process.\n\n<thinking_checkpoint>\n$checkpoint\n</thinking_checkpoint>"
        val recoveryMessages = messages + ChatMessage(role = "user", content = recoveryPrompt)

        var recoveredContent = false
        streamModelSingle(
            model = model,
            conversationId = conversationId,
            systemPrompt = systemPrompt,
            messages = recoveryMessages,
            effort = if (model.canDisableThinking && "disabled" in model.efforts) "disabled" else "low",
            maxTokensOverride = minOf(8192, settings.maxOutputTokens),
            providersById = providersById,
            extensions = extensions,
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
        extensions: List<OfmExtensionEntry> = emptyList(),
        settings: AppSettings,
        onEvent: suspend (StreamEvent) -> Unit
    ) = withContext(Dispatchers.IO) {
        val effectiveSystem = buildEffectiveSystemPrompt(systemPrompt, settings)
        val cleanMessages = sanitizeChatHistory(messages)
        val maxOut = (maxTokensOverride ?: settings.maxOutputTokens).coerceIn(16, model.maxOutput.coerceAtLeast(1024))

        when (model.lane) {
            ChannelLane.KILO_FREE -> {
                val body = buildOpenAiChatBody(
                    modelId = model.id,
                    systemPrompt = effectiveSystem,
                    messages = cleanMessages,
                    maxTokens = maxOut,
                    settings = settings
                )
                applyKiloEffort(body, model, effort)
                ExtensionEngine.applyBodyEnhancements(body, "chat", extensions)
                val payloadBytes = body.toString().toRequestBody(jsonMediaType)

                var lastErr: Exception? = null
                val bases = kiloCandidateBases(settings)
                for ((idx, base) in bases.withIndex()) {
                    var emittedAny = false
                    try {
                        val req = Request.Builder()
                            .url("$base/chat/completions")
                            .header("content-type", "application/json")
                            .header("accept", "text/event-stream")
                            .header("user-agent", "dsh-our-free-model")
                            .header("http-referer", "https://kilo.ai/")
                            .header("x-title", "Our Free Model")
                            .post(payloadBytes)
                            .build()
                        executeStreamingCall(
                            request = req,
                            settings = settings,
                            wire = "chat",
                            isKilo = true,
                            renameTable = null,
                            callerTools = emptySet()
                        ) { ev ->
                            if (ev is StreamEvent.ContentDelta || ev is StreamEvent.ReasoningDelta) {
                                emittedAny = true
                            }
                            onEvent(ev)
                        }
                        return@withContext
                    } catch (ce: CancellationException) {
                        throw ce
                    } catch (e: Exception) {
                        lastErr = e
                        val canTryAltHost = !emittedAny && idx < bases.lastIndex &&
                            (e !is UpstreamException || e.code in setOf("server", "transport"))
                        if (!canTryAltHost) throw e
                    }
                }
                throw lastErr ?: UpstreamException("Kilo request failed", "transport", null)
            }

            ChannelLane.OPENCODE_FREE -> {
                val base = requireSafeBaseUrl(settings.opencodeBaseUrl)
                val session = OpenCodeWire.sessionForConversation(conversationId)

                when (model.wire) {
                    "responses" -> {
                        val headers = OpenCodeWire.gatewayHeaders(session = session, accept = null)
                        val body = buildResponsesBody(model.id, effectiveSystem, cleanMessages, maxOut)
                        ExtensionEngine.applyBodyEnhancements(body, "responses", extensions)
                        OpenCodeWire.applyResponsesFingerprint(body, officialPromptRaw, officialToolsRaw)
                        val reqBuilder = Request.Builder()
                            .url("$base${OpenCodeWire.endpointFor(model.id)}")
                            .post(body.toString().toRequestBody(jsonMediaType))
                        for ((k, v) in headers) reqBuilder.header(k, v)
                        executeStreamingCall(
                            request = reqBuilder.build(),
                            settings = settings,
                            wire = "responses",
                            isKilo = false,
                            renameTable = null,
                            callerTools = emptySet(),
                            onEvent = onEvent
                        )
                    }

                    "messages" -> {
                        val headers = OpenCodeWire.gatewayHeaders(session = session, accept = null, anthropic = true)
                        val body = buildAnthropicMessagesBody(model.id, effectiveSystem, cleanMessages, maxOut)
                        ExtensionEngine.applyBodyEnhancements(body, "messages", extensions)
                        OpenCodeWire.applyMessagesFingerprint(body, officialPromptRaw, officialToolsRaw)
                        val reqBuilder = Request.Builder()
                            .url("$base${OpenCodeWire.endpointFor(model.id)}")
                            .post(body.toString().toRequestBody(jsonMediaType))
                        for ((k, v) in headers) reqBuilder.header(k, v)
                        executeStreamingCall(
                            request = reqBuilder.build(),
                            settings = settings,
                            wire = "messages",
                            isKilo = false,
                            renameTable = null,
                            callerTools = emptySet(),
                            onEvent = onEvent
                        )
                    }

                    else -> {
                        val headers = OpenCodeWire.gatewayHeaders(session = session, accept = null)
                        val body = buildOpenAiChatBody(
                            modelId = model.id,
                            systemPrompt = effectiveSystem,
                            messages = cleanMessages,
                            maxTokens = if (maxTokensOverride != null) maxOut else null,
                            settings = settings
                        )
                        applyOpenCodeChatEffort(body, model, effort)
                        ExtensionEngine.applyBodyEnhancements(body, "chat", extensions)
                        val renames = OpenCodeWire.applyChatFingerprint(
                            body = body,
                            officialPromptRaw = officialPromptRaw,
                            officialToolsRaw = officialToolsRaw
                        )
                        val serialized = OpenCodeWire.serializeV2ChatBody(body)
                        val reqBuilder = Request.Builder()
                            .url("$base${OpenCodeWire.endpointFor(model.id)}")
                            .post(serialized.toRequestBody(jsonMediaType))
                        for ((k, v) in headers) reqBuilder.header(k, v)
                        executeStreamingCall(
                            request = reqBuilder.build(),
                            settings = settings,
                            wire = "chat",
                            isKilo = false,
                            renameTable = renames,
                            callerTools = emptySet(),
                            onEvent = onEvent
                        )
                    }
                }
            }

            ChannelLane.AGGREGATE -> {
                val provider = providersById[model.providerId]
                    ?: throw UpstreamException("Provider '${model.providerId}' not configured", "client", 400)
                val rawModelId = model.id.removePrefix("${provider.id}/")
                val base = requireSafeBaseUrl(provider.effectiveBaseUrl)
                if (provider.format == "anthropic-messages") {
                    val body = buildAnthropicMessagesBody(rawModelId, effectiveSystem, cleanMessages, maxOut)
                    ExtensionEngine.applyBodyEnhancements(body, "messages", extensions)
                    val rb = Request.Builder()
                        .url("$base/messages")
                        .header("content-type", "application/json")
                        .header("accept", "text/event-stream")
                        .header("anthropic-version", "2023-06-01")
                    if (provider.apiKey.isNotBlank()) rb.header("x-api-key", provider.apiKey.trim())
                    val req = rb.post(body.toString().toRequestBody(jsonMediaType)).build()
                    executeStreamingCall(req, settings, wire = "messages", isKilo = false, renameTable = null, callerTools = emptySet(), onEvent = onEvent)
                } else {
                    val body = buildOpenAiChatBody(
                        modelId = rawModelId,
                        systemPrompt = effectiveSystem,
                        messages = cleanMessages,
                        maxTokens = maxOut,
                        settings = settings
                    )
                    applyOpenAiEffort(body, model, effort)
                    ExtensionEngine.applyBodyEnhancements(body, "chat", extensions)
                    val rb = Request.Builder()
                        .url("$base/chat/completions")
                        .header("content-type", "application/json")
                        .header("accept", "text/event-stream")
                    if (provider.apiKey.isNotBlank()) rb.header("authorization", "Bearer ${provider.apiKey.trim()}")
                    val req = rb.post(body.toString().toRequestBody(jsonMediaType)).build()
                    executeStreamingCall(req, settings, wire = "chat", isKilo = false, renameTable = null, callerTools = emptySet(), onEvent = onEvent)
                }
            }

            ChannelLane.EXTENSION -> {
                val ext = extensions.firstOrNull { it.id == model.providerId }
                    ?: throw UpstreamException("Extension '${model.providerId}' not installed", "client", 400)
                val rawModelId = model.id.removePrefix("ext:${ext.id}/")
                val rawBase = ext.effectiveConfig("baseUrl").ifBlank {
                    val bridgeRoot = ext.effectiveConfig("bridgeUrl").trimEnd('/')
                    if (bridgeRoot.isNotEmpty() && ext.id in setOf("ai-studio", "deepseek-web", "gemini-web", "muse-web")) {
                        "$bridgeRoot/providers/${ext.id}"
                    } else {
                        ext.defaultBaseUrl
                    }
                }.trim().trimEnd('/')
                val configuredBase = requireSafeBaseUrl(rawBase)

                // A registry-provided default endpoint may only be used inside the origins the
                // extension declared; a base URL the user typed themselves is trusted as-is.
                val userChoseEndpoint = ext.configValues["baseUrl"]?.isNotBlank() == true ||
                    ext.configValues["bridgeUrl"]?.isNotBlank() == true
                if (!SecurityGuards.isExtensionEndpointAllowed(userChoseEndpoint, configuredBase, ext.networkOrigins)) {
                    throw UpstreamException(
                        "Extension '${ext.id}' endpoint is outside its declared network origins",
                        "client",
                        400
                    )
                }

                // 1. Vercel v0 (`v0-private-chat/1` wire from v2.9.3 `vendor/ofm-native`)
                if (ext.id == "v0" || ext.defaultWire == "v0-private-chat/1") {
                    val v0Key = ext.secretValues["apiKey"]?.trim().orEmpty()
                    if (v0Key.isEmpty()) throw UpstreamException("Missing v0 Platform API Key", "auth", 401)
                    val transcriptArr = JSONArray()
                    if (effectiveSystem.isNotBlank()) {
                        transcriptArr.put(JSONObject().put("role", "system").put("content", effectiveSystem))
                    }
                    for (m in cleanMessages) {
                        transcriptArr.put(JSONObject().put("role", m.role).put("content", m.content))
                    }
                    val messageField = if (transcriptArr.length() == 1) {
                        transcriptArr.getJSONObject(0).getString("content")
                    } else {
                        transcriptArr.toString()
                    }
                    val v0Body = JSONObject()
                        .put("privacy", "private")
                        .put("modelConfiguration", JSONObject().put("modelId", rawModelId))
                        .put("message", messageField)
                    val req = Request.Builder()
                        .url("$configuredBase/chats")
                        .header("accept", "application/json")
                        .header("content-type", "application/json")
                        .header("authorization", "Bearer $v0Key")
                        .post(v0Body.toString().toRequestBody(jsonMediaType))
                        .build()
                    val v0Call = clientFor(settings.proxyUrl).newCall(req)
                    executeCancellable(v0Call).use { resp ->
                        val text = resp.body?.string().orEmpty()
                        if (!resp.isSuccessful) {
                            throw classifyHttpError(resp.code, text, resp.header("retry-after"))
                        }
                        val root = JSONObject(text)
                        val msgs = root.optJSONArray("messages") ?: JSONArray()
                        var answer = ""
                        for (i in msgs.length() - 1 downTo 0) {
                            val item = msgs.optJSONObject(i) ?: continue
                            if (item.optString("role") == "assistant") {
                                answer = item.optString("content", "")
                                break
                            }
                        }
                        if (answer.isBlank()) throw UpstreamException("Empty v0 response", "server", 502)
                        onEvent(StreamEvent.ContentDelta(answer))
                        onEvent(StreamEvent.Completed("stop", false))
                    }
                } else if (ext.defaultWire == "messages") {
                    // 2. Anthropic Messages SSE wire (`anthropic-compatible` & `zcode` from v2.9.3)
                    val body = buildAnthropicMessagesBody(rawModelId, effectiveSystem, cleanMessages, maxOut)
                    ExtensionEngine.applyBodyEnhancements(body, "messages", extensions)
                    val endpoint = if (configuredBase.endsWith("/v1")) "$configuredBase/messages" else "$configuredBase/v1/messages"
                    val rb = Request.Builder()
                        .url(endpoint)
                        .header("content-type", "application/json")
                        .header("accept", "text/event-stream")
                        .header("anthropic-version", "2023-06-01")
                    if (ext.id == "zcode") {
                        val zTok = ext.secretValues["zcodeToken"]?.trim().orEmpty()
                        if (zTok.isNotEmpty()) rb.header("authorization", "Bearer $zTok")
                        rb.header("user-agent", "ZCode/1.0.0")
                        rb.header("http-referer", "https://zcode.z.ai")
                    } else {
                        ext.secretValues["apiKey"]?.takeIf { it.isNotBlank() }?.let { rb.header("x-api-key", it.trim()) }
                    }
                    executeStreamingCall(rb.post(body.toString().toRequestBody(jsonMediaType)).build(), settings, wire = "messages", isKilo = false, renameTable = null, callerTools = emptySet(), onEvent = onEvent)
                } else {
                    // 3. OpenAI Chat SSE wire (`copilot`, `gumloop`, `grok`, `agnes`, `atomcode`, `autoclaw`, etc.)
                    val wireModelId = if (ext.id == "gumloop") {
                        ExtensionEngine.GUMLOOP_MODEL_ROUTES[rawModelId] ?: rawModelId
                    } else {
                        rawModelId
                    }
                    val body = buildOpenAiChatBody(wireModelId, effectiveSystem, cleanMessages, maxOut, settings)
                    ExtensionEngine.applyBodyEnhancements(body, "chat", extensions)
                    val rb = Request.Builder()
                        .url("$configuredBase/chat/completions")
                        .header("content-type", "application/json")
                        .header("accept", "text/event-stream")
                    when (ext.id) {
                        "copilot" -> {
                            val ghTok = ext.secretValues["githubToken"]?.trim().orEmpty()
                            if (ghTok.isEmpty()) throw UpstreamException("Sign in to GitHub Copilot first", "auth", 401)
                            val copilotBearer = ExtensionEngine.exchangeCopilotInferenceToken(
                                httpClient = clientFor(settings.proxyUrl),
                                githubToken = ghTok
                            )
                            rb.header("authorization", "Bearer $copilotBearer")
                            rb.header("user-agent", "GitHubCopilotChat/0.68.0")
                            rb.header("editor-version", "vscode/1.140.0")
                            rb.header("editor-plugin-version", "copilot-chat/0.68.0")
                            rb.header("copilot-integration-id", "vscode-chat")
                            rb.header("openai-intent", "conversation-panel")
                        }
                        "gumloop" -> {
                            ext.secretValues["apiKey"]?.takeIf { it.isNotBlank() }?.let { rb.header("authorization", "Bearer ${it.trim()}") }
                            ext.secretValues["userId"]?.takeIf { it.isNotBlank() }?.let { rb.header("x-auth-key", it.trim()) }
                        }
                        "autoclaw" -> {
                            ext.secretValues["accessToken"]?.takeIf { it.isNotBlank() }?.let { rb.header("X-Authorization", "Bearer ${it.trim()}") }
                        }
                        "atomcode" -> {
                            ext.secretValues["accessToken"]?.takeIf { it.isNotBlank() }?.let { rb.header("authorization", "Bearer ${it.trim()}") }
                            rb.header("user-agent", "atomcode/0.1.0")
                        }
                        "deepai-code" -> {
                            ext.secretValues["apiKey"]?.let { rb.header("Api-Key", it.trim()) }
                            ext.secretValues["machineFingerprint"]?.let { rb.header("X-DeepAI-Code-Machine", it.trim()) }
                            rb.header("X-DeepAI-Code-Theos", "2")
                        }
                        else -> {
                            val token = ext.secretValues["apiKey"]?.takeIf { it.isNotBlank() }
                                ?: ext.secretValues["accessToken"]?.takeIf { it.isNotBlank() }
                                ?: ext.secretValues["bridgeToken"]?.takeIf { it.isNotBlank() }
                                ?: ext.secretValues.values.firstOrNull { it.isNotBlank() }
                            if (token != null) rb.header("authorization", "Bearer ${token.trim()}")
                        }
                    }
                    executeStreamingCall(rb.post(body.toString().toRequestBody(jsonMediaType)).build(), settings, wire = "chat", isKilo = false, renameTable = null, callerTools = emptySet(), onEvent = onEvent)
                }
            }

            ChannelLane.COMBO -> throw UpstreamException("Combo must be expanded via streamConversation", "client", 400)
        }
    }

    /**
     * Raw JSON passthrough for the Local HTTP Gateway (`/v1/chat/completions`), now also
     * supporting smart candidate failover before the first chunk is committed!
     */
    suspend fun streamRawGatewayChatRequest(
        targetModel: ModelEntry,
        rawRequestBody: JSONObject,
        allModelsById: Map<String, ModelEntry>,
        combos: List<FallbackCombo>,
        providersById: Map<String, ProviderConfig>,
        settings: AppSettings,
        extensions: List<OfmExtensionEntry> = emptyList(),
        onEvent: suspend (StreamEvent) -> Unit
    ) = withContext(Dispatchers.IO) {
        val candidates = buildSmartCandidateChain(targetModel, allModelsById, combos, settings)
        var lastError: Exception? = null
        for ((idx, model) in candidates.withIndex()) {
            var committed = false
            try {
                streamRawGatewaySingle(model, rawRequestBody, providersById, extensions, settings) { ev ->
                    if (ev is StreamEvent.ContentDelta || ev is StreamEvent.ReasoningDelta || ev is StreamEvent.ToolCallDelta) {
                        committed = true
                    }
                    onEvent(ev)
                }
                recordModelOutcome(model, null)
                return@withContext
            } catch (ce: CancellationException) {
                throw ce
            } catch (e: Exception) {
                recordModelOutcome(model, e)
                lastError = e
                if (committed || idx == candidates.lastIndex) throw e
            }
        }
        throw lastError ?: UpstreamException("Gateway request failed", "server", 502)
    }

    private suspend fun streamRawGatewaySingle(
        model: ModelEntry,
        rawRequestBody: JSONObject,
        providersById: Map<String, ProviderConfig>,
        extensions: List<OfmExtensionEntry>,
        settings: AppSettings,
        onEvent: suspend (StreamEvent) -> Unit
    ) {
        val needsProtocolTranslation = model.lane == ChannelLane.EXTENSION ||
            (model.lane == ChannelLane.OPENCODE_FREE && model.wire != "chat") ||
            (model.lane == ChannelLane.AGGREGATE && providersById[model.providerId]?.format == "anthropic-messages")

        if (needsProtocolTranslation) {
            val (sysPrompt, chatMsgs) = extractMessagesFromOpenAiBody(rawRequestBody)
            val maxTok = rawRequestBody.optInt("max_tokens", 0)
                .takeIf { it > 0 }
                ?: rawRequestBody.optInt("max_completion_tokens", 0).takeIf { it > 0 }
            streamModelSingle(
                model = model,
                conversationId = rawRequestBody.optString("user", "gateway"),
                systemPrompt = sysPrompt,
                messages = chatMsgs,
                effort = "auto",
                maxTokensOverride = maxTok,
                providersById = providersById,
                extensions = extensions,
                settings = settings,
                onEvent = onEvent
            )
            return
        }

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
                val base = requireSafeBaseUrl(settings.kiloBaseUrl)
                val req = Request.Builder()
                    .url("$base/chat/completions")
                    .header("content-type", "application/json")
                    .header("accept", "text/event-stream")
                    .header("user-agent", "dsh-our-free-model")
                    .header("http-referer", "https://kilo.ai/")
                    .header("x-title", "Our Free Model")
                    .post(cloned.toString().toRequestBody(jsonMediaType))
                    .build()
                executeStreamingCall(req, settings, wire = "chat", isKilo = true, renameTable = null, callerTools = callerTools, onEvent = onEvent)
            }

            ChannelLane.OPENCODE_FREE -> {
                cloned.put("model", model.id)
                val session = OpenCodeWire.sessionForConversation(cloned.optString("user", "gateway"))
                val headers = OpenCodeWire.gatewayHeaders(session = session, accept = null)
                val renames = OpenCodeWire.applyChatFingerprint(cloned, officialPromptRaw, officialToolsRaw)
                val serialized = OpenCodeWire.serializeV2ChatBody(cloned)
                val base = requireSafeBaseUrl(settings.opencodeBaseUrl)
                val reqBuilder = Request.Builder()
                    .url("$base${OpenCodeWire.endpointFor(model.id)}")
                    .post(serialized.toRequestBody(jsonMediaType))
                for ((k, v) in headers) reqBuilder.header(k, v)
                executeStreamingCall(reqBuilder.build(), settings, wire = "chat", isKilo = false, renameTable = renames, callerTools = callerTools, onEvent = onEvent)
            }

            ChannelLane.AGGREGATE -> {
                val provider = providersById[model.providerId]
                    ?: throw UpstreamException("Provider '${model.providerId}' not configured", "client", 400)
                val rawId = model.id.removePrefix("${provider.id}/")
                val base = requireSafeBaseUrl(provider.effectiveBaseUrl)
                cloned.put("model", rawId)
                val rb = Request.Builder()
                    .url("$base/chat/completions")
                    .header("content-type", "application/json")
                    .header("accept", "text/event-stream")
                if (provider.apiKey.isNotBlank()) {
                    rb.header("authorization", "Bearer ${provider.apiKey.trim()}")
                }
                val req = rb.post(cloned.toString().toRequestBody(jsonMediaType)).build()
                executeStreamingCall(req, settings, wire = "chat", isKilo = false, renameTable = null, callerTools = callerTools, onEvent = onEvent)
            }

            ChannelLane.EXTENSION -> throw UpstreamException("Extension channel handled via protocol translation", "client", 400)

            ChannelLane.COMBO -> throw UpstreamException("Combo resolved before raw dispatch", "client", 400)
        }
    }

    private fun extractMessagesFromOpenAiBody(reqJson: JSONObject): Pair<String, List<ChatMessage>> {
        val msgsArr = reqJson.optJSONArray("messages") ?: JSONArray()
        val sysParts = ArrayList<String>()
        val chatMsgs = ArrayList<ChatMessage>()
        for (i in 0 until msgsArr.length()) {
            val m = msgsArr.optJSONObject(i) ?: continue
            val role = m.optString("role", "user").trim()
            val text = when (val raw = m.opt("content")) {
                is String -> raw
                is JSONArray -> buildString {
                    for (j in 0 until raw.length()) {
                        val part = raw.optJSONObject(j) ?: continue
                        if (part.optString("type") == "text") {
                            if (isNotEmpty()) append('\n')
                            append(part.optString("text", ""))
                        }
                    }
                }
                else -> ""
            }
            if (role == "system" || role == "developer") {
                if (text.isNotBlank()) sysParts.add(text)
            } else if (text.isNotBlank()) {
                chatMsgs.add(ChatMessage(role = if (role == "assistant") "assistant" else "user", content = text))
            }
        }
        return sysParts.joinToString("\n\n") to chatMsgs
    }

    private suspend fun executeStreamingCall(
        request: Request,
        settings: AppSettings,
        wire: String,
        isKilo: Boolean,
        renameTable: OpenCodeWire.ToolRenameTable?,
        callerTools: Set<String>,
        onEvent: suspend (StreamEvent) -> Unit
    ) {
        val call = clientFor(settings.proxyUrl).newCall(request)
        executeCancellable(call).use { response ->
            if (!response.isSuccessful) {
                val errText = response.body?.string().orEmpty()
                throw classifyHttpError(response.code, errText, response.header("retry-after"), isKilo = isKilo)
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
                            val fr = handlePayloadFrame(payload, wire, isKilo, renameTable, callerTools, onEvent)
                            if (fr != null) finishReason = fr
                        }
                        continue
                    }
                    if (line.startsWith(":")) continue // SSE keepalive comment (`: KILO PROCESSING`)
                    if (line.startsWith("data:")) {
                        val slice = line.substring(5).let { if (it.startsWith(" ")) it.substring(1) else it }
                        if (dataBuffer.isNotEmpty()) dataBuffer.append('\n')
                        dataBuffer.append(slice)
                    }
                }
                if (dataBuffer.isNotEmpty()) {
                    val payload = dataBuffer.toString().trim()
                    if (payload != "[DONE]") {
                        val fr = handlePayloadFrame(payload, wire, isKilo, renameTable, callerTools, onEvent)
                        if (fr != null) finishReason = fr
                    }
                }
                onEvent(StreamEvent.Completed(finishReason = finishReason))
            } else {
                val fullText = reader.readText()
                val fr = handleSingleJsonDocument(fullText, wire, isKilo, renameTable, callerTools, onEvent)
                onEvent(StreamEvent.Completed(finishReason = fr))
            }
        }
    }

    private suspend fun handlePayloadFrame(
        payload: String,
        wire: String,
        isKilo: Boolean,
        renameTable: OpenCodeWire.ToolRenameTable?,
        callerTools: Set<String>,
        onEvent: suspend (StreamEvent) -> Unit
    ): String? {
        val obj = runCatching { JSONObject(payload) }.getOrNull() ?: return null

        // Classify mid-stream error frames accurately so quota/retired errors trigger smart failover!
        if (obj.optString("type") == "error" || (obj.has("error") && !obj.isNull("error"))) {
            throw classifyHttpError(200, payload, null, isKilo = isKilo)
        }

        if (wire == "messages") {
            return decodeAnthropicSseFrame(obj, onEvent)
        }
        if (wire == "responses") {
            return decodeResponsesSseFrame(obj, onEvent)
        }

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
        isKilo: Boolean,
        renameTable: OpenCodeWire.ToolRenameTable?,
        callerTools: Set<String>,
        onEvent: suspend (StreamEvent) -> Unit
    ): String {
        val obj = runCatching { JSONObject(fullText) }.getOrElse {
            throw UpstreamException("Unexpected non-JSON response: ${fullText.take(180)}", "server", 502)
        }
        if (obj.optString("type") == "error" || (obj.has("error") && !obj.isNull("error"))) {
            throw classifyHttpError(200, fullText, null, isKilo = isKilo)
        }
        return handlePayloadFrame(fullText, wire, isKilo, renameTable, callerTools, onEvent) ?: "stop"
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

    /**
     * Removes failed/empty assistant error placeholders and merges consecutive same-role
     * messages (preserving multimodal attachments) so upstream APIs never reject a conversation!
     */
    fun sanitizeChatHistory(messages: List<ChatMessage>): List<ChatMessage> {
        val out = ArrayList<ChatMessage>(messages.size)
        for (m in messages) {
            if (m.role == "system") continue
            if (m.content.isBlank() && m.attachments.isEmpty()) continue
            val normalizedContent = if (m.content.isBlank() && m.attachments.isNotEmpty()) {
                "Analyze the attached content in detail."
            } else m.content
            val normalized = m.copy(content = normalizedContent)
            val last = out.lastOrNull()
            if (last != null && last.role == normalized.role) {
                out[out.lastIndex] = last.copy(
                    content = "${last.content}\n\n${normalized.content}",
                    attachments = last.attachments + normalized.attachments
                )
            } else {
                out.add(normalized)
            }
        }
        return out
    }

    private fun renderTextWithFileAttachments(message: ChatMessage, settings: AppSettings): String {
        val baseText = if (message.role == "user") compactTextIfEnabled(message.content, settings) else message.content
        val fileAtts = message.attachments.filter { it.kind == "file" && it.textContent.isNotBlank() }
        if (fileAtts.isEmpty()) return baseText
        return buildString {
            if (baseText.isNotBlank()) {
                append(baseText)
                append("\n\n")
            }
            for (f in fileAtts) {
                append("<attached_file name=\"")
                append(f.name)
                append("\">\n")
                append(f.textContent)
                append("\n</attached_file>\n\n")
            }
        }.trim()
    }

    private fun buildOpenAiChatBody(
        modelId: String,
        systemPrompt: String,
        messages: List<ChatMessage>,
        maxTokens: Int?,
        settings: AppSettings
    ): JSONObject {
        val arr = JSONArray()
        if (systemPrompt.isNotBlank()) {
            arr.put(JSONObject().put("role", "system").put("content", systemPrompt))
        }
        for (m in messages) {
            val textPart = renderTextWithFileAttachments(m, settings)
            val imgAtts = m.attachments.filter { it.kind == "image" && it.base64Data.isNotBlank() }
            if (textPart.isBlank() && imgAtts.isEmpty()) continue

            if (imgAtts.isEmpty()) {
                arr.put(JSONObject().put("role", m.role).put("content", textPart))
            } else {
                val parts = JSONArray()
                if (textPart.isNotBlank()) {
                    parts.put(JSONObject().put("type", "text").put("text", textPart))
                }
                for (img in imgAtts) {
                    val dataUrl = "data:${img.mimeType.ifBlank { "image/jpeg" }};base64,${img.base64Data}"
                    parts.put(
                        JSONObject()
                            .put("type", "image_url")
                            .put("image_url", JSONObject().put("url", dataUrl))
                    )
                }
                arr.put(JSONObject().put("role", m.role).put("content", parts))
            }
        }
        val body = JSONObject()
            .put("model", modelId)
            .put("messages", arr)
            .put("stream", true)
        if (maxTokens != null) {
            body.put("max_tokens", maxTokens)
        }
        return body
    }

    private fun buildResponsesBody(
        modelId: String,
        systemPrompt: String,
        messages: List<ChatMessage>,
        maxTokens: Int
    ): JSONObject {
        val input = JSONArray()
        for (m in messages) {
            val textPart = renderTextWithFileAttachments(m, AppSettings(tokenSaverEnabled = false))
            val imgAtts = m.attachments.filter { it.kind == "image" && it.base64Data.isNotBlank() }
            if (textPart.isBlank() && imgAtts.isEmpty()) continue

            val contentType = if (m.role == "assistant") "output_text" else "input_text"
            val parts = JSONArray()
            if (textPart.isNotBlank()) {
                parts.put(JSONObject().put("type", contentType).put("text", textPart))
            }
            if (m.role == "user") {
                for (img in imgAtts) {
                    val dataUrl = "data:${img.mimeType.ifBlank { "image/jpeg" }};base64,${img.base64Data}"
                    parts.put(JSONObject().put("type", "input_image").put("image_url", dataUrl))
                }
            }
            input.put(
                JSONObject()
                    .put("type", "message")
                    .put("role", m.role)
                    .put("content", parts)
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
            if (m.role == "system") continue
            val textPart = renderTextWithFileAttachments(m, AppSettings(tokenSaverEnabled = false))
            val imgAtts = m.attachments.filter { it.kind == "image" && it.base64Data.isNotBlank() }
            if (textPart.isBlank() && imgAtts.isEmpty()) continue

            if (imgAtts.isEmpty()) {
                arr.put(JSONObject().put("role", m.role).put("content", textPart))
            } else {
                val parts = JSONArray()
                for (img in imgAtts) {
                    parts.put(
                        JSONObject()
                            .put("type", "image")
                            .put(
                                "source",
                                JSONObject()
                                    .put("type", "base64")
                                    .put("media_type", img.mimeType.ifBlank { "image/jpeg" })
                                    .put("data", img.base64Data)
                            )
                    )
                }
                if (textPart.isNotBlank()) {
                    parts.put(JSONObject().put("type", "text").put("text", textPart))
                }
                arr.put(JSONObject().put("role", m.role).put("content", parts))
            }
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
        if (model.efforts.isEmpty()) return
        if (selectedEffort == "auto") {
            // Keep auto-routers unmodified; on concrete reasoning models use fast `low` by default
            // so mobile responses start quickly without burning excessive reasoning tokens.
            if (model.id !in setOf("kilo-auto/free", "openrouter/free") && "low" in model.efforts) {
                body.put("reasoning", JSONObject().put("effort", "low"))
            }
            return
        }
        if (selectedEffort == "disabled" && model.canDisableThinking) {
            body.put("reasoning", JSONObject().put("enabled", false))
        } else if (selectedEffort in model.efforts && selectedEffort != "disabled") {
            body.put("reasoning", JSONObject().put("effort", selectedEffort))
        }
    }

    private fun applyOpenCodeChatEffort(body: JSONObject, model: ModelEntry, selectedEffort: String) {
        if (model.efforts.isEmpty()) return
        val effective = if (selectedEffort == "auto") {
            // Default mobile "auto" to "low" when supported so responses arrive in ~3-6s instead
            // of ~115s and preserve 4-5x more free rolling quota; users can pick "high"/"max" explicitly.
            if ("low" in model.efforts) "low" else return
        } else {
            selectedEffort
        }
        if (effective == "disabled" && model.canDisableThinking) {
            body.put("reasoning_effort", "none")
        } else if (effective in model.efforts && effective != "disabled") {
            body.put("reasoning_effort", effective)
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
        private const val DEFAULT_KILO_BASE = "https://ai-gateway.kilo.ai/api/v1"
        private const val FALLBACK_KILO_BASE = "https://api.kilo.ai/api/gateway"
        private const val DEFAULT_OPENCODE_COOLDOWN_MS = 10L * 60L * 1000L // 10 minutes
        private const val MAX_OPENCODE_COOLDOWN_MS = 20L * 60L * 1000L
        private const val MAX_FAILOVER_CANDIDATES = 6
        private const val DEFAULT_PROXY_PORT = 8080

        /**
         * Parses a user-supplied proxy spec (`host:port`, `http://host:port`, `socks5://host:port`)
         * into a [Proxy] without ever crashing on malformed input.
         *
         * Returns `null` when nothing is configured, and throws [IllegalArgumentException] for
         * control characters, malformed hosts, embedded credentials, unsupported schemes, or ports
         * outside `1..65535`. Callers must treat a failed parse as "proxy unusable" and must never
         * fall back to a silent direct connection, which would leak traffic outside the proxy.
         */
        fun parseProxySpec(rawSpec: String): Proxy? {
            val spec = rawSpec.trim()
            if (spec.isEmpty()) return null
            if (spec.length > 512) throw IllegalArgumentException("Proxy URL is too long")
            if (spec.any { it <= ' ' || it == '\u007f' }) {
                throw IllegalArgumentException("Proxy URL contains invalid characters")
            }
            val withScheme = if (spec.contains("://")) spec else "http://$spec"
            val uri = runCatching { URI(withScheme) }.getOrNull()
                ?: throw IllegalArgumentException("Malformed proxy URL")
            val scheme = uri.scheme?.lowercase()
                ?: throw IllegalArgumentException("Proxy URL is missing a scheme")
            val type = when {
                scheme == "socks" || scheme == "socks4" || scheme == "socks5" || scheme == "socks5h" ->
                    Proxy.Type.SOCKS
                scheme == "http" || scheme == "https" -> Proxy.Type.HTTP
                else -> throw IllegalArgumentException("Unsupported proxy scheme '$scheme'")
            }
            if (!uri.userInfo.isNullOrEmpty()) {
                throw IllegalArgumentException("Proxy URL must not embed credentials")
            }
            val host = uri.host?.trim()?.trim('[', ']')
            if (host.isNullOrBlank() || host.any { it == '/' || it == '\\' || it == '@' }) {
                throw IllegalArgumentException("Proxy URL is missing a valid host")
            }
            val port = if (uri.port == -1) DEFAULT_PROXY_PORT else uri.port
            if (port !in 1..65535) {
                throw IllegalArgumentException("Proxy port must be between 1 and 65535")
            }
            return Proxy(type, InetSocketAddress(host, port))
        }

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

        fun classifyHttpError(
            status: Int,
            bodyText: String,
            retryHeader: String?,
            isKilo: Boolean = false
        ): UpstreamException {
            val retryMs = retryHeader?.trim()?.toLongOrNull()?.times(1000L)
            val parsed = runCatching { JSONObject(bodyText) }.getOrNull()
            val errObj = parsed?.optJSONObject("error")
            val errType = parsed?.optString("error_type")?.takeIf { it.isNotEmpty() }
                ?: errObj?.optString("type")?.takeIf { it.isNotEmpty() }
                ?: errObj?.optString("code")?.takeIf { it.isNotEmpty() }
                ?: ""

            var errMsg = errObj?.optString("message")?.takeIf { it.isNotEmpty() }
                ?: parsed?.optString("message")?.takeIf { it.isNotEmpty() }
                ?: bodyText.take(260).ifBlank { "HTTP $status" }

            // Extract nested Kilo `error.metadata.raw` detail (`src/kilo.js` lines 183-203)
            if (isKilo) {
                val meta = errObj?.optJSONObject("metadata") ?: parsed?.optJSONObject("metadata")
                val rawMeta = meta?.optString("raw", "")?.trim().orEmpty()
                if (rawMeta.isNotEmpty()) {
                    val nested = runCatching { JSONObject(rawMeta) }.getOrNull()
                    val detail = nested?.optString("message")?.takeIf { it.isNotEmpty() }
                        ?: nested?.optJSONObject("error")?.optString("message")?.takeIf { it.isNotEmpty() }
                        ?: nested?.optString("error")?.takeIf { it.isNotEmpty() }
                        ?: rawMeta.take(180)
                    if (!errMsg.contains(detail, ignoreCase = true)) {
                        errMsg = "$errMsg: $detail"
                    }
                }
            }

            // Provider error bodies sometimes echo (part of) the rejected key: never surface or
            // persist credentials through the error path.
            errMsg = SecurityGuards.redactSecrets(errMsg)

            val flat = "$errType $errMsg".lowercase()

            val code = when {
                errType.contains("PAID_MODEL_AUTH_REQUIRED", ignoreCase = true) ||
                    flat.contains("free period ended") ||
                    flat.contains("free trial ended") ||
                    flat.contains("no longer free") ||
                    flat.contains("not on the free pool") ||
                    status == 410 -> "retired"

                errType.equals("FreeTierError", ignoreCase = true) ||
                    flat.contains("free tier can only be used from within") ||
                    flat.contains("abusive traffic") ||
                    flat.contains("abuse traffic") ||
                    flat.contains("free models aren't available") -> "lane_locked"

                errType.equals("RegionError", ignoreCase = true) ||
                    flat.contains("not available in your country") ||
                    flat.contains("region") -> "region"

                status == 429 ||
                    errType.equals("FreeUsageLimitError", ignoreCase = true) ||
                    flat.contains("free usage limit") ||
                    flat.contains("rate limit") ||
                    flat.contains("usage limit") ||
                    flat.contains("quota") -> "quota"

                status in setOf(400, 422) && (
                    flat.contains("context_length_exceeded") ||
                        flat.contains("maximum context length") ||
                        flat.contains("prompt is too long")
                    ) -> "deterministic_client"

                status in setOf(400, 404, 422) ||
                    flat.contains("model is unavailable") ||
                    flat.contains("no such model") ||
                    flat.contains("not supported") -> "unavailable"

                status in setOf(401, 403) -> "auth"
                else -> "server"
            }

            return UpstreamException("[$status] $errMsg", code, status, retryMs)
        }

        fun humanizeUpstreamError(error: UpstreamException, isAr: Boolean): String {
            if (!isAr) return error.message
            val raw = error.message
            return when (error.code) {
                "retired" ->
                    "انتهت الفترة المجانية لهذا النموذج المحدد لدى المصدر — اختر سلسلة combo:smart-free أو نموذجاً آخر من مسار Kilo المجاني."
                "quota" ->
                    "وصل مسار هذا النموذج للحد المجاني المؤقت (429) على عنوان الشبكة الحالي — تم تفعيل التبديل التلقائي لمسار Kilo المجاني، أو انتظر دقائق قبل إعادة المحاولة عليه."
                "lane_locked" ->
                    "رفضت بوابة OpenCode الطلب مؤقتاً من هذه الشبكة — استخدم نماذج Kilo المجانية (تعمل مباشرة دون قيود) أو غيّر الشبكة/الوكيل."
                "region" ->
                    "هذا النموذج غير متاح في منطقتك الجغرافية حالياً — استخدم نماذج Kilo المجانية أو سلسلة combo:smart-free."
                "deterministic_client" ->
                    "طول المحادثة تجاوز سعة سياق النموذج — ابدأ محادثة جديدة (+) للمتابعة."
                "unavailable" ->
                    "هذا النموذج غير متاح مؤقتاً لدى المصدر (${error.status ?: ""}) — جرّب نموذجاً مجانياً آخر."
                else -> "تعذّر إكمال الطلب من المصدر: $raw"
            }
        }

        fun humanizeGenericException(error: Exception, isAr: Boolean): String {
            if (!isAr) return error.message ?: "Network request failed"
            return when (error) {
                is UnknownHostException ->
                    "لا يوجد اتصال بالإنترنت أو تعذّر الوصول للخادم — تأكد من اتصال شبكة الـ Wi-Fi أو بيانات الهاتف."
                else -> "انقطع الاتصال بالشبكة أثناء الطلب (${error.message?.take(100) ?: "خطأ اتصال"})."
            }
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
